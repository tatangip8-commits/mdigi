/* ==========================================================================
   MDIGI.MY.ID — PAKET STANDALONE WHITE-LABEL & AKTIVASI LISENSI (ECDSA P-256)
   - Penandatanganan kunci lisensi asimetris (ECDSA P-256 via Web Crypto API)
   - Private Key hanya tersimpan di SuperAdmin; paket ekspor hanya memuat Public Key
   - Generator paket ZIP Standalone Single-Tenant siap upload cPanel / Cloudflare Pages
   - Gerbang Aktivasi Lisensi & Mode White-Label Runtime (blokir /admin & 15 modul lain)
   ========================================================================== */

(function (global) {
  'use strict';

  const VAULT_KEY = 'mdigi_sa_wl_ecdsa_vault_v1';
  const ACTIVE_KEY_PREFIX = 'mdigi_standalone_active_key_';

  const APP_SCRIPT_MAP = {
    sekolah: 'app-sekolah.js',
    percetakan: 'app-percetakan.js',
    toko: 'app-toko.js',
    laundry: 'app-laundry.js',
    apotek: 'app-apotek.js',
    klinik: 'app-klinik.js',
    bengkel: 'app-bengkel.js',
    bimbel: 'app-bimbel.js',
    pesantren: 'app-pesantren.js',
    paud: 'app-paud.js',
    cucimobil: 'app-cucimobil.js',
    barbershop: 'app-barbershop.js',
    servishp: 'app-servishp.js',
    rental: 'app-rental.js',
    tokoonline: 'app-tokoonline.js',
    undangan: 'app-undangan.js',
    hris: 'app-hris.js',
    eoffice: 'app-eoffice.js',
    caferesto: 'app-caferesto.js',
    kost: 'app-kost.js',
    rtrwnet: 'app-rtrwnet.js',
    olahraga: 'app-olahraga.js',
    koperasi: 'app-koperasi.js',
    gym: 'app-gym.js',
    warga: 'app-warga.js',
    petshop: 'app-petshop.js',
    umroh: 'app-umroh.js',
    gereja: 'app-gereja.js',
    ziswaf: 'app-ziswaf.js',
    pamsimas: 'app-pamsimas.js',
    brilink: 'app-brilink.js',
    banksampah: 'app-banksampah.js',
    catering: 'app-catering.js',
    kontraktor: 'app-kontraktor.js',
    galongas: 'app-galongas.js',
    companyprofile: 'app-companyprofile.js',
  };

  const APP_KEY_PREFIX = {
    toko: 'TOKO',
    sekolah: 'SKLH',
    apotek: 'APTK',
    klinik: 'KLNK',
    bengkel: 'BGKL',
    percetakan: 'PRCT',
    laundry: 'LNDR',
    tokoonline: 'SHOP',
    undangan: 'EVNT',
    hris: 'HRIS',
    eoffice: 'EOFF',
    caferesto: 'CAFE',
    kost: 'KOST',
    rtrwnet: 'WIFI',
    olahraga: 'SPRT',
    koperasi: 'KSP',
    gym: 'GYM',
    warga: 'RTRW',
    petshop: 'PETS',
    umroh: 'UMRH',
    gereja: 'GRJA',
    ziswaf: 'ZISW',
    pamsimas: 'PAMS',
    brilink: 'BRLK',
    banksampah: 'BSMP',
    catering: 'CATR',
    kontraktor: 'KNTR',
    galongas: 'GLGS',
    companyprofile: 'PROF',
    bimbel: 'BMBL',
    pesantren: 'PSNT',
    paud: 'PAUD',
    cucimobil: 'WASH',
    barbershop: 'BRBR',
    servishp: 'SRVS',
    rental: 'RNTL',
  };

  // 32 unambiguous chars (excludes 0/O/1/I/L) — power-of-2 length eliminates modulo bias
  const ALPHANUM_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  const DURATION_PRESETS = [
    { value: '30', days: 30, label: '30 Hari (1 Bulan)' },
    { value: '90', days: 90, label: '90 Hari (3 Bulan)' },
    { value: '180', days: 180, label: '180 Hari (6 Bulan)' },
    { value: '365', days: 365, label: '365 Hari (1 Tahun)' },
    { value: '730', days: 730, label: '730 Hari (2 Tahun)' },
    { value: '1095', days: 1095, label: '1095 Hari (3 Tahun)' },
    { value: 'lifetime', days: null, label: 'Lifetime (Aktif Selamanya)' },
    { value: 'custom', days: null, label: 'Kustom (Atur Hari / Tanggal)' },
  ];

  function getSecureRandomBytes(length) {
    const buf = new Uint8Array(length);
    if (typeof global.crypto !== 'undefined' && global.crypto && typeof global.crypto.getRandomValues === 'function') {
      global.crypto.getRandomValues(buf);
      return buf;
    }
    for (let i = 0; i < length; i++) {
      buf[i] = Math.floor(Math.random() * 256);
    }
    return buf;
  }

  function generateUuidV4() {
    if (typeof global.crypto !== 'undefined' && global.crypto && typeof global.crypto.randomUUID === 'function') {
      return global.crypto.randomUUID();
    }
    const b = getSecureRandomBytes(16);
    b[6] = (b[6] & 0x0f) | 0x40; // RFC 4122 version 4
    b[8] = (b[8] & 0x3f) | 0x80; // RFC 4122 variant 10xx
    const hex = Array.from(b, (v) => v.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  function generateAlphaNumericKey(appType) {
    const key = String(appType || 'toko').trim().toLowerCase();
    const prefix = APP_KEY_PREFIX[key] || key.replace(/[^a-z0-9]/g, '').toUpperCase().slice(0, 4).padEnd(4, 'X');
    const bytes = getSecureRandomBytes(12);
    let raw = '';
    for (let i = 0; i < 12; i++) {
      raw += ALPHANUM_CHARSET[bytes[i] & 31];
    }
    return `MDG-${prefix}-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
  }

  function generateLicenseKeyCode(format, appType) {
    return String(format || 'alphanumeric').toLowerCase() === 'uuid'
      ? generateUuidV4()
      : generateAlphaNumericKey(appType);
  }

  function normalizeSerialKey(raw) {
    return String(raw || '').trim().replace(/\s+/g, '').toUpperCase();
  }

  function formatKeyFormatLabel(fmt) {
    return String(fmt || 'alphanumeric').toLowerCase() === 'uuid' ? 'UUID v4' : 'AlphaNumeric';
  }

  function diffDaysISO(fromIso, toIso) {
    if (!fromIso || !toIso) return 0;
    const d1 = new Date(String(fromIso).slice(0, 10) + 'T00:00:00Z');
    const d2 = new Date(String(toIso).slice(0, 10) + 'T00:00:00Z');
    if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return 0;
    return Math.round((d2.getTime() - d1.getTime()) / 86400000);
  }

  function resolveDurationPreset(lic) {
    if (!lic || lic.license_tier === 'lifetime' || !lic.expires_at) return 'lifetime';
    const d = Number(lic.duration_days);
    if ([30, 90, 180, 365, 730, 1095].includes(d)) return String(d);
    return 'custom';
  }

  function computeDurationConfig(preset, customDays, customDate) {
    const p = String(preset || 'lifetime');
    if (p === 'lifetime') {
      return { license_tier: 'lifetime', duration_days: null, expires_at: null };
    }
    if (p === 'custom') {
      const cleanDate = String(customDate || '').trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
        const diff = diffDaysISO(todayISO(), cleanDate);
        return {
          license_tier: 'timed',
          duration_days: Math.max(1, diff || Number(customDays) || 30),
          expires_at: cleanDate,
        };
      }
      const days = Math.max(1, Math.min(36500, Math.round(Number(customDays) || 365)));
      return {
        license_tier: 'timed',
        duration_days: days,
        expires_at: offsetDateISO(days),
      };
    }
    const presetDays = Math.max(1, Math.round(Number(p) || 365));
    return {
      license_tier: 'timed',
      duration_days: presetDays,
      expires_at: offsetDateISO(presetDays),
    };
  }

  function formatDurationSummary(lic) {
    if (!lic || lic.license_tier === 'lifetime' || !lic.expires_at) {
      return 'Lifetime (Aktif Selamanya)';
    }
    const days = Number(lic.duration_days);
    const durMap = {
      30: '30 Hari',
      90: '90 Hari',
      180: '6 Bulan',
      365: '1 Tahun',
      730: '2 Tahun',
      1095: '3 Tahun',
    };
    const prefix = durMap[days] || (days > 0 ? `${days} Hari` : 'Berjangka');
    return `${prefix} · s.d. ${formatDateID(lic.expires_at)}`;
  }

  /* ---------------- UTIL: BASE64URL, DOMAIN & COLOR VALIDATION ---------------- */
  function bytesToBase64Url(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function base64UrlToBytes(str) {
    const clean = String(str || '')
      .trim()
      .replace(/-/g, '+')
      .replace(/_/g, '/');
    const pad = clean.length % 4 === 0 ? '' : '='.repeat(4 - (clean.length % 4));
    const bin = atob(clean + pad);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }

  function utf8Encode(str) {
    return new TextEncoder().encode(String(str || ''));
  }

  function utf8Decode(bytes) {
    return new TextDecoder().decode(bytes);
  }

  function sanitizeDomain(raw) {
    const cleaned = String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//i, '')
      .replace(/\/.*$/, '')
      .replace(/:\d+$/, '')
      .replace(/^www\./i, '');
    if (!cleaned) return '';
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(cleaned)) {
      return '';
    }
    return cleaned;
  }

  function sanitizeHexColor(raw) {
    const s = String(raw || '').trim();
    return /^#[0-9a-fA-F]{6}$/.test(s) ? s : '#059669';
  }

  function makeSlug(raw) {
    return (
      String(raw || 'app')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 32) || 'standalone'
    );
  }

  function getSubtleCrypto() {
    if (typeof global.crypto !== 'undefined' && global.crypto && global.crypto.subtle) {
      return global.crypto.subtle;
    }
    return null;
  }

  /* ---------------- CRYPTO: ECDSA P-256 SIGN & VERIFY ENGINE ---------------- */
  let _signingKeyPairInFlight = null;

  async function ensureSigningKeyPair() {
    const subtle = getSubtleCrypto();
    if (!subtle) {
      throw new Error('Web Crypto API (ECDSA P-256) tidak tersedia di lingkungan ini.');
    }

    try {
      const saved = global.localStorage && global.localStorage.getItem(VAULT_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.publicJwk && parsed.privateJwk && parsed.publicJwk.crv === 'P-256') {
          return parsed;
        }
      }
    } catch (e) {}

    if (_signingKeyPairInFlight) {
      return _signingKeyPairInFlight;
    }

    _signingKeyPairInFlight = (async () => {
      try {
        const kp = await subtle.generateKey(
          { name: 'ECDSA', namedCurve: 'P-256' },
          true,
          ['sign', 'verify']
        );
        const publicJwk = await subtle.exportKey('jwk', kp.publicKey);
        const privateJwk = await subtle.exportKey('jwk', kp.privateKey);
        const cleanPublic = {
          kty: publicJwk.kty,
          crv: publicJwk.crv,
          x: publicJwk.x,
          y: publicJwk.y,
          ext: true,
        };
        const vault = {
          key_id: 'MDG-KEY-' + Date.now().toString(36).toUpperCase(),
          created_at: new Date().toISOString(),
          publicJwk: cleanPublic,
          privateJwk,
        };
        try {
          if (global.localStorage) {
            global.localStorage.setItem(VAULT_KEY, JSON.stringify(vault));
          }
        } catch (e) {}
        return vault;
      } finally {
        _signingKeyPairInFlight = null;
      }
    })();

    return _signingKeyPairInFlight;
  }

  async function getPublicKeyJwk() {
    const vault = await ensureSigningKeyPair();
    return Object.assign({}, vault.publicJwk);
  }

  async function signLicenseRecord(license) {
    const subtle = getSubtleCrypto();
    if (!subtle) {
      throw new Error('Web Crypto API tidak tersedia untuk menandatangani lisensi.');
    }
    const vault = await ensureSigningKeyPair();
    const privateKey = await subtle.importKey(
      'jwk',
      vault.privateJwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign']
    );

    const keyFormat = String(license.key_format || 'alphanumeric').toLowerCase() === 'uuid' ? 'uuid' : 'alphanumeric';
    const serialKey = String(license.serial_key || '').trim() || generateLicenseKeyCode(keyFormat, license.app_type);
    const isLifetime = license.license_tier === 'lifetime' || !license.expires_at;

    const payload = {
      v: 1,
      id: String(license.license_id || '').trim(),
      ser: serialKey,
      fmt: keyFormat,
      app: String(license.app_type || 'toko').trim(),
      brand: String(license.brand_name || 'Aplikasi Bisnis').trim().slice(0, 80),
      dom: sanitizeDomain(license.domain),
      loc: Boolean(license.allow_localhost),
      tier: isLifetime ? 'lifetime' : 'timed',
      days: isLifetime ? null : Number(license.duration_days) || null,
      exp: isLifetime ? null : String(license.expires_at || ''),
      wl: license.white_label !== false,
      rev: Number(license.revision) || 1,
      iat: todayISO(),
    };

    const payloadB64 = bytesToBase64Url(utf8Encode(JSON.stringify(payload)));
    const sigBuffer = await subtle.sign(
      { name: 'ECDSA', hash: { name: 'SHA-256' } },
      privateKey,
      utf8Encode('MDIGI1.' + payloadB64)
    );
    const sigB64 = bytesToBase64Url(new Uint8Array(sigBuffer));
    return {
      key: `MDIGI1.${payloadB64}.${sigB64}`,
      serial_key: serialKey,
      key_format: keyFormat,
      payload,
      publicJwk: Object.assign({}, vault.publicJwk),
      key_id: vault.key_id,
    };
  }

  async function verifyLicenseKey(keyString, opts = {}) {
    const subtle = getSubtleCrypto();
    if (!subtle) {
      return { valid: false, code: 'NO_CRYPTO', message: 'Browser tidak mendukung verifikasi kriptografi Web Crypto.' };
    }
    const raw = String(keyString || '').trim().replace(/\s+/g, '');
    if (!raw) {
      return { valid: false, code: 'EMPTY', message: 'Kunci lisensi tidak boleh kosong.' };
    }

    // Support direct UUID / AlphaNumeric serial key verification via registry or standalone config
    if (!raw.startsWith('MDIGI1.')) {
      const normalizedInput = normalizeSerialKey(raw);
      if (Array.isArray(opts.registry) && opts.registry.length > 0) {
        const matched = opts.registry.find((item) => item && item.serial_key && normalizeSerialKey(item.serial_key) === normalizedInput);
        if (matched) {
          if (matched.status === 'revoked') {
            return {
              valid: false,
              code: 'REVOKED',
              message: 'Lisensi ini telah ditangguhkan oleh penerbit. Hubungi admin untuk aktivasi ulang.',
              payload: {
                id: matched.license_id,
                ser: matched.serial_key,
                fmt: matched.key_format || 'alphanumeric',
                app: matched.app_type,
                brand: matched.brand_name,
                dom: matched.domain,
                tier: matched.license_tier === 'lifetime' ? 'lifetime' : 'timed',
                days: matched.duration_days || null,
                exp: matched.expires_at || null,
                wl: matched.white_label !== false,
                rev: Number(matched.revision) || 1,
              },
            };
          }
          if (matched.license_key && matched.license_key.startsWith('MDIGI1.')) {
            const inner = await verifyLicenseKey(
              matched.license_key,
              Object.assign({}, opts, { publicKeyJwk: opts.publicKeyJwk || matched.public_jwk || undefined })
            );
            return Object.assign({}, inner, { matchedBy: 'serial_key' });
          }
        }
      }

      if (opts.expectedSerialKey && normalizeSerialKey(opts.expectedSerialKey) === normalizedInput) {
        const cfg = opts.standaloneConfig || {};
        const payload = {
          v: 1,
          id: String(opts.expectedLicenseId || cfg.license_id || ''),
          ser: String(opts.expectedSerialKey),
          fmt: cfg.key_format || 'alphanumeric',
          app: String(opts.expectedAppType || cfg.app_type || ''),
          brand: String(cfg.brand_name || ''),
          dom: sanitizeDomain(cfg.domain || ''),
          loc: Boolean(cfg.allow_localhost),
          tier: cfg.license_tier === 'lifetime' || !cfg.expires_at ? 'lifetime' : 'timed',
          days: cfg.duration_days || null,
          exp: cfg.license_tier === 'lifetime' ? null : cfg.expires_at || null,
          wl: cfg.white_label !== false,
          rev: Number(opts.minRevision || 1),
        };
        if (Array.isArray(opts.revokedIds) && opts.revokedIds.includes(payload.id)) {
          return {
            valid: false,
            code: 'REVOKED',
            message: 'Lisensi ini telah ditangguhkan oleh penerbit. Hubungi admin untuk aktivasi ulang.',
            payload,
          };
        }
        const hostInput = String(
          opts.currentHost !== undefined ? opts.currentHost : (global.location && global.location.hostname) || ''
        )
          .trim()
          .toLowerCase()
          .replace(/^www\./, '');
        if (hostInput && payload.dom) {
          const isLocal = hostInput === 'localhost' || hostInput === '127.0.0.1';
          const domainMatched = hostInput === payload.dom || (isLocal && Boolean(payload.loc));
          if (!domainMatched) {
            return {
              valid: false,
              code: 'DOMAIN_MISMATCH',
              message: `Domain aktif (${hostInput}) tidak cocok dengan domain berlisensi (${payload.dom}).`,
              payload,
            };
          }
        }
        if (payload.tier !== 'lifetime' && payload.exp && String(payload.exp) < todayISO()) {
          return {
            valid: false,
            code: 'EXPIRED',
            message: `Masa berlaku lisensi berakhir pada ${formatDateID(payload.exp)}.`,
            payload,
          };
        }
        return {
          valid: true,
          code: 'OK',
          matchedBy: 'serial_key',
          message:
            payload.tier === 'lifetime'
              ? `Kode Lisensi (${payload.ser}) Lifetime terverifikasi untuk ${payload.dom}.`
              : `Kode Lisensi (${payload.ser}) aktif hingga ${formatDateID(payload.exp)} untuk ${payload.dom}.`,
          payload,
        };
      }

      return {
        valid: false,
        code: 'BAD_FORMAT',
        message: 'Kunci lisensi tidak dikenali. Gunakan Kode Lisensi terdaftar (UUID / AlphaNumeric) atau Token ECDSA (MDIGI1...).',
      };
    }

    const parts = raw.split('.');
    if (parts.length !== 3 || parts[0] !== 'MDIGI1') {
      return { valid: false, code: 'BAD_FORMAT', message: 'Format token lisensi tidak dikenali. Harus diawali MDIGI1.' };
    }

    let payload = null;
    let sigBytes = null;
    try {
      payload = JSON.parse(utf8Decode(base64UrlToBytes(parts[1])));
      sigBytes = base64UrlToBytes(parts[2]);
    } catch (e) {
      return { valid: false, code: 'CORRUPT_PAYLOAD', message: 'Isi kunci lisensi rusak atau tidak lengkap.' };
    }

    const pubJwk = opts.publicKeyJwk || (await getPublicKeyJwk());
    if (!pubJwk || pubJwk.kty !== 'EC' || pubJwk.crv !== 'P-256') {
      return { valid: false, code: 'MISSING_PUBKEY', message: 'Kunci publik verifikasi lisensi tidak ditemukan.' };
    }

    let sigOk = false;
    try {
      const publicKey = await subtle.importKey(
        'jwk',
        { kty: pubJwk.kty, crv: pubJwk.crv, x: pubJwk.x, y: pubJwk.y, ext: true },
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['verify']
      );
      sigOk = await subtle.verify(
        { name: 'ECDSA', hash: { name: 'SHA-256' } },
        publicKey,
        sigBytes,
        utf8Encode('MDIGI1.' + parts[1])
      );
    } catch (e) {
      sigOk = false;
    }

    if (!sigOk) {
      return {
        valid: false,
        code: 'INVALID_SIGNATURE',
        message: 'Tanda tangan kriptografi ECDSA tidak valid. Kunci kemungkinan dipalsukan atau dimodifikasi.',
        payload,
      };
    }

    if (opts.expectedAppType && payload.app !== opts.expectedAppType) {
      return {
        valid: false,
        code: 'APP_MISMATCH',
        message: `Kunci lisensi ini diterbitkan untuk modul "${payload.app}", bukan "${opts.expectedAppType}".`,
        payload,
      };
    }

    if (opts.expectedLicenseId && payload.id !== opts.expectedLicenseId) {
      return {
        valid: false,
        code: 'LICENSE_ID_MISMATCH',
        message: `ID Lisensi (${payload.id}) tidak cocok dengan paket aplikasi ini (${opts.expectedLicenseId}).`,
        payload,
      };
    }

    if (Array.isArray(opts.revokedIds) && opts.revokedIds.includes(payload.id)) {
      return {
        valid: false,
        code: 'REVOKED',
        message: 'Lisensi ini telah ditangguhkan oleh penerbit. Hubungi admin untuk aktivasi ulang.',
        payload,
      };
    }

    if (opts.minRevision && Number(payload.rev || 0) < Number(opts.minRevision)) {
      return {
        valid: false,
        code: 'REVOKED_REVISION',
        message: 'Kunci lisensi versi lama telah digantikan. Gunakan kunci lisensi terbaru dari penerbit.',
        payload,
      };
    }

    const hostInput = String(
      opts.currentHost !== undefined ? opts.currentHost : (global.location && global.location.hostname) || ''
    )
      .trim()
      .toLowerCase()
      .replace(/^www\./, '');

    if (hostInput) {
      const isLocal = hostInput === 'localhost' || hostInput === '127.0.0.1';
      const boundDom = String(payload.dom || '').toLowerCase().replace(/^www\./, '');
      const domainMatched = hostInput === boundDom || (isLocal && Boolean(payload.loc));
      if (!domainMatched) {
        return {
          valid: false,
          code: 'DOMAIN_MISMATCH',
          message: `Domain aktif (${hostInput}) tidak cocok dengan domain berlisensi (${boundDom}).`,
          payload,
        };
      }
    }

    if (payload.tier !== 'lifetime' && payload.exp) {
      const today = todayISO();
      if (String(payload.exp) < today) {
        return {
          valid: false,
          code: 'EXPIRED',
          message: `Masa berlaku lisensi berakhir pada ${formatDateID(payload.exp)}.`,
          payload,
        };
      }
    }

    return {
      valid: true,
      code: 'OK',
      message:
        payload.tier === 'lifetime'
          ? `Lisensi Beli Putus (Lifetime) terverifikasi untuk ${payload.dom}.`
          : `Lisensi aktif hingga ${formatDateID(payload.exp)} untuk ${payload.dom}.`,
      payload,
    };
  }

  /* ---------------- ZERO-DEPENDENCY PKZIP ARCHIVE BUILDER ---------------- */
  const CRC32_TABLE = (() => {
    const tbl = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      tbl[i] = c >>> 0;
    }
    return tbl;
  })();

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function createZipUint8Array(files) {
    const localChunks = [];
    const centralChunks = [];
    let offset = 0;

    const now = new Date();
    const dosTime = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | ((now.getSeconds() >> 1) & 31);
    const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);

    files.forEach((f) => {
      const nameBytes = utf8Encode(f.name);
      const dataBytes = f.content instanceof Uint8Array ? f.content : utf8Encode(String(f.content || ''));
      const checksum = crc32(dataBytes);
      const size = dataBytes.length;

      // Local File Header (30 bytes + filename)
      const localHdr = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(localHdr.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true); // version needed
      lv.setUint16(6, 0x0800, true); // UTF-8 flag
      lv.setUint16(8, 0, true); // compression: store
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, checksum, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      localHdr.set(nameBytes, 30);

      localChunks.push(localHdr, dataBytes);

      // Central Directory Header (46 bytes + filename)
      const centralHdr = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(centralHdr.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, checksum, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      centralHdr.set(nameBytes, 46);

      centralChunks.push(centralHdr);
      offset += localHdr.length + dataBytes.length;
    });

    const centralSize = centralChunks.reduce((s, c) => s + c.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const totalLen = offset + centralSize + eocd.length;
    const result = new Uint8Array(totalLen);
    let pos = 0;
    localChunks.forEach((c) => {
      result.set(c, pos);
      pos += c.length;
    });
    centralChunks.forEach((c) => {
      result.set(c, pos);
      pos += c.length;
    });
    result.set(eocd, pos);
    return result;
  }

  /* ---------------- STANDALONE CLIENT-ONLY VERIFIER SNIPPET ---------------- */
  // Embedded ONLY inside exported standalone bundles (contains ZERO private key / signing code!)
  function buildClientVerifierScript() {
    return `(function(global){
  'use strict';
  function b64uToBytes(s){
    var c=String(s||'').trim().replace(/-/g,'+').replace(/_/g,'/');
    var p=c.length%4===0?'':'='.repeat(4-(c.length%4));
    var b=atob(c+p),o=new Uint8Array(b.length);
    for(var i=0;i<b.length;i++)o[i]=b.charCodeAt(i);
    return o;
  }
  function todayISO(){
    var d=new Date();
    return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  }
  async function verifyKey(keyStr, cfg){
    var subtle=global.crypto&&global.crypto.subtle;
    if(!subtle)return{valid:false,code:'NO_CRYPTO',message:'Browser tidak mendukung Web Crypto ECDSA.'};
    var raw=String(keyStr||'').trim().replace(/\\s+/g,'');
    var host=String((cfg&&cfg.currentHost)||(global.location&&global.location.hostname)||'').toLowerCase().replace(/^www\\./,'');
    var isLoc=host==='localhost'||host==='127.0.0.1';
    if(cfg&&cfg.serial_key&&raw.toUpperCase()===String(cfg.serial_key).trim().toUpperCase()){
      var cfgDom=String(cfg.domain||'').toLowerCase().replace(/^www\\./,'');
      if(host&&cfgDom&&host!==cfgDom&&!(isLoc&&cfg.allow_localhost)){
        return{valid:false,code:'DOMAIN_MISMATCH',message:'Domain aktif ('+host+') tidak cocok dengan lisensi ('+cfgDom+').'};
      }
      if(cfg.license_tier!=='lifetime'&&cfg.expires_at&&String(cfg.expires_at)<todayISO()){
        return{valid:false,code:'EXPIRED',message:'Masa berlaku lisensi berakhir pada '+cfg.expires_at+'.'};
      }
      return{valid:true,code:'OK',message:'Kode lisensi terverifikasi.',payload:{id:cfg.license_id,ser:cfg.serial_key,app:cfg.app_type,dom:cfgDom,tier:cfg.license_tier||'lifetime',exp:cfg.expires_at||null}};
    }
    var parts=raw.split('.');
    if(parts.length!==3||parts[0]!=='MDIGI1')return{valid:false,code:'BAD_FORMAT',message:'Kode lisensi tidak cocok atau format token bukan MDIGI1.'};
    var payload,sigBytes;
    try{
      payload=JSON.parse(new TextDecoder().decode(b64uToBytes(parts[1])));
      sigBytes=b64uToBytes(parts[2]);
    }catch(e){
      return{valid:false,code:'CORRUPT',message:'Kunci lisensi tidak lengkap atau rusak.'};
    }
    var pub=cfg&&cfg.publicJwk;
    if(!pub||pub.kty!=='EC'||pub.crv!=='P-256')return{valid:false,code:'NO_PUBKEY',message:'Kunci publik verifikasi tidak tersedia.'};
    var ok=false;
    try{
      var pk=await subtle.importKey('jwk',{kty:pub.kty,crv:pub.crv,x:pub.x,y:pub.y,ext:true},{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
      ok=await subtle.verify({name:'ECDSA',hash:{name:'SHA-256'}},pk,sigBytes,new TextEncoder().encode('MDIGI1.'+parts[1]));
    }catch(e){ok=false;}
    if(!ok)return{valid:false,code:'INVALID_SIGNATURE',message:'Tanda tangan kriptografi lisensi tidak valid.'};
    if(cfg.app_type&&payload.app!==cfg.app_type)return{valid:false,code:'APP_MISMATCH',message:'Kunci tidak sesuai dengan modul aplikasi ini.'};
    if(cfg.license_id&&payload.id!==cfg.license_id)return{valid:false,code:'ID_MISMATCH',message:'ID Lisensi tidak sesuai dengan paket aplikasi ini.'};
    var dom=String(payload.dom||'').toLowerCase().replace(/^www\\./,'');
    if(host&&host!==dom&&!(isLoc&&payload.loc)){
      return{valid:false,code:'DOMAIN_MISMATCH',message:'Domain aktif ('+host+') tidak cocok dengan lisensi ('+dom+').'};
    }
    if(payload.tier!=='lifetime'&&payload.exp&&String(payload.exp)<todayISO()){
      return{valid:false,code:'EXPIRED',message:'Masa berlaku lisensi berakhir pada '+payload.exp+'.'};
    }
    return{valid:true,code:'OK',message:'Lisensi terverifikasi.',payload:payload};
  }
  global.StandaloneLicenseVerifier={verifyKey:verifyKey};
})(window);`;
  }

  /* ---------------- STANDALONE PACKAGE GENERATOR (6-FILE ZIP) ---------------- */
  function sqlStr(val) {
    if (val === null || val === undefined) return 'NULL';
    return (
      "'" +
      String(val)
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "''")
        .replace(/\r/g, '\\r')
        .replace(/\n/g, '\\n')
        .replace(/\0/g, '') +
      "'"
    );
  }

  function generateDefaultAdminPassword() {
    const bytes = getSecureRandomBytes(8);
    let raw = '';
    for (let i = 0; i < 8; i++) {
      raw += ALPHANUM_CHARSET[bytes[i] & 31];
    }
    return `Adm-${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
  }

  const STANDALONE_MODULE_SQL = {
    sekolah: `-- MODUL: SEKOLAH (SINGLE-TENANT)
CREATE TABLE IF NOT EXISTS \`sekolah_students\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`nis\` VARCHAR(50) NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`kelas\` VARCHAR(40) NOT NULL,
  \`wali\` VARCHAR(150) NULL,
  \`wa\` VARCHAR(30) NULL,
  \`spp_amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_sekolah_nis\` (\`nis\`),
  KEY \`idx_st_sekolah_kelas\` (\`kelas\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`sekolah_bills\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`student_id\` VARCHAR(64) NOT NULL,
  \`title\` VARCHAR(180) NOT NULL,
  \`kind\` ENUM('rutin', 'bebas') NOT NULL DEFAULT 'rutin',
  \`amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`status\` ENUM('belum', 'lunas') NOT NULL DEFAULT 'belum',
  \`paid_at\` DATE NULL,
  \`method\` VARCHAR(40) NULL,
  \`receipt_no\` VARCHAR(80) NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  KEY \`idx_st_sekolah_bills_stu\` (\`student_id\`),
  CONSTRAINT \`fk_st_sekolah_bills_stu\` FOREIGN KEY (\`student_id\`) REFERENCES \`sekolah_students\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`sekolah_savings\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`student_id\` VARCHAR(64) NOT NULL,
  \`tx_date\` DATE NOT NULL,
  \`type\` ENUM('setor', 'tarik') NOT NULL,
  \`amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`note\` VARCHAR(255) NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  CONSTRAINT \`fk_st_sekolah_sav_stu\` FOREIGN KEY (\`student_id\`) REFERENCES \`sekolah_students\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`sekolah_teachers\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`role_title\` VARCHAR(150) NOT NULL,
  \`gaji_pokok\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`tunjangan\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`honor_per_jam\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`jam_mengajar\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`potongan\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`last_paid_month\` VARCHAR(10) NULL,
  \`last_slip_no\` VARCHAR(80) NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,

    percetakan: `-- MODUL: PERCETAKAN (SINGLE-TENANT)
CREATE TABLE IF NOT EXISTS \`percetakan_materials\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(180) NOT NULL,
  \`mode\` ENUM('area', 'sheet') NOT NULL DEFAULT 'area',
  \`price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`unit\` VARCHAR(30) NOT NULL DEFAULT 'm²',
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`percetakan_finishings\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`percetakan_orders\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`order_no\` VARCHAR(60) NOT NULL,
  \`order_date\` DATE NOT NULL,
  \`customer_name\` VARCHAR(150) NOT NULL,
  \`customer_wa\` VARCHAR(30) NULL,
  \`material_name\` VARCHAR(180) NOT NULL,
  \`mode\` ENUM('area', 'sheet') NOT NULL DEFAULT 'area',
  \`length_m\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  \`width_m\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  \`qty\` INT UNSIGNED NOT NULL DEFAULT 1,
  \`unit_price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`finishing_notes\` VARCHAR(255) NULL,
  \`finishing_cost\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`total\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`paid\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`payment_method\` VARCHAR(40) NULL,
  \`status\` ENUM('Antrean Desain', 'Proses Cetak', 'Siap Diambil', 'Selesai') NOT NULL DEFAULT 'Antrean Desain',
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_percetakan_no\` (\`order_no\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,

    toko: `-- MODUL: TOKO / KASIR POS (SINGLE-TENANT)
CREATE TABLE IF NOT EXISTS \`toko_products\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`sku\` VARCHAR(60) NOT NULL,
  \`name\` VARCHAR(180) NOT NULL,
  \`category\` VARCHAR(100) NOT NULL DEFAULT 'Umum',
  \`cost\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`stock\` INT NOT NULL DEFAULT 0,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_toko_sku\` (\`sku\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`toko_transactions\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`receipt_no\` VARCHAR(60) NOT NULL,
  \`tx_date\` DATE NOT NULL,
  \`tx_time\` VARCHAR(10) NOT NULL,
  \`method\` VARCHAR(40) NOT NULL DEFAULT 'Tunai',
  \`subtotal\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`discount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`total\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`cost_total\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`profit\` BIGINT NOT NULL DEFAULT 0,
  \`cash_received\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`change_amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_toko_receipt\` (\`receipt_no\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`toko_transaction_items\` (
  \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`transaction_id\` VARCHAR(64) NOT NULL,
  \`product_id\` VARCHAR(64) NULL,
  \`sku\` VARCHAR(60) NOT NULL,
  \`product_name\` VARCHAR(180) NOT NULL,
  \`qty\` INT UNSIGNED NOT NULL DEFAULT 1,
  \`price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`cost\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (\`id\`),
  CONSTRAINT \`fk_st_toko_items_tx\` FOREIGN KEY (\`transaction_id\`) REFERENCES \`toko_transactions\` (\`id\`) ON DELETE CASCADE,
  CONSTRAINT \`fk_st_toko_items_prd\` FOREIGN KEY (\`product_id\`) REFERENCES \`toko_products\` (\`id\`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,

    laundry: `-- MODUL: LAUNDRY (SINGLE-TENANT)
CREATE TABLE IF NOT EXISTS \`laundry_services\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(180) NOT NULL,
  \`unit\` VARCHAR(30) NOT NULL DEFAULT 'kg',
  \`price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`est_label\` VARCHAR(50) NOT NULL DEFAULT '2 Hari',
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`laundry_parfums\` (
  \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`name\` VARCHAR(100) NOT NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_laundry_parfum\` (\`name\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`laundry_orders\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`order_no\` VARCHAR(60) NOT NULL,
  \`order_date\` DATE NOT NULL,
  \`est_date\` DATE NULL,
  \`customer_name\` VARCHAR(150) NOT NULL,
  \`customer_wa\` VARCHAR(30) NULL,
  \`parfum\` VARCHAR(100) NULL,
  \`notes\` TEXT NULL,
  \`total\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`paid\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`payment_method\` VARCHAR(40) NULL,
  \`status\` ENUM('Antrean Cuci', 'Proses Cuci', 'Setrika & Packing', 'Siap Diambil', 'Selesai / Diambil') NOT NULL DEFAULT 'Antrean Cuci',
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_laundry_no\` (\`order_no\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`laundry_order_items\` (
  \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`order_id\` VARCHAR(64) NOT NULL,
  \`service_id\` VARCHAR(64) NULL,
  \`service_name\` VARCHAR(180) NOT NULL,
  \`unit\` VARCHAR(30) NOT NULL DEFAULT 'kg',
  \`price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`qty\` DECIMAL(8,2) NOT NULL DEFAULT 1.00,
  \`subtotal\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (\`id\`),
  CONSTRAINT \`fk_st_laundry_items_ord\` FOREIGN KEY (\`order_id\`) REFERENCES \`laundry_orders\` (\`id\`) ON DELETE CASCADE,
  CONSTRAINT \`fk_st_laundry_items_srv\` FOREIGN KEY (\`service_id\`) REFERENCES \`laundry_services\` (\`id\`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,

    apotek: `-- MODUL: APOTEK (SINGLE-TENANT)
CREATE TABLE IF NOT EXISTS \`apotek_medicines\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`code\` VARCHAR(60) NOT NULL,
  \`name\` VARCHAR(180) NOT NULL,
  \`category\` VARCHAR(80) NOT NULL DEFAULT 'Obat Bebas',
  \`unit\` VARCHAR(30) NOT NULL DEFAULT 'strip',
  \`cost\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`stock\` INT NOT NULL DEFAULT 0,
  \`batch_no\` VARCHAR(60) NULL,
  \`exp_date\` DATE NULL,
  \`default_dosage\` VARCHAR(180) NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_apotek_code\` (\`code\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`apotek_sales\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`receipt_no\` VARCHAR(60) NOT NULL,
  \`sale_date\` DATE NOT NULL,
  \`tx_mode\` ENUM('otc', 'resep') NOT NULL DEFAULT 'otc',
  \`patient_name\` VARCHAR(150) NULL,
  \`patient_wa\` VARCHAR(30) NULL,
  \`doctor_name\` VARCHAR(150) NULL,
  \`recipe_no\` VARCHAR(60) NULL,
  \`subtotal\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`embalase\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`discount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`total\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`profit\` BIGINT NOT NULL DEFAULT 0,
  \`method\` VARCHAR(40) NOT NULL DEFAULT 'Tunai',
  \`cash_received\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_apotek_receipt\` (\`receipt_no\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`apotek_sale_items\` (
  \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`sale_id\` VARCHAR(64) NOT NULL,
  \`medicine_id\` VARCHAR(64) NULL,
  \`medicine_name\` VARCHAR(180) NOT NULL,
  \`unit\` VARCHAR(30) NOT NULL DEFAULT 'strip',
  \`qty\` INT UNSIGNED NOT NULL DEFAULT 1,
  \`price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`cost\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`dosage\` VARCHAR(180) NULL,
  PRIMARY KEY (\`id\`),
  CONSTRAINT \`fk_st_apotek_items_sale\` FOREIGN KEY (\`sale_id\`) REFERENCES \`apotek_sales\` (\`id\`) ON DELETE CASCADE,
  CONSTRAINT \`fk_st_apotek_items_med\` FOREIGN KEY (\`medicine_id\`) REFERENCES \`apotek_medicines\` (\`id\`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,

    klinik: `-- MODUL: KLINIK & BIDAN (SINGLE-TENANT)
CREATE TABLE IF NOT EXISTS \`klinik_patients\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`rm_no\` VARCHAR(40) NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`age\` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  \`gender\` ENUM('L', 'P') NOT NULL DEFAULT 'P',
  \`wa\` VARCHAR(30) NULL,
  \`allergy\` VARCHAR(255) NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_klinik_rm\` (\`rm_no\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`klinik_services\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(180) NOT NULL,
  \`category\` VARCHAR(80) NOT NULL DEFAULT 'Poli Umum / Dokter',
  \`price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`klinik_visits\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`patient_id\` VARCHAR(64) NULL,
  \`queue_no\` VARCHAR(40) NOT NULL,
  \`visit_date\` DATE NOT NULL,
  \`poli\` VARCHAR(80) NOT NULL,
  \`practitioner\` VARCHAR(150) NULL,
  \`complaint\` TEXT NULL,
  \`bp\` VARCHAR(30) NULL,
  \`temp\` VARCHAR(20) NULL,
  \`weight\` VARCHAR(20) NULL,
  \`diagnosis\` TEXT NULL,
  \`prescription_notes\` TEXT NULL,
  \`next_control\` DATE NULL,
  \`items_json\` JSON NULL,
  \`total\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`payment_status\` ENUM('belum', 'lunas') NOT NULL DEFAULT 'belum',
  \`payment_method\` VARCHAR(40) NULL,
  \`status\` ENUM('Menunggu', 'Diperiksa', 'Menunggu Bayar', 'Selesai') NOT NULL DEFAULT 'Menunggu',
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_klinik_queue\` (\`queue_no\`),
  CONSTRAINT \`fk_st_klinik_visit_pat\` FOREIGN KEY (\`patient_id\`) REFERENCES \`klinik_patients\` (\`id\`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,

    bengkel: `-- MODUL: BENGKEL (SINGLE-TENANT)
CREATE TABLE IF NOT EXISTS \`bengkel_services\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(180) NOT NULL,
  \`price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`bengkel_parts\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`sku\` VARCHAR(60) NOT NULL,
  \`name\` VARCHAR(180) NOT NULL,
  \`cost\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`stock\` INT NOT NULL DEFAULT 0,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_bengkel_sku\` (\`sku\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`bengkel_orders\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`wo_no\` VARCHAR(40) NOT NULL,
  \`order_date\` DATE NOT NULL,
  \`plate_no\` VARCHAR(30) NOT NULL,
  \`vehicle_model\` VARCHAR(120) NOT NULL,
  \`odometer\` VARCHAR(30) NULL,
  \`customer_name\` VARCHAR(150) NOT NULL,
  \`customer_wa\` VARCHAR(30) NULL,
  \`mechanic\` VARCHAR(100) NULL,
  \`warranty\` VARCHAR(40) NULL,
  \`complaint\` TEXT NULL,
  \`items_json\` JSON NULL,
  \`total\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`paid\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`payment_method\` VARCHAR(40) NULL,
  \`status\` ENUM('Antrean', 'Pengecekan', 'Dikerjakan', 'Siap Diambil', 'Selesai / Diambil') NOT NULL DEFAULT 'Antrean',
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_bengkel_wo\` (\`wo_no\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,

    bimbel: `-- MODUL: BIMBEL & KURSUS (SINGLE-TENANT)
CREATE TABLE IF NOT EXISTS \`bimbel_packages\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(180) NOT NULL,
  \`program\` VARCHAR(100) NOT NULL,
  \`sessions\` INT UNSIGNED NOT NULL DEFAULT 8,
  \`price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`bimbel_students\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`level\` VARCHAR(80) NOT NULL,
  \`program\` VARCHAR(100) NOT NULL,
  \`package_name\` VARCHAR(180) NULL,
  \`quota_total\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`quota_remaining\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`parent_name\` VARCHAR(150) NULL,
  \`parent_wa\` VARCHAR(30) NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`bimbel_tutors\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`subject\` VARCHAR(150) NOT NULL,
  \`rate_per_session\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`wa\` VARCHAR(30) NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`bimbel_sessions\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`session_date\` DATE NOT NULL,
  \`student_id\` VARCHAR(64) NOT NULL,
  \`tutor_id\` VARCHAR(64) NULL,
  \`tutor_name\` VARCHAR(150) NULL,
  \`status\` VARCHAR(40) NOT NULL DEFAULT 'Hadir',
  \`topic\` VARCHAR(255) NULL,
  \`quota_after\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`tutor_fee\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`paid_to_tutor\` TINYINT(1) NOT NULL DEFAULT 0,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  CONSTRAINT \`fk_st_bimbel_ses_stu\` FOREIGN KEY (\`student_id\`) REFERENCES \`bimbel_students\` (\`id\`) ON DELETE CASCADE,
  CONSTRAINT \`fk_st_bimbel_ses_tut\` FOREIGN KEY (\`tutor_id\`) REFERENCES \`bimbel_tutors\` (\`id\`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`bimbel_payments\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`pay_date\` DATE NOT NULL,
  \`receipt_no\` VARCHAR(60) NOT NULL,
  \`student_id\` VARCHAR(64) NULL,
  \`student_name\` VARCHAR(150) NOT NULL,
  \`parent_wa\` VARCHAR(30) NULL,
  \`package_name\` VARCHAR(180) NOT NULL,
  \`sessions\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`quota_after\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`method\` VARCHAR(40) NOT NULL DEFAULT 'Transfer',
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_bimbel_pay\` (\`receipt_no\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`bimbel_tutor_payouts\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`slip_no\` VARCHAR(60) NOT NULL,
  \`payout_date\` DATE NOT NULL,
  \`tutor_id\` VARCHAR(64) NULL,
  \`tutor_name\` VARCHAR(150) NOT NULL,
  \`tutor_wa\` VARCHAR(30) NULL,
  \`subject\` VARCHAR(150) NULL,
  \`session_count\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_bimbel_payout\` (\`slip_no\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,

    pesantren: `-- MODUL: PESANTREN & TAHFIDZ (SINGLE-TENANT)
CREATE TABLE IF NOT EXISTS \`pesantren_santri\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`nis\` VARCHAR(50) NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`kamar\` VARCHAR(100) NULL,
  \`halaqah\` VARCHAR(120) NULL,
  \`current_juz\` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  \`wali\` VARCHAR(150) NULL,
  \`wa\` VARCHAR(30) NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_pesantren_nis\` (\`nis\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`pesantren_bills\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`santri_id\` VARCHAR(64) NOT NULL,
  \`title\` VARCHAR(180) NOT NULL,
  \`kind\` VARCHAR(80) NOT NULL DEFAULT 'Syahriah Bulanan',
  \`amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`status\` ENUM('belum', 'lunas') NOT NULL DEFAULT 'belum',
  \`paid_at\` DATE NULL,
  \`method\` VARCHAR(40) NULL,
  \`receipt_no\` VARCHAR(80) NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  CONSTRAINT \`fk_st_pesantren_bill_snt\` FOREIGN KEY (\`santri_id\`) REFERENCES \`pesantren_santri\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`pesantren_tahfidz\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`log_date\` DATE NOT NULL,
  \`santri_id\` VARCHAR(64) NOT NULL,
  \`type\` VARCHAR(40) NOT NULL DEFAULT 'Ziyadah',
  \`juz\` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  \`surah\` VARCHAR(180) NOT NULL,
  \`grade\` VARCHAR(60) NULL,
  \`ustadz\` VARCHAR(150) NULL,
  \`note\` VARCHAR(255) NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  CONSTRAINT \`fk_st_pesantren_thf_snt\` FOREIGN KEY (\`santri_id\`) REFERENCES \`pesantren_santri\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`pesantren_wallet_tx\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`tx_date\` DATE NOT NULL,
  \`santri_id\` VARCHAR(64) NOT NULL,
  \`type\` ENUM('topup', 'spend') NOT NULL,
  \`amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`note\` VARCHAR(255) NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  CONSTRAINT \`fk_st_pesantren_wtx_snt\` FOREIGN KEY (\`santri_id\`) REFERENCES \`pesantren_santri\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`pesantren_permits\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`santri_id\` VARCHAR(64) NOT NULL,
  \`reason\` VARCHAR(255) NOT NULL,
  \`picker\` VARCHAR(150) NOT NULL,
  \`date_out\` DATE NOT NULL,
  \`date_return\` DATE NULL,
  \`status\` ENUM('Di Luar Pondok', 'Sudah Kembali') NOT NULL DEFAULT 'Di Luar Pondok',
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  CONSTRAINT \`fk_st_pesantren_prm_snt\` FOREIGN KEY (\`santri_id\`) REFERENCES \`pesantren_santri\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,

    paud: `-- MODUL: PAUD & DAYCARE (SINGLE-TENANT)
CREATE TABLE IF NOT EXISTS \`paud_children\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`group_name\` VARCHAR(80) NOT NULL,
  \`age_label\` VARCHAR(40) NULL,
  \`parent_name\` VARCHAR(150) NULL,
  \`parent_wa\` VARCHAR(30) NULL,
  \`authorized_pickups\` TEXT NULL,
  \`allergies\` VARCHAR(255) NULL,
  \`monthly_fee\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`paud_daily_logs\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`log_date\` DATE NOT NULL,
  \`child_id\` VARCHAR(64) NOT NULL,
  \`mood\` VARCHAR(80) NULL,
  \`temp_c\` DECIMAL(4,1) NULL,
  \`meal\` VARCHAR(120) NULL,
  \`nap\` VARCHAR(120) NULL,
  \`activity\` TEXT NULL,
  \`note\` TEXT NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  CONSTRAINT \`fk_st_paud_log_ch\` FOREIGN KEY (\`child_id\`) REFERENCES \`paud_children\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`paud_pickups\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`pickup_date\` DATE NOT NULL,
  \`child_id\` VARCHAR(64) NOT NULL,
  \`check_in\` VARCHAR(10) NULL,
  \`dropped_by\` VARCHAR(150) NULL,
  \`check_out\` VARCHAR(10) NULL,
  \`picked_by\` VARCHAR(150) NULL,
  \`late_minutes\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`late_fee\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`billed\` TINYINT(1) NOT NULL DEFAULT 0,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  CONSTRAINT \`fk_st_paud_pk_ch\` FOREIGN KEY (\`child_id\`) REFERENCES \`paud_children\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`paud_bills\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`child_id\` VARCHAR(64) NOT NULL,
  \`title\` VARCHAR(180) NOT NULL,
  \`kind\` VARCHAR(80) NOT NULL DEFAULT 'SPP Bulanan',
  \`amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`status\` ENUM('belum', 'lunas') NOT NULL DEFAULT 'belum',
  \`paid_at\` DATE NULL,
  \`method\` VARCHAR(40) NULL,
  \`receipt_no\` VARCHAR(80) NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  CONSTRAINT \`fk_st_paud_bill_ch\` FOREIGN KEY (\`child_id\`) REFERENCES \`paud_children\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,

    cucimobil: `-- MODUL: CUCI MOBIL & MOTOR (SINGLE-TENANT)
CREATE TABLE IF NOT EXISTS \`cucimobil_washers\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`role_label\` VARCHAR(100) NULL,
  \`commission_type\` ENUM('percent', 'flat') NOT NULL DEFAULT 'percent',
  \`commission_value\` INT UNSIGNED NOT NULL DEFAULT 25,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`cucimobil_services\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(180) NOT NULL,
  \`vehicle_size\` VARCHAR(60) NOT NULL DEFAULT 'Semua',
  \`price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`is_addon\` TINYINT(1) NOT NULL DEFAULT 0,
  \`description\` VARCHAR(255) NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`cucimobil_members\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`plate_no\` VARCHAR(30) NOT NULL,
  \`vehicle_name\` VARCHAR(120) NULL,
  \`vehicle_size\` VARCHAR(60) NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`wa\` VARCHAR(30) NULL,
  \`stamps\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`total_visits\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`total_spent\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`last_visit\` DATE NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_cw_plate\` (\`plate_no\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`cucimobil_orders\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`receipt_no\` VARCHAR(60) NOT NULL,
  \`order_date\` DATE NOT NULL,
  \`order_time\` VARCHAR(10) NULL,
  \`plate_no\` VARCHAR(30) NOT NULL,
  \`vehicle_size\` VARCHAR(60) NULL,
  \`vehicle_name\` VARCHAR(120) NULL,
  \`customer_name\` VARCHAR(150) NOT NULL,
  \`customer_wa\` VARCHAR(30) NULL,
  \`washer_id\` VARCHAR(64) NULL,
  \`washer_name\` VARCHAR(150) NULL,
  \`commission_amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`commission_paid\` TINYINT(1) NOT NULL DEFAULT 0,
  \`items_json\` JSON NULL,
  \`discount_loyalty\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`used_free_wash\` TINYINT(1) NOT NULL DEFAULT 0,
  \`total\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`paid\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`method\` VARCHAR(40) NULL,
  \`stage\` ENUM('Antre', 'Dicuci', 'Siap Ambil', 'Selesai') NOT NULL DEFAULT 'Antre',
  \`note\` VARCHAR(255) NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_cw_receipt\` (\`receipt_no\`),
  CONSTRAINT \`fk_st_cw_ord_wsh\` FOREIGN KEY (\`washer_id\`) REFERENCES \`cucimobil_washers\` (\`id\`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,

    barbershop: `-- MODUL: BARBERSHOP & SALON (SINGLE-TENANT)
CREATE TABLE IF NOT EXISTS \`barbershop_capsters\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`specialty\` VARCHAR(150) NULL,
  \`service_comm_pct\` DECIMAL(5,2) NOT NULL DEFAULT 35.00,
  \`product_comm_pct\` DECIMAL(5,2) NOT NULL DEFAULT 10.00,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`barbershop_services\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(180) NOT NULL,
  \`category\` VARCHAR(80) NOT NULL DEFAULT 'Haircut',
  \`duration_label\` VARCHAR(30) NULL,
  \`price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`barbershop_products\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(180) NOT NULL,
  \`cost\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`stock\` INT NOT NULL DEFAULT 0,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`barbershop_bookings\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`booking_date\` DATE NOT NULL,
  \`slot_time\` VARCHAR(10) NOT NULL,
  \`customer_name\` VARCHAR(150) NOT NULL,
  \`customer_wa\` VARCHAR(30) NULL,
  \`capster_id\` VARCHAR(64) NULL,
  \`capster_name\` VARCHAR(150) NULL,
  \`service_id\` VARCHAR(64) NULL,
  \`service_name\` VARCHAR(180) NULL,
  \`status\` ENUM('Menunggu', 'Dilayani', 'Selesai', 'Batal') NOT NULL DEFAULT 'Menunggu',
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  CONSTRAINT \`fk_st_bb_bk_cap\` FOREIGN KEY (\`capster_id\`) REFERENCES \`barbershop_capsters\` (\`id\`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`barbershop_customers\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`wa\` VARCHAR(30) NULL,
  \`favorite_capster\` VARCHAR(150) NULL,
  \`last_style\` VARCHAR(180) NULL,
  \`last_visit\` DATE NULL,
  \`visits\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`total_spent\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`barbershop_transactions\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`receipt_no\` VARCHAR(60) NOT NULL,
  \`tx_date\` DATE NOT NULL,
  \`tx_time\` VARCHAR(10) NULL,
  \`capster_id\` VARCHAR(64) NULL,
  \`capster_name\` VARCHAR(150) NULL,
  \`customer_name\` VARCHAR(150) NULL,
  \`customer_wa\` VARCHAR(30) NULL,
  \`style_note\` VARCHAR(180) NULL,
  \`items_json\` JSON NULL,
  \`service_total\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`product_total\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`commission_service\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`commission_product\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`commission_total\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`commission_paid\` TINYINT(1) NOT NULL DEFAULT 0,
  \`total\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`profit\` BIGINT NOT NULL DEFAULT 0,
  \`method\` VARCHAR(40) NOT NULL DEFAULT 'Tunai',
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_bb_receipt\` (\`receipt_no\`),
  CONSTRAINT \`fk_st_bb_tx_cap\` FOREIGN KEY (\`capster_id\`) REFERENCES \`barbershop_capsters\` (\`id\`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,

    servishp: `-- MODUL: SERVIS HP & LAPTOP (SINGLE-TENANT)
CREATE TABLE IF NOT EXISTS \`servishp_technicians\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`specialty\` VARCHAR(180) NULL,
  \`comm_pct\` DECIMAL(5,2) NOT NULL DEFAULT 25.00,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`servishp_parts\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`sku\` VARCHAR(60) NOT NULL,
  \`name\` VARCHAR(180) NOT NULL,
  \`cost\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`stock\` INT NOT NULL DEFAULT 0,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_sh_sku\` (\`sku\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`servishp_tickets\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`ticket_no\` VARCHAR(60) NOT NULL,
  \`ticket_date\` DATE NOT NULL,
  \`customer_name\` VARCHAR(150) NOT NULL,
  \`customer_wa\` VARCHAR(30) NULL,
  \`category\` VARCHAR(60) NOT NULL DEFAULT 'Smartphone',
  \`device_model\` VARCHAR(150) NOT NULL,
  \`serial_no\` VARCHAR(100) NULL,
  \`accessories\` VARCHAR(255) NULL,
  \`issue\` TEXT NULL,
  \`tech_id\` VARCHAR(64) NULL,
  \`tech_name\` VARCHAR(150) NULL,
  \`tech_comm_pct\` DECIMAL(5,2) NOT NULL DEFAULT 25.00,
  \`estimated_cost\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`final_cost\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`part_id\` VARCHAR(64) NULL,
  \`part_name\` VARCHAR(180) NULL,
  \`part_cost\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`tech_commission\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`commission_paid\` TINYINT(1) NOT NULL DEFAULT 0,
  \`dp_amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`paid\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`method\` VARCHAR(40) NULL,
  \`stage\` ENUM('Masuk / Cek', 'Konfirmasi Biaya', 'Pengerjaan', 'Siap Ambil', 'Selesai', 'Batal') NOT NULL DEFAULT 'Masuk / Cek',
  \`warranty_days\` INT UNSIGNED NOT NULL DEFAULT 30,
  \`warranty_until\` DATE NULL,
  \`completed_at\` DATE NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_sh_ticket\` (\`ticket_no\`),
  CONSTRAINT \`fk_st_sh_tkt_tech\` FOREIGN KEY (\`tech_id\`) REFERENCES \`servishp_technicians\` (\`id\`) ON DELETE SET NULL,
  CONSTRAINT \`fk_st_sh_tkt_part\` FOREIGN KEY (\`part_id\`) REFERENCES \`servishp_parts\` (\`id\`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,

    rental: `-- MODUL: RENTAL MOBIL, KAMERA & ALAT (SINGLE-TENANT)
CREATE TABLE IF NOT EXISTS \`rental_units\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`code\` VARCHAR(60) NOT NULL,
  \`name\` VARCHAR(180) NOT NULL,
  \`category\` VARCHAR(80) NOT NULL DEFAULT 'Mobil',
  \`daily_rate\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`late_fee_per_hour\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`default_deposit\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`status\` ENUM('Tersedia', 'Disewa', 'Servis') NOT NULL DEFAULT 'Tersedia',
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_rnt_code\` (\`code\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`rental_orders\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`code\` VARCHAR(60) NOT NULL,
  \`order_date\` DATE NOT NULL,
  \`unit_id\` VARCHAR(64) NULL,
  \`unit_name\` VARCHAR(180) NOT NULL,
  \`unit_code\` VARCHAR(60) NULL,
  \`category\` VARCHAR(80) NULL,
  \`daily_rate\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`late_fee_per_hour\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`start_date\` DATE NOT NULL,
  \`end_date\` DATE NOT NULL,
  \`end_time\` VARCHAR(10) NULL,
  \`days\` INT UNSIGNED NOT NULL DEFAULT 1,
  \`customer_name\` VARCHAR(150) NOT NULL,
  \`customer_wa\` VARCHAR(30) NULL,
  \`collateral\` VARCHAR(180) NULL,
  \`deposit\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`total\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`paid\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`late_hours\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`late_fee\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`damage_fee\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`method\` VARCHAR(40) NULL,
  \`status\` ENUM('Booking', 'Disewa', 'Selesai', 'Batal') NOT NULL DEFAULT 'Disewa',
  \`condition_note\` TEXT NULL,
  \`returned_at\` DATE NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_rnt_ord_code\` (\`code\`),
  CONSTRAINT \`fk_st_rnt_ord_unit\` FOREIGN KEY (\`unit_id\`) REFERENCES \`rental_units\` (\`id\`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,

    tokoonline: `-- MODUL: TOKO ONLINE & KATALOG UMKM (SINGLE-TENANT)
CREATE TABLE IF NOT EXISTS \`tokoonline_settings\` (
  \`id\` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  \`tagline\` VARCHAR(255) NULL,
  \`open_hours\` VARCHAR(80) NULL,
  \`free_shipping_min\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`local_courier_fee\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`expedition_fee\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`allow_cod\` TINYINT(1) NOT NULL DEFAULT 1,
  \`media_config_json\` JSON NULL,
  \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`tokoonline_products\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`sku\` VARCHAR(60) NOT NULL,
  \`name\` VARCHAR(180) NOT NULL,
  \`category\` VARCHAR(100) NOT NULL DEFAULT 'Umum',
  \`cost\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`compare_price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`stock\` INT NOT NULL DEFAULT 0,
  \`weight_gram\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`variants_json\` JSON NULL,
  \`description\` TEXT NULL,
  \`image_url\` MEDIUMTEXT NULL,
  \`active\` TINYINT(1) NOT NULL DEFAULT 1,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_to_sku\` (\`sku\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`tokoonline_orders\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`order_no\` VARCHAR(60) NOT NULL,
  \`order_date\` DATE NOT NULL,
  \`customer_name\` VARCHAR(150) NOT NULL,
  \`customer_wa\` VARCHAR(30) NULL,
  \`shipping_address\` TEXT NULL,
  \`shipping_method\` VARCHAR(80) NULL,
  \`shipping_cost\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`courier_name\` VARCHAR(80) NULL,
  \`tracking_no\` VARCHAR(80) NULL,
  \`payment_method\` VARCHAR(60) NULL,
  \`subtotal\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`total\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`cost_total\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`profit\` BIGINT NOT NULL DEFAULT 0,
  \`paid\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`status\` ENUM('Menunggu Bayar', 'Diproses', 'Dikirim', 'Selesai', 'Batal') NOT NULL DEFAULT 'Menunggu Bayar',
  \`cashflow_logged\` TINYINT(1) NOT NULL DEFAULT 0,
  \`note\` TEXT NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_to_ord\` (\`order_no\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`tokoonline_order_items\` (
  \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`order_id\` VARCHAR(64) NOT NULL,
  \`product_id\` VARCHAR(64) NULL,
  \`product_name\` VARCHAR(180) NOT NULL,
  \`variant\` VARCHAR(120) NULL,
  \`qty\` INT UNSIGNED NOT NULL DEFAULT 1,
  \`price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`cost\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`subtotal\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (\`id\`),
  CONSTRAINT \`fk_st_to_items_ord\` FOREIGN KEY (\`order_id\`) REFERENCES \`tokoonline_orders\` (\`id\`) ON DELETE CASCADE,
  CONSTRAINT \`fk_st_to_items_prd\` FOREIGN KEY (\`product_id\`) REFERENCES \`tokoonline_products\` (\`id\`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,

    undangan: `-- MODUL: UNDANGAN DIGITAL PERNIKAHAN & ACARA RESMI INSTANSI (SINGLE-TENANT)
CREATE TABLE IF NOT EXISTS \`undangan_events\` (
  \`id\` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  \`mode\` ENUM('wedding', 'instansi') NOT NULL DEFAULT 'wedding',
  \`theme\` VARCHAR(60) NOT NULL DEFAULT 'royal-ivory',
  \`title\` VARCHAR(180) NOT NULL,
  \`subtitle\` TEXT NULL,
  \`event_date\` DATE NULL,
  \`start_time\` VARCHAR(10) NULL,
  \`end_time\` VARCHAR(10) NULL,
  \`timezone\` VARCHAR(10) NOT NULL DEFAULT 'WIB',
  \`venue_name\` VARCHAR(180) NULL,
  \`venue_address\` TEXT NULL,
  \`maps_url\` TEXT NULL,
  \`dresscode\` VARCHAR(180) NULL,
  \`cover_image\` MEDIUMTEXT NULL,
  \`event_config_json\` JSON NULL,
  \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`undangan_gallery\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`caption\` VARCHAR(180) NULL,
  \`image_url\` MEDIUMTEXT NOT NULL,
  \`sort_order\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`undangan_guests\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(180) NOT NULL,
  \`org\` VARCHAR(180) NULL,
  \`wa\` VARCHAR(30) NULL,
  \`category\` VARCHAR(60) NOT NULL DEFAULT 'Umum',
  \`table_no\` VARCHAR(40) NULL,
  \`ticket_code\` VARCHAR(40) NOT NULL,
  \`rsvp_status\` ENUM('Hadir', 'Ragu', 'Tidak Hadir') NOT NULL DEFAULT 'Hadir',
  \`pax\` SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  \`checked_in\` TINYINT(1) NOT NULL DEFAULT 0,
  \`checkin_time\` VARCHAR(10) NULL,
  \`souvenir_taken\` TINYINT(1) NOT NULL DEFAULT 0,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_und_ticket\` (\`ticket_code\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`undangan_wishes\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`guest_name\` VARCHAR(150) NOT NULL,
  \`status\` ENUM('Hadir', 'Ragu', 'Tidak Hadir') NOT NULL DEFAULT 'Hadir',
  \`message\` TEXT NOT NULL,
  \`wish_date\` DATE NOT NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,

    hris: `-- MODUL: HRIS, ABSENSI GPS & PAYROLL UMKM (SINGLE-TENANT)
CREATE TABLE IF NOT EXISTS \`hris_config\` (
  \`id\` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  \`office_name\` VARCHAR(180) NOT NULL DEFAULT 'Kantor Pusat',
  \`office_lat\` DECIMAL(10,7) NOT NULL DEFAULT -6.2088000,
  \`office_lng\` DECIMAL(10,7) NOT NULL DEFAULT 106.8456000,
  \`geofence_radius_m\` INT UNSIGNED NOT NULL DEFAULT 150,
  \`work_days_per_month\` TINYINT UNSIGNED NOT NULL DEFAULT 22,
  \`late_tolerance_min\` SMALLINT UNSIGNED NOT NULL DEFAULT 10,
  \`late_penalty_per_min\` INT UNSIGNED NOT NULL DEFAULT 1000,
  \`overtime_mode\` ENUM('pp35', 'flat') NOT NULL DEFAULT 'pp35',
  \`overtime_flat_rate\` INT UNSIGNED NOT NULL DEFAULT 35000,
  \`bpjs_kes_enabled\` TINYINT(1) NOT NULL DEFAULT 1,
  \`bpjs_tk_enabled\` TINYINT(1) NOT NULL DEFAULT 1,
  \`pph21_enabled\` TINYINT(1) NOT NULL DEFAULT 1,
  \`default_annual_leave\` TINYINT UNSIGNED NOT NULL DEFAULT 12,
  \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`hris_shifts\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(120) NOT NULL,
  \`start_time\` VARCHAR(10) NOT NULL DEFAULT '08:00',
  \`end_time\` VARCHAR(10) NOT NULL DEFAULT '17:00',
  \`break_min\` SMALLINT UNSIGNED NOT NULL DEFAULT 60,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`hris_employees\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`nik\` VARCHAR(40) NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`position\` VARCHAR(120) NOT NULL,
  \`division\` VARCHAR(100) NOT NULL DEFAULT 'Umum',
  \`contract_type\` ENUM('PKWTT', 'PKWT', 'Magang', 'Freelance') NOT NULL DEFAULT 'PKWTT',
  \`join_date\` DATE NULL,
  \`contract_end\` DATE NULL,
  \`shift_id\` VARCHAR(64) NULL,
  \`base_salary\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`fixed_allowance\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`meal_transport_daily\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`ptkp\` VARCHAR(10) NOT NULL DEFAULT 'TK/0',
  \`annual_leave_balance\` SMALLINT UNSIGNED NOT NULL DEFAULT 12,
  \`phone\` VARCHAR(30) NULL,
  \`bank_account\` VARCHAR(150) NULL,
  \`bpjs_kes_active\` TINYINT(1) NOT NULL DEFAULT 1,
  \`bpjs_tk_active\` TINYINT(1) NOT NULL DEFAULT 1,
  \`status\` ENUM('Aktif', 'Nonaktif') NOT NULL DEFAULT 'Aktif',
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_hris_nik\` (\`nik\`),
  KEY \`idx_st_hris_emp_div\` (\`division\`, \`status\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`hris_attendance\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`employee_id\` VARCHAR(64) NOT NULL,
  \`employee_name\` VARCHAR(150) NOT NULL,
  \`att_date\` DATE NOT NULL,
  \`clock_in\` VARCHAR(10) NULL,
  \`clock_out\` VARCHAR(10) NULL,
  \`work_mode\` ENUM('WFO', 'WFH', 'Dinas Luar') NOT NULL DEFAULT 'WFO',
  \`lat\` DECIMAL(10,7) NULL,
  \`lng\` DECIMAL(10,7) NULL,
  \`distance_m\` INT UNSIGNED NULL,
  \`geofence_ok\` TINYINT(1) NOT NULL DEFAULT 1,
  \`late_minutes\` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  \`selfie_url\` MEDIUMTEXT NULL,
  \`note\` VARCHAR(255) NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  KEY \`idx_st_hris_att_date\` (\`att_date\`, \`employee_id\`),
  CONSTRAINT \`fk_st_hris_att_emp\` FOREIGN KEY (\`employee_id\`) REFERENCES \`hris_employees\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`hris_leaves\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`employee_id\` VARCHAR(64) NOT NULL,
  \`employee_name\` VARCHAR(150) NOT NULL,
  \`kind\` ENUM('Cuti Tahunan', 'Sakit', 'Izin Khusus', 'Izin Unpaid', 'Lembur') NOT NULL DEFAULT 'Cuti Tahunan',
  \`start_date\` DATE NOT NULL,
  \`end_date\` DATE NOT NULL,
  \`days\` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  \`overtime_hours\` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  \`overtime_multiplier\` DECIMAL(4,2) NOT NULL DEFAULT 1.50,
  \`reason\` TEXT NULL,
  \`status\` ENUM('Menunggu', 'Disetujui', 'Ditolak') NOT NULL DEFAULT 'Menunggu',
  \`reviewed_at\` DATE NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  KEY \`idx_st_hris_lv_status\` (\`status\`, \`start_date\`),
  CONSTRAINT \`fk_st_hris_lv_emp\` FOREIGN KEY (\`employee_id\`) REFERENCES \`hris_employees\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`hris_payrolls\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`period\` CHAR(7) NOT NULL,
  \`employee_id\` VARCHAR(64) NOT NULL,
  \`employee_name\` VARCHAR(150) NOT NULL,
  \`employee_nik\` VARCHAR(40) NOT NULL,
  \`position\` VARCHAR(120) NULL,
  \`division\` VARCHAR(100) NULL,
  \`base_salary\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`fixed_allowance\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`daily_allowance_total\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`overtime_hours\` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  \`overtime_pay\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`bonus\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`gross_income\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`bpjs_kes_emp\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`bpjs_tk_emp\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`pph21\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`late_deduction\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`unpaid_leave_deduction\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`kasbon\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`other_deduction\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`total_deductions\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`take_home_pay\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`status\` ENUM('Draft', 'Dibayar') NOT NULL DEFAULT 'Draft',
  \`paid_at\` DATE NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_hris_pay_period_emp\` (\`period\`, \`employee_id\`),
  CONSTRAINT \`fk_st_hris_pay_emp\` FOREIGN KEY (\`employee_id\`) REFERENCES \`hris_employees\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,

    eoffice: `-- Modul: E-Office, Persuratan Dinas, Disposisi, TTE QR & Arsip Digital (Single-Tenant)
CREATE TABLE IF NOT EXISTS \`eoffice_config\` (
  \`id\` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  \`org_code\` VARCHAR(30) NOT NULL DEFAULT 'SKN',
  \`city\` VARCHAR(100) NOT NULL DEFAULT 'Jakarta',
  \`signer_name\` VARCHAR(150) NOT NULL DEFAULT 'Direktur Utama',
  \`signer_title\` VARCHAR(150) NOT NULL DEFAULT 'Direktur Utama',
  \`signer_nip\` VARCHAR(60) NULL,
  \`letterhead_sub\` VARCHAR(255) NULL,
  \`units_json\` JSON NULL,
  \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`eoffice_classifications\` (
  \`code\` VARCHAR(20) NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`retention_years\` TINYINT UNSIGNED NOT NULL DEFAULT 5,
  PRIMARY KEY (\`code\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`eoffice_incoming\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`agenda_no\` VARCHAR(60) NOT NULL,
  \`letter_no\` VARCHAR(120) NOT NULL,
  \`letter_date\` DATE NOT NULL,
  \`received_date\` DATE NOT NULL,
  \`sender\` VARCHAR(180) NOT NULL,
  \`subject\` VARCHAR(255) NOT NULL,
  \`classification\` VARCHAR(20) NOT NULL DEFAULT '000',
  \`priority\` ENUM('Biasa', 'Penting', 'Segera', 'Sangat Segera', 'Rahasia') NOT NULL DEFAULT 'Biasa',
  \`summary\` TEXT NULL,
  \`attachment_url\` TEXT NULL,
  \`attachment_image\` MEDIUMTEXT NULL,
  \`status\` ENUM('Baru', 'Didisposisikan', 'Diproses', 'Selesai') NOT NULL DEFAULT 'Baru',
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_eo_in_agenda\` (\`agenda_no\`),
  KEY \`idx_st_eo_in_status\` (\`status\`, \`received_date\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`eoffice_outgoing\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`letter_no\` VARCHAR(120) NOT NULL,
  \`letter_date\` DATE NOT NULL,
  \`recipient\` VARCHAR(180) NOT NULL,
  \`recipient_org\` VARCHAR(180) NULL,
  \`subject\` VARCHAR(255) NOT NULL,
  \`classification\` VARCHAR(20) NOT NULL DEFAULT '000',
  \`priority\` ENUM('Biasa', 'Penting', 'Segera', 'Rahasia') NOT NULL DEFAULT 'Biasa',
  \`attachment_note\` VARCHAR(120) NULL,
  \`cc_list\` VARCHAR(255) NULL,
  \`body\` MEDIUMTEXT NOT NULL,
  \`signer_name\` VARCHAR(150) NOT NULL,
  \`signer_title\` VARCHAR(150) NOT NULL,
  \`status\` ENUM('Draft', 'Menunggu TTE', 'Disetujui & Terbit', 'Ditolak') NOT NULL DEFAULT 'Draft',
  \`verify_code\` VARCHAR(40) NULL,
  \`signed_at\` DATE NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_eo_out_no\` (\`letter_no\`),
  KEY \`idx_st_eo_out_status\` (\`status\`, \`letter_date\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`eoffice_dispositions\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`incoming_id\` VARCHAR(64) NOT NULL,
  \`agenda_no\` VARCHAR(60) NOT NULL,
  \`letter_subject\` VARCHAR(255) NOT NULL,
  \`from_role\` VARCHAR(120) NOT NULL,
  \`to_unit\` VARCHAR(120) NOT NULL,
  \`to_person\` VARCHAR(150) NULL,
  \`to_wa\` VARCHAR(30) NULL,
  \`instruction\` VARCHAR(120) NOT NULL,
  \`urgency\` ENUM('Biasa', 'Segera', 'Sangat Segera') NOT NULL DEFAULT 'Biasa',
  \`deadline\` DATE NOT NULL,
  \`note\` TEXT NULL,
  \`status\` ENUM('Menunggu', 'Diproses', 'Selesai') NOT NULL DEFAULT 'Menunggu',
  \`followup_note\` TEXT NULL,
  \`completed_at\` DATE NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  KEY \`idx_st_eo_disp_status\` (\`status\`, \`deadline\`),
  CONSTRAINT \`fk_st_eo_disp_in\` FOREIGN KEY (\`incoming_id\`) REFERENCES \`eoffice_incoming\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`eoffice_archives\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`doc_no\` VARCHAR(120) NOT NULL,
  \`title\` VARCHAR(255) NOT NULL,
  \`classification\` VARCHAR(20) NOT NULL DEFAULT '000',
  \`doc_date\` DATE NOT NULL,
  \`retention_until\` DATE NOT NULL,
  \`physical_location\` VARCHAR(180) NULL,
  \`access_level\` ENUM('Umum', 'Terbatas', 'Rahasia') NOT NULL DEFAULT 'Umum',
  \`file_url\` TEXT NULL,
  \`notes\` TEXT NULL,
  \`status\` ENUM('Aktif', 'Inaktif', 'Musnah') NOT NULL DEFAULT 'Aktif',
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  KEY \`idx_st_eo_arc_class\` (\`classification\`, \`retention_until\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`eoffice_minutes\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`title\` VARCHAR(255) NOT NULL,
  \`meeting_date\` DATE NOT NULL,
  \`meeting_time\` VARCHAR(60) NULL,
  \`location\` VARCHAR(180) NULL,
  \`chair\` VARCHAR(150) NULL,
  \`attendees\` TEXT NULL,
  \`decisions\` MEDIUMTEXT NULL,
  \`action_items_json\` JSON NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  KEY \`idx_st_eo_mom_date\` (\`meeting_date\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`eoffice_memos\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`memo_no\` VARCHAR(60) NOT NULL,
  \`memo_date\` DATE NOT NULL,
  \`author\` VARCHAR(150) NOT NULL,
  \`target_unit\` VARCHAR(150) NOT NULL,
  \`priority\` ENUM('Biasa', 'Penting', 'Segera') NOT NULL DEFAULT 'Biasa',
  \`title\` VARCHAR(255) NOT NULL,
  \`content\` MEDIUMTEXT NOT NULL,
  \`read_count\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_eo_memo_no\` (\`memo_no\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
    caferesto: `CREATE TABLE IF NOT EXISTS \`cafe_config\` (
  \`id\` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  \`pb1_pct\` DECIMAL(5,2) NOT NULL DEFAULT 10.00,
  \`service_pct\` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  \`wifi_name\` VARCHAR(120) NULL,
  \`wifi_pass\` VARCHAR(120) NULL,
  \`auto_print_kitchen\` TINYINT(1) NOT NULL DEFAULT 1,
  \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`cafe_tables\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`code\` VARCHAR(30) NOT NULL,
  \`name\` VARCHAR(80) NOT NULL,
  \`zone\` VARCHAR(60) NOT NULL DEFAULT 'Indoor',
  \`capacity\` SMALLINT UNSIGNED NOT NULL DEFAULT 4,
  \`status\` ENUM('Kosong', 'Terisi', 'Reservasi') NOT NULL DEFAULT 'Kosong',
  \`active_order_id\` VARCHAR(64) NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_cafe_table_code\` (\`code\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`cafe_ingredients\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`unit\` VARCHAR(30) NOT NULL DEFAULT 'gr',
  \`stock\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  \`min_stock\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  \`cost_per_unit\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`cafe_menus\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(160) NOT NULL,
  \`category\` VARCHAR(80) NOT NULL DEFAULT 'Makanan Utama',
  \`station\` ENUM('Bar Kopi', 'Dapur') NOT NULL DEFAULT 'Dapur',
  \`price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`cost\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`available\` TINYINT(1) NOT NULL DEFAULT 1,
  \`variants_json\` JSON NULL,
  \`recipe_json\` JSON NULL,
  PRIMARY KEY (\`id\`),
  KEY \`idx_st_cafe_menu_cat\` (\`category\`, \`available\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`cafe_orders\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`order_no\` VARCHAR(40) NOT NULL,
  \`order_date\` DATE NOT NULL,
  \`order_time\` VARCHAR(10) NULL,
  \`order_type\` ENUM('Dine-In', 'Takeaway', 'Delivery') NOT NULL DEFAULT 'Dine-In',
  \`table_id\` VARCHAR(64) NULL,
  \`table_name\` VARCHAR(80) NULL,
  \`customer_name\` VARCHAR(150) NULL,
  \`customer_wa\` VARCHAR(30) NULL,
  \`source\` ENUM('POS', 'QR Self-Order') NOT NULL DEFAULT 'POS',
  \`items_json\` JSON NOT NULL,
  \`subtotal\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`discount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`service_charge\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`pb1_tax\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`total\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`profit\` BIGINT NOT NULL DEFAULT 0,
  \`payment_method\` VARCHAR(40) NOT NULL DEFAULT 'Tunai',
  \`payment_status\` ENUM('Belum Bayar', 'Lunas', 'Batal') NOT NULL DEFAULT 'Belum Bayar',
  \`kitchen_status\` ENUM('Menunggu', 'Dimasak', 'Siap Saji', 'Disajikan') NOT NULL DEFAULT 'Menunggu',
  \`split_count\` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_cafe_order_no\` (\`order_no\`),
  KEY \`idx_st_cafe_order_date\` (\`order_date\`, \`payment_status\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
    kost: `CREATE TABLE IF NOT EXISTS \`kost_config\` (
  \`id\` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  \`kwh_rate\` INT UNSIGNED NOT NULL DEFAULT 1700,
  \`water_flat\` INT UNSIGNED NOT NULL DEFAULT 50000,
  \`trash_wifi_fee\` INT UNSIGNED NOT NULL DEFAULT 50000,
  \`late_fee_per_day\` INT UNSIGNED NOT NULL DEFAULT 25000,
  \`grace_days\` TINYINT UNSIGNED NOT NULL DEFAULT 3,
  \`house_rules\` TEXT NULL,
  \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`kost_rooms\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`code\` VARCHAR(30) NOT NULL,
  \`floor\` VARCHAR(60) NOT NULL DEFAULT 'Lantai 1',
  \`type\` VARCHAR(120) NOT NULL DEFAULT 'Deluxe AC + KM Dalam',
  \`monthly_rate\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`facilities\` TEXT NULL,
  \`status\` ENUM('Kosong', 'Terisi', 'Booking', 'Perbaikan') NOT NULL DEFAULT 'Kosong',
  \`resident_id\` VARCHAR(64) NULL,
  \`resident_name\` VARCHAR(150) NULL,
  \`last_kwh\` INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_kost_room_code\` (\`code\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`kost_residents\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`phone\` VARCHAR(30) NULL,
  \`ktp_no\` VARCHAR(40) NULL,
  \`emergency_contact\` VARCHAR(180) NULL,
  \`room_id\` VARCHAR(64) NULL,
  \`room_code\` VARCHAR(30) NULL,
  \`monthly_rate\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`check_in\` DATE NOT NULL,
  \`check_out\` DATE NULL,
  \`billing_day\` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  \`deposit_amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`deposit_status\` VARCHAR(120) NOT NULL DEFAULT 'Ditahan',
  \`status\` ENUM('Aktif', 'Keluar') NOT NULL DEFAULT 'Aktif',
  PRIMARY KEY (\`id\`),
  KEY \`idx_st_kost_res_status\` (\`status\`, \`room_code\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`kost_invoices\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`invoice_no\` VARCHAR(50) NOT NULL,
  \`room_id\` VARCHAR(64) NULL,
  \`room_code\` VARCHAR(30) NOT NULL,
  \`resident_id\` VARCHAR(64) NULL,
  \`resident_name\` VARCHAR(150) NOT NULL,
  \`resident_wa\` VARCHAR(30) NULL,
  \`period\` CHAR(7) NOT NULL,
  \`due_date\` DATE NOT NULL,
  \`rent_amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`kwh_prev\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`kwh_curr\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`kwh_used\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`electric_cost\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`water_cost\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`other_fee\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`late_fee\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`discount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`total\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`status\` ENUM('Belum Bayar', 'Lunas') NOT NULL DEFAULT 'Belum Bayar',
  \`paid_date\` DATE NULL,
  \`payment_method\` VARCHAR(40) NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_kost_inv_no\` (\`invoice_no\`),
  KEY \`idx_st_kost_inv_period\` (\`period\`, \`status\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`kost_complaints\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`room_code\` VARCHAR(30) NOT NULL,
  \`reporter_name\` VARCHAR(150) NULL,
  \`category\` VARCHAR(80) NOT NULL,
  \`priority\` ENUM('Normal', 'Mendesak') NOT NULL DEFAULT 'Normal',
  \`description\` TEXT NOT NULL,
  \`report_date\` DATE NOT NULL,
  \`status\` ENUM('Baru', 'Diproses', 'Selesai') NOT NULL DEFAULT 'Baru',
  \`repair_cost\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (\`id\`),
  KEY \`idx_st_kost_cmp_status\` (\`status\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
    rtrwnet: `CREATE TABLE IF NOT EXISTS \`wifi_config\` (
  \`id\` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  \`due_day\` TINYINT UNSIGNED NOT NULL DEFAULT 10,
  \`grace_days\` TINYINT UNSIGNED NOT NULL DEFAULT 3,
  \`psb_fee\` BIGINT UNSIGNED NOT NULL DEFAULT 150000,
  \`isolir_profile\` VARCHAR(80) NOT NULL DEFAULT 'isolir-tagihan',
  \`mikrotik_host\` VARCHAR(80) NULL,
  \`cs_hours\` VARCHAR(80) NULL,
  \`wa_footer\` TEXT NULL,
  \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`wifi_packages\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(120) NOT NULL,
  \`speed_label\` VARCHAR(60) NOT NULL,
  \`monthly_price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`mikrotik_profile\` VARCHAR(80) NULL,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`wifi_odps\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`code\` VARCHAR(40) NOT NULL,
  \`area\` VARCHAR(150) NOT NULL,
  \`location_note\` VARCHAR(255) NULL,
  \`total_ports\` SMALLINT UNSIGNED NOT NULL DEFAULT 8,
  \`status\` ENUM('Normal', 'Penuh', 'Gangguan') NOT NULL DEFAULT 'Normal',
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_wifi_odp_code\` (\`code\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`wifi_customers\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`customer_code\` VARCHAR(40) NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`phone\` VARCHAR(30) NULL,
  \`pppoe_user\` VARCHAR(100) NULL,
  \`address\` TEXT NULL,
  \`package_id\` VARCHAR(64) NULL,
  \`package_name\` VARCHAR(120) NULL,
  \`mikrotik_profile\` VARCHAR(80) NULL,
  \`monthly_price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`odp_code\` VARCHAR(40) NULL,
  \`ont_sn\` VARCHAR(80) NULL,
  \`join_date\` DATE NOT NULL,
  \`due_day\` TINYINT UNSIGNED NOT NULL DEFAULT 10,
  \`status\` ENUM('Aktif', 'Isolir', 'Putus') NOT NULL DEFAULT 'Aktif',
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_wifi_cust_code\` (\`customer_code\`),
  KEY \`idx_st_wifi_cust_status\` (\`status\`, \`odp_code\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`wifi_invoices\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`invoice_no\` VARCHAR(50) NOT NULL,
  \`customer_id\` VARCHAR(64) NULL,
  \`customer_code\` VARCHAR(40) NOT NULL,
  \`customer_name\` VARCHAR(150) NOT NULL,
  \`customer_wa\` VARCHAR(30) NULL,
  \`pppoe_user\` VARCHAR(100) NULL,
  \`package_name\` VARCHAR(120) NULL,
  \`period\` CHAR(7) NOT NULL,
  \`due_date\` DATE NOT NULL,
  \`amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`other_fee\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`discount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`total\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`status\` ENUM('Belum Bayar', 'Lunas') NOT NULL DEFAULT 'Belum Bayar',
  \`paid_date\` DATE NULL,
  \`payment_method\` VARCHAR(40) NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_wifi_inv_no\` (\`invoice_no\`),
  KEY \`idx_st_wifi_inv_period\` (\`period\`, \`status\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`wifi_vouchers\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`code\` VARCHAR(40) NOT NULL,
  \`profile_name\` VARCHAR(80) NOT NULL,
  \`duration_label\` VARCHAR(40) NOT NULL,
  \`price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`status\` ENUM('Tersedia', 'Terjual') NOT NULL DEFAULT 'Tersedia',
  \`sold_date\` DATE NULL,
  \`created_date\` DATE NOT NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_wifi_vch_code\` (\`code\`),
  KEY \`idx_st_wifi_vch_status\` (\`status\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`wifi_tickets\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`customer_code\` VARCHAR(40) NULL,
  \`customer_name\` VARCHAR(150) NOT NULL,
  \`category\` VARCHAR(80) NOT NULL,
  \`priority\` ENUM('Normal', 'Mendesak') NOT NULL DEFAULT 'Normal',
  \`description\` TEXT NOT NULL,
  \`report_date\` DATE NOT NULL,
  \`technician\` VARCHAR(100) NULL,
  \`status\` ENUM('Baru', 'Diproses', 'Selesai') NOT NULL DEFAULT 'Baru',
  \`material_cost\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (\`id\`),
  KEY \`idx_st_wifi_tk_status\` (\`status\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
    olahraga: `CREATE TABLE IF NOT EXISTS \`sport_config\` (
  \`id\` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  \`open_hour\` TINYINT UNSIGNED NOT NULL DEFAULT 7,
  \`close_hour\` TINYINT UNSIGNED NOT NULL DEFAULT 23,
  \`prime_start_hour\` TINYINT UNSIGNED NOT NULL DEFAULT 17,
  \`dp_min_pct\` TINYINT UNSIGNED NOT NULL DEFAULT 50,
  \`cancel_cutoff_hours\` TINYINT UNSIGNED NOT NULL DEFAULT 6,
  \`wa_footer\` TEXT NULL,
  \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`sport_courts\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`code\` VARCHAR(30) NOT NULL,
  \`name\` VARCHAR(140) NOT NULL,
  \`sport_type\` ENUM('Padel', 'Badminton', 'Futsal', 'Mini Soccer', 'Tenis') NOT NULL DEFAULT 'Padel',
  \`surface\` VARCHAR(150) NULL,
  \`rate_regular\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`rate_prime\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`status\` ENUM('Aktif', 'Perawatan') NOT NULL DEFAULT 'Aktif',
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_sport_court_code\` (\`code\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`sport_addons\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(140) NOT NULL,
  \`category\` ENUM('Sewa Alat', 'Minuman & Kantin', 'Perlengkapan') NOT NULL DEFAULT 'Sewa Alat',
  \`price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`stock\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`unit\` VARCHAR(30) NOT NULL DEFAULT 'pcs',
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`sport_members\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`member_code\` VARCHAR(40) NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`phone\` VARCHAR(30) NULL,
  \`club_name\` VARCHAR(150) NULL,
  \`sport_type\` VARCHAR(40) NOT NULL DEFAULT 'Badminton',
  \`routine_schedule\` VARCHAR(180) NULL,
  \`quota_hours\` INT UNSIGNED NOT NULL DEFAULT 10,
  \`used_hours\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`expires_at\` DATE NULL,
  \`status\` ENUM('Aktif', 'Habis') NOT NULL DEFAULT 'Aktif',
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_sport_mbr_code\` (\`member_code\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`sport_bookings\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`booking_no\` VARCHAR(50) NOT NULL,
  \`booking_date\` DATE NOT NULL,
  \`start_hour\` TINYINT UNSIGNED NOT NULL,
  \`duration_hours\` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  \`end_hour\` TINYINT UNSIGNED NOT NULL,
  \`court_id\` VARCHAR(64) NOT NULL,
  \`court_code\` VARCHAR(30) NOT NULL,
  \`court_name\` VARCHAR(140) NOT NULL,
  \`sport_type\` VARCHAR(40) NOT NULL,
  \`customer_name\` VARCHAR(150) NOT NULL,
  \`customer_wa\` VARCHAR(30) NULL,
  \`member_id\` VARCHAR(64) NULL,
  \`court_fee\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`addon_total\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`addons_json\` JSON NULL,
  \`discount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`total\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`dp_amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`paid_amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`payment_method\` VARCHAR(40) NULL,
  \`status\` ENUM('Menunggu DP', 'DP Masuk', 'Lunas', 'Selesai', 'Batal') NOT NULL DEFAULT 'Menunggu DP',
  \`notes\` VARCHAR(255) NULL,
  \`created_at\` DATE NOT NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_sport_bk_no\` (\`booking_no\`),
  KEY \`idx_st_sport_bk_slot\` (\`booking_date\`, \`court_id\`, \`status\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`sport_addon_sales\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`sale_no\` VARCHAR(50) NOT NULL,
  \`sale_date\` DATE NOT NULL,
  \`customer_name\` VARCHAR(150) NULL,
  \`items_json\` JSON NULL,
  \`total\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`payment_method\` VARCHAR(40) NULL,
  \`booking_no\` VARCHAR(50) NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_sport_sale_no\` (\`sale_no\`),
  KEY \`idx_st_sport_sale_date\` (\`sale_date\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
    koperasi: `CREATE TABLE IF NOT EXISTS \`ksp_config\` (
  \`id\` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  \`simpanan_pokok\` BIGINT UNSIGNED NOT NULL DEFAULT 100000,
  \`simpanan_wajib\` BIGINT UNSIGNED NOT NULL DEFAULT 50000,
  \`interest_rate_pct\` DECIMAL(5,2) NOT NULL DEFAULT 1.50,
  \`interest_type\` ENUM('Flat','Menurun') NOT NULL DEFAULT 'Flat',
  \`admin_fee_pct\` DECIMAL(5,2) NOT NULL DEFAULT 1.00,
  \`late_fee_pct_day\` DECIMAL(5,2) NOT NULL DEFAULT 0.20,
  \`shu_modal_pct\` TINYINT UNSIGNED NOT NULL DEFAULT 40,
  \`shu_usaha_pct\` TINYINT UNSIGNED NOT NULL DEFAULT 40,
  \`wa_footer\` TEXT NULL,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`ksp_members\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`member_no\` VARCHAR(40) NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`nik\` VARCHAR(32) NULL,
  \`phone\` VARCHAR(30) NULL,
  \`address\` TEXT NULL,
  \`occupation\` VARCHAR(120) NULL,
  \`join_date\` DATE NOT NULL,
  \`simpanan_pokok\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`simpanan_wajib\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`simpanan_sukarela\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`status\` ENUM('Aktif','Keluar') NOT NULL DEFAULT 'Aktif',
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_ksp_member_no\` (\`member_no\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`ksp_savings_tx\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`tx_no\` VARCHAR(50) NOT NULL,
  \`tx_date\` DATE NOT NULL,
  \`member_id\` VARCHAR(64) NOT NULL,
  \`member_no\` VARCHAR(40) NOT NULL,
  \`member_name\` VARCHAR(150) NOT NULL,
  \`saving_type\` ENUM('Pokok','Wajib','Sukarela') NOT NULL DEFAULT 'Wajib',
  \`direction\` ENUM('Setor','Tarik') NOT NULL DEFAULT 'Setor',
  \`amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`payment_method\` VARCHAR(40) NULL,
  \`notes\` VARCHAR(255) NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_ksp_sav_no\` (\`tx_no\`),
  KEY \`idx_st_ksp_sav_date\` (\`tx_date\`, \`member_id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`ksp_loans\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`loan_no\` VARCHAR(50) NOT NULL,
  \`member_id\` VARCHAR(64) NOT NULL,
  \`member_no\` VARCHAR(40) NOT NULL,
  \`member_name\` VARCHAR(150) NOT NULL,
  \`member_wa\` VARCHAR(30) NULL,
  \`apply_date\` DATE NOT NULL,
  \`disburse_date\` DATE NULL,
  \`principal\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`interest_rate_pct\` DECIMAL(5,2) NOT NULL DEFAULT 1.50,
  \`interest_type\` ENUM('Flat','Menurun') NOT NULL DEFAULT 'Flat',
  \`tenor_months\` TINYINT UNSIGNED NOT NULL DEFAULT 12,
  \`admin_fee\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`monthly_installment\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`total_payable\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`remaining_principal\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`paid_installments\` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  \`collateral\` VARCHAR(180) NULL,
  \`purpose\` VARCHAR(200) NULL,
  \`status\` ENUM('Menunggu','Berjalan','Lunas','Ditolak') NOT NULL DEFAULT 'Menunggu',
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_ksp_loan_no\` (\`loan_no\`),
  KEY \`idx_st_ksp_loan_status\` (\`status\`, \`member_id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`ksp_installments\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`installment_no\` VARCHAR(50) NOT NULL,
  \`loan_id\` VARCHAR(64) NOT NULL,
  \`loan_no\` VARCHAR(50) NOT NULL,
  \`member_id\` VARCHAR(64) NOT NULL,
  \`member_no\` VARCHAR(40) NOT NULL,
  \`member_name\` VARCHAR(150) NOT NULL,
  \`member_wa\` VARCHAR(30) NULL,
  \`period_no\` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  \`due_date\` DATE NOT NULL,
  \`principal_part\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`interest_part\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`late_fee\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`total_due\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`status\` ENUM('Belum Bayar','Lunas') NOT NULL DEFAULT 'Belum Bayar',
  \`paid_date\` DATE NULL,
  \`payment_method\` VARCHAR(40) NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_ksp_inst_no\` (\`installment_no\`),
  KEY \`idx_st_ksp_inst_due\` (\`due_date\`, \`status\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`ksp_shu_periods\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`fiscal_year\` SMALLINT UNSIGNED NOT NULL,
  \`total_shu\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`shu_modal_pct\` TINYINT UNSIGNED NOT NULL DEFAULT 40,
  \`shu_usaha_pct\` TINYINT UNSIGNED NOT NULL DEFAULT 40,
  \`status\` ENUM('Draft','Dibagikan') NOT NULL DEFAULT 'Draft',
  \`distributed_date\` DATE NULL,
  \`notes\` VARCHAR(255) NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_ksp_shu_year\` (\`fiscal_year\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
    gym: `CREATE TABLE IF NOT EXISTS \`gym_config\` (
  \`id\` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  \`open_hours\` VARCHAR(80) NOT NULL DEFAULT '06:00 - 22:00 WIB',
  \`daily_pass_price\` BIGINT UNSIGNED NOT NULL DEFAULT 75000,
  \`max_freeze_days\` SMALLINT UNSIGNED NOT NULL DEFAULT 14,
  \`remind_before_days\` TINYINT UNSIGNED NOT NULL DEFAULT 7,
  \`studio_rooms\` VARCHAR(255) NULL,
  \`wa_footer\` TEXT NULL,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`gym_plans\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`code\` VARCHAR(40) NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`category\` VARCHAR(60) NOT NULL DEFAULT 'Gym Membership',
  \`duration_days\` SMALLINT UNSIGNED NOT NULL DEFAULT 30,
  \`visit_quota\` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  \`price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`description\` VARCHAR(255) NULL,
  \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_gym_plan_code\` (\`code\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`gym_trainers\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`specialty\` VARCHAR(150) NULL,
  \`phone\` VARCHAR(30) NULL,
  \`pt_rate_per_session\` BIGINT UNSIGNED NOT NULL DEFAULT 150000,
  \`class_fee\` BIGINT UNSIGNED NOT NULL DEFAULT 120000,
  \`sessions_done\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`classes_taught\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`commission_unpaid\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`status\` ENUM('Aktif','Cuti','Nonaktif') NOT NULL DEFAULT 'Aktif',
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`gym_members\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`member_no\` VARCHAR(40) NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`phone\` VARCHAR(30) NULL,
  \`gender\` VARCHAR(20) NOT NULL DEFAULT 'Wanita',
  \`plan_id\` VARCHAR(64) NULL,
  \`plan_name\` VARCHAR(150) NULL,
  \`join_date\` DATE NOT NULL,
  \`expires_at\` DATE NULL,
  \`remaining_visits\` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  \`pt_trainer_id\` VARCHAR(64) NULL,
  \`pt_trainer_name\` VARCHAR(150) NULL,
  \`pt_sessions_left\` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  \`freeze_days_used\` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  \`status\` ENUM('Aktif','Freeze','Expired') NOT NULL DEFAULT 'Aktif',
  \`notes\` VARCHAR(255) NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_gym_member_no\` (\`member_no\`),
  KEY \`idx_st_gym_member_exp\` (\`status\`, \`expires_at\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`gym_classes\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`class_code\` VARCHAR(40) NOT NULL,
  \`title\` VARCHAR(150) NOT NULL,
  \`category\` VARCHAR(60) NOT NULL DEFAULT 'Pilates',
  \`trainer_id\` VARCHAR(64) NULL,
  \`trainer_name\` VARCHAR(150) NULL,
  \`room\` VARCHAR(100) NULL,
  \`schedule_date\` DATE NOT NULL,
  \`start_time\` VARCHAR(10) NOT NULL,
  \`duration_min\` SMALLINT UNSIGNED NOT NULL DEFAULT 60,
  \`capacity\` SMALLINT UNSIGNED NOT NULL DEFAULT 10,
  \`booked_members_json\` JSON NULL,
  \`status\` ENUM('Terjadwal','Selesai','Batal') NOT NULL DEFAULT 'Terjadwal',
  PRIMARY KEY (\`id\`),
  KEY \`idx_st_gym_class_date\` (\`schedule_date\`, \`start_time\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`gym_checkins\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`checkin_no\` VARCHAR(40) NOT NULL,
  \`checkin_date\` DATE NOT NULL,
  \`checkin_time\` VARCHAR(10) NOT NULL,
  \`member_id\` VARCHAR(64) NULL,
  \`member_no\` VARCHAR(40) NULL,
  \`member_name\` VARCHAR(150) NOT NULL,
  \`entry_type\` VARCHAR(60) NOT NULL DEFAULT 'Gym Check-In',
  \`note\` VARCHAR(255) NULL,
  \`trainer_id\` VARCHAR(64) NULL,
  \`fee_paid\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`payment_method\` VARCHAR(40) NULL,
  PRIMARY KEY (\`id\`),
  KEY \`idx_st_gym_checkin_date\` (\`checkin_date\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`gym_payments\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`invoice_no\` VARCHAR(50) NOT NULL,
  \`tx_date\` DATE NOT NULL,
  \`member_id\` VARCHAR(64) NULL,
  \`member_no\` VARCHAR(40) NULL,
  \`member_name\` VARCHAR(150) NOT NULL,
  \`plan_name\` VARCHAR(150) NULL,
  \`category\` VARCHAR(60) NOT NULL DEFAULT 'Membership',
  \`amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`payment_method\` VARCHAR(40) NULL,
  \`notes\` VARCHAR(255) NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_gym_pay_inv\` (\`invoice_no\`),
  KEY \`idx_st_gym_pay_date\` (\`tx_date\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
    warga: `CREATE TABLE IF NOT EXISTS \`warga_config\` (
  \`id\` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  \`rt_rw_label\` VARCHAR(80) NOT NULL DEFAULT 'RT 05 / RW 02',
  \`kelurahan\` VARCHAR(150) NULL,
  \`ketua_rt\` VARCHAR(120) NULL,
  \`bendahara_rt\` VARCHAR(120) NULL,
  \`ketua_dkm\` VARCHAR(120) NULL,
  \`mosque_name\` VARCHAR(150) NULL,
  \`security_fee\` BIGINT UNSIGNED NOT NULL DEFAULT 75000,
  \`trash_fee\` BIGINT UNSIGNED NOT NULL DEFAULT 35000,
  \`kas_fee\` BIGINT UNSIGNED NOT NULL DEFAULT 40000,
  \`due_day\` TINYINT UNSIGNED NOT NULL DEFAULT 10,
  \`wa_footer\` TEXT NULL,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`warga_households\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`house_no\` VARCHAR(30) NOT NULL,
  \`block_name\` VARCHAR(30) NULL,
  \`kk_no\` VARCHAR(40) NULL,
  \`head_name\` VARCHAR(150) NOT NULL,
  \`phone\` VARCHAR(30) NULL,
  \`members_count\` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  \`occupancy_status\` ENUM('Pemilik','Kontrak','Kosong') NOT NULL DEFAULT 'Pemilik',
  \`notes\` VARCHAR(255) NULL,
  \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_warga_house_no\` (\`house_no\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`warga_dues\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`bill_no\` VARCHAR(50) NOT NULL,
  \`period_month\` CHAR(7) NOT NULL,
  \`household_id\` VARCHAR(64) NOT NULL,
  \`house_no\` VARCHAR(30) NOT NULL,
  \`head_name\` VARCHAR(150) NOT NULL,
  \`phone\` VARCHAR(30) NULL,
  \`security_fee\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`trash_fee\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`kas_fee\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`other_fee\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`total_amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`due_date\` DATE NOT NULL,
  \`status\` ENUM('Belum Bayar','Lunas') NOT NULL DEFAULT 'Belum Bayar',
  \`paid_date\` DATE NULL,
  \`payment_method\` VARCHAR(40) NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_warga_bill_no\` (\`bill_no\`),
  KEY \`idx_st_warga_dues_period\` (\`period_month\`, \`status\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`warga_letters\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`letter_no\` VARCHAR(80) NOT NULL,
  \`issue_date\` DATE NOT NULL,
  \`household_id\` VARCHAR(64) NULL,
  \`house_no\` VARCHAR(30) NULL,
  \`resident_name\` VARCHAR(150) NOT NULL,
  \`nik\` VARCHAR(32) NULL,
  \`letter_type\` VARCHAR(120) NOT NULL,
  \`purpose\` VARCHAR(255) NOT NULL,
  \`status\` ENUM('Menunggu','Disetujui') NOT NULL DEFAULT 'Menunggu',
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_warga_letter_no\` (\`letter_no\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`warga_dkm_tx\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`tx_no\` VARCHAR(50) NOT NULL,
  \`tx_date\` DATE NOT NULL,
  \`fund_type\` VARCHAR(80) NOT NULL DEFAULT 'Kas Operasional Masjid',
  \`direction\` ENUM('Masuk','Keluar') NOT NULL DEFAULT 'Masuk',
  \`donor_or_payee\` VARCHAR(150) NOT NULL,
  \`phone\` VARCHAR(30) NULL,
  \`category\` VARCHAR(100) NOT NULL,
  \`amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`payment_method\` VARCHAR(40) NULL,
  \`notes\` VARCHAR(255) NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_warga_dkm_no\` (\`tx_no\`),
  KEY \`idx_st_warga_dkm_date\` (\`tx_date\`, \`fund_type\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`warga_announcements\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`publish_date\` DATE NOT NULL,
  \`event_date\` DATE NULL,
  \`category\` VARCHAR(60) NOT NULL DEFAULT 'Rapat Warga',
  \`title\` VARCHAR(180) NOT NULL,
  \`location\` VARCHAR(150) NULL,
  \`content\` TEXT NOT NULL,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`warga_reports\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`report_date\` DATE NOT NULL,
  \`house_no\` VARCHAR(30) NULL,
  \`reporter_name\` VARCHAR(150) NOT NULL,
  \`category\` VARCHAR(80) NOT NULL DEFAULT 'Lingkungan',
  \`description\` TEXT NOT NULL,
  \`status\` ENUM('Baru','Diproses','Selesai') NOT NULL DEFAULT 'Baru',
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
    petshop: `CREATE TABLE IF NOT EXISTS \`pet_config\` (
  \`id\` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  \`open_hours\` VARCHAR(80) NOT NULL DEFAULT '08:00 - 20:00 WIB',
  \`groomer_commission_pct\` TINYINT UNSIGNED NOT NULL DEFAULT 20,
  \`late_pickup_fee\` BIGINT UNSIGNED NOT NULL DEFAULT 25000,
  \`vaccine_remind_days\` TINYINT UNSIGNED NOT NULL DEFAULT 14,
  \`wa_footer\` TEXT NULL,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`pet_products\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`sku\` VARCHAR(40) NOT NULL,
  \`name\` VARCHAR(160) NOT NULL,
  \`category\` VARCHAR(80) NOT NULL DEFAULT 'Pakan Kucing',
  \`cost_price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`sell_price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`stock\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`min_stock\` INT UNSIGNED NOT NULL DEFAULT 3,
  \`unit\` VARCHAR(30) NOT NULL DEFAULT 'pack',
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_pet_prod_sku\` (\`sku\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`pet_profiles\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`pet_code\` VARCHAR(40) NOT NULL,
  \`pet_name\` VARCHAR(120) NOT NULL,
  \`species\` VARCHAR(40) NOT NULL DEFAULT 'Kucing',
  \`breed\` VARCHAR(100) NULL,
  \`gender\` VARCHAR(20) NOT NULL DEFAULT 'Betina',
  \`weight_kg\` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  \`owner_name\` VARCHAR(150) NOT NULL,
  \`owner_wa\` VARCHAR(30) NULL,
  \`last_vaccine_date\` DATE NULL,
  \`next_vaccine_date\` DATE NULL,
  \`allergies\` VARCHAR(255) NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_pet_code\` (\`pet_code\`),
  KEY \`idx_st_pet_vaccine\` (\`next_vaccine_date\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`pet_groomings\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`order_no\` VARCHAR(50) NOT NULL,
  \`groom_date\` DATE NOT NULL,
  \`pet_id\` VARCHAR(64) NULL,
  \`pet_name\` VARCHAR(120) NOT NULL,
  \`species\` VARCHAR(40) NOT NULL DEFAULT 'Kucing',
  \`owner_name\` VARCHAR(150) NOT NULL,
  \`owner_wa\` VARCHAR(30) NULL,
  \`service_name\` VARCHAR(160) NOT NULL,
  \`groomer_name\` VARCHAR(100) NULL,
  \`price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`commission_amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`stage\` ENUM('Antre','Mandi & Treatment','Siap Jemput','Selesai') NOT NULL DEFAULT 'Antre',
  \`payment_status\` ENUM('Belum Bayar','Lunas') NOT NULL DEFAULT 'Belum Bayar',
  \`payment_method\` VARCHAR(40) NULL,
  \`paid_date\` DATE NULL,
  \`notes\` VARCHAR(255) NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_pet_grm_no\` (\`order_no\`),
  KEY \`idx_st_pet_grm_stage\` (\`stage\`, \`groom_date\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`pet_kennels\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`code\` VARCHAR(30) NOT NULL,
  \`name\` VARCHAR(120) NOT NULL,
  \`pet_type\` VARCHAR(60) NOT NULL DEFAULT 'Kucing',
  \`nightly_rate\` BIGINT UNSIGNED NOT NULL DEFAULT 75000,
  \`status\` ENUM('Tersedia','Terisi','Sterilisasi') NOT NULL DEFAULT 'Tersedia',
  \`current_pet_name\` VARCHAR(120) NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_pet_kennel_code\` (\`code\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`pet_hotel_stays\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`stay_no\` VARCHAR(50) NOT NULL,
  \`kennel_id\` VARCHAR(64) NULL,
  \`kennel_code\` VARCHAR(30) NOT NULL,
  \`pet_id\` VARCHAR(64) NULL,
  \`pet_name\` VARCHAR(120) NOT NULL,
  \`owner_name\` VARCHAR(150) NOT NULL,
  \`owner_wa\` VARCHAR(30) NULL,
  \`check_in\` DATE NOT NULL,
  \`check_out\` DATE NOT NULL,
  \`nights\` SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  \`nightly_rate\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`addon_fee\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`total\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`dp_amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`paid_amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`status\` ENUM('Menginap','Selesai','Batal') NOT NULL DEFAULT 'Menginap',
  \`payment_method\` VARCHAR(40) NULL,
  \`paid_date\` DATE NULL,
  \`notes\` VARCHAR(255) NULL,
  \`daily_logs_json\` JSON NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_pet_stay_no\` (\`stay_no\`),
  KEY \`idx_st_pet_stay_status\` (\`status\`, \`check_out\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`pet_sales\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`invoice_no\` VARCHAR(50) NOT NULL,
  \`tx_date\` DATE NOT NULL,
  \`customer_name\` VARCHAR(150) NULL,
  \`items_summary\` VARCHAR(255) NULL,
  \`items_json\` JSON NULL,
  \`total\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`profit\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`payment_method\` VARCHAR(40) NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_pet_sale_inv\` (\`invoice_no\`),
  KEY \`idx_st_pet_sale_date\` (\`tx_date\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
    umroh: `CREATE TABLE IF NOT EXISTS \`umroh_config\` (
  \`id\` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  \`ppiu_license\` VARCHAR(160) NULL,
  \`office_hours\` VARCHAR(80) NOT NULL DEFAULT '08:30 - 17:00 WIB',
  \`default_agent_fee\` BIGINT UNSIGNED NOT NULL DEFAULT 1500000,
  \`passport_min_months\` TINYINT UNSIGNED NOT NULL DEFAULT 7,
  \`pelunasan_days_before\` TINYINT UNSIGNED NOT NULL DEFAULT 30,
  \`wa_footer\` TEXT NULL,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`umroh_packages\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`code\` VARCHAR(40) NOT NULL,
  \`name\` VARCHAR(180) NOT NULL,
  \`category\` VARCHAR(60) NOT NULL DEFAULT 'Umroh Reguler',
  \`departure_date\` DATE NOT NULL,
  \`duration_days\` TINYINT UNSIGNED NOT NULL DEFAULT 9,
  \`airline\` VARCHAR(100) NULL,
  \`departure_airport\` VARCHAR(60) NULL,
  \`hotel_makkah\` VARCHAR(140) NULL,
  \`hotel_madinah\` VARCHAR(140) NULL,
  \`price_quad\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`price_triple\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`price_double\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`quota\` SMALLINT UNSIGNED NOT NULL DEFAULT 45,
  \`booked_count\` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  \`muthawwif_name\` VARCHAR(120) NULL,
  \`status\` ENUM('Buka','Penuh','Berangkat','Selesai') NOT NULL DEFAULT 'Buka',
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_umroh_pkg_code\` (\`code\`),
  KEY \`idx_st_umroh_pkg_dep\` (\`departure_date\`, \`status\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`umroh_pilgrims\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`reg_no\` VARCHAR(40) NOT NULL,
  \`package_id\` VARCHAR(64) NULL,
  \`package_code\` VARCHAR(40) NULL,
  \`package_name\` VARCHAR(180) NULL,
  \`departure_date\` DATE NULL,
  \`full_name\` VARCHAR(160) NOT NULL,
  \`gender\` VARCHAR(20) NOT NULL DEFAULT 'Laki-laki',
  \`phone_wa\` VARCHAR(30) NULL,
  \`room_type\` ENUM('Quad','Triple','Double') NOT NULL DEFAULT 'Quad',
  \`room_group\` VARCHAR(40) NULL,
  \`package_price\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`paid_amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`passport_no\` VARCHAR(40) NULL,
  \`passport_expiry\` DATE NULL,
  \`doc_ktp\` TINYINT(1) NOT NULL DEFAULT 0,
  \`doc_kk\` TINYINT(1) NOT NULL DEFAULT 0,
  \`doc_passport\` TINYINT(1) NOT NULL DEFAULT 0,
  \`doc_vaccine\` TINYINT(1) NOT NULL DEFAULT 0,
  \`doc_visa\` ENUM('Belum','Proses','Terbit') NOT NULL DEFAULT 'Belum',
  \`kit_status\` ENUM('Belum Ambil','Sudah Ambil') NOT NULL DEFAULT 'Belum Ambil',
  \`agent_id\` VARCHAR(64) NULL,
  \`agent_name\` VARCHAR(120) NULL,
  \`agent_fee\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`notes\` VARCHAR(255) NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_umroh_reg_no\` (\`reg_no\`),
  KEY \`idx_st_umroh_plg_pkg\` (\`package_id\`, \`doc_visa\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`umroh_payments\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`receipt_no\` VARCHAR(50) NOT NULL,
  \`pay_date\` DATE NOT NULL,
  \`pilgrim_id\` VARCHAR(64) NULL,
  \`reg_no\` VARCHAR(40) NULL,
  \`pilgrim_name\` VARCHAR(160) NOT NULL,
  \`package_name\` VARCHAR(180) NULL,
  \`payment_type\` VARCHAR(60) NOT NULL DEFAULT 'Cicilan Tabungan',
  \`amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`method\` VARCHAR(40) NULL,
  \`notes\` VARCHAR(255) NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_umroh_pay_no\` (\`receipt_no\`),
  KEY \`idx_st_umroh_pay_date\` (\`pay_date\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`umroh_agents\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`agent_code\` VARCHAR(40) NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`city\` VARCHAR(80) NULL,
  \`phone_wa\` VARCHAR(30) NULL,
  \`bank_info\` VARCHAR(180) NULL,
  \`fee_per_pax\` BIGINT UNSIGNED NOT NULL DEFAULT 1500000,
  \`total_pax\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`total_commission\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`paid_commission\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`status\` ENUM('Aktif','Nonaktif') NOT NULL DEFAULT 'Aktif',
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_umroh_agent_code\` (\`agent_code\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`umroh_agent_payouts\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`payout_no\` VARCHAR(50) NOT NULL,
  \`payout_date\` DATE NOT NULL,
  \`agent_id\` VARCHAR(64) NULL,
  \`agent_name\` VARCHAR(150) NOT NULL,
  \`amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`method\` VARCHAR(40) NULL,
  \`notes\` VARCHAR(255) NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_umroh_po_no\` (\`payout_no\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`umroh_manasik\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`package_id\` VARCHAR(64) NULL,
  \`package_code\` VARCHAR(40) NULL,
  \`event_date\` DATE NOT NULL,
  \`event_time\` VARCHAR(60) NULL,
  \`title\` VARCHAR(180) NOT NULL,
  \`location\` VARCHAR(180) NULL,
  \`speaker\` VARCHAR(120) NULL,
  \`notes\` VARCHAR(255) NULL,
  PRIMARY KEY (\`id\`),
  KEY \`idx_st_umroh_mnk_date\` (\`event_date\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
    gereja: `CREATE TABLE IF NOT EXISTS \`gereja_config\` (
  \`id\` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  \`denomination\` VARCHAR(160) NULL,
  \`pastor_name\` VARCHAR(120) NULL,
  \`church_motto\` VARCHAR(255) NULL,
  \`sunday_schedule\` VARCHAR(255) NULL,
  \`wa_footer\` VARCHAR(255) NULL,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`gereja_members\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`member_no\` VARCHAR(40) NOT NULL,
  \`family_code\` VARCHAR(40) NULL,
  \`full_name\` VARCHAR(160) NOT NULL,
  \`gender\` VARCHAR(10) NULL,
  \`birth_date\` DATE NULL,
  \`phone_wa\` VARCHAR(30) NULL,
  \`address\` VARCHAR(255) NULL,
  \`sector\` VARCHAR(100) NULL,
  \`family_role\` VARCHAR(60) NULL,
  \`status_baptis\` VARCHAR(40) NOT NULL DEFAULT 'Sudah Baptis',
  \`status_sidi\` VARCHAR(40) NOT NULL DEFAULT 'Belum',
  \`ministry_role\` VARCHAR(80) NOT NULL DEFAULT 'Jemaat',
  \`status\` VARCHAR(30) NOT NULL DEFAULT 'Aktif',
  \`notes\` VARCHAR(255) NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_gereja_member_no\` (\`member_no\`),
  KEY \`idx_st_gereja_sector\` (\`sector\`, \`status\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`gereja_services\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`service_code\` VARCHAR(40) NOT NULL,
  \`title\` VARCHAR(180) NOT NULL,
  \`service_date\` DATE NOT NULL,
  \`service_time\` VARCHAR(60) NULL,
  \`location\` VARCHAR(140) NULL,
  \`theme\` VARCHAR(255) NULL,
  \`preacher\` VARCHAR(120) NULL,
  \`liturgist\` VARCHAR(120) NULL,
  \`musicians\` VARCHAR(255) NULL,
  \`ushers\` VARCHAR(255) NULL,
  \`attendance_adult\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`attendance_youth\` INT UNSIGNED NOT NULL DEFAULT 0,
  \`offering_total\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`status\` VARCHAR(30) NOT NULL DEFAULT 'Terjadwal',
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_gereja_srv_code\` (\`service_code\`),
  KEY \`idx_st_gereja_srv_date\` (\`service_date\`, \`status\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`gereja_offerings\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`receipt_no\` VARCHAR(40) NOT NULL,
  \`offering_date\` DATE NOT NULL,
  \`category\` VARCHAR(80) NOT NULL,
  \`donor_name\` VARCHAR(140) NULL,
  \`member_id\` VARCHAR(64) NULL,
  \`service_id\` VARCHAR(64) NULL,
  \`amount\` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  \`method\` VARCHAR(60) NOT NULL DEFAULT 'QRIS Dinamis 0%',
  \`notes\` VARCHAR(255) NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_gereja_off_no\` (\`receipt_no\`),
  KEY \`idx_st_gereja_off_date\` (\`offering_date\`, \`category\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`gereja_bulletins\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`edition_no\` VARCHAR(40) NOT NULL,
  \`publish_date\` DATE NOT NULL,
  \`category\` VARCHAR(60) NOT NULL DEFAULT 'Warta Mingguan',
  \`title\` VARCHAR(180) NOT NULL,
  \`bible_verse\` VARCHAR(255) NULL,
  \`content\` TEXT NOT NULL,
  \`is_pinned\` TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (\`id\`),
  KEY \`idx_st_gereja_bul_date\` (\`publish_date\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`gereja_pastoral\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`ticket_no\` VARCHAR(40) NOT NULL,
  \`request_date\` DATE NOT NULL,
  \`requester_name\` VARCHAR(140) NOT NULL,
  \`phone_wa\` VARCHAR(30) NULL,
  \`request_type\` VARCHAR(80) NOT NULL,
  \`details\` TEXT NOT NULL,
  \`assigned_to\` VARCHAR(120) NULL,
  \`status\` VARCHAR(30) NOT NULL DEFAULT 'Menunggu',
  \`is_confidential\` TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_gereja_pst_no\` (\`ticket_no\`),
  KEY \`idx_st_gereja_pst_status\` (\`status\`, \`request_date\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
    ziswaf: `CREATE TABLE IF NOT EXISTS \`ziswaf_config\` (
  \`id\` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  \`institution_type\` VARCHAR(150) NULL,
  \`sk_number\` VARCHAR(150) NULL,
  \`chairman_name\` VARCHAR(150) NULL,
  \`treasurer_name\` VARCHAR(150) NULL,
  \`gold_price_gram\` BIGINT NOT NULL DEFAULT 1450000,
  \`fitrah_nominal\` BIGINT NOT NULL DEFAULT 45000,
  \`amil_pct_zakat\` DECIMAL(5,2) NOT NULL DEFAULT 12.50,
  \`amil_pct_infaq\` DECIMAL(5,2) NOT NULL DEFAULT 20.00,
  \`wa_footer\` VARCHAR(255) NULL,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`ziswaf_muzakki\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`npwz\` VARCHAR(50) NOT NULL,
  \`full_name\` VARCHAR(150) NOT NULL,
  \`phone_wa\` VARCHAR(30) NULL,
  \`muzakki_type\` VARCHAR(60) NOT NULL DEFAULT 'Perorangan',
  \`region\` VARCHAR(120) NULL,
  \`join_date\` DATE NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_ziswaf_npwz\` (\`npwz\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`ziswaf_mustahik\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`mustahik_no\` VARCHAR(40) NOT NULL,
  \`full_name\` VARCHAR(150) NOT NULL,
  \`nik\` VARCHAR(32) NULL,
  \`region\` VARCHAR(120) NULL,
  \`asnaf\` VARCHAR(40) NOT NULL DEFAULT 'Fakir',
  \`dependents\` INT NOT NULL DEFAULT 1,
  \`monthly_income\` BIGINT NOT NULL DEFAULT 0,
  \`survey_status\` VARCHAR(40) NOT NULL DEFAULT 'Terverifikasi',
  \`survey_notes\` TEXT NULL,
  \`created_at\` DATE NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_ziswaf_mst_no\` (\`mustahik_no\`),
  KEY \`idx_st_ziswaf_asnaf\` (\`asnaf\`, \`survey_status\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`ziswaf_collections\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`bsz_no\` VARCHAR(40) NOT NULL,
  \`trans_date\` DATE NOT NULL,
  \`muzakki_id\` VARCHAR(64) NULL,
  \`muzakki_name\` VARCHAR(150) NOT NULL,
  \`muzakki_npwz\` VARCHAR(50) NULL,
  \`phone_wa\` VARCHAR(30) NULL,
  \`fund_pool\` VARCHAR(50) NOT NULL DEFAULT 'Dana Zakat',
  \`sub_type\` VARCHAR(100) NOT NULL,
  \`amount\` BIGINT NOT NULL DEFAULT 0,
  \`amil_share\` BIGINT NOT NULL DEFAULT 0,
  \`net_fund\` BIGINT NOT NULL DEFAULT 0,
  \`method\` VARCHAR(60) NOT NULL DEFAULT 'QRIS Dinamis 0%',
  \`program_note\` VARCHAR(255) NULL,
  \`collector\` VARCHAR(120) NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_ziswaf_bsz\` (\`bsz_no\`),
  KEY \`idx_st_ziswaf_col_date\` (\`trans_date\`, \`fund_pool\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`ziswaf_koin_boxes\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`box_code\` VARCHAR(40) NOT NULL,
  \`holder_name\` VARCHAR(150) NOT NULL,
  \`phone_wa\` VARCHAR(30) NULL,
  \`region\` VARCHAR(120) NULL,
  \`collector_name\` VARCHAR(120) NULL,
  \`status\` VARCHAR(30) NOT NULL DEFAULT 'Aktif',
  \`installed_date\` DATE NULL,
  \`total_collected\` BIGINT NOT NULL DEFAULT 0,
  \`last_pickup_date\` DATE NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_ziswaf_box_code\` (\`box_code\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`ziswaf_koin_pickups\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`receipt_no\` VARCHAR(40) NOT NULL,
  \`box_id\` VARCHAR(64) NOT NULL,
  \`box_code\` VARCHAR(40) NOT NULL,
  \`holder_name\` VARCHAR(150) NOT NULL,
  \`region\` VARCHAR(120) NULL,
  \`collector_name\` VARCHAR(120) NULL,
  \`pickup_date\` DATE NOT NULL,
  \`period_month\` CHAR(7) NOT NULL,
  \`amount\` BIGINT NOT NULL DEFAULT 0,
  \`notes\` VARCHAR(255) NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_ziswaf_knp\` (\`receipt_no\`),
  KEY \`idx_st_ziswaf_knp_period\` (\`period_month\`, \`box_id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`ziswaf_distributions\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`bast_no\` VARCHAR(40) NOT NULL,
  \`dist_date\` DATE NOT NULL,
  \`fund_pool\` VARCHAR(50) NOT NULL DEFAULT 'Dana Zakat',
  \`pillar\` VARCHAR(80) NOT NULL,
  \`dist_type\` VARCHAR(60) NOT NULL DEFAULT 'Konsumtif',
  \`asnaf\` VARCHAR(40) NOT NULL DEFAULT 'Fakir',
  \`mustahik_id\` VARCHAR(64) NULL,
  \`recipient_name\` VARCHAR(150) NOT NULL,
  \`beneficiaries_count\` INT NOT NULL DEFAULT 1,
  \`amount\` BIGINT NOT NULL DEFAULT 0,
  \`program_name\` VARCHAR(180) NOT NULL,
  \`officer_name\` VARCHAR(120) NULL,
  \`notes\` TEXT NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_ziswaf_bast\` (\`bast_no\`),
  KEY \`idx_st_ziswaf_dist_date\` (\`dist_date\`, \`pillar\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`ziswaf_wakaf\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`cert_no\` VARCHAR(40) NOT NULL,
  \`wakaf_date\` DATE NOT NULL,
  \`wakif_name\` VARCHAR(150) NOT NULL,
  \`wakif_phone\` VARCHAR(30) NULL,
  \`wakaf_type\` VARCHAR(100) NOT NULL,
  \`nazhir_name\` VARCHAR(150) NOT NULL,
  \`asset_desc\` VARCHAR(255) NOT NULL,
  \`nominal_value\` BIGINT NOT NULL DEFAULT 0,
  \`annual_yield\` BIGINT NOT NULL DEFAULT 0,
  \`mauquf_alaih\` VARCHAR(255) NULL,
  \`status\` VARCHAR(40) NOT NULL DEFAULT 'Aktif Produktif',
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_ziswaf_cert\` (\`cert_no\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
    pamsimas: `CREATE TABLE IF NOT EXISTS \`pamsimas_tariffs\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`code\` VARCHAR(20) NOT NULL,
  \`name\` VARCHAR(120) NOT NULL,
  \`admin_fee\` BIGINT NOT NULL DEFAULT 0,
  \`tier1_max\` INT NOT NULL DEFAULT 10,
  \`tier1_rate\` BIGINT NOT NULL DEFAULT 2000,
  \`tier2_max\` INT NOT NULL DEFAULT 20,
  \`tier2_rate\` BIGINT NOT NULL DEFAULT 2500,
  \`tier3_rate\` BIGINT NOT NULL DEFAULT 3500,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`pamsimas_customers\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`sr_no\` VARCHAR(40) NOT NULL,
  \`full_name\` VARCHAR(150) NOT NULL,
  \`block\` VARCHAR(100) NULL,
  \`phone_wa\` VARCHAR(30) NULL,
  \`tariff_code\` VARCHAR(20) NOT NULL DEFAULT 'RT',
  \`last_meter\` INT NOT NULL DEFAULT 0,
  \`status\` VARCHAR(30) NOT NULL DEFAULT 'Aktif',
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_pam_sr\` (\`sr_no\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`pamsimas_readings\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`bill_no\` VARCHAR(40) NOT NULL,
  \`period\` VARCHAR(10) NOT NULL,
  \`customer_id\` VARCHAR(64) NOT NULL,
  \`sr_no\` VARCHAR(40) NOT NULL,
  \`customer_name\` VARCHAR(150) NOT NULL,
  \`prev_meter\` INT NOT NULL DEFAULT 0,
  \`curr_meter\` INT NOT NULL DEFAULT 0,
  \`usage_m3\` INT NOT NULL DEFAULT 0,
  \`total\` BIGINT NOT NULL DEFAULT 0,
  \`status\` VARCHAR(30) NOT NULL DEFAULT 'Belum Lunas',
  \`read_date\` DATE NOT NULL,
  \`paid_date\` DATE NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_pam_bill\` (\`bill_no\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
    brilink: `CREATE TABLE IF NOT EXISTS \`brilink_wallets\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(120) NOT NULL,
  \`type\` VARCHAR(30) NOT NULL,
  \`account_no\` VARCHAR(80) NULL,
  \`balance\` BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`brilink_transactions\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`ref_no\` VARCHAR(40) NOT NULL,
  \`trans_date\` DATE NOT NULL,
  \`service_type\` VARCHAR(60) NOT NULL,
  \`customer_name\` VARCHAR(150) NULL,
  \`target_info\` VARCHAR(180) NULL,
  \`wallet_id\` VARCHAR(64) NOT NULL,
  \`nominal\` BIGINT NOT NULL DEFAULT 0,
  \`customer_fee\` BIGINT NOT NULL DEFAULT 0,
  \`bank_cost\` BIGINT NOT NULL DEFAULT 0,
  \`net_profit\` BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_bri_ref\` (\`ref_no\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
    banksampah: `CREATE TABLE IF NOT EXISTS \`bs_categories\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`code\` VARCHAR(30) NOT NULL,
  \`name\` VARCHAR(120) NOT NULL,
  \`unit\` VARCHAR(20) NOT NULL DEFAULT 'kg',
  \`buy_price\` BIGINT NOT NULL DEFAULT 0,
  \`sell_price\` BIGINT NOT NULL DEFAULT 0,
  \`stock_kg\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`bs_members\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`account_no\` VARCHAR(40) NOT NULL,
  \`full_name\` VARCHAR(150) NOT NULL,
  \`rt_rw\` VARCHAR(60) NULL,
  \`phone_wa\` VARCHAR(30) NULL,
  \`balance\` BIGINT NOT NULL DEFAULT 0,
  \`total_kg\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_bs_acc\` (\`account_no\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`bs_deposits\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`receipt_no\` VARCHAR(40) NOT NULL,
  \`trans_date\` DATE NOT NULL,
  \`member_id\` VARCHAR(64) NOT NULL,
  \`total_kg\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  \`total_amount\` BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_bs_dep\` (\`receipt_no\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
    catering: `CREATE TABLE IF NOT EXISTS \`cat_menus\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(160) NOT NULL,
  \`category\` VARCHAR(60) NOT NULL,
  \`price\` BIGINT NOT NULL DEFAULT 0,
  \`hpp\` BIGINT NOT NULL DEFAULT 0,
  \`ingredients_json\` JSON NULL,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`cat_orders\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`po_no\` VARCHAR(40) NOT NULL,
  \`delivery_date\` DATE NOT NULL,
  \`delivery_time\` VARCHAR(16) NULL,
  \`customer_name\` VARCHAR(150) NOT NULL,
  \`phone_wa\` VARCHAR(30) NULL,
  \`menu_id\` VARCHAR(64) NOT NULL,
  \`qty\` INT NOT NULL DEFAULT 1,
  \`total\` BIGINT NOT NULL DEFAULT 0,
  \`dp_paid\` BIGINT NOT NULL DEFAULT 0,
  \`status\` VARCHAR(40) NOT NULL DEFAULT 'PO Diterima',
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_cat_po\` (\`po_no\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
    kontraktor: `CREATE TABLE IF NOT EXISTS \`knt_projects\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`code\` VARCHAR(40) NOT NULL,
  \`name\` VARCHAR(180) NOT NULL,
  \`client_name\` VARCHAR(150) NOT NULL,
  \`client_wa\` VARCHAR(30) NULL,
  \`contract_value\` BIGINT NOT NULL DEFAULT 0,
  \`rab_budget\` BIGINT NOT NULL DEFAULT 0,
  \`progress_pct\` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  \`status\` VARCHAR(30) NOT NULL DEFAULT 'Berjalan',
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_knt_code\` (\`code\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`knt_termins\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`inv_no\` VARCHAR(40) NOT NULL,
  \`project_id\` VARCHAR(64) NOT NULL,
  \`title\` VARCHAR(160) NOT NULL,
  \`amount\` BIGINT NOT NULL DEFAULT 0,
  \`due_date\` DATE NOT NULL,
  \`status\` VARCHAR(30) NOT NULL DEFAULT 'Belum Lunas',
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_knt_inv\` (\`inv_no\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`knt_expenses\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`ref_no\` VARCHAR(40) NOT NULL,
  \`project_id\` VARCHAR(64) NOT NULL,
  \`trans_date\` DATE NOT NULL,
  \`category\` VARCHAR(80) NOT NULL,
  \`vendor\` VARCHAR(150) NULL,
  \`amount\` BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
    galongas: `CREATE TABLE IF NOT EXISTS \`gg_products\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(160) NOT NULL,
  \`container_type\` VARCHAR(40) NOT NULL,
  \`price_retail\` BIGINT NOT NULL DEFAULT 0,
  \`price_warung\` BIGINT NOT NULL DEFAULT 0,
  \`cost\` BIGINT NOT NULL DEFAULT 0,
  \`stock_full\` INT NOT NULL DEFAULT 0,
  \`stock_empty\` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`gg_customers\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`customer_type\` VARCHAR(40) NOT NULL DEFAULT 'Rumah Tangga',
  \`phone_wa\` VARCHAR(30) NULL,
  \`loyalty_stamps\` INT NOT NULL DEFAULT 0,
  \`borrowed_galon\` INT NOT NULL DEFAULT 0,
  \`borrowed_lpg3\` INT NOT NULL DEFAULT 0,
  \`borrowed_lpg12\` INT NOT NULL DEFAULT 0,
  \`debt\` BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`gg_orders\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`order_no\` VARCHAR(40) NOT NULL,
  \`trans_date\` DATE NOT NULL,
  \`customer_id\` VARCHAR(64) NULL,
  \`product_id\` VARCHAR(64) NOT NULL,
  \`qty\` INT NOT NULL DEFAULT 1,
  \`total\` BIGINT NOT NULL DEFAULT 0,
  \`delivery_status\` VARCHAR(40) NOT NULL DEFAULT 'Selesai',
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_st_gg_ord\` (\`order_no\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
    companyprofile: `CREATE TABLE IF NOT EXISTS \`cp_profiles\` (
  \`id\` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  \`template_id\` VARCHAR(40) NOT NULL DEFAULT 'corporate-navy',
  \`accent_color\` VARCHAR(20) NOT NULL DEFAULT '#1d4ed8',
  \`company_name\` VARCHAR(180) NOT NULL,
  \`tagline\` VARCHAR(255) NULL,
  \`hero_headline\` VARCHAR(255) NULL,
  \`hero_subheadline\` TEXT NULL,
  \`hero_cta_label\` VARCHAR(80) NULL,
  \`hero_image\` MEDIUMTEXT NULL,
  \`about_title\` VARCHAR(180) NULL,
  \`about_body\` TEXT NULL,
  \`vision\` TEXT NULL,
  \`mission\` TEXT NULL,
  \`founded_year\` VARCHAR(16) NULL,
  \`legal_info\` VARCHAR(255) NULL,
  \`email\` VARCHAR(150) NULL,
  \`phone\` VARCHAR(40) NULL,
  \`whatsapp\` VARCHAR(30) NULL,
  \`address\` TEXT NULL,
  \`maps_embed_url\` VARCHAR(512) NULL,
  \`stats_json\` JSON NULL,
  \`clients_json\` JSON NULL,
  \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`cp_services\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`title\` VARCHAR(160) NOT NULL,
  \`tag\` VARCHAR(80) NULL,
  \`icon\` VARCHAR(40) NULL,
  \`description\` TEXT NULL,
  \`highlights_json\` JSON NULL,
  \`sort_order\` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`cp_portfolio\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`title\` VARCHAR(180) NOT NULL,
  \`category\` VARCHAR(80) NULL,
  \`client\` VARCHAR(150) NULL,
  \`year\` VARCHAR(20) NULL,
  \`summary\` TEXT NULL,
  \`image\` MEDIUMTEXT NULL,
  \`sort_order\` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`cp_team\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`role\` VARCHAR(120) NULL,
  \`bio\` TEXT NULL,
  \`photo\` MEDIUMTEXT NULL,
  \`sort_order\` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`cp_testimonials\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`author\` VARCHAR(150) NOT NULL,
  \`company\` VARCHAR(160) NULL,
  \`quote\` TEXT NOT NULL,
  \`rating\` TINYINT UNSIGNED NOT NULL DEFAULT 5,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`cp_faqs\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`question\` VARCHAR(255) NOT NULL,
  \`answer\` TEXT NOT NULL,
  \`sort_order\` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`cp_leads\` (
  \`id\` VARCHAR(64) NOT NULL,
  \`created_at\` DATE NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`company\` VARCHAR(160) NULL,
  \`phone\` VARCHAR(30) NULL,
  \`email\` VARCHAR(150) NULL,
  \`service\` VARCHAR(160) NULL,
  \`message\` TEXT NULL,
  \`status\` VARCHAR(30) NOT NULL DEFAULT 'Baru',
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
  };

  function buildStandaloneSqlScript(license, ctx) {
    const {
      appType,
      meta,
      brandName,
      domain,
      safeColor,
      safeLogo,
      publicJwk,
      isLifetime,
      primaryRole,
      defaultAdminId,
      defaultAdminUsername,
      defaultAdminName,
      defaultAdminSalt,
      defaultAdminHash,
    } = ctx;

    const moduleSql = STANDALONE_MODULE_SQL[appType] || STANDALONE_MODULE_SQL.toko;
    const supportWa = String(license.support_wa || (API.getPlatformConfig().owner_wa || '')).trim();
    const adminWa = String(license.buyer_wa || '').trim();
    const keyFormat = String(license.key_format || 'alphanumeric').toLowerCase() === 'uuid' ? 'uuid' : 'alphanumeric';
    const tierVal = isLifetime ? 'lifetime' : 'timed';
    const durationVal = isLifetime ? 'NULL' : String(Number(license.duration_days) || 365);
    const expiresVal = isLifetime ? 'NULL' : sqlStr(license.expires_at);
    const publicJwkStr = publicJwk ? sqlStr(JSON.stringify(publicJwk)) : 'NULL';

    return [
      '-- ============================================================================',
      `-- ${brandName.toUpperCase()} — DATABASE MYSQL STANDALONE WHITE-LABEL`,
      `-- Paket Aplikasi : ${meta.label} (${appType})`,
      `-- Domain Terikat : ${domain}`,
      `-- ID Lisensi     : ${license.license_id}`,
      '-- Kompatibilitas : MySQL 8.0+ / MariaDB 10.4+ (InnoDB, utf8mb4_unicode_ci)',
      '-- Single-Tenant  : Hanya memuat tabel inti + 1 modul aplikasi yang dibeli.',
      '--                  (Tanpa tabel multi-tenant, SuperAdmin, maupun Affiliate)',
      '-- ============================================================================',
      '',
      'SET NAMES utf8mb4;',
      'SET FOREIGN_KEY_CHECKS = 0;',
      '',
      '-- ============================================================================',
      '-- 1. TABEL INTI APLIKASI STANDALONE',
      '-- ============================================================================',
      '',
      'CREATE TABLE IF NOT EXISTS `app_settings` (',
      '  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,',
      "  `app_type` ENUM('sekolah','percetakan','toko','laundry','apotek','klinik','bengkel','bimbel','pesantren','paud','cucimobil','barbershop','servishp','rental','tokoonline','undangan','hris','eoffice','caferesto','kost','rtrwnet','olahraga','koperasi','gym','warga','petshop','umroh','gereja','ziswaf','pamsimas','brilink','banksampah','catering','kontraktor','galongas','companyprofile') NOT NULL DEFAULT 'toko',",
      "  `brand_name` VARCHAR(180) NOT NULL DEFAULT 'Aplikasi Bisnis Mandiri',",
      "  `domain` VARCHAR(180) NOT NULL DEFAULT 'app.domainanda.com',",
      "  `theme_color` VARCHAR(20) NOT NULL DEFAULT '#059669',",
      '  `white_label` TINYINT(1) NOT NULL DEFAULT 1,',
      '  `address` TEXT NULL,',
      '  `admin_wa` VARCHAR(30) NULL,',
      '  `support_wa` VARCHAR(30) NULL,',
      '  `bank_account` VARCHAR(255) NULL,',
      '  `logo_url` MEDIUMTEXT NULL,',
      '  `qris_static` TEXT NULL,',
      '  `operating_hours` VARCHAR(120) NULL,',
      '  `public_bio` TEXT NULL,',
      '  `public_page_enabled` TINYINT(1) NOT NULL DEFAULT 1,',
      '  `footer_note` VARCHAR(255) NULL,',
      '  `role_permissions_json` JSON NULL,',
      '  `auth_initialized` TINYINT(1) NOT NULL DEFAULT 1,',
      '  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,',
      '  PRIMARY KEY (`id`)',
      ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;',
      '',
      'CREATE TABLE IF NOT EXISTS `app_license_state` (',
      '  `id` TINYINT UNSIGNED NOT NULL DEFAULT 1,',
      '  `license_id` VARCHAR(60) NOT NULL,',
      "  `key_format` ENUM('alphanumeric', 'uuid') NOT NULL DEFAULT 'alphanumeric',",
      "  `serial_key` VARCHAR(80) NOT NULL COMMENT 'Kode Lisensi UUID v4 atau AlphaNumeric',",
      "  `license_key` TEXT NULL COMMENT 'Token kriptografi ECDSA P-256 (MDIGI1.<payload>.<sig>)',",
      "  `public_jwk_json` JSON NULL COMMENT 'Kunci publik verifikasi ECDSA P-256 (tanpa private key)',",
      '  `bound_domain` VARCHAR(180) NOT NULL,',
      '  `allow_localhost` TINYINT(1) NOT NULL DEFAULT 1,',
      '  `app_type` VARCHAR(40) NOT NULL,',
      "  `license_tier` ENUM('lifetime', 'timed', 'annual') NOT NULL DEFAULT 'lifetime',",
      '  `duration_days` INT UNSIGNED NULL,',
      '  `expires_at` DATE NULL,',
      '  `revision` INT UNSIGNED NOT NULL DEFAULT 1,',
      "  `status` ENUM('active', 'pending', 'revoked') NOT NULL DEFAULT 'pending',",
      '  `activated_at` DATETIME NULL,',
      '  `last_verified_at` DATETIME NULL,',
      '  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,',
      '  PRIMARY KEY (`id`),',
      '  UNIQUE KEY `uq_app_license_id` (`license_id`)',
      ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;',
      '',
      'CREATE TABLE IF NOT EXISTS `app_users` (',
      '  `id` VARCHAR(64) NOT NULL,',
      '  `name` VARCHAR(150) NOT NULL,',
      '  `username` VARCHAR(150) NOT NULL,',
      "  `password_hash` VARCHAR(255) NOT NULL COMMENT 'PBKDF2-SHA256 (100.000 iterasi)',",
      '  `password_salt` VARCHAR(128) NOT NULL,',
      "  `role` VARCHAR(40) NOT NULL DEFAULT 'owner',",
      '  `is_active` TINYINT(1) NOT NULL DEFAULT 1,',
      '  `must_change_password` TINYINT(1) NOT NULL DEFAULT 1,',
      '  `last_login_at` DATETIME NULL,',
      '  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,',
      '  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,',
      '  PRIMARY KEY (`id`),',
      '  UNIQUE KEY `uq_app_users_username` (`username`),',
      '  KEY `idx_app_users_role` (`role`)',
      ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;',
      '',
      'CREATE TABLE IF NOT EXISTS `app_sessions` (',
      '  `id` VARCHAR(128) NOT NULL,',
      '  `user_id` VARCHAR(64) NOT NULL,',
      '  `token_hash` CHAR(64) NOT NULL,',
      '  `ip_address` VARCHAR(45) NULL,',
      '  `user_agent` VARCHAR(255) NULL,',
      '  `expires_at` DATETIME NOT NULL,',
      '  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,',
      '  PRIMARY KEY (`id`),',
      '  UNIQUE KEY `uq_app_sessions_token` (`token_hash`),',
      '  KEY `idx_app_sessions_user` (`user_id`),',
      '  KEY `idx_app_sessions_exp` (`expires_at`),',
      '  CONSTRAINT `fk_app_sessions_user` FOREIGN KEY (`user_id`) REFERENCES `app_users` (`id`) ON DELETE CASCADE',
      ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;',
      '',
      'CREATE TABLE IF NOT EXISTS `app_cashflows` (',
      '  `id` VARCHAR(64) NOT NULL,',
      '  `tx_date` DATE NOT NULL,',
      "  `type` ENUM('in', 'out') NOT NULL,",
      '  `category` VARCHAR(100) NOT NULL,',
      '  `description` VARCHAR(255) NOT NULL,',
      '  `amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,',
      '  `ref_no` VARCHAR(80) NULL,',
      '  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,',
      '  PRIMARY KEY (`id`),',
      '  KEY `idx_app_cf_date` (`tx_date`),',
      '  KEY `idx_app_cf_type` (`type`)',
      ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;',
      '',
      'CREATE TABLE IF NOT EXISTS `app_push_subscriptions` (',
      '  `id` VARCHAR(64) NOT NULL,',
      '  `user_id` VARCHAR(64) NULL,',
      '  `role` VARCHAR(40) NULL,',
      '  `endpoint` VARCHAR(512) NOT NULL,',
      '  `p256dh` VARCHAR(255) NOT NULL,',
      '  `auth_key` VARCHAR(128) NOT NULL,',
      '  `user_agent` VARCHAR(255) NULL,',
      '  `is_active` TINYINT(1) NOT NULL DEFAULT 1,',
      '  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,',
      '  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,',
      '  PRIMARY KEY (`id`),',
      '  UNIQUE KEY `uq_app_push_endpoint` (`endpoint`(255)),',
      '  KEY `idx_app_push_user` (`user_id`),',
      '  KEY `idx_app_push_active` (`is_active`)',
      ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;',
      '',
      '-- ============================================================================',
      `-- 2. TABEL MODUL TERPILIH: ${meta.label.toUpperCase()}`,
      '-- ============================================================================',
      '',
      moduleSql,
      '',
      '-- ============================================================================',
      '-- 3. DATA AWAL PENGATURAN, LISENSI & AKUN LOGIN DEFAULT (PBKDF2-SHA256)',
      '--    Catatan: Kata sandi default tercetak di file PANDUAN-INSTALASI.txt.',
      '--    Wajib segera ganti kata sandi setelah login pertama kali.',
      '-- ============================================================================',
      '',
      'INSERT INTO `app_settings` (`id`, `app_type`, `brand_name`, `domain`, `theme_color`, `white_label`, `admin_wa`, `support_wa`, `logo_url`, `public_page_enabled`, `auth_initialized`)',
      `VALUES (1, ${sqlStr(appType)}, ${sqlStr(brandName)}, ${sqlStr(domain)}, ${sqlStr(safeColor)}, ${license.white_label !== false ? 1 : 0}, ${adminWa ? sqlStr(adminWa) : 'NULL'}, ${supportWa ? sqlStr(supportWa) : 'NULL'}, ${safeLogo ? sqlStr(safeLogo) : 'NULL'}, 1, 1)`,
      'ON DUPLICATE KEY UPDATE `brand_name` = VALUES(`brand_name`), `domain` = VALUES(`domain`), `theme_color` = VALUES(`theme_color`);',
      '',
      'INSERT INTO `app_license_state` (`id`, `license_id`, `key_format`, `serial_key`, `license_key`, `public_jwk_json`, `bound_domain`, `allow_localhost`, `app_type`, `license_tier`, `duration_days`, `expires_at`, `revision`, `status`)',
      `VALUES (1, ${sqlStr(license.license_id)}, ${sqlStr(keyFormat)}, ${sqlStr(license.serial_key || '')}, ${license.license_key ? sqlStr(license.license_key) : 'NULL'}, ${publicJwkStr}, ${sqlStr(domain)}, ${license.allow_localhost ? 1 : 0}, ${sqlStr(appType)}, ${sqlStr(tierVal)}, ${durationVal}, ${expiresVal}, ${Number(license.revision) || 1}, 'pending')`,
      'ON DUPLICATE KEY UPDATE `serial_key` = VALUES(`serial_key`), `license_key` = VALUES(`license_key`), `bound_domain` = VALUES(`bound_domain`), `revision` = VALUES(`revision`);',
      '',
      'INSERT INTO `app_users` (`id`, `name`, `username`, `password_hash`, `password_salt`, `role`, `is_active`, `must_change_password`)',
      `VALUES (${sqlStr(defaultAdminId)}, ${sqlStr(defaultAdminName)}, ${sqlStr(defaultAdminUsername)}, ${sqlStr(defaultAdminHash)}, ${sqlStr(defaultAdminSalt)}, ${sqlStr(primaryRole.id)}, 1, 1)`,
      'ON DUPLICATE KEY UPDATE `name` = VALUES(`name`);',
      '',
      'SET FOREIGN_KEY_CHECKS = 1;',
      '',
    ].join('\n');
  }

  function phpStr(val) {
    return (
      "'" +
      String(val === null || val === undefined ? '' : val)
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/\0/g, '') +
      "'"
    );
  }

  async function sha256Hex(str) {
    const subtle = getSubtleCrypto();
    if (subtle) {
      const buf = await subtle.digest('SHA-256', utf8Encode(String(str || '')));
      return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
    }
    return '';
  }

  function buildStandaloneInstallerPhp(license, ctx) {
    const {
      appType,
      meta,
      brandName,
      domain,
      safeColor,
      sqlFileName,
      primaryRole,
      defaultAdminId,
      defaultAdminUsername,
      serialKeySha256,
      licenseIdSha256,
    } = ctx;

    return [
      '<?php',
      '/**',
      ` * ${brandName} — Web Installer 1 Klik (Standalone White-Label)`,
      ` * Paket Aplikasi : ${meta.label} (${appType})`,
      ` * Domain Terikat : ${domain}`,
      ' * Keamanan       : CSRF Token, Verifikasi Kode Lisensi (SHA-256), Install Lock,',
      ' *                  PDO Prepared Statements, var_export config, & Auto-Cleanup.',
      ' */',
      'declare(strict_types=1);',
      '',
      "header('X-Content-Type-Options: nosniff');",
      "header('X-Frame-Options: DENY');",
      "header('Referrer-Policy: no-referrer');",
      "header('Cache-Control: no-store, no-cache, must-revalidate');",
      '',
      'if (session_status() === PHP_SESSION_NONE) {',
      '    session_set_cookie_params([',
      "        'httponly' => true,",
      "        'samesite' => 'Strict',",
      "        'secure' => (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off'),",
      '    ]);',
      '    session_start();',
      '}',
      '',
      '$APP_BRAND        = ' + phpStr(brandName) + ';',
      '$APP_LABEL        = ' + phpStr(meta.label) + ';',
      '$APP_TYPE         = ' + phpStr(appType) + ';',
      '$APP_DOMAIN       = ' + phpStr(domain) + ';',
      '$APP_COLOR        = ' + phpStr(safeColor) + ';',
      '$SQL_FILE_NAME    = ' + phpStr(sqlFileName) + ';',
      '$DEFAULT_ADMIN_ID = ' + phpStr(defaultAdminId) + ';',
      '$DEFAULT_ADMIN_UN = ' + phpStr(defaultAdminUsername) + ';',
      '$PRIMARY_ROLE_LBL = ' + phpStr(primaryRole.label) + ';',
      '$SERIAL_SHA256    = ' + phpStr(serialKeySha256) + ';',
      '$LICENSE_ID_SHA256 = ' + phpStr(licenseIdSha256) + ';',
      '',
      "$LOCK_FILE   = __DIR__ . '/.installed.lock';",
      "$CONFIG_FILE = __DIR__ . '/config-db.php';",
      "$SQL_PATH    = __DIR__ . '/' . basename($SQL_FILE_NAME);",
      '',
      'if (empty($_SESSION[\'wl_csrf\'])) {',
      '    $_SESSION[\'wl_csrf\'] = bin2hex(random_bytes(32));',
      '}',
      '$csrfToken = (string) $_SESSION[\'wl_csrf\'];',
      '',
      'function h(string $s): string {',
      "    return htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');",
      '}',
      '',
      'function normalizeLicenseInput(string $raw): string {',
      "    return strtoupper((string) preg_replace('/\\s+/', '', trim($raw)));",
      '}',
      '',
      'function verifyLicenseInput(string $input, string $serialHash, string $idHash): bool {',
      '    $norm = normalizeLicenseInput($input);',
      "    if ($norm === '') return false;",
      "    $h = hash('sha256', $norm);",
      "    if ($serialHash !== '' && hash_equals($serialHash, $h)) return true;",
      "    if ($idHash !== '' && hash_equals($idHash, $h)) return true;",
      '    return false;',
      '}',
      '',
      'function splitSqlStatements(string $sql): array {',
      '    $statements = [];',
      "    $buffer = '';",
      '    $inSingle = false;',
      '    $inDouble = false;',
      '    $inBacktick = false;',
      '    $inLineComment = false;',
      '    $inBlockComment = false;',
      '    $len = strlen($sql);',
      '    for ($i = 0; $i < $len; $i++) {',
      '        $ch = $sql[$i];',
      '        $next = ($i + 1 < $len) ? $sql[$i + 1] : \'\';',
      '        if ($inLineComment) {',
      "            if ($ch === \"\\n\") { $inLineComment = false; }",
      '            continue;',
      '        }',
      '        if ($inBlockComment) {',
      "            if ($ch === '*' && $next === '/') { $inBlockComment = false; $i++; }",
      '            continue;',
      '        }',
      '        if (!$inSingle && !$inDouble && !$inBacktick) {',
      "            if ($ch === '-' && $next === '-' && ($i + 2 >= $len || ctype_space($sql[$i + 2]))) {",
      '                $inLineComment = true; $i++; continue;',
      '            }',
      "            if ($ch === '#') { $inLineComment = true; continue; }",
      "            if ($ch === '/' && $next === '*') { $inBlockComment = true; $i++; continue; }",
      '        }',
      "        if ($ch === \"'\" && !$inDouble && !$inBacktick) {",
      '            $escaped = false;',
      "            for ($k = $i - 1; $k >= 0 && $sql[$k] === '\\\\'; $k--) { $escaped = !$escaped; }",
      '            if (!$escaped) {',
      "                if ($inSingle && $next === \"'\") { $buffer .= \"''\"; $i++; continue; }",
      '                $inSingle = !$inSingle;',
      '            }',
      "        } elseif ($ch === '\"' && !$inSingle && !$inBacktick) {",
      '            $escaped = false;',
      "            for ($k = $i - 1; $k >= 0 && $sql[$k] === '\\\\'; $k--) { $escaped = !$escaped; }",
      '            if (!$escaped) { $inDouble = !$inDouble; }',
      "        } elseif ($ch === '`' && !$inSingle && !$inDouble) {",
      '            $inBacktick = !$inBacktick;',
      '        }',
      "        if ($ch === ';' && !$inSingle && !$inDouble && !$inBacktick) {",
      '            $stmt = trim($buffer);',
      "            if ($stmt !== '') { $statements[] = $stmt; }",
      "            $buffer = '';",
      '            continue;',
      '        }',
      '        $buffer .= $ch;',
      '    }',
      '    $tail = trim($buffer);',
      "    if ($tail !== '') { $statements[] = $tail; }",
      '    return $statements;',
      '}',
      '',
      'function runCleanupFiles(string $sqlPath): array {',
      '    $removed = [];',
      '    $failed = [];',
      "    $targets = [$sqlPath, __DIR__ . '/LICENSE-KEY.txt', __DIR__ . '/PANDUAN-INSTALASI.txt', __FILE__];",
      '    foreach ($targets as $path) {',
      '        if (is_file($path)) {',
      '            if (@unlink($path)) { $removed[] = basename($path); }',
      '            else { $failed[] = basename($path); }',
      '        }',
      '    }',
      "    return ['removed' => $removed, 'failed' => $failed];",
      '}',
      '',
      '$isInstalled = is_file($LOCK_FILE) || is_file($CONFIG_FILE);',
      '$checks = [',
      "    'php'      => version_compare(PHP_VERSION, '7.4.0', '>='),",
      "    'pdo'      => extension_loaded('pdo_mysql'),",
      "    'sql'      => is_file($SQL_PATH) && is_readable($SQL_PATH),",
      "    'writable' => is_writable(__DIR__),",
      "    'https'    => (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https'),",
      '];',
      '$canInstall = $checks[\'php\'] && $checks[\'pdo\'] && $checks[\'sql\'] && $checks[\'writable\'];',
      '',
      '$errorMsg = \'\';',
      '$infoMsg  = \'\';',
      '$installSuccess = false;',
      '$summary = [];',
      '$form = [',
      "    'db_host' => trim((string) ($_POST['db_host'] ?? 'localhost')),",
      "    'db_port' => trim((string) ($_POST['db_port'] ?? '3306')),",
      "    'db_name' => trim((string) ($_POST['db_name'] ?? '')),",
      "    'db_user' => trim((string) ($_POST['db_user'] ?? '')),",
      "    'admin_username' => trim((string) ($_POST['admin_username'] ?? $DEFAULT_ADMIN_UN)),",
      "    'auto_cleanup' => !isset($_POST['action']) || !empty($_POST['auto_cleanup']),",
      '];',
      '',
      "if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {",
      "    $postedCsrf = (string) ($_POST['csrf_token'] ?? '');",
      '    if (!hash_equals($csrfToken, $postedCsrf)) {',
      '        http_response_code(403);',
      "        $errorMsg = 'Sesi keamanan tidak valid. Muat ulang halaman lalu coba kembali.';",
      '    } else {',
      "        $action = (string) ($_POST['action'] ?? 'install');",
      "        if ($action === 'cleanup' && $isInstalled) {",
      '            $res = runCleanupFiles($SQL_PATH);',
      '            $installSuccess = true;',
      "            $summary = ['cleanup_only' => true, 'removed' => $res['removed'], 'failed' => $res['failed']];",
      '        } elseif ($isInstalled) {',
      '            http_response_code(403);',
      "            $errorMsg = 'Aplikasi sudah terpasang. Demi keamanan, hapus file install.php ini segera.';",
      '        } elseif (!$canInstall) {',
      "            $errorMsg = 'Prasyarat server belum terpenuhi. Periksa tanda merah pada bagian kesiapan server.';",
      '        } else {',
      "            $licenseInput = (string) ($_POST['license_key'] ?? '');",
      "            $dbPass = (string) ($_POST['db_pass'] ?? '');",
      "            $newAdminPass = (string) ($_POST['admin_password'] ?? '');",
      "            $newAdminPassConfirm = (string) ($_POST['admin_password_confirm'] ?? '');",
      '',
      '            if (!verifyLicenseInput($licenseInput, $SERIAL_SHA256, $LICENSE_ID_SHA256)) {',
      "                $errorMsg = 'Kode Lisensi tidak cocok. Salin Kode Lisensi (AlphaNumeric / UUID) atau ID Lisensi dari file LICENSE-KEY.txt.';",
      "            } elseif (!preg_match('/^[a-zA-Z0-9._:-]{1,253}$/', $form['db_host'])) {",
      "                $errorMsg = 'Format Host MySQL tidak valid (contoh: localhost atau 127.0.0.1).';",
      "            } elseif (!ctype_digit($form['db_port']) || (int) $form['db_port'] < 1 || (int) $form['db_port'] > 65535) {",
      "                $errorMsg = 'Port MySQL harus berupa angka antara 1 sampai 65535 (standar: 3306).';",
      "            } elseif ($form['db_name'] === '' || $form['db_user'] === '') {",
      "                $errorMsg = 'Nama Database dan Username MySQL wajib diisi.';",
      "            } elseif ($action === 'install' && $newAdminPass !== '' && strlen($newAdminPass) < 6) {",
      "                $errorMsg = 'Kata sandi admin baru minimal 6 karakter (atau biarkan kosong untuk memakai password default).';",
      "            } elseif ($action === 'install' && $newAdminPass !== '' && $newAdminPass !== $newAdminPassConfirm) {",
      "                $errorMsg = 'Konfirmasi kata sandi admin baru tidak cocok.';",
      '            } else {',
      '                try {',
      "                    $dsn = 'mysql:host=' . $form['db_host'] . ';port=' . (int) $form['db_port'] . ';dbname=' . $form['db_name'] . ';charset=utf8mb4';",
      '                    $pdo = new PDO($dsn, $form[\'db_user\'], $dbPass, [',
      '                        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,',
      '                        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,',
      '                        PDO::ATTR_EMULATE_PREPARES => false,',
      '                    ]);',
      '',
      "                    if ($action === 'test') {",
      "                        $ver = (string) $pdo->query('SELECT VERSION()')->fetchColumn();",
      "                        $infoMsg = 'Koneksi MySQL berhasil! Server terdeteksi: ' . $ver . '. Klik \"Install 1 Klik Sekarang\" untuk memulai.';",
      '                    } else {',
      '                        $rawSql = (string) file_get_contents($SQL_PATH);',
      '                        $stmts = splitSqlStatements($rawSql);',
      '                        $executed = 0;',
      '                        foreach ($stmts as $stmt) {',
      '                            $pdo->exec($stmt);',
      '                            $executed++;',
      '                        }',
      '',
      '                        $customPasswordSet = false;',
      '                        $finalAdminUsername = $DEFAULT_ADMIN_UN;',
      "                        if ($newAdminPass !== '') {",
      "                            $cleanUser = $form['admin_username'] !== '' ? $form['admin_username'] : $DEFAULT_ADMIN_UN;",
      '                            $newSalt = bin2hex(random_bytes(16));',
      "                            $newHash = hash_pbkdf2('sha256', $newAdminPass, $newSalt, 100000, 64, false);",
      "                            $upd = $pdo->prepare('UPDATE `app_users` SET `username` = ?, `password_hash` = ?, `password_salt` = ?, `must_change_password` = 0 WHERE `id` = ?');",
      '                            $upd->execute([$cleanUser, $newHash, $newSalt, $DEFAULT_ADMIN_ID]);',
      '                            $customPasswordSet = true;',
      '                            $finalAdminUsername = $cleanUser;',
      '                        }',
      '',
      '                        $configLines = [',
      "                            '<?php',",
      "                            'declare(strict_types=1);',",
      "                            \"if (basename(__FILE__) === basename(\\$_SERVER['SCRIPT_FILENAME'] ?? '')) { http_response_code(403); exit('Forbidden'); }\",",
      "                            'return [',",
      "                            '    \\'db_host\\'    => ' . var_export($form['db_host'], true) . ',',",
      "                            '    \\'db_port\\'    => ' . var_export((int) $form['db_port'], true) . ',',",
      "                            '    \\'db_name\\'    => ' . var_export($form['db_name'], true) . ',',",
      "                            '    \\'db_user\\'    => ' . var_export($form['db_user'], true) . ',',",
      "                            '    \\'db_pass\\'    => ' . var_export($dbPass, true) . ',',",
      "                            '    \\'db_charset\\' => \\'utf8mb4\\',',",
      "                            '    \\'app_type\\'   => ' . var_export($APP_TYPE, true) . ',',",
      "                            '    \\'brand_name\\' => ' . var_export($APP_BRAND, true) . ',',",
      "                            '    \\'domain\\'     => ' . var_export($APP_DOMAIN, true) . ',',",
      "                            '    \\'installed_at\\' => ' . var_export(gmdate('c'), true) . ',',",
      "                            '];',",
      "                            '',",
      '                        ];',
      '                        if (@file_put_contents($CONFIG_FILE, implode("\\n", $configLines), LOCK_EX) === false) {',
      "                            throw new RuntimeException('Gagal menulis file config-db.php. Periksa izin tulis folder hosting.');",
      '                        }',
      '                        @chmod($CONFIG_FILE, 0600);',
      "                        @file_put_contents($LOCK_FILE, 'installed_at=' . gmdate('c') . \"\\n\", LOCK_EX);",
      '                        @chmod($LOCK_FILE, 0600);',
      '',
      "                        $cleanupRes = ['removed' => [], 'failed' => []];",
      "                        if ($form['auto_cleanup']) {",
      '                            $cleanupRes = runCleanupFiles($SQL_PATH);',
      '                        }',
      '',
      '                        $installSuccess = true;',
      '                        $isInstalled = true;',
      '                        $summary = [',
      "                            'executed' => $executed,",
      "                            'admin_username' => $finalAdminUsername,",
      "                            'custom_password' => $customPasswordSet,",
      "                            'auto_cleanup' => $form['auto_cleanup'],",
      "                            'removed' => $cleanupRes['removed'],",
      "                            'failed' => $cleanupRes['failed'],",
      '                        ];',
      '                    }',
      '                } catch (Throwable $e) {',
      "                    $errorMsg = 'Gagal memproses database: ' . $e->getMessage();",
      '                }',
      '            }',
      '        }',
      '    }',
      '}',
      '?>',
      '<!doctype html>',
      '<html lang="id">',
      '<head>',
      '  <meta charset="UTF-8" />',
      '  <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
      '  <title>Web Installer 1 Klik — <?= h($APP_BRAND) ?></title>',
      '  <style>',
      '    :root { --accent: <?= h($APP_COLOR) ?>; }',
      '    * { box-sizing: border-box; }',
      "    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Inter, sans-serif; background: #f8fafc; color: #0f172a; line-height: 1.5; padding: 28px 16px; }",
      '    .wrap { max-width: 680px; margin: 0 auto; }',
      '    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 18px; box-shadow: 0 12px 30px rgba(15,23,42,.06); overflow: hidden; }',
      '    .head { background: #0f172a; color: #fff; padding: 24px 28px; display: flex; align-items: center; gap: 14px; }',
      '    .logo { width: 46px; height: 46px; border-radius: 12px; background: var(--accent); color: #fff; font-weight: 800; font-size: 18px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }',
      '    .head h1 { margin: 0; font-size: 19px; font-weight: 800; letter-spacing: -0.01em; }',
      '    .head p { margin: 3px 0 0; font-size: 12.5px; color: #cbd5e1; }',
      '    .body { padding: 26px 28px; }',
      '    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }',
      '    @media (max-width: 580px) { .grid2 { grid-template-columns: 1fr; } .head, .body { padding: 20px; } }',
      '    .checks { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; margin-bottom: 20px; }',
      '    .chk { border: 1px solid #e2e8f0; border-radius: 10px; padding: 9px 11px; font-size: 12px; display: flex; align-items: center; justify-content: space-between; background: #f8fafc; }',
      '    .ok { color: #047857; font-weight: 700; }',
      '    .warn { color: #b45309; font-weight: 700; }',
      '    .err { color: #be123c; font-weight: 700; }',
      '    .alert { padding: 12px 14px; border-radius: 11px; font-size: 13px; margin-bottom: 18px; border: 1px solid; }',
      '    .alert-err { background: #fff1f2; border-color: #fecdd3; color: #9f1239; }',
      '    .alert-ok { background: #ecfdf5; border-color: #a7f3d0; color: #065f46; }',
      '    .alert-info { background: #eff6ff; border-color: #bfdbfe; color: #1e40af; }',
      '    .sec-title { font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: .06em; color: #475569; margin: 20px 0 10px; padding-bottom: 6px; border-bottom: 1px solid #f1f5f9; }',
      '    label { display: block; font-size: 12.5px; font-weight: 600; color: #334155; margin-bottom: 5px; }',
      '    input[type=text], input[type=password] { width: 100%; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 10px; font-size: 13.5px; font-family: inherit; outline: none; transition: border-color .15s, box-shadow .15s; }',
      '    input:focus { border-color: var(--accent); box-shadow: 0 0 0 3px rgba(5,150,105,.15); }',
      '    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }',
      '    .hint { font-size: 11.5px; color: #64748b; margin-top: 4px; }',
      '    .field { margin-bottom: 12px; }',
      '    .checkrow { display: flex; align-items: flex-start; gap: 9px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 11px; padding: 12px; margin: 16px 0; font-size: 12.5px; }',
      '    .checkrow input { margin-top: 3px; width: 16px; height: 16px; accent-color: var(--accent); }',
      '    .actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 18px; }',
      '    .btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 11px 18px; border-radius: 11px; font-size: 13.5px; font-weight: 700; border: 0; cursor: pointer; text-decoration: none; }',
      '    .btn-primary { background: var(--accent); color: #fff; flex: 1; min-width: 200px; }',
      '    .btn-primary:hover { filter: brightness(0.95); }',
      '    .btn-sec { background: #fff; color: #0f172a; border: 1px solid #cbd5e1; }',
      '    .btn-sec:hover { background: #f8fafc; }',
      '    .btn-danger { background: #be123c; color: #fff; }',
      '    .kv { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 16px; font-size: 13px; margin: 14px 0; }',
      '    .kv div { display: flex; justify-content: space-between; gap: 12px; padding: 5px 0; border-bottom: 1px dashed #e2e8f0; }',
      '    .kv div:last-child { border-bottom: 0; }',
      '    .foot { text-align: center; font-size: 11.5px; color: #64748b; margin-top: 16px; }',
      '  </style>',
      '</head>',
      '<body>',
      '<div class="wrap">',
      '  <div class="card">',
      '    <div class="head">',
      '      <div class="logo"><?= h(strtoupper(substr($APP_BRAND, 0, 2))) ?></div>',
      '      <div>',
      '        <h1>Web Installer 1 Klik — <?= h($APP_BRAND) ?></h1>',
      '        <p><?= h($APP_LABEL) ?> &middot; Domain: <?= h($APP_DOMAIN) ?></p>',
      '      </div>',
      '    </div>',
      '    <div class="body">',
      '      <?php if ($errorMsg !== \'\'): ?>',
      '        <div class="alert alert-err"><?= h($errorMsg) ?></div>',
      '      <?php endif; ?>',
      '      <?php if ($infoMsg !== \'\'): ?>',
      '        <div class="alert alert-info"><?= h($infoMsg) ?></div>',
      '      <?php endif; ?>',
      '',
      '      <?php if ($installSuccess): ?>',
      '        <div class="alert alert-ok">',
      '          <strong>Instalasi Selesai!</strong>',
      '          <?php if (!empty($summary[\'cleanup_only\'])): ?>',
      '            File installer dan berkas sensitif telah dibersihkan dari server.',
      '          <?php else: ?>',
      '            Database MySQL (<?= (int) ($summary[\'executed\'] ?? 0) ?> perintah SQL) dan file konfigurasi berhasil dipasang.',
      '          <?php endif; ?>',
      '        </div>',
      '        <?php if (empty($summary[\'cleanup_only\'])): ?>',
      '          <div class="kv">',
      '            <div><span>URL Aplikasi</span><strong class="mono">https://<?= h($APP_DOMAIN) ?></strong></div>',
      '            <div><span>URL Login Admin</span><strong class="mono">https://<?= h($APP_DOMAIN) ?>/login</strong></div>',
      '            <div><span>Username Admin</span><strong class="mono"><?= h((string) ($summary[\'admin_username\'] ?? $DEFAULT_ADMIN_UN)) ?></strong></div>',
      '            <div><span>Password Admin</span><strong><?= !empty($summary[\'custom_password\']) ? \'Sesuai kata sandi baru Anda\' : \'Sesuai PANDUAN-INSTALASI.txt (segera ubah)\' ?></strong></div>',
      '            <div><span>Role Utama</span><strong><?= h($PRIMARY_ROLE_LBL) ?></strong></div>',
      '          </div>',
      '        <?php endif; ?>',
      '        <?php if (!empty($summary[\'removed\'])): ?>',
      '          <div class="alert alert-info">File otomatis dihapus demi keamanan: <strong class="mono"><?= h(implode(\', \', $summary[\'removed\'])) ?></strong></div>',
      '        <?php endif; ?>',
      '        <?php if (!empty($summary[\'failed\'])): ?>',
      '          <div class="alert alert-err">Harap hapus manual lewat File Manager cPanel: <strong class="mono"><?= h(implode(\', \', $summary[\'failed\'])) ?></strong></div>',
      '        <?php endif; ?>',
      '        <div class="actions">',
      '          <a class="btn btn-primary" href="./">Buka Aplikasi &amp; Aktivasi Lisensi</a>',
      '          <a class="btn btn-sec" href="./login">Ke Halaman Login</a>',
      '        </div>',
      '',
      '      <?php elseif ($isInstalled): ?>',
      '        <div class="alert alert-info">',
      '          <strong>Aplikasi Sudah Terpasang.</strong> File konfigurasi database sudah aktif dan installer telah dikunci demi keamanan server Anda.',
      '        </div>',
      '        <form method="post">',
      '          <input type="hidden" name="csrf_token" value="<?= h($csrfToken) ?>" />',
      '          <input type="hidden" name="action" value="cleanup" />',
      '          <div class="actions">',
      '            <button type="submit" class="btn btn-danger">Hapus File Installer Sekarang</button>',
      '            <a class="btn btn-sec" href="./">Buka Aplikasi</a>',
      '          </div>',
      '        </form>',
      '',
      '      <?php else: ?>',
      '        <div class="checks">',
      '          <div class="chk"><span>PHP <?= h(PHP_VERSION) ?></span><span class="<?= $checks[\'php\'] ? \'ok\' : \'err\' ?>"><?= $checks[\'php\'] ? \'OK\' : \'Min 7.4\' ?></span></div>',
      '          <div class="chk"><span>PDO MySQL</span><span class="<?= $checks[\'pdo\'] ? \'ok\' : \'err\' ?>"><?= $checks[\'pdo\'] ? \'Siap\' : \'Tidak Aktif\' ?></span></div>',
      '          <div class="chk"><span>File SQL</span><span class="<?= $checks[\'sql\'] ? \'ok\' : \'err\' ?>"><?= $checks[\'sql\'] ? \'Tersedia\' : \'Hilang\' ?></span></div>',
      '          <div class="chk"><span>Izin Tulis</span><span class="<?= $checks[\'writable\'] ? \'ok\' : \'err\' ?>"><?= $checks[\'writable\'] ? \'Writable\' : \'Read-only\' ?></span></div>',
      '          <div class="chk"><span>SSL / HTTPS</span><span class="<?= $checks[\'https\'] ? \'ok\' : \'warn\' ?>"><?= $checks[\'https\'] ? \'Aktif\' : \'Disarankan\' ?></span></div>',
      '        </div>',
      '',
      '        <form method="post" autocomplete="off">',
      '          <input type="hidden" name="csrf_token" value="<?= h($csrfToken) ?>" />',
      '',
      '          <div class="sec-title">1. Verifikasi Pemilik Lisensi</div>',
      '          <div class="field">',
      '            <label for="license_key">Kode Lisensi (dari file LICENSE-KEY.txt) *</label>',
      '            <input type="text" id="license_key" name="license_key" class="mono" required placeholder="Contoh: MDG-TOKO-XXXX-XXXX-XXXX atau UUID" />',
      '            <div class="hint">Mencegah orang lain menjalankan installer ini sebelum selesai dipasang.</div>',
      '          </div>',
      '',
      '          <div class="sec-title">2. Koneksi Database MySQL (cPanel)</div>',
      '          <div class="grid2">',
      '            <div class="field">',
      '              <label for="db_host">Host MySQL *</label>',
      '              <input type="text" id="db_host" name="db_host" class="mono" required value="<?= h($form[\'db_host\']) ?>" />',
      '            </div>',
      '            <div class="field">',
      '              <label for="db_port">Port MySQL *</label>',
      '              <input type="text" id="db_port" name="db_port" class="mono" required value="<?= h($form[\'db_port\']) ?>" />',
      '            </div>',
      '          </div>',
      '          <div class="field">',
      '            <label for="db_name">Nama Database MySQL *</label>',
      '            <input type="text" id="db_name" name="db_name" class="mono" required value="<?= h($form[\'db_name\']) ?>" placeholder="contoh: usercpanel_appdb" />',
      '          </div>',
      '          <div class="grid2">',
      '            <div class="field">',
      '              <label for="db_user">Username Database *</label>',
      '              <input type="text" id="db_user" name="db_user" class="mono" required value="<?= h($form[\'db_user\']) ?>" placeholder="contoh: usercpanel_dbuser" />',
      '            </div>',
      '            <div class="field">',
      '              <label for="db_pass">Password Database</label>',
      '              <input type="password" id="db_pass" name="db_pass" autocomplete="new-password" placeholder="Password user MySQL" />',
      '            </div>',
      '          </div>',
      '',
      '          <div class="sec-title">3. Akun Admin Utama (Opsional)</div>',
      '          <div class="field">',
      '            <label for="admin_username">Username / Email Admin</label>',
      '            <input type="text" id="admin_username" name="admin_username" class="mono" value="<?= h($form[\'admin_username\']) ?>" />',
      '          </div>',
      '          <div class="grid2">',
      '            <div class="field">',
      '              <label for="admin_password">Password Admin Baru (Opsional)</label>',
      '              <input type="password" id="admin_password" name="admin_password" minlength="6" autocomplete="new-password" placeholder="Kosongkan = pakai password default" />',
      '            </div>',
      '            <div class="field">',
      '              <label for="admin_password_confirm">Konfirmasi Password Baru</label>',
      '              <input type="password" id="admin_password_confirm" name="admin_password_confirm" minlength="6" autocomplete="new-password" placeholder="Ulangi password baru" />',
      '            </div>',
      '          </div>',
      '',
      '          <label class="checkrow">',
      '            <input type="checkbox" name="auto_cleanup" value="1" <?= $form[\'auto_cleanup\'] ? \'checked\' : \'\' ?> />',
      '            <span><strong>Hapus otomatis file installer &amp; file sensitif setelah selesai</strong> (Direkomendasikan — otomatis menghapus <code>install.php</code>, file <code>.sql</code>, <code>LICENSE-KEY.txt</code>, dan <code>PANDUAN-INSTALASI.txt</code> dari folder publik setelah Anda menyalinnya).</span>',
      '          </label>',
      '',
      '          <div class="actions">',
      '            <button type="submit" name="action" value="test" class="btn btn-sec">Tes Koneksi MySQL</button>',
      '            <button type="submit" name="action" value="install" class="btn btn-primary" <?= $canInstall ? \'\' : \'disabled\' ?>>Install 1 Klik Sekarang</button>',
      '          </div>',
      '        </form>',
      '      <?php endif; ?>',
      '    </div>',
      '  </div>',
      '  <div class="foot">Paket Standalone White-Label &middot; Instalasi mandiri tanpa biaya jasa install.</div>',
      '</div>',
      '</body>',
      '</html>',
      '',
    ].join('\n');
  }

  async function fetchPublicScriptText(filename) {
    const base = String(global.__MDIGI_ASSET_BASE__ || '').replace(/\/+$/, '');
    const candidates = [base + '/' + filename, '/public/' + filename, '/' + filename];
    for (let i = 0; i < candidates.length; i++) {
      try {
        const res = await fetch(candidates[i], { cache: 'no-store' });
        if (res && res.ok) {
          const text = await res.text();
          if (text && !text.trim().startsWith('<!doctype') && !text.trim().startsWith('<html')) {
            return text;
          }
        }
      } catch (e) {}
    }
    return '';
  }

  async function buildStandalonePackageFiles(license, opts = {}) {
    const appType = license.app_type || 'toko';
    const appScript = APP_SCRIPT_MAP[appType] || 'app-toko.js';
    const meta = (BUKAS_CONFIG.appMeta && BUKAS_CONFIG.appMeta[appType]) || {
      label: 'Aplikasi Bisnis',
      short: 'Bisnis',
      roles: [{ id: 'owner', label: 'Pemilik / Admin' }],
    };
    const primaryRole = (meta.roles && meta.roles[0]) || { id: 'owner', label: 'Pemilik / Admin' };
    const brandName = String(license.brand_name || meta.label).trim();
    const safeColor = sanitizeHexColor(license.theme_color);
    const safeLogo = sanitizeLogoUrl(license.logo_url || '');
    const domain = sanitizeDomain(license.domain) || 'app.domainanda.com';
    const publicJwk = license.public_jwk || (await getPublicKeyJwk());

    // Generate unique CSPRNG default admin credentials hashed with PBKDF2-SHA256
    const defaultAdminId = 'wl-admin-' + makeSlug(license.license_id);
    const defaultAdminUsername = 'admin@' + domain;
    const defaultAdminName = `${primaryRole.label} ${brandName}`;
    const defaultAdminPassword = String(opts.defaultAdminPassword || '').trim() || generateDefaultAdminPassword();
    const defaultAdminSalt = AuthUtil.generateSalt();
    const defaultAdminHash = await AuthUtil.hashPassword(defaultAdminPassword, defaultAdminSalt);
    const defaultAdminAuth = {
      initialized: true,
      users: [
        {
          id: defaultAdminId,
          username: defaultAdminUsername,
          name: defaultAdminName,
          role: primaryRole.id,
          salt: defaultAdminSalt,
          hash: defaultAdminHash,
          created_at: todayISO(),
        },
      ],
    };

    // Build clean single-tenant seed (zero other tenants, zero platform admin credentials!)
    let seedTenant = null;
    if (license.source_tenant_id) {
      const src = API.getTenant(license.source_tenant_id);
      if (src && src.app_type === appType) {
        seedTenant = JSON.parse(JSON.stringify(src));
      }
    }
    if (!seedTenant) {
      const fallbackTenant = API.getTenants().find((t) => t.app_type === appType);
      if (fallbackTenant) {
        seedTenant = JSON.parse(JSON.stringify(fallbackTenant));
      }
    }
    if (!seedTenant) {
      let cleanEmptyData = { cashflows: [] };
      if (typeof API.getDemoSandboxTenantByApp === 'function') {
        const tpl = API.getDemoSandboxTenantByApp(appType);
        if (tpl && tpl.data && typeof tpl.data === 'object') {
          cleanEmptyData = {};
          Object.keys(tpl.data).forEach((k) => {
            const v = tpl.data[k];
            cleanEmptyData[k] = Array.isArray(v) ? [] : v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v;
          });
          if (!Array.isArray(cleanEmptyData.cashflows)) cleanEmptyData.cashflows = [];
        }
      }
      seedTenant = {
        id: 'standalone-' + makeSlug(license.license_id),
        app_type: appType,
        name: brandName,
        subdomain: makeSlug(brandName),
        expired_date: '2099-12-31',
        suspended: false,
        price_monthly: 0,
        settings: {},
        data: cleanEmptyData,
      };
    }

    seedTenant.id = 'standalone-' + makeSlug(license.license_id);
    seedTenant.name = brandName;
    seedTenant.subdomain = makeSlug(brandName);
    seedTenant.expired_date = '2099-12-31';
    seedTenant.suspended = false;
    seedTenant.price_monthly = 0;
    seedTenant.settings = Object.assign({}, seedTenant.settings || {}, {
      logo: safeLogo || (seedTenant.settings && seedTenant.settings.logo) || '',
      admin_wa: license.buyer_wa || (seedTenant.settings && seedTenant.settings.admin_wa) || '',
      public_page_enabled: true,
      auth: defaultAdminAuth,
    });

    const isLifetime = license.license_tier === 'lifetime' || !license.expires_at;
    const standaloneBootstrapConfig = {
      mode: 'standalone',
      license_id: license.license_id,
      serial_key: license.serial_key || '',
      key_format: license.key_format || 'alphanumeric',
      app_type: appType,
      brand_name: brandName,
      domain,
      allow_localhost: Boolean(license.allow_localhost),
      white_label: license.white_label !== false,
      theme_color: safeColor,
      logo_url: safeLogo,
      support_wa: String(license.support_wa || (API.getPlatformConfig().owner_wa || '')).trim(),
      license_tier: isLifetime ? 'lifetime' : 'timed',
      duration_days: isLifetime ? null : Number(license.duration_days) || null,
      expires_at: isLifetime ? null : license.expires_at,
      publicJwk, // PUBLIC KEY ONLY — private signing key NEVER leaves SuperAdmin!
      disableSuperAdmin: true,
      disableLanding: true,
      seedTenant,
    };

    // Pruned bundle: ONLY config.js + app-enterprise.js + app-notifications.js + the 1 chosen app module + main.js
    const scriptContents = opts.scriptLoader
      ? await Promise.all(['config.js', 'app-enterprise.js', 'app-notifications.js', appScript, 'main.js'].map((f) => opts.scriptLoader(f)))
      : await Promise.all(['config.js', 'app-enterprise.js', 'app-notifications.js', appScript, 'main.js'].map((f) => fetchPublicScriptText(f)));

    const bundleHeader = `/* ==========================================================================
   ${brandName.toUpperCase()} — STANDALONE WHITE-LABEL EDITION (${meta.label})
   License ID : ${license.license_id}
   Bound Host : ${domain}
   Modules    : config.js, app-enterprise.js, app-notifications.js, ${appScript}, main.js (17 modul lain dihapus)
   ========================================================================== */\n`;

    const standaloneBundleJs = [
      bundleHeader,
      buildClientVerifierScript(),
      scriptContents.filter(Boolean).join('\n;\n'),
    ].join('\n;\n');

    const sqlFileName = `database-standalone-${appType}.sql`;
    const standaloneSql = buildStandaloneSqlScript(license, {
      appType,
      meta,
      brandName,
      domain,
      safeColor,
      safeLogo,
      publicJwk,
      isLifetime,
      primaryRole,
      defaultAdminId,
      defaultAdminUsername,
      defaultAdminName,
      defaultAdminSalt,
      defaultAdminHash,
    });

    const serialKeySha256 = await sha256Hex(normalizeSerialKey(license.serial_key || ''));
    const licenseIdSha256 = await sha256Hex(normalizeSerialKey(license.license_id || ''));
    const installerPhp = buildStandaloneInstallerPhp(license, {
      appType,
      meta,
      brandName,
      domain,
      safeColor,
      sqlFileName,
      primaryRole,
      defaultAdminId,
      defaultAdminUsername,
      serialKeySha256,
      licenseIdSha256,
    });

    const safeTitleEsc = escapeHtml(brandName);
    const safeDescEsc = escapeHtml(`${brandName} — Aplikasi ${meta.short} mandiri siap pakai di ${domain}.`);
    const safeConfigJson = JSON.stringify(standaloneBootstrapConfig).replace(/</g, '\\u003c');

    const indexHtml = `<!doctype html>
<html lang="id" class="scroll-smooth">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitleEsc}</title>
    <meta name="description" content="${safeDescEsc}" />
    <meta name="theme-color" content="${safeColor}" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-title" content="${safeTitleEsc}" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap" rel="stylesheet" />
    <script src="https://cdn.tailwindcss.com"></script>
    <script>
      tailwind.config = {
        theme: {
          extend: {
            fontFamily: {
              sans: ['Inter', 'system-ui', 'sans-serif'],
              display: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
              mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
            },
          },
        },
      };
    </script>
    <script src="https://cdn.jsdelivr.net/npm/lucide@0.469.0/dist/umd/lucide.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js"></script>
    <script>
      window.__MDIGI_STANDALONE__ = ${safeConfigJson};
    </script>
    <style>
      :root { --wl-accent: ${safeColor}; }
      body { font-family: 'Inter', system-ui, sans-serif; }
      @media print { .no-print { display: none !important; } }
    </style>
  </head>
  <body class="bg-slate-50 text-slate-900 antialiased min-h-screen flex flex-col">
    <div id="sim-topbar-root" class="no-print"></div>
    <main id="app-root" class="flex-1 flex flex-col">
      <div style="min-height:70vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:32px;text-align:center;">
        <div style="width:44px;height:44px;border-radius:12px;background:${safeColor};color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:18px;">${escapeHtml(brandName.slice(0, 2).toUpperCase())}</div>
        <div style="font-size:15px;font-weight:700;color:#0f172a;">Memuat ${safeTitleEsc}...</div>
        <div style="font-size:12px;color:#64748b;">Memverifikasi lisensi &amp; menyiapkan ruang kerja</div>
      </div>
    </main>
    <div id="modal-root" class="no-print"></div>
    <div id="print-modal-root"></div>
    <div id="offline-indicator-root" class="no-print"></div>
    <div id="toast-root" class="fixed bottom-4 right-4 z-[80] flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)] pointer-events-none no-print"></div>
    <script src="./mdigi-standalone-bundle.js"></script>
  </body>
</html>
`;

    const licenseTxt = [
      '====================================================================',
      `SERTIFIKAT LISENSI STANDALONE WHITE-LABEL — ${brandName.toUpperCase()}`,
      '====================================================================',
      `ID Lisensi      : ${license.license_id}`,
      `Format Kunci    : ${formatKeyFormatLabel(license.key_format)}`,
      `Kode Lisensi    : ${license.serial_key || '-'}`,
      `Paket Aplikasi  : ${meta.label} (${appType})`,
      `Nama Pembeli    : ${license.buyer_name || '-'}`,
      `Domain Terikat  : ${domain}${license.allow_localhost ? ' (+ localhost untuk uji coba)' : ''}`,
      `Mode White-Label: ${license.white_label !== false ? 'Aktif (Tanpa Branding Platform)' : 'Co-Brand'}`,
      `Masa Aktif      : ${formatDurationSummary(license)}`,
      `Revisi Kunci    : #${Number(license.revision) || 1}`,
      `Tanggal Terbit  : ${formatDateID(license.issued_at || todayISO())}`,
      '',
      'KODE KUNCI LISENSI (UUID / AlphaNumeric):',
      '--------------------------------------------------------------------',
      license.serial_key || '-',
      '--------------------------------------------------------------------',
      '',
      'TOKEN KRIPTOGRAFI ECDSA P-256 (Alternatif Aktivasi Offline Penuh):',
      '--------------------------------------------------------------------',
      license.license_key || '(Belum ditandatangani)',
      '--------------------------------------------------------------------',
      '',
      'CATATAN KEAMANAN:',
      '- Anda dapat mengaktivasi aplikasi menggunakan Kode Kunci Lisensi di atas',
      '  atau Token Kriptografi ECDSA P-256 (MDIGI1...).',
      '- Kunci hanya berlaku pada domain terikat di atas dan tidak dapat',
      '  dipindahkan ke domain lain tanpa re-issue resmi dari penerbit.',
      '',
      'KETENTUAN HUKUM & PEMBATASAN TANGGUNG JAWAB LISENSI (HUKUM RI):',
      '1. HAK CIPTA (UU No. 28 Tahun 2014): Lisensi ini memberikan hak pakai',
      '   non-eksklusif hanya untuk 1 (satu) domain terikat di atas. Dilarang',
      '   keras membajak, menghapus proteksi lisensi, melakukan reverse',
      '   engineering, menggandakan, atau menjual ulang paket kode ini tanpa',
      '   izin tertulis dari penerbit.',
      '2. TANGGUNG JAWAB MANDIRI & LARANGAN PENYALAHGUNAAN (UU ITE & UU PDP):',
      '   Pembeli yang mengoperasikan aplikasi ini di server/domain sendiri',
      '   bertindak secara 100% mandiri sebagai Penyelenggara Sistem Elektronik',
      '   dan Pengendali Data Pribadi. Dilarang digunakan untuk penipuan,',
      '   phishing, pemalsuan surat/identitas, transaksi ilegal, obat/barang',
      '   terlarang, atau aktivitas melanggar hukum Republik Indonesia.',
      '3. PEMBEBASAN TUNTUTAN (INDEMNIFIKASI): Penerbit & pengembang',
      '   dibebaskan sepenuhnya dari segala tuntutan perdata, pidana, denda,',
      '   maupun sengketa pihak ketiga yang timbul akibat operasional, konten,',
      '   transaksi QRIS, dokumen, atau penyalahgunaan di domain pembeli.',
    ].join('\n');

    const htaccess = `# ${brandName} — Standalone SPA Routing & Security Rules for cPanel / Apache
<FilesMatch "(^config-db\\.php$|\\.sql$|^LICENSE-KEY\\.txt$|^PANDUAN-INSTALASI\\.txt$|^\\.installed\\.lock$)">
  <IfModule mod_authz_core.c>
    Require all denied
  </IfModule>
  <IfModule !mod_authz_core.c>
    Order allow,deny
    Deny from all
  </IfModule>
</FilesMatch>

<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase /
  RewriteRule ^index\\.html$ - [L]
  RewriteCond %{REQUEST_FILENAME} !-f
  RewriteCond %{REQUEST_FILENAME} !-d
  RewriteRule . /index.html [L]
</IfModule>

<IfModule mod_headers.c>
  Header always set X-Content-Type-Options "nosniff"
  Header always set Referrer-Policy "strict-origin-when-cross-origin"
</IfModule>
`;

    const supportWaText = license.support_wa || API.getPlatformConfig().owner_wa || '-';
    const guideTxt = [
      '========================================================================',
      `PANDUAN INSTALASI MANDIRI — ${brandName.toUpperCase()}`,
      `Paket Aplikasi : ${meta.label} (${appType})`,
      `Domain Terikat : ${domain}`,
      `ID Lisensi     : ${license.license_id}`,
      `Masa Aktif     : ${formatDurationSummary(license)}`,
      '========================================================================',
      '',
      'PENTING — KETENTUAN LAYANAN INSTALASI:',
      'Harga lisensi aplikasi Standalone White-Label TIDAK termasuk biaya',
      'atau jasa instalasi di hosting/server pembeli. Pembeli dapat memasang',
      'sendiri dengan sangat mudah menggunakan Web Installer 1 Klik (install.php)',
      'yang sudah tersedia di dalam paket ZIP ini.',
      '',
      '------------------------------------------------------------------------',
      '1. DAFTAR 7 FILE DI DALAM PAKET ZIP INI',
      '------------------------------------------------------------------------',
      '1) install.php                      : Web Installer 1 Klik (impor DB otomatis).',
      '2) index.html                       : Halaman utama aplikasi standalone.',
      '3) mdigi-standalone-bundle.js       : Bundle aplikasi khusus 1 modul ini.',
      `4) ${sqlFileName.padEnd(32, ' ')} : Skema database MySQL single-tenant.`,
      '5) .htaccess                        : Routing SPA & proteksi file sensitif.',
      '6) LICENSE-KEY.txt                  : Sertifikat & kunci aktivasi lisensi.',
      '7) PANDUAN-INSTALASI.txt            : Panduan ini & info login default.',
      '',
      '------------------------------------------------------------------------',
      '2. LOGIN DEFAULT APLIKASI (KHUSUS PAKET INI)',
      '------------------------------------------------------------------------',
      `URL Login        : https://${domain}/login`,
      `Username Default : ${defaultAdminUsername}`,
      `Password Default : ${defaultAdminPassword}`,
      `Role Utama       : ${primaryRole.label} (${primaryRole.id})`,
      '',
      'PERINGATAN KEAMANAN WAJIB:',
      '- Simpan salinan file ini & LICENSE-KEY.txt di komputer pribadi Anda',
      '  sebelum menjalankan installer (karena opsi pembersihan otomatis akan',
      '  menghapus file sensitif dari server setelah instalasi sukses).',
      '- Anda bisa langsung mengganti password default saat mengisi form di',
      '  Web Installer 1 Klik, atau ubah segera setelah login pertama.',
      '',
      '------------------------------------------------------------------------',
      '3. CARA TERCEPAT — WEB INSTALLER 1 KLIK (DIREKOMENDASIKAN UNTUK CPANEL)',
      '------------------------------------------------------------------------',
      '1. Login ke cPanel -> buka "MySQL Databases" -> buat 1 database kosong',
      '   dan 1 user MySQL + password, lalu klik "Add User to Database" (ALL PRIVILEGES).',
      '2. Buka "File Manager" cPanel -> masuk ke folder root domain',
      `   ("${domain}" / public_html) -> Upload file ZIP ini -> klik Extract.`,
      '3. Buka browser dan kunjungi:',
      `      https://${domain}/install.php`,
      '4. Masukkan Kode Lisensi (dari LICENSE-KEY.txt) dan data koneksi MySQL',
      '   (Host: localhost, Port: 3306, Nama DB, User DB, Password DB).',
      '5. Opsional: isi Password Admin Baru bila ingin langsung mengganti',
      '   password default saat instalasi.',
      '6. Pastikan centang "Hapus otomatis file installer & file sensitif" aktif,',
      '   lalu klik "Install 1 Klik Sekarang".',
      '7. Selesai! Database langsung terimpor, config-db.php terbuat, dan file',
      '   install.php serta berkas sensitif otomatis terhapus dari hosting.',
      '',
      '------------------------------------------------------------------------',
      '4. CARA ALTERNATIF A — IMPORT MANUAL PHPMYADMIN (TANPA PHP)',
      '------------------------------------------------------------------------',
      '1. Buat database & user MySQL di cPanel -> buka phpMyAdmin -> pilih DB.',
      `2. Klik tab Import -> pilih file ${sqlFileName} -> klik Import.`,
      '3. Upload HANYA index.html, mdigi-standalone-bundle.js, dan .htaccess',
      '   ke folder public_html (hapus install.php, .sql, dan .txt dari server).',
      '',
      '------------------------------------------------------------------------',
      '5. CARA ALTERNATIF B — CLOUDFLARE PAGES / NETLIFY (GRATIS & CEPAT)',
      '------------------------------------------------------------------------',
      '1. Ekstrak ZIP di komputer Anda -> buat folder deploy berisi HANYA',
      '   "index.html" dan "mdigi-standalone-bundle.js".',
      '2. Buka Cloudflare Pages -> Direct Upload -> tarik folder deploy.',
      `3. Hubungkan Custom Domain "${domain}" di menu Custom Domains hingga SSL aktif.`,
      '',
      '------------------------------------------------------------------------',
      '6. AKTIVASI LISENSI & LOGIN PERTAMA KALI',
      '------------------------------------------------------------------------',
      `1. Buka https://${domain} di browser (wajib pakai https://).`,
      '2. Pada layar "Aktivasi Lisensi Aplikasi", tempel (paste) salah satu:',
      `   - Kode Kunci Lisensi : ${license.serial_key || '(lihat LICENSE-KEY.txt)'}`,
      '   - Atau Token ECDSA   : MDIGI1.... (lihat file LICENSE-KEY.txt)',
      '3. Klik "Aktivasi Lisensi Sekarang".',
      `4. Buka https://${domain}/login dan masuk dengan akun admin Anda.`,
      '',
      '------------------------------------------------------------------------',
      '7. PEMECAHAN MASALAH UMUM (TROUBLESHOOTING)',
      '------------------------------------------------------------------------',
      '- Error 404 saat buka /login atau refresh halaman:',
      '  Pastikan file .htaccess ada di root folder public_html dan mod_rewrite aktif.',
      '- Error "DOMAIN_MISMATCH" saat aktivasi:',
      `  Pastikan URL browser persis https://${domain} (tanpa typo/subdomain lain).`,
      '- Error verifikasi lisensi / gagal login di HTTP biasa:',
      '  Aktifkan AutoSSL / Let\'s Encrypt di cPanel agar situs berjalan di HTTPS.',
      '- Installer menolak karena sudah terpasang:',
      '  File config-db.php atau .installed.lock sudah ada. Klik tombol hapus',
      '  installer atau hapus install.php secara manual melalui File Manager.',
      '',
      '------------------------------------------------------------------------',
      '8. DUKUNGAN TEKNIS & JASA INSTALASI TERPISAH',
      '------------------------------------------------------------------------',
      `WhatsApp Support : ${supportWaText}`,
      '========================================================================',
      '',
    ].join('\n');

    return [
      { name: 'index.html', content: indexHtml },
      { name: 'mdigi-standalone-bundle.js', content: standaloneBundleJs },
      { name: sqlFileName, content: standaloneSql },
      { name: 'install.php', content: installerPhp },
      { name: 'LICENSE-KEY.txt', content: licenseTxt },
      { name: '.htaccess', content: htaccess },
      { name: 'PANDUAN-INSTALASI.txt', content: guideTxt },
    ];
  }

  async function downloadStandaloneZip(license) {
    if (!license || !license.license_key) {
      UI.toast('Kunci lisensi belum siap. Simpan/terbitkan ulang lisensi terlebih dahulu.', 'error');
      return;
    }
    UI.toast('Menyusun paket ZIP Standalone (7 file: aplikasi, database MySQL, web installer 1 klik & panduan)...', 'info');
    try {
      const files = await buildStandalonePackageFiles(license);
      const zipBytes = createZipUint8Array(files);
      const blob = new Blob([zipBytes], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `standalone-${makeSlug(license.brand_name)}-${license.app_type}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      UI.toast(`Paket ZIP ${license.brand_name} (${Math.round(zipBytes.length / 1024)} KB) berhasil diunduh!`, 'success');
    } catch (err) {
      UI.toast('Gagal menyusun paket ZIP: ' + ((err && err.message) || 'Coba muat ulang halaman.'), 'error');
    }
  }

  /* ---------------- RUNTIME STANDALONE ACTIVATION GATE ---------------- */
  function getActiveStandaloneConfig() {
    if (global.__MDIGI_STANDALONE__ && global.__MDIGI_STANDALONE__.mode === 'standalone') {
      return global.__MDIGI_STANDALONE__;
    }
    if (global.__MDIGI_STANDALONE_PREVIEW__) {
      return global.__MDIGI_STANDALONE_PREVIEW__;
    }
    return null;
  }

  function getSavedStandaloneKey(licenseId) {
    try {
      return (global.localStorage && global.localStorage.getItem(ACTIVE_KEY_PREFIX + licenseId)) || '';
    } catch (e) {
      return '';
    }
  }

  function saveStandaloneKey(licenseId, keyStr) {
    try {
      if (global.localStorage) {
        if (keyStr) global.localStorage.setItem(ACTIVE_KEY_PREFIX + licenseId, String(keyStr).trim());
        else global.localStorage.removeItem(ACTIVE_KEY_PREFIX + licenseId);
      }
    } catch (e) {}
  }

  async function verifyStandaloneRuntime(cfg) {
    if (!cfg) return { valid: false, code: 'NO_CONFIG', message: 'Konfigurasi standalone tidak ditemukan.' };
    const savedKey = getSavedStandaloneKey(cfg.license_id);
    if (!savedKey) {
      return { valid: false, code: 'NOT_ACTIVATED', message: 'Aplikasi standalone ini belum diaktivasi.' };
    }
    const verifyHost = cfg.simulatedHost || (global.location && global.location.hostname) || '';
    const check = await verifyLicenseKey(savedKey, {
      publicKeyJwk: cfg.publicJwk,
      currentHost: verifyHost,
      expectedAppType: cfg.app_type,
      expectedLicenseId: cfg.license_id,
      expectedSerialKey: cfg.serial_key || '',
      standaloneConfig: cfg,
      revokedIds: cfg.revokedIds || [],
      minRevision: cfg.minRevision || 0,
    });
    return Object.assign({ savedKey }, check);
  }

  function renderActivationGate(root, cfg, statusResult, { onActivated, onExitPreview } = {}) {
    const brandName = String((cfg && cfg.brand_name) || 'Aplikasi Bisnis').trim();
    const safeColor = sanitizeHexColor(cfg && cfg.theme_color);
    const safeLogo = sanitizeLogoUrl((cfg && cfg.logo_url) || '');
    const meta = (BUKAS_CONFIG.appMeta && BUKAS_CONFIG.appMeta[cfg.app_type]) || { label: cfg.app_type, short: cfg.app_type };
    const detectedHost = cfg.simulatedHost || (global.location && global.location.hostname) || cfg.domain || 'localhost';
    const isPreview = Boolean(cfg.isPreview);
    const errMessage =
      statusResult && statusResult.code && statusResult.code !== 'NOT_ACTIVATED' ? statusResult.message : '';
    const waSupport = normalizePhone((cfg && cfg.support_wa) || '');
    const waHref = waSupport
      ? `https://wa.me/${waSupport}?text=${encodeURIComponent(`Halo Admin, saya ingin mengaktivasi lisensi Standalone ${brandName} (ID: ${cfg.license_id}, Domain: ${detectedHost}).`)}`
      : '';

    root.innerHTML = `
      <div class="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4 sm:p-6">
        ${
          isPreview
            ? `
          <div class="w-full max-w-lg mb-4 rounded-xl border border-cyan-200 bg-cyan-50 px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-cyan-900">
            <div class="min-w-0">
              <div class="font-bold">Mode Preview Standalone White-Label</div>
              <div class="text-[11px] text-cyan-700 break-all">Simulasi domain: <span class="font-mono font-bold">${escapeHtml(detectedHost)}</span></div>
            </div>
            <button type="button" id="wl-exit-preview-btn" class="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800 shrink-0">Kembali ke SuperAdmin</button>
          </div>
        `
            : ''
        }

        <div class="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
          <div class="px-6 py-6 border-b border-slate-100 flex items-center gap-4">
            ${
              safeLogo
                ? `<img src="${escapeHtml(safeLogo)}" alt="${escapeHtml(brandName)}" class="w-12 h-12 rounded-xl object-contain bg-white border border-slate-200 p-1 shrink-0" />`
                : `<div class="w-12 h-12 rounded-xl text-white font-display font-extrabold text-base flex items-center justify-center shrink-0" style="background:${safeColor};">${escapeHtml(brandName.slice(0, 2).toUpperCase())}</div>`
            }
            <div class="min-w-0">
              <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Aktivasi Lisensi Aplikasi</div>
              <h1 class="font-display font-extrabold text-lg sm:text-xl text-slate-900 break-words leading-snug">${escapeHtml(brandName)}</h1>
              <p class="text-xs text-slate-500 mt-0.5">Edisi Standalone · ${escapeHtml(meta.short)}</p>
            </div>
          </div>

          <div class="p-6 space-y-5">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div class="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                <div class="text-[11px] text-slate-500">ID Lisensi Paket</div>
                <div class="font-mono font-bold text-slate-900 mt-0.5 break-all">${escapeHtml(cfg.license_id || '-')}</div>
              </div>
              <div class="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                <div class="text-[11px] text-slate-500">Domain Terdeteksi</div>
                <div class="font-mono font-bold text-emerald-700 mt-0.5 break-all">${escapeHtml(detectedHost)}</div>
              </div>
            </div>

            ${
              errMessage
                ? `
              <div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-start gap-2.5">
                <i data-lucide="shield-alert" class="w-4 h-4 text-rose-600 shrink-0 mt-0.5"></i>
                <div>
                  <div class="font-bold">Aktivasi Ditolak / Kedaluwarsa</div>
                  <p class="mt-0.5 leading-relaxed">${escapeHtml(errMessage)}</p>
                </div>
              </div>
            `
                : `
              <div class="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-600 leading-relaxed">
                Masukkan <strong>Kunci Lisensi (UUID / AlphaNumeric)</strong> atau <strong>Token ECDSA (MDIGI1...)</strong> resmi yang diterbitkan oleh penyedia aplikasi untuk membuka seluruh fitur secara penuh pada domain ini.
              </div>
            `
            }

            <form id="wl-activation-form" class="space-y-4">
              <div>
                <div class="flex items-center justify-between gap-2 mb-1.5">
                  <label class="text-xs font-semibold text-slate-700">Kunci Aktivasi Lisensi</label>
                  ${
                    isPreview && cfg.previewSampleKey
                      ? `<button type="button" id="wl-fill-sample-key" class="text-[11px] font-bold text-emerald-700 hover:text-emerald-800">Isi Kunci Asli (Preview)</button>`
                      : ''
                  }
                </div>
                <textarea id="wl-license-key-input" rows="3" required placeholder="Tempel Kode Lisensi (MDG-... / UUID) atau Token MDIGI1..." class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500">${escapeHtml((statusResult && statusResult.savedKey) || '')}</textarea>
                <div id="wl-activation-feedback" class="text-xs mt-1.5 hidden"></div>
              </div>

              <button type="submit" id="wl-activate-submit-btn" class="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-white text-sm font-bold shadow-sm transition-opacity hover:opacity-95" style="background:${safeColor};">
                <i data-lucide="key-round" class="w-4 h-4"></i>
                Aktivasi Lisensi Sekarang
              </button>
            </form>

            ${
              waHref
                ? `
              <div class="pt-3 border-t border-slate-100 flex items-center justify-between gap-3 text-xs">
                <span class="text-slate-500">Belum memiliki kunci atau ganti domain?</span>
                <a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 font-bold text-emerald-700 hover:text-emerald-800 whitespace-nowrap">
                  <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>
                  Hubungi Support WA
                </a>
              </div>
            `
                : ''
            }
          </div>
        </div>
      </div>
    `;

    const exitBtn = document.getElementById('wl-exit-preview-btn');
    if (exitBtn && typeof onExitPreview === 'function') {
      exitBtn.addEventListener('click', onExitPreview);
    }

    const fillBtn = document.getElementById('wl-fill-sample-key');
    const keyInput = document.getElementById('wl-license-key-input');
    if (fillBtn && keyInput && cfg.previewSampleKey) {
      fillBtn.addEventListener('click', () => {
        keyInput.value = cfg.previewSampleKey;
      });
    }

    const form = document.getElementById('wl-activation-form');
    const feedback = document.getElementById('wl-activation-feedback');
    if (form && keyInput) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const keyStr = keyInput.value.trim();
        if (!keyStr) return;
        const result = await verifyLicenseKey(keyStr, {
          publicKeyJwk: cfg.publicJwk,
          currentHost: detectedHost,
          expectedAppType: cfg.app_type,
          expectedLicenseId: cfg.license_id,
          expectedSerialKey: cfg.serial_key || '',
          standaloneConfig: cfg,
          revokedIds: cfg.revokedIds || [],
          minRevision: cfg.minRevision || 0,
        });
        if (!result.valid) {
          if (feedback) {
            feedback.className = 'text-xs mt-1.5 font-semibold text-rose-600';
            feedback.textContent = result.message;
          }
          UI.toast(result.message, 'error');
          return;
        }
        saveStandaloneKey(cfg.license_id, keyStr);
        UI.toast('Lisensi terverifikasi! Membuka aplikasi ' + brandName + '...', 'success');
        if (typeof onActivated === 'function') {
          onActivated(result.payload);
        }
      });
    }
    refreshIcons();
  }

  /* ---------------- SUPERADMIN TAB: LISENSI & WHITE-LABEL ---------------- */
  const UI_STATE = {
    search: '',
    statusFilter: 'all',
    appFilter: 'all',
    showGenerator: true,
    lastGeneratedId: '',
  };

  function getDefaultBuyoutPrice(appType) {
    if (typeof global.getAppBuyoutPrice === 'function') {
      return global.getAppBuyoutPrice(appType, API.getPlatformConfig());
    }
    return 199000;
  }

  function isLicenseExpired(lic) {
    return Boolean(lic && lic.status === 'active' && lic.license_tier !== 'lifetime' && lic.expires_at && lic.expires_at < todayISO());
  }

  function getEffectiveLicenseState(lic) {
    if (!lic) return 'pending';
    if (lic.status === 'revoked') return 'revoked';
    if (lic.status === 'pending') return 'pending';
    if (isLicenseExpired(lic)) return 'expired';
    return 'active';
  }

  function formatLicenseStatusMeta(lic) {
    const state = getEffectiveLicenseState(lic);
    if (state === 'revoked') {
      return { code: 'revoked', label: 'Ditangguhkan', textCls: 'text-rose-700', icon: 'shield-off' };
    }
    if (state === 'pending') {
      return { code: 'pending', label: 'Menunggu Aktivasi', textCls: 'text-amber-700', icon: 'clock' };
    }
    if (state === 'expired') {
      return { code: 'expired', label: 'Kedaluwarsa', textCls: 'text-rose-700', icon: 'alert-triangle' };
    }
    return { code: 'active', label: 'Aktif', textCls: 'text-emerald-700', icon: 'check-circle-2' };
  }

  function copyKeyToClipboard(keyText, label) {
    if (!keyText) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(keyText).catch(() => {});
    } else {
      try {
        const ta = document.createElement('textarea');
        ta.value = keyText;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      } catch (e) {}
    }
    UI.toast(`${label || 'Kunci lisensi'} berhasil disalin!`, 'success');
  }

  function exportLicensesCsv(licenses) {
    const csvCell = (val) => `"${String(val === null || val === undefined ? '' : val).replace(/"/g, '""')}"`;
    const headers = [
      'ID Lisensi',
      'Format Kunci',
      'Kunci Lisensi (UUID/AlphaNumeric)',
      'Nama Brand',
      'Paket Aplikasi',
      'Domain Terikat',
      'Nama Pembeli',
      'WhatsApp Pembeli',
      'Durasi (Hari)',
      'Berlaku Sampai',
      'Harga Beli (Rp)',
      'Status Aktivasi',
      'Revisi Kunci',
      'Tanggal Terbit',
      'Tanggal Aktivasi',
    ];
    const rows = (licenses || []).map((l) => {
      const meta = (BUKAS_CONFIG.appMeta && BUKAS_CONFIG.appMeta[l.app_type]) || { label: l.app_type };
      const st = formatLicenseStatusMeta(l);
      const isLifetime = l.license_tier === 'lifetime' || !l.expires_at;
      return [
        l.license_id,
        formatKeyFormatLabel(l.key_format),
        l.serial_key || '-',
        l.brand_name,
        meta.label,
        l.domain,
        l.buyer_name || '-',
        l.buyer_wa || '-',
        isLifetime ? 'Lifetime' : Number(l.duration_days) || diffDaysISO(l.issued_at || todayISO(), l.expires_at) || '-',
        isLifetime ? 'Selamanya' : l.expires_at || '-',
        Number(l.buyout_price || 0),
        st.label,
        Number(l.revision) || 1,
        l.issued_at || '-',
        l.activated_at || '-',
      ]
        .map(csvCell)
        .join(',');
    });
    const csv = [headers.map(csvCell).join(','), ...rows].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lisensi-whitelabel-${todayISO()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    UI.toast(`Daftar ${licenses.length} lisensi berhasil diekspor ke CSV.`, 'success');
  }

  function openDeleteConfirmModal(lic, onConfirmed) {
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Hapus Data Lisensi?</h3>
            <p class="text-xs text-slate-500 mt-0.5 font-mono">${escapeHtml(lic.license_id)}</p>
          </div>
          <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100" aria-label="Tutup">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
        <div class="p-6 space-y-4">
          <p class="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Anda akan menghapus catatan lisensi <strong>${escapeHtml(lic.brand_name)}</strong> untuk domain <span class="font-mono font-semibold text-slate-900">${escapeHtml(lic.domain)}</span>. Jika hanya ingin menonaktifkan sementara, ubah statusnya menjadi <strong>Ditangguhkan</strong>.
          </p>
          <div class="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50">Batal</button>
            <button type="button" id="sa-wl-confirm-del-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 text-white text-xs sm:text-sm font-bold hover:bg-rose-700">
              <i data-lucide="trash-2" class="w-4 h-4"></i>
              Hapus Permanen
            </button>
          </div>
        </div>
      </div>
    `);
    const delBtn = document.getElementById('sa-wl-confirm-del-btn');
    if (delBtn) {
      delBtn.addEventListener('click', () => {
        UI.closeModal();
        if (typeof onConfirmed === 'function') onConfirmed();
      });
    }
    refreshIcons();
  }

  function openLicenseEditorModal(existingLicense, opts) {
    const modalOpts = opts || {};
    const onSaved = modalOpts.onSaved;
    const prefill = modalOpts.prefill && typeof modalOpts.prefill === 'object' ? modalOpts.prefill : null;
    const isEdit = Boolean(existingLicense);
    const lic = existingLicense || prefill || {};
    const tenants = API.getTenants();
    const platform = API.getPlatformConfig();
    const appKeys = Object.keys(BUKAS_CONFIG.appMeta || {});
    const defaultApp = lic.app_type || 'toko';
    const defaultFormat = String(lic.key_format || 'alphanumeric').toLowerCase() === 'uuid' ? 'uuid' : 'alphanumeric';
    const defaultSerial = String(lic.serial_key || '').trim() || generateLicenseKeyCode(defaultFormat, defaultApp);
    const defaultPrice = lic.buyout_price !== undefined ? Number(lic.buyout_price) : getDefaultBuyoutPrice(defaultApp);
    const defaultPreset = isEdit ? resolveDurationPreset(lic) : lic.license_tier === 'lifetime' ? 'lifetime' : '365';
    const defaultDays = Number(lic.duration_days) || (defaultPreset !== 'lifetime' && defaultPreset !== 'custom' ? Number(defaultPreset) : 365);
    const defaultExp = lic.expires_at || offsetDateISO(defaultDays);
    const initDurMeta = computeDurationConfig(defaultPreset, defaultDays, defaultPreset === 'custom' ? defaultExp : '');
    const initDurHint =
      initDurMeta.license_tier === 'lifetime'
        ? 'Aktif selamanya (tanpa batas kedaluwarsa)'
        : `Berlaku ${initDurMeta.duration_days} hari · hingga ${formatDateID(initDurMeta.expires_at)}`;

    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden my-auto">
        <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">${isEdit ? 'Edit & Re-Issue Lisensi Standalone' : 'Terbitkan Lisensi Standalone White-Label Baru'}</h3>
            <p class="text-xs text-slate-500 mt-0.5">Generate kunci UUID / AlphaNumeric + tanda tangan kriptografi ECDSA P-256 terikat domain.</p>
          </div>
          <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>

        <form id="sa-wl-license-form" class="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          ${
            !isEdit
              ? `
            <div class="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div class="text-xs">
                <div class="font-bold text-emerald-900">Opsional: Kloning dari Tenant Existing</div>
                <div class="text-emerald-700 mt-0.5">Otomatis isi paket aplikasi, nama brand, logo &amp; data awal dari tenant langganan yang upgrade beli putus.</div>
              </div>
              <select id="sa-wl-clone-tenant" name="source_tenant_id" class="px-3 py-2 rounded-lg border border-emerald-200 bg-white text-xs font-semibold text-slate-800 sm:w-56 shrink-0">
                <option value="">-- Buat Paket Baru --</option>
                ${tenants
                  .map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)} (${escapeHtml(t.app_type)})</option>`)
                  .join('')}
              </select>
            </div>
          `
              : `<input type="hidden" name="source_tenant_id" value="${escapeHtml(lic.source_tenant_id || '')}" />`
          }

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Paket Aplikasi (Single-App) *</label>
              <select name="app_type" id="sa-wl-app-type" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
                ${appKeys
                  .map((k) => {
                    const m = BUKAS_CONFIG.appMeta[k];
                    return `<option value="${escapeHtml(k)}" ${defaultApp === k ? 'selected' : ''}>${escapeHtml(m.label)}</option>`;
                  })
                  .join('')}
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Brand White-Label *</label>
              <input type="text" name="brand_name" id="sa-wl-brand-name" required value="${escapeHtml(lic.brand_name || '')}" placeholder="Contoh: Kasir Toko Maju / SIAKAD SMA" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>

            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Format Kunci Lisensi *</label>
              <select name="key_format" id="sa-wl-key-format" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
                <option value="alphanumeric" ${defaultFormat === 'alphanumeric' ? 'selected' : ''}>AlphaNumeric (MDG-APP-XXXX-XXXX-XXXX)</option>
                <option value="uuid" ${defaultFormat === 'uuid' ? 'selected' : ''}>UUID v4 (xxxxxxxx-xxxx-4xxx-yxxx-...)</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Kode Kunci Lisensi *</label>
              <div class="flex items-center gap-1.5">
                <input type="text" name="serial_key" id="sa-wl-serial-key" required value="${escapeHtml(defaultSerial)}" class="w-full px-3 py-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-mono font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                <button type="button" id="sa-wl-regen-serial-btn" class="inline-flex items-center gap-1 px-3 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50 shrink-0 whitespace-nowrap" title="Generate kode kunci baru">
                  <i data-lucide="shuffle" class="w-3.5 h-3.5 text-emerald-600"></i>
                  Acak
                </button>
              </div>
            </div>

            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Domain Terikat (License Binding) *</label>
              <input type="text" name="domain" required value="${escapeHtml(lic.domain || '')}" placeholder="Contoh: app.namausaha.com" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              <p class="text-[11px] text-slate-400 mt-1">Kunci hanya dapat diaktifkan pada domain ini (beserta www).</p>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Pembeli / Instansi *</label>
              <input type="text" name="buyer_name" required value="${escapeHtml(lic.buyer_name || '')}" placeholder="Contoh: SMA Negeri 1 / Toko Berkah" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>

            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Durasi Masa Aktif Lisensi *</label>
              <select name="duration_preset" id="sa-wl-duration-preset" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
                ${DURATION_PRESETS.map((p) => `<option value="${escapeHtml(p.value)}" ${defaultPreset === p.value ? 'selected' : ''}>${escapeHtml(p.label)}</option>`).join('')}
              </select>
              <p id="sa-wl-duration-hint" class="text-[11px] font-medium text-emerald-700 mt-1">${escapeHtml(initDurHint)}</p>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Harga Lisensi (Rp)</label>
              <input type="number" name="buyout_price" id="sa-wl-buyout-price" min="0" step="1000" required value="${defaultPrice}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div class="sm:col-span-2">
              <label class="block text-xs font-semibold text-slate-700 mb-1">Kode Referral Affiliate <span class="font-normal text-slate-400">(opsional — otomatis catat komisi saat aktif)</span></label>
              <div class="flex flex-col sm:flex-row sm:items-center gap-2">
                <input type="text" name="referred_code" id="sa-wl-referred-code" list="sa-wl-aff-datalist" value="${escapeHtml(lic.referred_code || '')}" maxlength="20" placeholder="Kosongkan jika bukan dari affiliate" class="w-full sm:w-64 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-mono font-bold uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                <span id="sa-wl-ref-comm-preview" class="text-[11px] font-medium text-emerald-700 break-words"></span>
              </div>
              <datalist id="sa-wl-aff-datalist">
                ${(typeof API.getAffiliates === 'function' ? API.getAffiliates().filter((a) => a.status === 'active') : [])
                  .map((a) => `<option value="${escapeHtml(a.code)}">${escapeHtml(a.name)}</option>`)
                  .join('')}
              </datalist>
            </div>
          </div>

          <div id="sa-wl-custom-dur-wrap" class="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 ${defaultPreset === 'custom' ? '' : 'hidden'}">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Durasi Kustom (Hari)</label>
              <input type="number" name="custom_days" id="sa-wl-custom-days" min="1" max="36500" value="${defaultDays}" class="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Berlaku Sampai Tanggal</label>
              <input type="date" name="expires_at" id="sa-wl-expires-at" value="${escapeHtml(defaultExp)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor WhatsApp Pembeli</label>
              <input type="tel" name="buyer_wa" id="sa-wl-buyer-wa" value="${escapeHtml(lic.buyer_wa || '')}" placeholder="62812xxxxxxxx" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">URL Logo Brand (Opsional, HTTPS)</label>
              <input type="url" name="logo_url" id="sa-wl-logo-url" value="${escapeHtml(lic.logo_url || '')}" placeholder="https://domainanda.com/logo.png" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>

            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Warna Utama Tema (White-Label)</label>
              <div class="flex items-center gap-2">
                <input type="color" id="sa-wl-color-picker" value="${sanitizeHexColor(lic.theme_color)}" class="w-10 h-10 rounded-lg border border-slate-200 p-1 cursor-pointer bg-white shrink-0" />
                <input type="text" name="theme_color" id="sa-wl-color-text" value="${sanitizeHexColor(lic.theme_color)}" class="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Status Aktivasi</label>
              <select name="status" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
                <option value="active" ${(lic.status || 'active') === 'active' ? 'selected' : ''}>Aktif (Langsung Siap Dipakai)</option>
                <option value="pending" ${lic.status === 'pending' ? 'selected' : ''}>Menunggu Aktivasi / Pelunasan</option>
                <option value="revoked" ${lic.status === 'revoked' ? 'selected' : ''}>Ditangguhkan (Revoked)</option>
              </select>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <label class="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer text-xs">
              <input type="checkbox" name="white_label" ${lic.white_label !== false ? 'checked' : ''} class="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500" />
              <span>
                <strong class="text-slate-900 block">Full White-Label (Hapus Branding mdigi)</strong>
                <span class="text-slate-500">Ganti seluruh nama, judul, &amp; footer menjadi merek pembeli.</span>
              </span>
            </label>
            <label class="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer text-xs">
              <input type="checkbox" name="allow_localhost" ${lic.allow_localhost !== false ? 'checked' : ''} class="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500" />
              <span>
                <strong class="text-slate-900 block">Izinkan Uji Coba di localhost</strong>
                <span class="text-slate-500">Memudahkan teknisi pembeli menguji paket sebelum upload ke hosting.</span>
              </span>
            </label>
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">WA Support pada Layar Aktivasi</label>
            <input type="tel" name="support_wa" value="${escapeHtml(lic.support_wa || platform.owner_wa || '')}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
          </div>

          <div class="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50">Batal</button>
            <button type="submit" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors">
              <i data-lucide="key-round" class="w-4 h-4"></i>
              ${isEdit ? 'Simpan & Terbitkan Kunci Baru' : 'Generate & Simpan Lisensi'}
            </button>
          </div>
        </form>
      </div>
    `);

    const cloneSel = document.getElementById('sa-wl-clone-tenant');
    const brandInp = document.getElementById('sa-wl-brand-name');
    const appSel = document.getElementById('sa-wl-app-type');
    const fmtSel = document.getElementById('sa-wl-key-format');
    const serialInp = document.getElementById('sa-wl-serial-key');
    const regenBtn = document.getElementById('sa-wl-regen-serial-btn');
    const waInp = document.getElementById('sa-wl-buyer-wa');
    const priceInp = document.getElementById('sa-wl-buyout-price');
    const logoInp = document.getElementById('sa-wl-logo-url');
    const durSel = document.getElementById('sa-wl-duration-preset');
    const durHint = document.getElementById('sa-wl-duration-hint');
    const customWrap = document.getElementById('sa-wl-custom-dur-wrap');
    const customDaysInp = document.getElementById('sa-wl-custom-days');
    const expInp = document.getElementById('sa-wl-expires-at');
    const colPick = document.getElementById('sa-wl-color-picker');
    const colTxt = document.getElementById('sa-wl-color-text');

    const updateModalDurationHint = () => {
      if (!durSel || !durHint) return;
      const preset = durSel.value;
      if (customWrap) customWrap.classList.toggle('hidden', preset !== 'custom');
      const meta = computeDurationConfig(preset, customDaysInp ? customDaysInp.value : 365, preset === 'custom' && expInp ? expInp.value : '');
      durHint.textContent =
        meta.license_tier === 'lifetime'
          ? 'Aktif selamanya (tanpa batas kedaluwarsa)'
          : `Berlaku ${meta.duration_days} hari · hingga ${formatDateID(meta.expires_at)}`;
    };

    const regenerateModalSerial = () => {
      if (!serialInp) return;
      serialInp.value = generateLicenseKeyCode(fmtSel ? fmtSel.value : 'alphanumeric', appSel ? appSel.value : 'toko');
    };

    if (regenBtn) regenBtn.addEventListener('click', regenerateModalSerial);
    if (fmtSel) fmtSel.addEventListener('change', regenerateModalSerial);

    if (colPick && colTxt) {
      colPick.addEventListener('input', () => {
        colTxt.value = colPick.value;
      });
      colTxt.addEventListener('input', () => {
        if (/^#[0-9a-fA-F]{6}$/.test(colTxt.value.trim())) colPick.value = colTxt.value.trim();
      });
    }

    if (durSel) {
      durSel.addEventListener('change', () => {
        if (durSel.value !== 'lifetime' && durSel.value !== 'custom' && customDaysInp && expInp) {
          const d = Number(durSel.value) || 365;
          customDaysInp.value = String(d);
          expInp.value = offsetDateISO(d);
        }
        updateModalDurationHint();
      });
    }
    if (customDaysInp && expInp) {
      customDaysInp.addEventListener('input', () => {
        const d = Math.max(1, Math.min(36500, Math.round(Number(customDaysInp.value) || 1)));
        expInp.value = offsetDateISO(d);
        updateModalDurationHint();
      });
      expInp.addEventListener('change', () => {
        const diff = diffDaysISO(todayISO(), expInp.value);
        if (diff > 0) customDaysInp.value = String(diff);
        updateModalDurationHint();
      });
    }

    if (appSel) {
      appSel.addEventListener('change', () => {
        if (priceInp && !isEdit) priceInp.value = String(getDefaultBuyoutPrice(appSel.value));
        if (!isEdit && fmtSel && fmtSel.value === 'alphanumeric') regenerateModalSerial();
      });
    }

    if (cloneSel) {
      cloneSel.addEventListener('change', () => {
        const t = API.getTenant(cloneSel.value);
        if (!t) return;
        if (brandInp) brandInp.value = t.name;
        if (appSel) appSel.value = t.app_type;
        if (waInp && t.settings && t.settings.admin_wa) waInp.value = t.settings.admin_wa;
        if (priceInp) priceInp.value = String(getDefaultBuyoutPrice(t.app_type));
        if (logoInp && t.settings && t.settings.logo && /^https?:\/\//i.test(t.settings.logo)) {
          logoInp.value = t.settings.logo;
        }
        if (fmtSel && fmtSel.value === 'alphanumeric') regenerateModalSerial();
      });
    }

    const refInputEl = document.getElementById('sa-wl-referred-code');
    const refPreviewEl = document.getElementById('sa-wl-ref-comm-preview');
    const priceInputEl = document.getElementById('sa-wl-buyout-price');
    const updateRefPreview = () => {
      if (!refPreviewEl || !refInputEl) return;
      const code = String(refInputEl.value || '').trim().toUpperCase();
      if (!code) {
        refPreviewEl.textContent = '';
        return;
      }
      const affs = typeof API.getAffiliates === 'function' ? API.getAffiliates() : [];
      const matched = affs.find((a) => String(a.code || '').toUpperCase() === code && a.status === 'active');
      if (!matched) {
        refPreviewEl.className = 'text-[11px] font-medium text-amber-700 break-words';
        refPreviewEl.textContent = `Kode "${code}" tidak ditemukan / belum aktif`;
        return;
      }
      const priceVal = Math.max(0, Number(priceInputEl ? priceInputEl.value : 0) || 0);
      const calc = typeof API.calculateAffiliateCommission === 'function'
        ? API.calculateAffiliateCommission('whitelabel', matched, priceVal)
        : { enabled: false, amount: 0, label: 'Nonaktif' };
      refPreviewEl.className = 'text-[11px] font-semibold text-emerald-700 break-words';
      refPreviewEl.textContent = calc.enabled
        ? `Mitra: ${matched.name} · Estimasi komisi ${formatRp(calc.amount)} (${calc.label})`
        : `Mitra: ${matched.name} · Komisi sedang nonaktif`;
    };
    if (refInputEl) {
      refInputEl.addEventListener('input', updateRefPreview);
      if (priceInputEl) priceInputEl.addEventListener('input', updateRefPreview);
      updateRefPreview();
    }

    const form = document.getElementById('sa-wl-license-form');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const cleanDomain = sanitizeDomain(fd.get('domain'));
        if (!cleanDomain) {
          UI.toast('Domain tidak valid. Contoh yang benar: kasir.namausaha.com', 'error');
          return;
        }

        const appType = String(fd.get('app_type') || 'toko').trim();
        const keyFormat = String(fd.get('key_format') || 'alphanumeric').toLowerCase() === 'uuid' ? 'uuid' : 'alphanumeric';
        const serialKey = String(fd.get('serial_key') || '').trim() || generateLicenseKeyCode(keyFormat, appType);
        const durPreset = String(fd.get('duration_preset') || 'lifetime');
        const durMeta = computeDurationConfig(
          durPreset,
          fd.get('custom_days'),
          durPreset === 'custom' ? fd.get('expires_at') : ''
        );

        const nextStatus = String(fd.get('status') || 'active');
        const record = {
          id: isEdit ? lic.id : 'wl-' + Date.now().toString(36),
          license_id: isEdit ? lic.license_id : 'MDG-WL-' + new Date().getFullYear() + '-' + String(Math.floor(1000 + Math.random() * 9000)),
          key_format: keyFormat,
          serial_key: serialKey,
          source_tenant_id: String(fd.get('source_tenant_id') || '').trim(),
          brand_name: String(fd.get('brand_name') || '').trim(),
          app_type: appType,
          domain: cleanDomain,
          buyer_name: String(fd.get('buyer_name') || '').trim(),
          buyer_wa: String(fd.get('buyer_wa') || '').trim(),
          support_wa: String(fd.get('support_wa') || '').trim(),
          buyout_price: Math.max(0, Math.round(Number(fd.get('buyout_price')) || 0)),
          referred_code: String(fd.get('referred_code') || '').trim().toUpperCase().replace(/[^A-Z0-9_-]+/g, '').slice(0, 20),
          license_tier: durMeta.license_tier,
          duration_days: durMeta.duration_days,
          expires_at: durMeta.expires_at,
          theme_color: sanitizeHexColor(fd.get('theme_color')),
          logo_url: sanitizeLogoUrl(String(fd.get('logo_url') || '').trim()),
          white_label: fd.get('white_label') === 'on',
          allow_localhost: fd.get('allow_localhost') === 'on',
          status: nextStatus,
          revision: isEdit ? (Number(lic.revision) || 1) + 1 : 1,
          issued_at: isEdit ? lic.issued_at || todayISO() : todayISO(),
          activated_at: nextStatus === 'active' ? (lic.activated_at || todayISO()) : lic.activated_at || null,
          updated_at: todayISO(),
        };

        try {
          const signed = await signLicenseRecord(record);
          record.license_key = signed.key;
          record.serial_key = signed.serial_key;
          record.key_format = signed.key_format;
          record.public_jwk = signed.publicJwk;
          record.key_id = signed.key_id;
          const savedRec = API.saveStandaloneLicense(record);
          UI_STATE.lastGeneratedId = record.id;
          UI.closeModal();
          UI.toast(
            isEdit
              ? `Lisensi ${record.license_id} diperbarui (Rev #${record.revision}) · Kode: ${record.serial_key}`
              : `Kunci lisensi ${formatKeyFormatLabel(record.key_format)} berhasil di-generate!`,
            'success'
          );
          if (typeof onSaved === 'function') onSaved(savedRec || record);
        } catch (err) {
          UI.toast('Gagal menandatangani kunci lisensi: ' + ((err && err.message) || 'Unknown error'), 'error');
        }
      });
    }
    refreshIcons();
  }

  function openLicenseSimulatorModal() {
    const appKeys = Object.keys(BUKAS_CONFIG.appMeta || {});
    UI.openModal(`
      <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h3 class="font-display font-bold text-base text-slate-900">Simulator Verifikasi Kunci Lisensi</h3>
            <p class="text-xs text-slate-500 mt-0.5">Uji kode lisensi UUID / AlphaNumeric atau token ECDSA P-256, domain &amp; masa aktif.</p>
          </div>
          <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>

        <form id="sa-wl-sim-form" class="p-6 space-y-4">
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Tempel Kode Lisensi (UUID / AlphaNumeric) atau Token MDIGI1...</label>
            <textarea id="sa-wl-sim-key" rows="3" required placeholder="MDG-TOKO-XXXX-XXXX-XXXX atau UUID v4 atau MDIGI1...." class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"></textarea>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Simulasi Domain Pengakses</label>
              <input type="text" id="sa-wl-sim-domain" placeholder="kasir.apoteksumbersehat.com" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Filter Paket Aplikasi</label>
              <select id="sa-wl-sim-app" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
                <option value="">Otomatis (Dari Kunci)</option>
                ${appKeys.map((k) => `<option value="${escapeHtml(k)}">${escapeHtml(BUKAS_CONFIG.appMeta[k].label)}</option>`).join('')}
              </select>
            </div>
          </div>

          <div id="sa-wl-sim-result" class="hidden"></div>

          <div class="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50">Tutup</button>
            <button type="submit" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800">
              <i data-lucide="shield-check" class="w-4 h-4"></i>
              Verifikasi Kunci
            </button>
          </div>
        </form>
      </div>
    `);

    const form = document.getElementById('sa-wl-sim-form');
    const resultEl = document.getElementById('sa-wl-sim-result');
    if (form && resultEl) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const keyStr = (document.getElementById('sa-wl-sim-key').value || '').trim();
        const simDom = (document.getElementById('sa-wl-sim-domain').value || '').trim();
        const simApp = (document.getElementById('sa-wl-sim-app').value || '').trim();
        const allLicenses = API.getStandaloneLicenses();
        const revokedIds = allLicenses.filter((l) => l.status === 'revoked').map((l) => l.license_id);

        const res = await verifyLicenseKey(keyStr, {
          currentHost: simDom,
          expectedAppType: simApp || undefined,
          revokedIds,
          registry: allLicenses,
        });

        resultEl.className = res.valid
          ? 'rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900 space-y-1.5'
          : 'rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900 space-y-1.5';
        resultEl.innerHTML = `
          <div class="font-bold flex items-center gap-1.5">
            <i data-lucide="${res.valid ? 'check-circle-2' : 'x-circle'}" class="w-4 h-4"></i>
            <span>${res.valid ? 'VERIFIKASI VALID (ECDSA P-256 TERAUTENTIKASI)' : 'VERIFIKASI GAGAL (' + escapeHtml(res.code) + ')'}</span>
          </div>
          <p class="leading-relaxed">${escapeHtml(res.message)}</p>
          ${
            res.payload
              ? `<div class="font-mono text-[11px] bg-white/80 rounded-lg p-2.5 border border-black/5 space-y-0.5 mt-2">
                  <div>ID: <strong>${escapeHtml(res.payload.id)}</strong> · Rev #${escapeHtml(String(res.payload.rev || 1))}</div>
                  ${res.payload.ser ? `<div>Kode (${escapeHtml(formatKeyFormatLabel(res.payload.fmt))}): <strong>${escapeHtml(res.payload.ser)}</strong></div>` : ''}
                  <div>Brand: ${escapeHtml(res.payload.brand)} · Paket: ${escapeHtml(res.payload.app)}</div>
                  <div>Domain: ${escapeHtml(res.payload.dom)} · White-Label: ${res.payload.wl ? 'Ya' : 'Tidak'}</div>
                  <div>Masa Aktif: ${res.payload.tier === 'lifetime' ? 'LIFETIME' : (res.payload.days ? escapeHtml(String(res.payload.days)) + ' Hari · ' : '') + 's.d. ' + escapeHtml(res.payload.exp || '-')}</div>
                </div>`
              : ''
          }
        `;
        refreshIcons();
      });
    }
    refreshIcons();
  }

  function buildLicenseWaHandover(lic) {
    const meta = (BUKAS_CONFIG.appMeta && BUKAS_CONFIG.appMeta[lic.app_type]) || { label: lic.app_type };
    const st = formatLicenseStatusMeta(lic);
    return [
      `Halo *${lic.buyer_name || 'Bapak/Ibu'}*,`,
      `Terima kasih telah memesan Paket Standalone White-Label *${lic.brand_name}* (${meta.label}).`,
      '',
      `• *ID Lisensi:* ${lic.license_id} (Rev #${Number(lic.revision) || 1})`,
      `• *Format Kunci:* ${formatKeyFormatLabel(lic.key_format)}`,
      `• *Domain Terikat:* ${lic.domain}`,
      `• *Masa Aktif:* ${formatDurationSummary(lic)}`,
      `• *Status Aktivasi:* ${st.label}`,
      '',
      `*Kode Lisensi Resmi:*`,
      lic.serial_key || '-',
      '',
      `*Token Kriptografi ECDSA (Alternatif Aktivasi):*`,
      lic.license_key || '(Menunggu penerbitan)',
      '',
      `Silakan unggah paket ZIP ke cPanel / Cloudflare Pages pada domain *${lic.domain}*, lalu masukkan kode atau token lisensi di atas saat pertama kali membuka aplikasi.`,
    ].join('\n');
  }

  function renderSuperAdminLicensesTab(container, { onMutate, onPreviewStandalone } = {}) {
    if (!container) return;
    const licenses = API.getStandaloneLicenses();
    const appKeys = Object.keys(BUKAS_CONFIG.appMeta || {});
    const platform = API.getPlatformConfig();

    // Auto-backfill serial_key & ECDSA signature on any seeded/legacy license records
    const needsSignOrSerial = licenses.filter(
      (l) => !l.serial_key || !l.license_key || !l.license_key.startsWith('MDIGI1.')
    );
    if (needsSignOrSerial.length > 0 && getSubtleCrypto()) {
      Promise.all(
        needsSignOrSerial.map(async (item) => {
          if (!item.key_format) item.key_format = 'alphanumeric';
          if (!item.serial_key) item.serial_key = generateLicenseKeyCode(item.key_format, item.app_type);
          const signed = await signLicenseRecord(item);
          item.license_key = signed.key;
          item.serial_key = signed.serial_key;
          item.key_format = signed.key_format;
          item.public_jwk = signed.publicJwk;
          item.key_id = signed.key_id;
          API.saveStandaloneLicense(item);
        })
      )
        .then(() => {
          renderSuperAdminLicensesTab(container, { onMutate, onPreviewStandalone });
        })
        .catch(() => {});
    }

    const totalCount = licenses.length;
    const activeCount = licenses.filter((l) => getEffectiveLicenseState(l) === 'active').length;
    const pendingCount = licenses.filter((l) => getEffectiveLicenseState(l) === 'pending').length;
    const revokedCount = licenses.filter((l) => getEffectiveLicenseState(l) === 'revoked').length;
    const expiredCount = licenses.filter((l) => getEffectiveLicenseState(l) === 'expired').length;
    const lifetimeActiveCount = licenses.filter((l) => l.license_tier === 'lifetime' && getEffectiveLicenseState(l) === 'active').length;
    const totalRevenue = licenses
      .filter((l) => l.status !== 'revoked')
      .reduce((s, l) => s + Number(l.buyout_price || 0), 0);

    const lastGeneratedRecord = UI_STATE.lastGeneratedId ? licenses.find((l) => l.id === UI_STATE.lastGeneratedId) : null;

    const getFilteredLicenses = () => {
      const q = UI_STATE.search.trim().toLowerCase();
      return licenses.filter((l) => {
        const eff = getEffectiveLicenseState(l);
        if (UI_STATE.statusFilter !== 'all' && eff !== UI_STATE.statusFilter) return false;
        if (UI_STATE.appFilter !== 'all' && l.app_type !== UI_STATE.appFilter) return false;
        if (q) {
          const meta = (BUKAS_CONFIG.appMeta && BUKAS_CONFIG.appMeta[l.app_type]) || { label: l.app_type };
          const hay = `${l.license_id} ${l.serial_key || ''} ${l.brand_name} ${l.domain} ${l.buyer_name} ${l.app_type} ${meta.label}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    };

    const renderLicenseListHtml = () => {
      const filtered = getFilteredLicenses();
      if (filtered.length === 0) {
        return `
          <div class="p-10 text-center space-y-2.5">
            <div class="text-sm font-bold text-slate-800">Tidak ada lisensi yang sesuai filter</div>
            <p class="text-xs text-slate-500 max-w-md mx-auto">Ubah pencarian atau filter status, atau gunakan panel <strong>Generate Kunci Lisensi</strong> di atas untuk menerbitkan kunci UUID / AlphaNumeric baru.</p>
          </div>
        `;
      }

      return `
        <div class="divide-y divide-slate-100">
          ${filtered
            .map((lic) => {
              const meta = (BUKAS_CONFIG.appMeta && BUKAS_CONFIG.appMeta[lic.app_type]) || { label: lic.app_type, short: lic.app_type };
              const st = formatLicenseStatusMeta(lic);
              const safeColor = sanitizeHexColor(lic.theme_color);
              const serialDisplay = lic.serial_key || 'Menyiapkan kode kunci...';
              const fmtLabel = formatKeyFormatLabel(lic.key_format);
              const durationLabel = formatDurationSummary(lic);
              const isSelectedActive = lic.status === 'active';
              const isSelectedPending = lic.status === 'pending';
              const isSelectedRevoked = lic.status === 'revoked';

              return `
                <div class="p-5 hover:bg-slate-50/50 transition-colors space-y-3.5">
                  <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                    <!-- Kolom 1: Brand, Paket Aplikasi & Domain -->
                    <div class="lg:col-span-5 flex items-start gap-3.5 min-w-0">
                      <div class="w-11 h-11 rounded-xl text-white font-display font-extrabold text-sm flex items-center justify-center shrink-0" style="background:${safeColor};">
                        ${escapeHtml(String(lic.brand_name || 'WL').slice(0, 2).toUpperCase())}
                      </div>
                      <div class="min-w-0 space-y-1">
                        <h3 class="font-display font-bold text-sm sm:text-base text-slate-900 break-words leading-snug">${escapeHtml(lic.brand_name)}</h3>
                        <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                          <span class="font-semibold text-slate-800">${escapeHtml(meta.label)}</span>
                          <span aria-hidden="true">·</span>
                          <span>${lic.white_label !== false ? 'Full White-Label' : 'Co-Brand'}</span>
                        </div>
                        <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span class="font-mono text-emerald-700 font-semibold break-all">${escapeHtml(lic.domain)}</span>
                          ${lic.allow_localhost ? '<span class="text-[11px] text-slate-400">(+localhost)</span>' : ''}
                          <span aria-hidden="true" class="text-slate-300">·</span>
                          <span class="text-slate-500 break-words">${escapeHtml(lic.buyer_name || '-')}</span>
                        </div>
                      </div>
                    </div>

                    <!-- Kolom 2: Identitas Lisensi, Durasi & Harga -->
                    <div class="lg:col-span-3 space-y-1 text-xs">
                      <div class="font-mono font-bold text-slate-900 tabular-nums">${escapeHtml(lic.license_id)} <span class="font-normal text-slate-400">· Rev #${Number(lic.revision) || 1}</span></div>
                      <div class="text-slate-600">${escapeHtml(durationLabel)}</div>
                      <div class="font-mono text-sm font-extrabold text-slate-900 tabular-nums">${formatRp(lic.buyout_price || 0)} <span class="font-sans text-[11px] font-normal text-slate-400">· Terbit ${formatDateID(lic.issued_at || todayISO())}</span></div>
                      ${
                        lic.referred_code
                          ? `<div class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-semibold font-mono">
                              Ref: ${escapeHtml(lic.referred_code)}${lic.affiliate_commission_amount ? ` · Komisi ${formatRp(lic.affiliate_commission_amount)}` : ''}
                            </div>`
                          : ''
                      }
                    </div>

                    <!-- Kolom 3: Manajemen Status Aktivasi -->
                    <div class="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col xl:flex-row sm:items-center lg:items-end xl:items-center justify-end gap-2.5">
                      <div class="text-left xl:text-right min-w-0">
                        <div class="inline-flex items-center gap-1.5 text-xs font-bold ${st.textCls}">
                          <i data-lucide="${st.icon}" class="w-3.5 h-3.5 shrink-0"></i>
                          <span>${escapeHtml(st.label)}</span>
                        </div>
                        <div class="text-[11px] text-slate-400 mt-0.5">
                          ${lic.activated_at ? `Aktif sejak ${formatDateID(lic.activated_at)}` : 'Belum diaktivasi'}
                        </div>
                      </div>

                      <div class="flex items-center gap-1.5 shrink-0">
                        <label class="sr-only" for="wl-status-${escapeHtml(lic.id)}">Ubah Status Aktivasi</label>
                        <select id="wl-status-${escapeHtml(lic.id)}" data-wl-status-select="${escapeHtml(lic.id)}" class="px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500">
                          <option value="active" ${isSelectedActive ? 'selected' : ''}>Status: Aktif</option>
                          <option value="pending" ${isSelectedPending ? 'selected' : ''}>Status: Pending</option>
                          <option value="revoked" ${isSelectedRevoked ? 'selected' : ''}>Status: Ditangguhkan</option>
                        </select>
                        <button type="button" data-wl-reissue="${escapeHtml(lic.id)}" class="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap" title="Generate ulang kode kunci & token ECDSA baru (Rev +1)">
                          <i data-lucide="refresh-cw" class="w-3.5 h-3.5 text-slate-500"></i>
                          Re-Issue
                        </button>
                      </div>
                    </div>
                  </div>

                  <!-- Baris Kode Kunci Lisensi (UUID/AlphaNumeric) & Aksi Paket -->
                  <div class="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-3 border-t border-slate-100">
                    <div class="flex flex-wrap sm:flex-nowrap items-center gap-2 min-w-0 bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2 flex-1 max-w-2xl">
                      <i data-lucide="key-round" class="w-3.5 h-3.5 text-emerald-600 shrink-0"></i>
                      <span class="text-[11px] font-semibold text-slate-500 shrink-0">${escapeHtml(fmtLabel)}</span>
                      <span aria-hidden="true" class="text-slate-300 shrink-0">·</span>
                      <code class="text-xs font-mono font-bold text-slate-900 break-all select-all">${escapeHtml(serialDisplay)}</code>
                      <div class="ml-auto flex items-center gap-1.5 shrink-0">
                        <button type="button" data-wl-copy-serial="${escapeHtml(lic.id)}" class="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-[11px] font-bold text-slate-800 hover:bg-slate-100 whitespace-nowrap">Salin Kode</button>
                        <button type="button" data-wl-copy-key="${escapeHtml(lic.id)}" class="px-2 py-1 rounded-md text-[11px] font-semibold text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 whitespace-nowrap" title="Salin Token Kriptografi ECDSA P-256 (MDIGI1...)">Token ECDSA</button>
                      </div>
                    </div>

                    <div class="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button type="button" data-wl-download-zip="${escapeHtml(lic.id)}" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors whitespace-nowrap">
                        <i data-lucide="package-check" class="w-3.5 h-3.5"></i>
                        Unduh ZIP
                      </button>
                      <button type="button" data-wl-preview="${escapeHtml(lic.id)}" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50 transition-colors whitespace-nowrap">
                        <i data-lucide="monitor-play" class="w-3.5 h-3.5 text-emerald-600"></i>
                        Preview
                      </button>
                      <button type="button" data-wl-wa="${escapeHtml(lic.id)}" class="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap" title="Kirim Kunci via WhatsApp">
                        <i data-lucide="message-circle" class="w-3.5 h-3.5 text-emerald-600"></i>
                        WA
                      </button>
                      <button type="button" data-wl-edit="${escapeHtml(lic.id)}" class="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap" title="Edit Brand, Paket, Durasi & Pengaturan">
                        <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                        Edit
                      </button>
                      <button type="button" data-wl-delete="${escapeHtml(lic.id)}" class="p-2 rounded-xl border border-slate-200 bg-white text-rose-600 hover:bg-rose-50" title="Hapus Lisensi">
                        <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                      </button>
                    </div>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    };

    const bindListEvents = (listScope) => {
      if (!listScope) return;
      listScope.querySelectorAll('[data-wl-copy-serial]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const lic = API.getStandaloneLicense(btn.getAttribute('data-wl-copy-serial'));
          if (!lic || !lic.serial_key) return;
          copyKeyToClipboard(lic.serial_key, `Kode lisensi (${formatKeyFormatLabel(lic.key_format)})`);
        });
      });

      listScope.querySelectorAll('[data-wl-copy-key]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const lic = API.getStandaloneLicense(btn.getAttribute('data-wl-copy-key'));
          if (!lic || !lic.license_key) return;
          copyKeyToClipboard(lic.license_key, `Token ECDSA ${lic.license_id}`);
        });
      });

      listScope.querySelectorAll('[data-wl-download-zip]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const lic = API.getStandaloneLicense(btn.getAttribute('data-wl-download-zip'));
          if (lic) downloadStandaloneZip(lic);
        });
      });

      listScope.querySelectorAll('[data-wl-preview]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const lic = API.getStandaloneLicense(btn.getAttribute('data-wl-preview'));
          if (lic && typeof onPreviewStandalone === 'function') {
            onPreviewStandalone(lic);
          }
        });
      });

      listScope.querySelectorAll('[data-wl-status-select]').forEach((sel) => {
        sel.addEventListener('change', () => {
          const lic = API.getStandaloneLicense(sel.getAttribute('data-wl-status-select'));
          if (!lic) return;
          const nextStatus = sel.value;
          lic.status = nextStatus;
          if (nextStatus === 'active' && !lic.activated_at) {
            lic.activated_at = todayISO();
          }
          lic.updated_at = todayISO();
          API.saveStandaloneLicense(lic);
          const msgMap = {
            active: `Lisensi ${lic.license_id} berhasil DIAKTIFKAN.`,
            pending: `Lisensi ${lic.license_id} diubah ke status Menunggu Aktivasi.`,
            revoked: `Lisensi ${lic.license_id} telah DITANGGUHKAN.`,
          };
          UI.toast(msgMap[nextStatus] || 'Status lisensi diperbarui.', nextStatus === 'active' ? 'success' : 'warning');
          if (typeof onMutate === 'function') onMutate();
          else renderSuperAdminLicensesTab(container, { onMutate, onPreviewStandalone });
        });
      });

      listScope.querySelectorAll('[data-wl-reissue]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const lic = API.getStandaloneLicense(btn.getAttribute('data-wl-reissue'));
          if (!lic) return;
          try {
            const fmt = String(lic.key_format || 'alphanumeric').toLowerCase() === 'uuid' ? 'uuid' : 'alphanumeric';
            lic.key_format = fmt;
            lic.serial_key = generateLicenseKeyCode(fmt, lic.app_type);
            lic.revision = (Number(lic.revision) || 1) + 1;
            lic.updated_at = todayISO();
            const signed = await signLicenseRecord(lic);
            lic.license_key = signed.key;
            lic.serial_key = signed.serial_key;
            lic.public_jwk = signed.publicJwk;
            lic.key_id = signed.key_id;
            API.saveStandaloneLicense(lic);
            UI_STATE.lastGeneratedId = lic.id;
            UI.toast(`Kunci baru ${lic.serial_key} (Rev #${lic.revision}) berhasil diterbitkan!`, 'success');
            if (typeof onMutate === 'function') onMutate();
            else renderSuperAdminLicensesTab(container, { onMutate, onPreviewStandalone });
          } catch (err) {
            UI.toast('Gagal re-issue kunci lisensi: ' + ((err && err.message) || 'Unknown error'), 'error');
          }
        });
      });

      listScope.querySelectorAll('[data-wl-wa]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const lic = API.getStandaloneLicense(btn.getAttribute('data-wl-wa'));
          if (!lic) return;
          UI.openWaModal({
            phone: lic.buyer_wa || '',
            recipientName: lic.buyer_name || lic.brand_name,
            title: `Kirim Kunci Lisensi — ${lic.brand_name}`,
            message: buildLicenseWaHandover(lic),
          });
        });
      });

      listScope.querySelectorAll('[data-wl-edit]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const lic = API.getStandaloneLicense(btn.getAttribute('data-wl-edit'));
          if (!lic) return;
          openLicenseEditorModal(lic, {
            onSaved: () => {
              if (typeof onMutate === 'function') onMutate();
              else renderSuperAdminLicensesTab(container, { onMutate, onPreviewStandalone });
            },
          });
        });
      });

      listScope.querySelectorAll('[data-wl-delete]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const lic = API.getStandaloneLicense(btn.getAttribute('data-wl-delete'));
          if (!lic) return;
          openDeleteConfirmModal(lic, () => {
            API.deleteStandaloneLicense(lic.id);
            if (UI_STATE.lastGeneratedId === lic.id) UI_STATE.lastGeneratedId = '';
            UI.toast(`Lisensi ${lic.license_id} telah dihapus.`, 'info');
            if (typeof onMutate === 'function') onMutate();
            else renderSuperAdminLicensesTab(container, { onMutate, onPreviewStandalone });
          });
        });
      });
    };

    const defaultGenApp = 'toko';
    const defaultGenFormat = 'alphanumeric';
    const defaultGenSerial = generateLicenseKeyCode(defaultGenFormat, defaultGenApp);
    const defaultGenPrice = getDefaultBuyoutPrice(defaultGenApp);
    const defaultGenPreset = '365';
    const defaultGenExp = offsetDateISO(365);

    container.innerHTML = `
      <div class="space-y-5">
        <!-- 1. KPI RINGKASAN LISENSI STANDALONE WHITE-LABEL -->
        <section class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
          <div class="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5">
            <div class="text-xs font-medium text-slate-500 leading-snug">Lisensi Aktif</div>
            <div class="font-mono text-2xl font-extrabold text-emerald-600 tabular-nums mt-2">${activeCount} <span class="text-sm font-sans font-medium text-slate-400">/ ${totalCount}</span></div>
            <div class="text-xs text-slate-500 mt-1.5 leading-snug">${lifetimeActiveCount} Lifetime · ${Math.max(0, activeCount - lifetimeActiveCount)} Berjangka</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5">
            <div class="text-xs font-medium text-slate-500 leading-snug">Menunggu Aktivasi</div>
            <div class="font-mono text-2xl font-extrabold ${pendingCount > 0 ? 'text-amber-600' : 'text-slate-900'} tabular-nums mt-2">${pendingCount}</div>
            <div class="text-xs text-slate-500 mt-1.5 leading-snug">Siap diaktifkan 1-klik</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5">
            <div class="text-xs font-medium text-slate-500 leading-snug">Ditangguhkan / Expired</div>
            <div class="font-mono text-2xl font-extrabold ${revokedCount + expiredCount > 0 ? 'text-rose-600' : 'text-slate-900'} tabular-nums mt-2">${revokedCount + expiredCount}</div>
            <div class="text-xs text-slate-500 mt-1.5 leading-snug">${revokedCount} ditangguhkan · ${expiredCount} kedaluwarsa</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5">
            <div class="text-xs font-medium text-slate-500 leading-snug">Total Nilai Lisensi</div>
            <div class="font-mono text-2xl font-extrabold text-slate-900 tabular-nums mt-2">${formatRp(totalRevenue)}</div>
            <div class="text-xs text-slate-500 mt-1.5 leading-snug">Penjualan paket standalone</div>
          </div>
        </section>

        <!-- 2. STUDIO GENERATE KUNCI LISENSI (UUID / ALPHANUMERIC + ECDSA P-256) -->
        <section class="bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="font-display font-bold text-sm sm:text-base text-slate-900">Generate Kunci Lisensi (UUID / AlphaNumeric)</h2>
              <p class="text-xs text-slate-500 mt-0.5">Pilih paket aplikasi, format kunci (AlphaNumeric / UUID v4), dan durasi masa aktif lisensi — otomatis ditandatangani ECDSA P-256.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2 shrink-0">
              <button type="button" id="sa-wl-open-sim-btn" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50 whitespace-nowrap">
                <i data-lucide="scan-search" class="w-3.5 h-3.5 text-emerald-600"></i>
                Uji Kunci
              </button>
              <button type="button" id="sa-wl-new-license-btn" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50 whitespace-nowrap">
                <i data-lucide="sliders-horizontal" class="w-3.5 h-3.5 text-slate-500"></i>
                Mode Lengkap / Klon Tenant
              </button>
              <button type="button" id="sa-wl-toggle-gen-btn" class="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-900 hover:bg-slate-100 whitespace-nowrap">
                <i data-lucide="${UI_STATE.showGenerator ? 'chevron-up' : 'chevron-down'}" class="w-4 h-4"></i>
                ${UI_STATE.showGenerator ? 'Sembunyikan' : 'Tampilkan'}
              </button>
            </div>
          </div>

          ${
            UI_STATE.showGenerator
              ? `
            <form id="sa-wl-quick-gen-form" class="p-5 space-y-4">
              <!-- Baris 1: Paket Aplikasi, Brand, Domain, Pembeli -->
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5">
                <div class="lg:col-span-3">
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Paket Aplikasi *</label>
                  <select name="app_type" id="sa-wl-qgen-app" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
                    ${appKeys
                      .map((k) => `<option value="${escapeHtml(k)}" ${k === defaultGenApp ? 'selected' : ''}>${escapeHtml(BUKAS_CONFIG.appMeta[k].label)}</option>`)
                      .join('')}
                  </select>
                </div>
                <div class="lg:col-span-3">
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Brand White-Label *</label>
                  <input type="text" name="brand_name" required placeholder="Contoh: Toko Berkah / SMA 1" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
                <div class="lg:col-span-3">
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Domain Tujuan *</label>
                  <input type="text" name="domain" required placeholder="app.usahasaya.com" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
                <div class="lg:col-span-3">
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Pembeli / Instansi *</label>
                  <input type="text" name="buyer_name" required placeholder="Nama klien / sekolah" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
              </div>

              <!-- Baris 2: Format Kunci (AlphaNumeric/UUID), Pratinjau Kunci + Acak, & Durasi Masa Aktif -->
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5 pt-1">
                <div class="lg:col-span-3">
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Format Kunci Lisensi *</label>
                  <select name="key_format" id="sa-wl-qgen-format" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
                    <option value="alphanumeric" selected>AlphaNumeric (MDG-APP-XXXX)</option>
                    <option value="uuid">UUID v4 (Standar 36 Karakter)</option>
                  </select>
                </div>

                <div class="lg:col-span-5">
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Pratinjau Kunci Lisensi (CSPRNG)</label>
                  <div class="flex items-center gap-1.5">
                    <input type="text" name="serial_key" id="sa-wl-qgen-serial" required value="${escapeHtml(defaultGenSerial)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm font-mono font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                    <button type="button" id="sa-wl-qgen-regen-btn" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50 shrink-0 whitespace-nowrap" title="Generate kode baru secara acak">
                      <i data-lucide="shuffle" class="w-3.5 h-3.5 text-emerald-600"></i>
                      Acak
                    </button>
                  </div>
                </div>

                <div class="lg:col-span-4">
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Durasi Masa Aktif *</label>
                  <select name="duration_preset" id="sa-wl-qgen-duration" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
                    ${DURATION_PRESETS.map((p) => `<option value="${escapeHtml(p.value)}" ${p.value === defaultGenPreset ? 'selected' : ''}>${escapeHtml(p.label)}</option>`).join('')}
                  </select>
                  <div id="sa-wl-qgen-dur-hint" class="text-[11px] font-medium text-emerald-700 mt-1">Berlaku 365 hari · hingga ${formatDateID(defaultGenExp)}</div>
                </div>
              </div>

              <!-- Baris Kustom Durasi (muncul saat memilih Kustom) -->
              <div id="sa-wl-qgen-custom-dur-wrap" class="hidden grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5 rounded-xl bg-slate-50 border border-slate-200/80 p-3.5">
                <div class="lg:col-span-4">
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Jumlah Hari Aktif (Kustom)</label>
                  <input type="number" name="custom_days" id="sa-wl-qgen-custom-days" min="1" max="36500" value="365" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
                <div class="lg:col-span-4">
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Atau Pilih Tanggal Kedaluwarsa</label>
                  <input type="date" name="custom_expires_at" id="sa-wl-qgen-custom-date" value="${escapeHtml(defaultGenExp)}" class="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
                <div class="lg:col-span-4 flex items-center text-xs text-slate-500">
                  Isi jumlah hari atau pilih tanggal langsung — keduanya otomatis tersinkronisasi saat kunci diterbitkan.
                </div>
              </div>

              <!-- Baris 3: WhatsApp, Status, Harga Lisensi Tetap & Tombol Generate -->
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5 pt-1">
                <div class="lg:col-span-3">
                  <label class="block text-xs font-semibold text-slate-700 mb-1">WhatsApp Pembeli</label>
                  <input type="tel" name="buyer_wa" placeholder="62812xxxxxxxx" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
                <div class="lg:col-span-3">
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Status Awal</label>
                  <select name="status" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
                    <option value="active">Aktif Langsung</option>
                    <option value="pending">Pending</option>
                  </select>
                </div>
                <div class="lg:col-span-3">
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Harga Lisensi (Rp)</label>
                  <input type="number" name="buyout_price" id="sa-wl-qgen-price" min="0" step="1000" value="${defaultGenPrice}" required class="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-mono font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
                <div class="lg:col-span-3 flex items-end">
                  <button type="submit" class="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors whitespace-nowrap">
                    <i data-lucide="key-round" class="w-4 h-4 shrink-0"></i>
                    Generate &amp; Simpan Lisensi
                  </button>
                </div>
                <div class="sm:col-span-2 lg:col-span-12 pt-1 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center gap-2">
                  <label class="text-xs font-semibold text-slate-600 shrink-0" for="sa-wl-qgen-ref">Kode Affiliate (Opsional):</label>
                  <input type="text" name="referred_code" id="sa-wl-qgen-ref" list="sa-wl-qgen-aff-list" maxlength="20" placeholder="Contoh: BUDIWL" class="sm:w-48 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-mono font-bold uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                  <span id="sa-wl-qgen-ref-preview" class="text-[11px] text-emerald-700 font-medium break-words"></span>
                  <datalist id="sa-wl-qgen-aff-list">
                    ${(typeof API.getAffiliates === 'function' ? API.getAffiliates().filter((a) => a.status === 'active') : [])
                      .map((a) => `<option value="${escapeHtml(a.code)}">${escapeHtml(a.name)}</option>`)
                      .join('')}
                  </datalist>
                </div>
              </div>
            </form>
          `
              : ''
          }

          ${
            lastGeneratedRecord && lastGeneratedRecord.serial_key
              ? `
            <div class="px-5 py-4 bg-emerald-50/70 border-t border-emerald-200 space-y-2.5">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="text-xs text-emerald-950">
                  <span class="font-bold">Kunci Lisensi Siap Digunakan (${escapeHtml(formatKeyFormatLabel(lastGeneratedRecord.key_format))}):</span>
                  <span class="font-mono font-bold ml-1">${escapeHtml(lastGeneratedRecord.license_id)}</span>
                  <span class="mx-1">·</span>
                  <span>${escapeHtml(lastGeneratedRecord.brand_name)}</span>
                  <span class="mx-1">·</span>
                  <span class="font-medium">${escapeHtml(formatDurationSummary(lastGeneratedRecord))}</span>
                </div>
                <button type="button" id="sa-wl-dismiss-last-btn" class="text-xs font-semibold text-emerald-800 hover:text-emerald-950">Tutup</button>
              </div>
              <div class="flex flex-col md:flex-row md:items-center gap-2">
                <input type="text" readonly value="${escapeHtml(lastGeneratedRecord.serial_key)}" class="flex-1 px-3.5 py-2.5 rounded-xl border border-emerald-200 bg-white font-mono text-xs sm:text-sm font-bold text-slate-900 select-all" />
                <div class="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button type="button" id="sa-wl-copy-last-serial-btn" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 whitespace-nowrap">
                    <i data-lucide="copy" class="w-3.5 h-3.5"></i>
                    Salin Kode
                  </button>
                  <button type="button" id="sa-wl-copy-last-btn" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50 whitespace-nowrap">
                    <i data-lucide="shield-check" class="w-3.5 h-3.5 text-emerald-600"></i>
                    Token ECDSA
                  </button>
                  <button type="button" id="sa-wl-zip-last-btn" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 whitespace-nowrap">
                    <i data-lucide="package-check" class="w-3.5 h-3.5"></i>
                    Unduh ZIP
                  </button>
                  <button type="button" id="sa-wl-wa-last-btn" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-300 bg-white text-emerald-900 text-xs font-bold hover:bg-emerald-50 whitespace-nowrap">
                    <i data-lucide="message-circle" class="w-3.5 h-3.5 text-emerald-600"></i>
                    Kirim WA
                  </button>
                </div>
              </div>
            </div>
          `
              : ''
          }
        </section>

        <!-- 3. DAFTAR LISENSI AKTIF & MANAJEMEN STATUS AKTIVASI -->
        <section class="bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-100 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div>
              <h2 class="font-display font-bold text-sm sm:text-base text-slate-900">Daftar Lisensi &amp; Manajemen Status Aktivasi</h2>
              <p class="text-xs text-slate-500 mt-0.5">Pantau lisensi aktif, ubah status aktivasi, re-issue kunci baru, atau unduh paket ZIP siap unggah.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <div class="relative">
                <i data-lucide="search" class="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
                <input type="text" id="sa-wl-search" value="${escapeHtml(UI_STATE.search)}" placeholder="Cari kode, ID, brand, domain..." class="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs w-48 sm:w-56 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
              <select id="sa-wl-app-filter" class="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500">
                <option value="all" ${UI_STATE.appFilter === 'all' ? 'selected' : ''}>Semua Aplikasi</option>
                ${appKeys
                  .map((k) => `<option value="${escapeHtml(k)}" ${UI_STATE.appFilter === k ? 'selected' : ''}>${escapeHtml(BUKAS_CONFIG.appMeta[k].short)}</option>`)
                  .join('')}
              </select>
              <button type="button" id="sa-wl-export-csv-btn" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap">
                <i data-lucide="download" class="w-3.5 h-3.5 text-slate-500"></i>
                CSV
              </button>
            </div>
          </div>

          <!-- Segmented Status Filter Bar -->
          <div class="px-5 py-2.5 border-b border-slate-100 bg-slate-50/50 flex flex-wrap items-center gap-1.5 text-xs">
            ${[
              { id: 'all', label: 'Semua', count: totalCount },
              { id: 'active', label: 'Aktif', count: activeCount },
              { id: 'pending', label: 'Pending', count: pendingCount },
              { id: 'revoked', label: 'Ditangguhkan', count: revokedCount },
              { id: 'expired', label: 'Kedaluwarsa', count: expiredCount },
            ]
              .map(
                (f) => `
              <button type="button" data-wl-filter="${f.id}" class="px-3 py-1.5 rounded-lg font-semibold transition-colors whitespace-nowrap ${
                UI_STATE.statusFilter === f.id ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
              }">${f.label} <span class="font-mono tabular-nums ml-1 ${UI_STATE.statusFilter === f.id ? 'text-slate-300' : 'text-slate-400'}">${f.count}</span></button>`
              )
              .join('')}
          </div>

          <div id="sa-wl-list-mount">
            ${renderLicenseListHtml()}
          </div>
        </section>
      </div>
    `;

    // Bind quick generator events (app package, UUID/AlphaNumeric format, regenerate, duration presets & custom sync)
    const qgenApp = document.getElementById('sa-wl-qgen-app');
    const qgenFormat = document.getElementById('sa-wl-qgen-format');
    const qgenSerial = document.getElementById('sa-wl-qgen-serial');
    const qgenRegenBtn = document.getElementById('sa-wl-qgen-regen-btn');
    const qgenPrice = document.getElementById('sa-wl-qgen-price');
    const qgenDur = document.getElementById('sa-wl-qgen-duration');
    const qgenDurHint = document.getElementById('sa-wl-qgen-dur-hint');
    const qgenCustomWrap = document.getElementById('sa-wl-qgen-custom-dur-wrap');
    const qgenCustomDays = document.getElementById('sa-wl-qgen-custom-days');
    const qgenCustomDate = document.getElementById('sa-wl-qgen-custom-date');

    const regenQuickSerial = () => {
      if (!qgenSerial) return;
      qgenSerial.value = generateLicenseKeyCode(qgenFormat ? qgenFormat.value : 'alphanumeric', qgenApp ? qgenApp.value : 'toko');
    };

    const updateQuickDurHint = () => {
      if (!qgenDur || !qgenDurHint) return;
      const preset = qgenDur.value;
      if (qgenCustomWrap) qgenCustomWrap.classList.toggle('hidden', preset !== 'custom');
      const meta = computeDurationConfig(
        preset,
        qgenCustomDays ? qgenCustomDays.value : 365,
        preset === 'custom' && qgenCustomDate ? qgenCustomDate.value : ''
      );
      qgenDurHint.textContent =
        meta.license_tier === 'lifetime'
          ? 'Aktif selamanya (tanpa batas kedaluwarsa)'
          : `Berlaku ${meta.duration_days} hari · hingga ${formatDateID(meta.expires_at)}`;
    };

    if (qgenApp) {
      qgenApp.addEventListener('change', () => {
        if (qgenPrice) qgenPrice.value = String(getDefaultBuyoutPrice(qgenApp.value));
        if (!qgenFormat || qgenFormat.value === 'alphanumeric') regenQuickSerial();
      });
    }
    if (qgenFormat) qgenFormat.addEventListener('change', regenQuickSerial);
    if (qgenRegenBtn) qgenRegenBtn.addEventListener('click', regenQuickSerial);

    if (qgenDur) {
      qgenDur.addEventListener('change', () => {
        if (qgenDur.value !== 'lifetime' && qgenDur.value !== 'custom' && qgenCustomDays && qgenCustomDate) {
          const d = Number(qgenDur.value) || 365;
          qgenCustomDays.value = String(d);
          qgenCustomDate.value = offsetDateISO(d);
        }
        updateQuickDurHint();
      });
    }
    if (qgenCustomDays && qgenCustomDate) {
      qgenCustomDays.addEventListener('input', () => {
        const d = Math.max(1, Math.min(36500, Math.round(Number(qgenCustomDays.value) || 1)));
        qgenCustomDate.value = offsetDateISO(d);
        updateQuickDurHint();
      });
      qgenCustomDate.addEventListener('change', () => {
        const diff = diffDaysISO(todayISO(), qgenCustomDate.value);
        if (diff > 0) qgenCustomDays.value = String(diff);
        updateQuickDurHint();
      });
    }

    const qgenRefInput = document.getElementById('sa-wl-qgen-ref');
    const qgenRefPreview = document.getElementById('sa-wl-qgen-ref-preview');
    const qgenPriceInput = document.getElementById('sa-wl-qgen-price');
    const updateQgenRefPreview = () => {
      if (!qgenRefPreview || !qgenRefInput) return;
      const code = String(qgenRefInput.value || '').trim().toUpperCase();
      if (!code) {
        qgenRefPreview.textContent = '';
        return;
      }
      const affs = typeof API.getAffiliates === 'function' ? API.getAffiliates() : [];
      const matched = affs.find((a) => String(a.code || '').toUpperCase() === code && a.status === 'active');
      if (!matched) {
        qgenRefPreview.className = 'text-[11px] text-amber-700 font-medium break-words';
        qgenRefPreview.textContent = `Kode "${code}" tidak ditemukan / belum aktif`;
        return;
      }
      const pVal = Math.max(0, Number(qgenPriceInput ? qgenPriceInput.value : 0) || 0);
      const calc = typeof API.calculateAffiliateCommission === 'function'
        ? API.calculateAffiliateCommission('whitelabel', matched, pVal)
        : { enabled: false, amount: 0, label: 'Nonaktif' };
      qgenRefPreview.className = 'text-[11px] text-emerald-700 font-semibold break-words';
      qgenRefPreview.textContent = calc.enabled
        ? `Mitra: ${matched.name} · Estimasi komisi ${formatRp(calc.amount)} (${calc.label})`
        : `Mitra: ${matched.name} · Komisi sedang nonaktif`;
    };
    if (qgenRefInput) {
      qgenRefInput.addEventListener('input', updateQgenRefPreview);
      if (qgenPriceInput) qgenPriceInput.addEventListener('input', updateQgenRefPreview);
    }

    const qgenForm = document.getElementById('sa-wl-quick-gen-form');
    if (qgenForm) {
      qgenForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(qgenForm);
        const cleanDomain = sanitizeDomain(fd.get('domain'));
        if (!cleanDomain) {
          UI.toast('Domain tidak valid. Contoh yang benar: app.usahasaya.com', 'error');
          return;
        }
        const appType = String(fd.get('app_type') || 'toko').trim();
        const keyFormat = String(fd.get('key_format') || 'alphanumeric').toLowerCase() === 'uuid' ? 'uuid' : 'alphanumeric';
        const serialKey = String(fd.get('serial_key') || '').trim() || generateLicenseKeyCode(keyFormat, appType);
        const durPreset = String(fd.get('duration_preset') || '365');
        const durMeta = computeDurationConfig(
          durPreset,
          fd.get('custom_days'),
          durPreset === 'custom' ? fd.get('custom_expires_at') : ''
        );
        const statusVal = String(fd.get('status') || 'active');

        const record = {
          id: 'wl-' + Date.now().toString(36),
          license_id: 'MDG-WL-' + new Date().getFullYear() + '-' + String(Math.floor(1000 + Math.random() * 9000)),
          key_format: keyFormat,
          serial_key: serialKey,
          source_tenant_id: '',
          brand_name: String(fd.get('brand_name') || '').trim(),
          app_type: appType,
          domain: cleanDomain,
          buyer_name: String(fd.get('buyer_name') || '').trim(),
          buyer_wa: String(fd.get('buyer_wa') || '').trim(),
          support_wa: platform.owner_wa || '',
          buyout_price: Math.max(0, Math.round(Number(fd.get('buyout_price')) || 0)),
          referred_code: String(fd.get('referred_code') || '').trim().toUpperCase().replace(/[^A-Z0-9_-]+/g, '').slice(0, 20),
          license_tier: durMeta.license_tier,
          duration_days: durMeta.duration_days,
          expires_at: durMeta.expires_at,
          theme_color: '#059669',
          logo_url: '',
          white_label: true,
          allow_localhost: true,
          status: statusVal,
          revision: 1,
          issued_at: todayISO(),
          activated_at: statusVal === 'active' ? todayISO() : null,
          updated_at: todayISO(),
        };

        try {
          const signed = await signLicenseRecord(record);
          record.license_key = signed.key;
          record.serial_key = signed.serial_key;
          record.key_format = signed.key_format;
          record.public_jwk = signed.publicJwk;
          record.key_id = signed.key_id;
          API.saveStandaloneLicense(record);
          UI_STATE.lastGeneratedId = record.id;
          UI.toast(`Kunci ${formatKeyFormatLabel(record.key_format)} (${record.serial_key}) berhasil di-generate!`, 'success');
          if (typeof onMutate === 'function') onMutate();
          else renderSuperAdminLicensesTab(container, { onMutate, onPreviewStandalone });
        } catch (err) {
          UI.toast('Gagal menandatangani kunci lisensi: ' + ((err && err.message) || 'Unknown error'), 'error');
        }
      });
    }

    const toggleGenBtn = document.getElementById('sa-wl-toggle-gen-btn');
    if (toggleGenBtn) {
      toggleGenBtn.addEventListener('click', () => {
        UI_STATE.showGenerator = !UI_STATE.showGenerator;
        renderSuperAdminLicensesTab(container, { onMutate, onPreviewStandalone });
      });
    }

    // Bind freshly generated key strip actions
    const dismissLastBtn = document.getElementById('sa-wl-dismiss-last-btn');
    if (dismissLastBtn) {
      dismissLastBtn.addEventListener('click', () => {
        UI_STATE.lastGeneratedId = '';
        renderSuperAdminLicensesTab(container, { onMutate, onPreviewStandalone });
      });
    }
    const copyLastSerialBtn = document.getElementById('sa-wl-copy-last-serial-btn');
    if (copyLastSerialBtn && lastGeneratedRecord) {
      copyLastSerialBtn.addEventListener('click', () =>
        copyKeyToClipboard(lastGeneratedRecord.serial_key, `Kode lisensi (${formatKeyFormatLabel(lastGeneratedRecord.key_format)})`)
      );
    }
    const copyLastBtn = document.getElementById('sa-wl-copy-last-btn');
    if (copyLastBtn && lastGeneratedRecord) {
      copyLastBtn.addEventListener('click', () =>
        copyKeyToClipboard(lastGeneratedRecord.license_key, `Token ECDSA ${lastGeneratedRecord.license_id}`)
      );
    }
    const zipLastBtn = document.getElementById('sa-wl-zip-last-btn');
    if (zipLastBtn && lastGeneratedRecord) {
      zipLastBtn.addEventListener('click', () => downloadStandaloneZip(lastGeneratedRecord));
    }
    const waLastBtn = document.getElementById('sa-wl-wa-last-btn');
    if (waLastBtn && lastGeneratedRecord) {
      waLastBtn.addEventListener('click', () => {
        UI.openWaModal({
          phone: lastGeneratedRecord.buyer_wa || '',
          recipientName: lastGeneratedRecord.buyer_name || lastGeneratedRecord.brand_name,
          title: `Kirim Kunci Lisensi — ${lastGeneratedRecord.brand_name}`,
          message: buildLicenseWaHandover(lastGeneratedRecord),
        });
      });
    }

    // Bind search & filters (search updates only list mount to preserve input cursor focus!)
    const listMount = document.getElementById('sa-wl-list-mount');
    bindListEvents(listMount);

    const searchEl = document.getElementById('sa-wl-search');
    if (searchEl && listMount) {
      searchEl.addEventListener('input', () => {
        UI_STATE.search = searchEl.value;
        listMount.innerHTML = renderLicenseListHtml();
        bindListEvents(listMount);
        refreshIcons();
      });
    }

    const appFilterEl = document.getElementById('sa-wl-app-filter');
    if (appFilterEl && listMount) {
      appFilterEl.addEventListener('change', () => {
        UI_STATE.appFilter = appFilterEl.value;
        listMount.innerHTML = renderLicenseListHtml();
        bindListEvents(listMount);
        refreshIcons();
      });
    }

    container.querySelectorAll('[data-wl-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        UI_STATE.statusFilter = btn.getAttribute('data-wl-filter');
        renderSuperAdminLicensesTab(container, { onMutate, onPreviewStandalone });
      });
    });

    const csvBtn = document.getElementById('sa-wl-export-csv-btn');
    if (csvBtn) {
      csvBtn.addEventListener('click', () => exportLicensesCsv(getFilteredLicenses()));
    }

    const newBtn = document.getElementById('sa-wl-new-license-btn');
    if (newBtn) {
      newBtn.addEventListener('click', () => {
        openLicenseEditorModal(null, {
          onSaved: () => {
            if (typeof onMutate === 'function') onMutate();
            else renderSuperAdminLicensesTab(container, { onMutate, onPreviewStandalone });
          },
        });
      });
    }

    const simBtn = document.getElementById('sa-wl-open-sim-btn');
    if (simBtn) {
      simBtn.addEventListener('click', () => openLicenseSimulatorModal());
    }

    refreshIcons();
  }

  global.AppWhiteLabel = {
    APP_SCRIPT_MAP,
    APP_KEY_PREFIX,
    DURATION_PRESETS,
    generateUuidV4,
    generateAlphaNumericKey,
    generateLicenseKeyCode,
    computeDurationConfig,
    formatDurationSummary,
    sanitizeDomain,
    sanitizeHexColor,
    ensureSigningKeyPair,
    getPublicKeyJwk,
    signLicenseRecord,
    verifyLicenseKey,
    createZipUint8Array,
    buildStandalonePackageFiles,
    downloadStandaloneZip,
    getActiveStandaloneConfig,
    getSavedStandaloneKey,
    saveStandaloneKey,
    verifyStandaloneRuntime,
    renderActivationGate,
    openLicenseEditorModal,
    openLicenseSimulatorModal,
    renderSuperAdminLicensesTab,
  };
})(window);
