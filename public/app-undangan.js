(function (global) {
  'use strict';

  const THEMES = {
    'royal-ivory': {
      id: 'royal-ivory',
      label: 'Royal Ivory & Gold',
      desc: 'Krem hangat & bingkai emas klasik — ideal untuk Pernikahan Elegan',
      bg: '#FAF7F0',
      surface: '#FFFFFF',
      border: '#C5A059',
      accent: '#9A742B',
      text: '#1F2421',
      muted: '#5D635E',
      badgeBg: '#F3EAD6',
      badgeText: '#7D5C1E',
      darkCard: false,
    },
    'emerald-nusantara': {
      id: 'emerald-nusantara',
      label: 'Emerald Nusantara',
      desc: 'Hijau zamrud klasik & aksen emas — ideal untuk Akad, Adat & Halal Bihalal',
      bg: '#0E2F26',
      surface: '#143D32',
      border: '#D4AF37',
      accent: '#E2C26B',
      text: '#F7F4EC',
      muted: '#B8CEC5',
      badgeBg: '#1C5142',
      badgeText: '#F0D890',
      darkCard: true,
    },
    'midnight-gala': {
      id: 'midnight-gala',
      label: 'Midnight Navy & Gold',
      desc: 'Biru malam mewah & aksen sampanye — ideal untuk Resepsi & Gala Dinner',
      bg: '#0F172A',
      surface: '#17233B',
      border: '#D4AF37',
      accent: '#E5C468',
      text: '#F8FAFC',
      muted: '#94A3B8',
      badgeBg: '#1E293B',
      badgeText: '#F0D890',
      darkCard: true,
    },
    'resmi-instansi': {
      id: 'resmi-instansi',
      label: 'Surat Resmi Instansi',
      desc: 'Putih formal ber-Kop Surat, Nomor Surat, Perihal & Tanda Tangan Pejabat',
      bg: '#FFFFFF',
      surface: '#F8FAFC',
      border: '#1E3A5F',
      accent: '#0F294A',
      text: '#0F172A',
      muted: '#475569',
      badgeBg: '#E8EFF7',
      badgeText: '#1E3A5F',
      darkCard: false,
    },
  };

  function getTheme(themeId) {
    return THEMES[themeId] || THEMES['royal-ivory'];
  }

  function sanitizeImgUrl(url) {
    const raw = String(url || '').trim();
    if (!raw) return '';
    if (/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(raw)) return raw;
    if (/^https?:\/\//i.test(raw)) return raw;
    if (raw.startsWith('/')) return raw;
    return '';
  }

  function slugifyName(name) {
    return (
      String(name || 'Tamu-Undangan')
        .trim()
        .replace(/[^a-zA-Z0-9\s-]/g, '')
        .replace(/\s+/g, '-')
        .slice(0, 48) || 'Tamu-Undangan'
    );
  }

  function genTicketCode(prefix) {
    const p = String(prefix || 'UND').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'UND';
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
    const num = String(Math.floor(100 + Math.random() * 900));
    return `${p}-${num}${rand.slice(0, 2)}`;
  }

  function formatIndoDateLong(isoDate) {
    if (!isoDate) return '-';
    try {
      const d = new Date(isoDate + 'T08:00:00');
      if (isNaN(d.getTime())) return isoDate;
      return d.toLocaleDateString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
    } catch (e) {
      return isoDate;
    }
  }

  function getUrlGuestParam() {
    try {
      const params = new URLSearchParams(window.location.search);
      const raw = params.get('to') || params.get('kepada') || params.get('tamu') || '';
      return raw ? String(raw).trim().slice(0, 80) : '';
    } catch (e) {
      return '';
    }
  }

  function getPublicShareLink(tenant, guestName) {
    const sub = (tenant && tenant.subdomain) || 'undangan';
    const rootDomain =
      (global.BUKAS_CONFIG && global.BUKAS_CONFIG.seo && global.BUKAS_CONFIG.seo.rootDomain) || 'mdigi.my.id';
    const base = `https://${sub}.${rootDomain}/`;
    if (!guestName) return base;
    return `${base}?to=${encodeURIComponent(guestName)}`;
  }

  function createQrCanvasAsync(text, size) {
    return new Promise((resolve) => {
      try {
        if (typeof document === 'undefined' || typeof global.QRCode !== 'function') {
          resolve(null);
          return;
        }
        const holder = document.createElement('div');
        holder.style.position = 'fixed';
        holder.style.left = '-9999px';
        holder.style.top = '-9999px';
        holder.style.width = size + 'px';
        holder.style.height = size + 'px';
        document.body.appendChild(holder);
        new global.QRCode(holder, {
          text: String(text || 'MDIGI-CHECKIN'),
          width: size,
          height: size,
          colorDark: '#0F172A',
          colorLight: '#FFFFFF',
          correctLevel: global.QRCode.CorrectLevel ? global.QRCode.CorrectLevel.M : 0,
        });
        setTimeout(() => {
          try {
            const c = holder.querySelector('canvas');
            const img = holder.querySelector('img');
            const out = c || img || null;
            if (holder.parentNode) holder.parentNode.removeChild(holder);
            resolve(out);
          } catch (err) {
            try {
              if (holder.parentNode) holder.parentNode.removeChild(holder);
            } catch (e2) {}
            resolve(null);
          }
        }, 60);
      } catch (e) {
        resolve(null);
      }
    });
  }

  function wrapCanvasLines(ctx, text, maxWidth, maxLines) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const lines = [];
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const test = current + ' ' + words[i];
      if (ctx.measureText(test).width <= maxWidth) {
        current = test;
      } else {
        lines.push(current);
        current = words[i];
        if (maxLines && lines.length >= maxLines - 1) {
          const rest = words.slice(i).join(' ');
          current = rest;
          break;
        }
      }
    }
    lines.push(current);
    return maxLines ? lines.slice(0, maxLines) : lines;
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  const AppUndangan = {
    THEMES,

    getNavItems(role, tenant) {
      const all = [
        { id: 'dashboard', label: 'Beranda', icon: 'layout-dashboard' },
        { id: 'kartu', label: 'Kartu Gambar', icon: 'image-down' },
        { id: 'tamu', label: 'Daftar Tamu & RSVP', icon: 'users' },
        { id: 'checkin', label: 'Check-In QR', icon: 'scan-line' },
        { id: 'acara', label: 'Acara & Tema', icon: 'sparkles' },
        { id: 'aruskas', label: 'Angpao & Kas', icon: 'wallet' },
        { id: 'pengaturan', label: 'Pengaturan', icon: 'settings' },
      ];
      return all.filter((item) => API.hasPermission('undangan', role, item.id, tenant));
    },

    ensureData(tenant) {
      if (!tenant.data) tenant.data = {};
      const d = tenant.data;
      if (!d.event_config || typeof d.event_config !== 'object') {
        d.event_config = {
          mode: 'wedding',
          theme: 'royal-ivory',
          title: tenant.name || 'Undangan Pernikahan',
          subtitle: 'Dengan memohon rahmat dan ridho Allah SWT, kami mengundang Bapak/Ibu/Saudara/i:',
          event_date: offsetDateISO(14),
          start_time: '09:00',
          end_time: '14:00',
          timezone: 'WIB',
          venue_name: 'Ballroom Graha Nusantara',
          venue_address: (tenant.settings && tenant.settings.address) || 'Jl. Merdeka No. 18, Bandung',
          maps_url: 'https://maps.google.com/?q=Gedung+Merdeka+Bandung',
          dresscode: 'Batik / Busana Muslim / Formal Elegan',
          cover_image:
            (global.BUKAS_CONFIG && global.BUKAS_CONFIG.images && global.BUKAS_CONFIG.images.undanganWedding) || '',
          // Wedding specific
          groom_name: 'Raka Pratama, S.T.',
          groom_short: 'Raka',
          groom_parents: 'Putra dari Bpk. H. Hendra Wijaya & Ibu Hj. Siti Aminah',
          bride_name: 'Nadia Kusuma, S.Psi.',
          bride_short: 'Nadia',
          bride_parents: 'Putri dari Bpk. Drs. Bambang Kusuma & Ibu Ratna Dewi',
          // Instansi specific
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
          // Sessions / Rundown
          sessions: [
            {
              id: 'ses-1',
              title: 'Akad Nikah',
              date: offsetDateISO(14),
              time: '08:00 – 10:00 WIB',
              location: 'Masjid Al-Ikhlas Graha Nusantara',
            },
            {
              id: 'ses-2',
              title: 'Resepsi Pernikahan',
              date: offsetDateISO(14),
              time: '11:00 – 14:00 WIB',
              location: 'Ballroom Utama Graha Nusantara',
            },
          ],
          // Love story / Highlights
          stories: [
            {
              year: '2022',
              title: 'Awal Pertemuan',
              text: 'Pertama kali dipertemukan dalam forum proyek kolaborasi di Bandung.',
            },
            {
              year: '2025',
              title: 'Lamaran Keluarga',
              text: 'Kedua keluarga besar bersilaturahmi dan memantapkan niat baik.',
            },
          ],
          // Amplop Digital
          gift_enabled: true,
          gift_accounts: [
            { bank: 'BCA', number: '7740128945', holder: 'Raka Pratama' },
            { bank: 'BSI', number: '7198204411', holder: 'Nadia Kusuma' },
          ],
          gift_address: 'Jl. Melati Indah No. 12, Buah Batu, Bandung 40286',
        };
      }
      if (!Array.isArray(d.event_config.sessions)) d.event_config.sessions = [];
      if (!Array.isArray(d.event_config.stories)) d.event_config.stories = [];
      if (!Array.isArray(d.event_config.gift_accounts)) d.event_config.gift_accounts = [];
      if (!Array.isArray(d.gallery)) d.gallery = [];
      if (!Array.isArray(d.guests)) d.guests = [];
      if (!Array.isArray(d.wishes)) d.wishes = [];
      if (!d.media_config) {
        d.media_config = { max_kb: 60, max_width: 800, r2_public_url: '' };
      }
      return d;
    },

    /* ---------------- HELPER: KOMPRESI FOTO WEBP <= 60 KB ---------------- */
    compressImageToWebP(file, { maxWidth = 800, maxKB = 60 } = {}) {
      return new Promise((resolve, reject) => {
        if (!file || !file.type || !file.type.startsWith('image/')) {
          reject(new Error('Pilih file gambar JPG, PNG, atau WebP.'));
          return;
        }
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
        reader.onload = () => {
          const img = new Image();
          img.onerror = () => reject(new Error('Format gambar tidak didukung browser.'));
          img.onload = () => {
            const scale = Math.min(1, maxWidth / Math.max(img.width || 1, img.height || 1));
            const w = Math.max(1, Math.round(img.width * scale));
            const h = Math.max(1, Math.round(img.height * scale));
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);

            let q = 0.82;
            let dataUrl = canvas.toDataURL('image/webp', q);
            if (!dataUrl.startsWith('data:image/webp')) {
              dataUrl = canvas.toDataURL('image/jpeg', q);
            }
            const targetBytes = maxKB * 1024;
            while (Math.round((dataUrl.length * 3) / 4) > targetBytes && q > 0.32) {
              q = Number((q - 0.1).toFixed(2));
              dataUrl = canvas.toDataURL('image/webp', q);
              if (!dataUrl.startsWith('data:image/webp')) {
                dataUrl = canvas.toDataURL('image/jpeg', q);
              }
            }
            const finalBytes = Math.round((dataUrl.length * 3) / 4);
            resolve({
              dataUrl,
              width: w,
              height: h,
              origKB: Math.max(1, Math.round((file.size || finalBytes) / 1024)),
              finalKB: Math.max(1, Math.round(finalBytes / 1024)),
            });
          };
          img.src = reader.result;
        };
        reader.readAsDataURL(file);
      });
    },

    /* ---------------- HELPER: TEKS WA ANTI-PHISHING (TANPA LINK) ---------------- */
    buildSafeWaMessage(tenant, guestName, { includeLink = false, ticketCode = '' } = {}) {
      const data = this.ensureData(tenant);
      const ev = data.event_config;
      const toName = guestName || 'Bapak/Ibu/Saudara/i';
      const dateStr = formatIndoDateLong(ev.event_date);
      const timeStr = `${ev.start_time || '09:00'}${ev.end_time ? ' – ' + ev.end_time : ''} ${ev.timezone || 'WIB'}`;
      const linkStr = getPublicShareLink(tenant, guestName);

      if (ev.mode === 'instansi') {
        const lines = [
          `Yth. *${toName}*`,
          '',
          `Dengan hormat, bersama ini kami sampaikan *Undangan Resmi* dari *${ev.instansi_name || tenant.name}*${ev.instansi_unit ? ' (' + ev.instansi_unit + ')' : ''}:`,
          '',
          `• *Perihal:* ${ev.letter_subject || ev.title}`,
          ev.letter_no ? `• *Nomor Surat:* ${ev.letter_no}` : '',
          `• *Hari/Tanggal:* ${dateStr}`,
          `• *Waktu:* ${timeStr}`,
          `• *Tempat:* ${ev.venue_name} — ${ev.venue_address}`,
          ev.dresscode ? `• *Dresscode:* ${ev.dresscode}` : '',
          ticketCode ? `• *Kode Registrasi:* ${ticketCode}` : '',
          '',
          includeLink
            ? `Konfirmasi kehadiran (RSVP) & lokasi peta dapat diakses melalui link resmi:\n${linkStr}`
            : `Demi keamanan bersama, undangan resmi kami kirimkan langsung dalam bentuk *GAMBAR* di atas (tidak perlu klik link/file APK). Mohon tunjukkan kode QR pada gambar saat registrasi di lokasi.`,
          '',
          `Atas perhatian dan kehadiran Bapak/Ibu, kami ucapkan terima kasih.`,
          `Hormat kami,\n*${ev.signer_name || tenant.name}*`,
        ];
        return lines.filter((l, idx, arr) => l !== '' || arr[idx - 1] !== '').join('\n');
      }

      const couple = `${ev.groom_short || 'Mempelai Pria'} & ${ev.bride_short || 'Mempelai Wanita'}`;
      const lines = [
        `Assalamu'alaikum Wr. Wb. / Salam Sejahtera`,
        `Kepada Yth. *${toName}*`,
        '',
        `Tanpa mengurangi rasa hormat, perkenankan kami mengundang Bapak/Ibu/Saudara/i untuk menghadiri acara pernikahan kami:`,
        `*${ev.groom_name || couple}* & *${ev.bride_name || ''}*`,
        '',
        `• *Hari/Tanggal:* ${dateStr}`,
        `• *Waktu:* ${timeStr}`,
        `• *Lokasi:* ${ev.venue_name}, ${ev.venue_address}`,
        ticketCode ? `• *Kode E-Ticket:* ${ticketCode}` : '',
        '',
        includeLink
          ? `Informasi lengkap, peta lokasi & konfirmasi kehadiran (RSVP) tersedia di:\n${linkStr}`
          : `Demi kenyamanan & keamanan bersama (anti-link/anti-APK), kartu undangan lengkap kami lampirkan langsung sebagai *GAMBAR* di atas tanpa perlu klik tautan apa pun. Cukup tunjukkan QR pada gambar saat hadir di meja penerima tamu.`,
        '',
        `Merupakan suatu kehormatan dan kebahagiaan bagi kami apabila Bapak/Ibu/Saudara/i berkenan hadir dan memberikan doa restu.`,
        `Terima kasih — *${couple}*`,
      ];
      return lines.filter((l, idx, arr) => l !== '' || arr[idx - 1] !== '').join('\n');
    },

    /* ---------------- HELPER: DOWNLOAD FILE KALENDER (.ICS) ---------------- */
    downloadEventIcs(tenant) {
      const data = this.ensureData(tenant);
      const ev = data.event_config;
      const dtBase = String(ev.event_date || todayISO()).replace(/-/g, '');
      const st = String(ev.start_time || '09:00').replace(':', '') + '00';
      const en = String(ev.end_time || '14:00').replace(':', '') + '00';
      const summary =
        ev.mode === 'instansi'
          ? ev.letter_subject || ev.title
          : `Pernikahan ${ev.groom_short || ''} & ${ev.bride_short || ''}`.trim();
      const loc = `${ev.venue_name || ''}, ${ev.venue_address || ''}`.trim();
      const ics = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//mdigi.my.id//Undangan Digital//ID',
        'BEGIN:VEVENT',
        `DTSTART:${dtBase}T${st}`,
        `DTEND:${dtBase}T${en}`,
        `SUMMARY:${summary}`,
        `LOCATION:${loc}`,
        `DESCRIPTION:${(ev.subtitle || summary).replace(/\r?\n/g, ' ')}`,
        'END:VEVENT',
        'END:VCALENDAR',
      ].join('\r\n');
      const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Acara-${slugifyName(tenant.subdomain)}.ics`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },

    /* ---------------- HELPER: STATIC JSON (0 ENTRY PROCESS) ---------------- */
    buildStaticInvitationJson(tenant) {
      const data = this.ensureData(tenant);
      const s = tenant.settings || {};
      const payload = {
        schema: 'mdigi-undangan-static-v1',
        generated_at: new Date().toISOString(),
        subdomain: tenant.subdomain,
        name: tenant.name,
        contact_wa: s.admin_wa || '',
        event_config: data.event_config,
        gallery: data.gallery.map((g) => ({ id: g.id, caption: g.caption, url: sanitizeImgUrl(g.url) })),
        wishes_count: data.wishes.length,
        recent_wishes: data.wishes.slice(0, 20).map((w) => ({
          name: w.name,
          status: w.status,
          message: w.message,
          date: w.date,
        })),
      };
      return JSON.stringify(payload, null, 2);
    },

    /* ======================================================================
       KILLER FEATURE: GENERATOR KARTU UNDANGAN GAMBAR HD (HTML5 CANVAS)
       ANTI-PHISHING — BISA DIUNDUH PNG/JPG TANPA PERLU KIRIM LINK!
       ====================================================================== */
    async renderInvitationCardToCanvas(canvas, tenant, options = {}) {
      const data = this.ensureData(tenant);
      const ev = data.event_config;
      const mode = options.mode || ev.mode || 'wedding';
      const themeId = options.theme || (mode === 'instansi' ? 'resmi-instansi' : ev.theme || 'royal-ivory');
      const theme = getTheme(themeId);
      const format = options.format === 'story' ? 'story' : 'portrait';
      const guestName = String(options.guestName || 'Bapak / Ibu / Saudara/i').trim();
      const guestOrg = String(options.guestOrg || '').trim();
      const ticketCode = String(options.ticketCode || '').trim();
      const showQr = options.showQr !== false;

      const W = 1080;
      const H = format === 'story' ? 1920 : 1440;
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return canvas;

      // 1. Background fill
      ctx.fillStyle = theme.bg;
      ctx.fillRect(0, 0, W, H);

      const isFormalLetter = mode === 'instansi' || themeId === 'resmi-instansi';
      const qrPayload = ticketCode
        ? `MDIGI-PASS|${tenant.subdomain}|${ticketCode}|${guestName}`
        : `MDIGI-EVENT|${tenant.subdomain}|${guestName}`;
      const qrSource = showQr ? await createQrCanvasAsync(qrPayload, 220) : null;

      if (isFormalLetter) {
        /* ---------- LAYOUT RESMI INSTANSI / SURAT UNDANGAN FORMAL ---------- */
        // Clean official border frame
        ctx.strokeStyle = theme.border;
        ctx.lineWidth = 6;
        ctx.strokeRect(36, 36, W - 72, H - 72);
        ctx.lineWidth = 1.5;
        ctx.strokeRect(48, 48, W - 96, H - 96);

        // Top accent header bar
        ctx.fillStyle = theme.accent;
        ctx.fillRect(48, 48, W - 96, 16);

        // KOP SURAT INSTANSI
        let y = 128;
        ctx.textAlign = 'center';
        ctx.fillStyle = theme.accent;
        ctx.font = 'bold 34px "Plus Jakarta Sans", Arial, sans-serif';
        const instLines = wrapCanvasLines(ctx, (ev.instansi_name || tenant.name || 'INSTANSI RESMI').toUpperCase(), W - 180, 2);
        instLines.forEach((line) => {
          ctx.fillText(line, W / 2, y);
          y += 42;
        });

        if (ev.instansi_unit) {
          ctx.font = 'bold 26px "Plus Jakarta Sans", Arial, sans-serif';
          ctx.fillStyle = '#1E3A5F';
          const unitLines = wrapCanvasLines(ctx, ev.instansi_unit.toUpperCase(), W - 180, 2);
          unitLines.forEach((line) => {
            ctx.fillText(line, W / 2, y);
            y += 34;
          });
        }

        ctx.font = '500 20px "Inter", Arial, sans-serif';
        ctx.fillStyle = theme.muted;
        const addrKop = ev.instansi_address || (tenant.settings && tenant.settings.address) || '';
        if (addrKop) {
          ctx.fillText(addrKop.slice(0, 86), W / 2, y);
          y += 28;
        }

        // Double official kop line
        y += 8;
        ctx.strokeStyle = theme.accent;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(84, y);
        ctx.lineTo(W - 84, y);
        ctx.stroke();
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(84, y + 8);
        ctx.lineTo(W - 84, y + 8);
        ctx.stroke();

        // Title: UNDANGAN RESMI
        y += 62;
        ctx.fillStyle = theme.accent;
        ctx.font = 'bold 32px Georgia, "Times New Roman", serif';
        ctx.fillText('UNDANGAN RESMI', W / 2, y);

        // Nomor, Sifat, Perihal
        y += 46;
        ctx.textAlign = 'left';
        const leftX = 92;
        const valX = 270;
        const metaRows = [
          ['Nomor', ev.letter_no || '005 / UND / 2026'],
          ['Sifat', ev.letter_nature || 'Penting'],
          ['Perihal', ev.letter_subject || ev.title || 'Undangan Acara Resmi'],
        ];
        metaRows.forEach(([lbl, val]) => {
          ctx.font = '600 22px "Inter", Arial, sans-serif';
          ctx.fillStyle = theme.muted;
          ctx.fillText(lbl, leftX, y);
          ctx.fillText(':', valX - 24, y);
          ctx.font = lbl === 'Perihal' ? 'bold 23px "Inter", Arial, sans-serif' : '600 22px "Inter", Arial, sans-serif';
          ctx.fillStyle = theme.text;
          const vLines = wrapCanvasLines(ctx, val, W - valX - 92, 2);
          vLines.forEach((vl, i) => {
            ctx.fillText(vl, valX, y + i * 30);
          });
          y += Math.max(1, vLines.length) * 32 + 6;
        });

        // Personalized Guest Box (Kepada Yth.)
        y += 14;
        drawRoundedRect(ctx, leftX, y, W - leftX * 2, guestOrg ? 132 : 108, 16);
        ctx.fillStyle = theme.badgeBg;
        ctx.fill();
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = theme.badgeText;
        ctx.font = '700 20px "Inter", Arial, sans-serif';
        ctx.fillText('KEPADA YTH.', leftX + 28, y + 36);
        ctx.fillStyle = theme.text;
        ctx.font = 'bold 30px "Plus Jakarta Sans", Arial, sans-serif';
        ctx.fillText(guestName.slice(0, 44), leftX + 28, y + 78);
        if (guestOrg) {
          ctx.fillStyle = theme.muted;
          ctx.font = '600 21px "Inter", Arial, sans-serif';
          ctx.fillText(guestOrg.slice(0, 56), leftX + 28, y + 110);
        }
        y += (guestOrg ? 132 : 108) + 34;

        // Formal opening sentence
        ctx.fillStyle = theme.text;
        ctx.font = '500 22px "Inter", Arial, sans-serif';
        const openLines = wrapCanvasLines(
          ctx,
          'Dengan hormat, kami mengundang Bapak/Ibu untuk menghadiri acara resmi yang akan dilaksanakan pada:',
          W - leftX * 2,
          2
        );
        openLines.forEach((ol) => {
          ctx.fillText(ol, leftX, y);
          y += 32;
        });
        y += 14;

        // Structured Event Detail Card
        const detailRows = [
          ['Hari / Tanggal', formatIndoDateLong(ev.event_date)],
          ['Waktu', `${ev.start_time || '09:00'}${ev.end_time ? ' – ' + ev.end_time : ''} ${ev.timezone || 'WIB'}`],
          ['Tempat', `${ev.venue_name || '-'}${ev.venue_address ? ', ' + ev.venue_address : ''}`],
          ['Dresscode', ev.dresscode || 'Pakaian Dinas / Batik Resmi'],
        ];
        const boxH = format === 'story' ? 300 : 244;
        drawRoundedRect(ctx, leftX, y, W - leftX * 2, boxH, 16);
        ctx.fillStyle = '#F8FAFC';
        ctx.fill();
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        let dy = y + 46;
        detailRows.forEach(([k, v]) => {
          ctx.fillStyle = theme.muted;
          ctx.font = '600 21px "Inter", Arial, sans-serif';
          ctx.fillText(k, leftX + 26, dy);
          ctx.fillText(':', leftX + 206, dy);
          ctx.fillStyle = theme.text;
          ctx.font = 'bold 22px "Inter", Arial, sans-serif';
          const dl = wrapCanvasLines(ctx, v, W - leftX * 2 - 250, 2);
          dl.forEach((line, idx) => {
            ctx.fillText(line, leftX + 226, dy + idx * 28);
          });
          dy += Math.max(1, dl.length) * 30 + (format === 'story' ? 24 : 14);
        });
        y += boxH + 34;

        // Rundown preview (especially nice on Story format)
        if (format === 'story' && ev.sessions && ev.sessions.length > 0) {
          ctx.fillStyle = theme.accent;
          ctx.font = 'bold 23px "Plus Jakarta Sans", Arial, sans-serif';
          ctx.fillText('SUSUNAN ACARA', leftX, y);
          y += 34;
          ev.sessions.slice(0, 4).forEach((ses) => {
            ctx.fillStyle = theme.text;
            ctx.font = 'bold 21px "Inter", Arial, sans-serif';
            ctx.fillText(`• ${ses.time || ''} — ${ses.title || ''}`, leftX + 10, y);
            y += 34;
          });
          y += 18;
        }

        // Bottom Area: Left = QR Verification Pass, Right = Official Signatory
        const footerTop = H - 340;
        const bottomY = Math.max(y + 10, footerTop);

        if (showQr) {
          drawRoundedRect(ctx, leftX, bottomY, 210, 232, 14);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.strokeStyle = '#CBD5E1';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          if (qrSource) {
            ctx.drawImage(qrSource, leftX + 25, bottomY + 18, 160, 160);
          } else {
            ctx.fillStyle = '#E2E8F0';
            ctx.fillRect(leftX + 25, bottomY + 18, 160, 160);
            ctx.fillStyle = '#0F172A';
            ctx.textAlign = 'center';
            ctx.font = 'bold 20px monospace';
            ctx.fillText('QR CHECK-IN', leftX + 105, bottomY + 104);
          }
          ctx.textAlign = 'center';
          ctx.fillStyle = theme.accent;
          ctx.font = 'bold 17px monospace';
          ctx.fillText(ticketCode || 'PASS-RESMI', leftX + 105, bottomY + 206);
          ctx.textAlign = 'left';
        }

        // Signatory block on right
        const sigX = showQr ? W - 490 : W - 520;
        ctx.textAlign = 'center';
        const sigCenterX = sigX + 200;
        ctx.fillStyle = theme.muted;
        ctx.font = '600 20px "Inter", Arial, sans-serif';
        ctx.fillText('Hormat kami,', sigCenterX, bottomY + 24);
        ctx.fillStyle = theme.text;
        ctx.font = 'bold 21px "Inter", Arial, sans-serif';
        const roleLines = wrapCanvasLines(ctx, ev.signer_role || 'Panitia Penyelenggara', 420, 2);
        let sy = bottomY + 56;
        roleLines.forEach((rl) => {
          ctx.fillText(rl, sigCenterX, sy);
          sy += 28;
        });

        // Signature stamp space
        ctx.strokeStyle = '#94A3B8';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(sigCenterX - 110, sy + 72);
        ctx.lineTo(sigCenterX + 110, sy + 72);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = theme.accent;
        ctx.font = 'bold 24px "Plus Jakarta Sans", Arial, sans-serif';
        ctx.fillText(ev.signer_name || tenant.name, sigCenterX, sy + 106);
        if (ev.signer_nip) {
          ctx.fillStyle = theme.muted;
          ctx.font = '500 18px monospace';
          ctx.fillText(ev.signer_nip, sigCenterX, sy + 134);
        }

        // Security Anti-Phishing Footer
        ctx.textAlign = 'center';
        ctx.fillStyle = theme.muted;
        ctx.font = '600 17px "Inter", Arial, sans-serif';
        ctx.fillText(
          `Undangan Gambar Resmi ${tenant.subdomain}.mdigi.my.id · Aman Tanpa Klik Link/APK`,
          W / 2,
          H - 68
        );
      } else {
        /* ---------- LAYOUT PERNIKAHAN / GALA ELEGAN ---------- */
        // Double decorative ornamental borders
        ctx.strokeStyle = theme.border;
        ctx.lineWidth = 4;
        ctx.strokeRect(42, 42, W - 84, H - 84);
        ctx.lineWidth = 1.5;
        ctx.strokeRect(58, 58, W - 116, H - 116);

        // Corner diamond accents
        const corners = [
          [58, 58],
          [W - 58, 58],
          [58, H - 58],
          [W - 58, H - 58],
        ];
        ctx.fillStyle = theme.border;
        corners.forEach(([cx, cy]) => {
          ctx.beginPath();
          ctx.arc(cx, cy, 7, 0, Math.PI * 2);
          ctx.fill();
        });

        ctx.textAlign = 'center';
        let y = format === 'story' ? 165 : 138;

        // Top label
        ctx.fillStyle = theme.accent;
        ctx.font = '700 22px "Inter", Arial, sans-serif';
        ctx.fillText('THE WEDDING INVITATION', W / 2, y);

        // Ornamental divider line
        y += 28;
        ctx.strokeStyle = theme.border;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(W / 2 - 120, y);
        ctx.lineTo(W / 2 + 120, y);
        ctx.stroke();

        // Couple Names (Hero Serif Typography)
        y += format === 'story' ? 112 : 94;
        ctx.fillStyle = theme.text;
        ctx.font = 'bold 74px Georgia, "Times New Roman", serif';
        ctx.fillText(ev.groom_short || 'Raka', W / 2, y);

        y += 66;
        ctx.fillStyle = theme.accent;
        ctx.font = 'italic 54px Georgia, "Times New Roman", serif';
        ctx.fillText('&', W / 2, y);

        y += 82;
        ctx.fillStyle = theme.text;
        ctx.font = 'bold 74px Georgia, "Times New Roman", serif';
        ctx.fillText(ev.bride_short || 'Nadia', W / 2, y);

        // Full names subtitle
        y += 48;
        ctx.fillStyle = theme.muted;
        ctx.font = '500 22px "Inter", Arial, sans-serif';
        ctx.fillText(`${ev.groom_name || ''}  ·  ${ev.bride_name || ''}`.slice(0, 68), W / 2, y);

        // Personalized Guest Card ("Kepada Yth.")
        y += format === 'story' ? 70 : 50;
        const guestBoxW = W - 180;
        const guestBoxH = guestOrg ? 132 : 112;
        drawRoundedRect(ctx, 90, y, guestBoxW, guestBoxH, 20);
        ctx.fillStyle = theme.surface;
        ctx.fill();
        ctx.strokeStyle = theme.border;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = theme.accent;
        ctx.font = '700 19px "Inter", Arial, sans-serif';
        ctx.fillText('KEPADA YTH. BAPAK / IBU / SAUDARA/I', W / 2, y + 36);
        ctx.fillStyle = theme.text;
        ctx.font = 'bold 34px "Plus Jakarta Sans", Arial, sans-serif';
        ctx.fillText(guestName.slice(0, 38), W / 2, y + 84);
        if (guestOrg) {
          ctx.fillStyle = theme.muted;
          ctx.font = '500 20px "Inter", Arial, sans-serif';
          ctx.fillText(guestOrg.slice(0, 48), W / 2, y + 114);
        }

        // Date & Venue Card
        y += guestBoxH + (format === 'story' ? 56 : 38);
        const infoH = format === 'story' ? 350 : 275;
        drawRoundedRect(ctx, 90, y, guestBoxW, infoH, 22);
        ctx.fillStyle = theme.surface;
        ctx.fill();
        ctx.strokeStyle = theme.border;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        let iy = y + 54;
        ctx.fillStyle = theme.accent;
        ctx.font = '700 20px "Inter", Arial, sans-serif';
        ctx.fillText('SAVE THE DATE', W / 2, iy);

        iy += 48;
        ctx.fillStyle = theme.text;
        ctx.font = 'bold 32px Georgia, "Times New Roman", serif';
        ctx.fillText(formatIndoDateLong(ev.event_date), W / 2, iy);

        iy += 44;
        ctx.fillStyle = theme.accent;
        ctx.font = 'bold 25px "Inter", Arial, sans-serif';
        ctx.fillText(
          `Pukul ${ev.start_time || '09:00'}${ev.end_time ? ' – ' + ev.end_time : ''} ${ev.timezone || 'WIB'}`,
          W / 2,
          iy
        );

        iy += 48;
        ctx.fillStyle = theme.text;
        ctx.font = 'bold 26px "Plus Jakarta Sans", Arial, sans-serif';
        ctx.fillText((ev.venue_name || '').slice(0, 48), W / 2, iy);

        iy += 34;
        ctx.fillStyle = theme.muted;
        ctx.font = '500 21px "Inter", Arial, sans-serif';
        const addrLines = wrapCanvasLines(ctx, ev.venue_address || '', guestBoxW - 70, 2);
        addrLines.forEach((al, idx) => {
          ctx.fillText(al, W / 2, iy + idx * 28);
        });

        if (format === 'story' && ev.dresscode) {
          iy += 70;
          ctx.fillStyle = theme.accent;
          ctx.font = '600 20px "Inter", Arial, sans-serif';
          ctx.fillText(`Dresscode: ${ev.dresscode.slice(0, 48)}`, W / 2, iy);
        }

        // QR E-Ticket Check-In Box
        y += infoH + (format === 'story' ? 54 : 34);
        if (showQr) {
          const qrBoxW = 480;
          const qrBoxH = 220;
          const qrBoxX = (W - qrBoxW) / 2;
          drawRoundedRect(ctx, qrBoxX, y, qrBoxW, qrBoxH, 20);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.strokeStyle = theme.border;
          ctx.lineWidth = 2;
          ctx.stroke();

          if (qrSource) {
            ctx.drawImage(qrSource, qrBoxX + 26, y + 26, 168, 168);
          } else {
            ctx.fillStyle = '#E2E8F0';
            ctx.fillRect(qrBoxX + 26, y + 26, 168, 168);
            ctx.fillStyle = '#0F172A';
            ctx.font = 'bold 18px monospace';
            ctx.fillText('QR PASS', qrBoxX + 110, y + 116);
          }

          ctx.textAlign = 'left';
          ctx.fillStyle = '#0F172A';
          ctx.font = 'bold 24px "Plus Jakarta Sans", Arial, sans-serif';
          ctx.fillText('E-TICKET CHECK-IN', qrBoxX + 216, y + 72);
          ctx.fillStyle = '#475569';
          ctx.font = '500 18px "Inter", Arial, sans-serif';
          ctx.fillText('Tunjukkan gambar ini', qrBoxX + 216, y + 106);
          ctx.fillText('di meja penerima tamu.', qrBoxX + 216, y + 132);
          ctx.fillStyle = '#059669';
          ctx.font = 'bold 21px monospace';
          ctx.fillText(ticketCode || 'VIP-GUEST', qrBoxX + 216, y + 174);
          ctx.textAlign = 'center';
        }

        // Anti-Phishing Trust Footer
        ctx.fillStyle = theme.muted;
        ctx.font = '600 18px "Inter", Arial, sans-serif';
        ctx.fillText(
          `Kartu Undangan Gambar Resmi · Aman Dibuka Tanpa Klik Link (.apk)`,
          W / 2,
          H - 96
        );
        ctx.fillStyle = theme.accent;
        ctx.font = 'bold 17px monospace';
        ctx.fillText(`${tenant.subdomain}.mdigi.my.id`, W / 2, H - 68);
      }

      return canvas;
    },

    async downloadInvitationImage(tenant, options = {}) {
      const canvas = document.createElement('canvas');
      await this.renderInvitationCardToCanvas(canvas, tenant, options);
      const mime = options.fileType === 'jpeg' ? 'image/jpeg' : 'image/png';
      const ext = options.fileType === 'jpeg' ? 'jpg' : 'png';
      const quality = options.fileType === 'jpeg' ? 0.88 : undefined;
      const dataUrl = canvas.toDataURL(mime, quality);
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `Undangan-${slugifyName(options.guestName || tenant.subdomain)}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      UI.toast(`Kartu undangan gambar (.${ext.toUpperCase()}) berhasil diunduh! Siap kirim langsung via WA tanpa link.`, 'success');
    },

    /* ======================================================================
       HALAMAN PUBLIK SUBDOMAIN UNDANGAN (PERNIKAHAN & ACARA RESMI INSTANSI)
       ====================================================================== */
    renderPublicInvitation(container, tenant, { onMutate } = {}) {
      const data = this.ensureData(tenant);
      const ev = data.event_config;
      const theme = getTheme(ev.mode === 'instansi' ? 'resmi-instansi' : ev.theme || 'royal-ivory');
      const urlGuest = getUrlGuestParam();
      const matchedGuest = urlGuest
        ? data.guests.find((g) => g.name.toLowerCase() === urlGuest.toLowerCase())
        : null;
      const guestName = urlGuest || (matchedGuest && matchedGuest.name) || 'Bapak / Ibu / Saudara/i';
      const guestTicket = (matchedGuest && matchedGuest.ticket_code) || `WEB-${tenant.subdomain.slice(0, 3).toUpperCase()}`;
      const isInstansi = ev.mode === 'instansi';
      const coverImg = sanitizeImgUrl(ev.cover_image) ||
        (global.BUKAS_CONFIG &&
          global.BUKAS_CONFIG.images &&
          (isInstansi ? global.BUKAS_CONFIG.images.undanganInstansi : global.BUKAS_CONFIG.images.undanganWedding)) ||
        '';
      const waPhone = normalizePhone((tenant.settings && tenant.settings.admin_wa) || '');

      const surfaceCls = theme.darkCard
        ? 'bg-slate-900/95 border-amber-500/30 text-slate-100'
        : 'bg-white border-slate-200/90 text-slate-900';
      const mutedCls = theme.darkCard ? 'text-slate-300' : 'text-slate-600';
      const accentTextCls = isInstansi
        ? 'text-sky-900'
        : theme.darkCard
        ? 'text-amber-300'
        : 'text-amber-800';

      const heroCardStyle = `background-color:${theme.bg}; color:${theme.text}; border-color:${theme.border};`;

      container.innerHTML = `
        <div class="space-y-8 max-w-4xl mx-auto">
          <!-- 1. HERO / SAMPUL UNDANGAN + TOMBOL DOWNLOAD GAMBAR ANTI-LINK -->
          <section class="rounded-3xl border-2 overflow-hidden shadow-sm" style="${heroCardStyle}">
            ${
              coverImg
                ? `<div class="relative h-56 sm:h-72 overflow-hidden">
                    <img src="${escapeHtml(coverImg)}" alt="${escapeHtml(ev.title)}" class="w-full h-full object-cover" />
                    <div class="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent"></div>
                    <div class="absolute bottom-4 left-5 right-5 flex flex-wrap items-end justify-between gap-3 text-white">
                      <div>
                        <div class="text-[11px] font-bold uppercase tracking-widest text-amber-300">
                          ${isInstansi ? escapeHtml(ev.instansi_name || tenant.name) : 'Undangan Pernikahan Resmi'}
                        </div>
                        <div class="font-display font-extrabold text-xl sm:text-3xl leading-tight mt-0.5">
                          ${isInstansi ? escapeHtml(ev.letter_subject || ev.title) : `${escapeHtml(ev.groom_short)} &amp; ${escapeHtml(ev.bride_short)}`}
                        </div>
                      </div>
                      <button type="button" id="pub-und-dl-img-top" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/95 text-slate-900 text-xs font-bold hover:bg-white shadow-sm transition-colors">
                        <i data-lucide="image-down" class="w-3.5 h-3.5 text-emerald-600"></i>
                        Simpan Gambar PNG
                      </button>
                    </div>
                  </div>`
                : ''
            }

            <div class="p-6 sm:p-10 text-center space-y-5">
              ${
                isInstansi
                  ? `
                <div class="pb-5 border-b-2 text-center space-y-1" style="border-color:${theme.border};">
                  <div class="font-display font-extrabold text-base sm:text-xl tracking-wide uppercase">${escapeHtml(ev.instansi_name || tenant.name)}</div>
                  ${ev.instansi_unit ? `<div class="font-display font-bold text-sm sm:text-base uppercase opacity-90">${escapeHtml(ev.instansi_unit)}</div>` : ''}
                  ${ev.instansi_address ? `<div class="text-xs opacity-75">${escapeHtml(ev.instansi_address)}</div>` : ''}
                </div>
                <div class="max-w-xl mx-auto text-left text-xs sm:text-sm space-y-1.5 pt-1">
                  <div class="grid grid-cols-12 gap-1"><span class="col-span-3 opacity-75 font-semibold">Nomor</span><span class="col-span-9 font-mono font-bold">: ${escapeHtml(ev.letter_no || '-')}</span></div>
                  <div class="grid grid-cols-12 gap-1"><span class="col-span-3 opacity-75 font-semibold">Sifat</span><span class="col-span-9">: ${escapeHtml(ev.letter_nature || 'Penting')}</span></div>
                  <div class="grid grid-cols-12 gap-1"><span class="col-span-3 opacity-75 font-semibold">Perihal</span><span class="col-span-9 font-bold">: ${escapeHtml(ev.letter_subject || ev.title)}</span></div>
                </div>
              `
                  : `
                <div class="text-xs font-bold uppercase tracking-[0.25em] opacity-80">The Wedding Of</div>
                <h1 class="font-display font-extrabold text-3xl sm:text-5xl tracking-tight leading-tight">
                  ${escapeHtml(ev.groom_short)} <span style="color:${theme.accent};">&amp;</span> ${escapeHtml(ev.bride_short)}
                </h1>
                <p class="text-xs sm:text-sm opacity-80 max-w-xl mx-auto leading-relaxed">${escapeHtml(ev.subtitle || '')}</p>
              `
              }

              <!-- Personal Greeting Box -->
              <div class="max-w-md mx-auto rounded-2xl border p-4 space-y-1" style="background-color:${theme.surface}; border-color:${theme.border};">
                <div class="text-[11px] font-bold uppercase tracking-wider opacity-70">Kepada Yth.</div>
                <div class="font-display font-extrabold text-lg sm:text-xl">${escapeHtml(guestName)}</div>
                ${matchedGuest && matchedGuest.org ? `<div class="text-xs opacity-75">${escapeHtml(matchedGuest.org)}</div>` : ''}
                ${matchedGuest && matchedGuest.category === 'VIP' ? `<div class="text-[11px] font-bold uppercase tracking-wider" style="color:${theme.accent};">★ Tamu Kehormatan (VIP)${matchedGuest.table_no ? ' · Meja ' + escapeHtml(matchedGuest.table_no) : ''}</div>` : ''}
              </div>

              <!-- Live Countdown -->
              <div id="pub-und-countdown" class="grid grid-cols-4 gap-2 sm:gap-3 max-w-md mx-auto pt-1">
                ${['Hari', 'Jam', 'Menit', 'Detik']
                  .map(
                    (lbl, idx) => `
                  <div class="rounded-xl border p-2.5 sm:p-3" style="background-color:${theme.surface}; border-color:${theme.border};">
                    <div data-cd-unit="${idx}" class="font-mono font-extrabold text-xl sm:text-2xl tabular-nums">00</div>
                    <div class="text-[10px] uppercase tracking-wider opacity-75 mt-0.5">${lbl}</div>
                  </div>`
                  )
                  .join('')}
              </div>

              <!-- Primary Action Bar -->
              <div class="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                <button type="button" id="pub-und-dl-img-btn" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors">
                  <i data-lucide="image-down" class="w-4 h-4"></i>
                  Unduh Kartu Gambar (PNG)
                </button>
                <button type="button" id="pub-und-ics-btn" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-bold transition-colors" style="background-color:${theme.surface}; border-color:${theme.border}; color:${theme.text};">
                  <i data-lucide="calendar-plus" class="w-4 h-4"></i>
                  Simpan Kalender
                </button>
                ${
                  ev.maps_url
                    ? `<a href="${escapeHtml(ev.maps_url)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-bold transition-colors" style="background-color:${theme.surface}; border-color:${theme.border}; color:${theme.text};">
                        <i data-lucide="map-pin" class="w-4 h-4"></i>
                        Google Maps
                      </a>`
                    : ''
                }
              </div>
            </div>
          </section>

          <!-- 2. PROFIL MEMPELAI / PENANDATANGAN & JADWAL ACARA -->
          ${
            !isInstansi
              ? `
            <section class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div class="rounded-2xl border p-6 text-center space-y-2 ${surfaceCls}">
                <div class="text-[11px] font-bold uppercase tracking-widest ${accentTextCls}">Mempelai Pria</div>
                <h2 class="font-display font-extrabold text-xl">${escapeHtml(ev.groom_name)}</h2>
                <p class="text-xs ${mutedCls} leading-relaxed">${escapeHtml(ev.groom_parents || '')}</p>
              </div>
              <div class="rounded-2xl border p-6 text-center space-y-2 ${surfaceCls}">
                <div class="text-[11px] font-bold uppercase tracking-widest ${accentTextCls}">Mempelai Wanita</div>
                <h2 class="font-display font-extrabold text-xl">${escapeHtml(ev.bride_name)}</h2>
                <p class="text-xs ${mutedCls} leading-relaxed">${escapeHtml(ev.bride_parents || '')}</p>
              </div>
            </section>
          `
              : ''
          }

          <!-- 3. RANGKAIAN JADWAL / RUNDOWN & LOKASI -->
          <section class="rounded-2xl border p-6 sm:p-8 space-y-5 ${surfaceCls}">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 class="font-display font-extrabold text-lg sm:text-xl">${isInstansi ? 'Waktu, Tempat & Susunan Acara' : 'Rangkaian Acara'}</h2>
                <p class="text-xs ${mutedCls} mt-0.5">${escapeHtml(formatIndoDateLong(ev.event_date))} · ${escapeHtml(ev.venue_name)}</p>
              </div>
              ${ev.dresscode ? `<div class="text-xs font-semibold px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700">Dresscode: ${escapeHtml(ev.dresscode)}</div>` : ''}
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              ${(ev.sessions || [])
                .map(
                  (ses) => `
                <div class="rounded-xl border border-slate-200/80 p-4 space-y-1.5 bg-slate-50/70">
                  <div class="font-display font-bold text-base text-slate-900">${escapeHtml(ses.title)}</div>
                  <div class="text-xs text-emerald-700 font-semibold flex items-center gap-1.5">
                    <i data-lucide="clock" class="w-3.5 h-3.5"></i>
                    ${escapeHtml(ses.time)} ${ses.date ? '· ' + escapeHtml(formatIndoDateLong(ses.date)) : ''}
                  </div>
                  <div class="text-xs text-slate-600 flex items-start gap-1.5">
                    <i data-lucide="map-pin" class="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400"></i>
                    <span>${escapeHtml(ses.location || ev.venue_name)}</span>
                  </div>
                </div>`
                )
                .join('')}
            </div>

            ${
              isInstansi && ev.signer_name
                ? `
              <div class="pt-4 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div class="${mutedCls}">
                  Lokasi lengkap: <strong class="text-slate-900">${escapeHtml(ev.venue_name)}</strong> — ${escapeHtml(ev.venue_address)}
                </div>
                <div class="sm:text-right">
                  <div class="${mutedCls}">${escapeHtml(ev.signer_role || 'Penyelenggara')}</div>
                  <div class="font-display font-bold text-sm text-slate-900">${escapeHtml(ev.signer_name)}</div>
                  ${ev.signer_nip ? `<div class="font-mono text-[11px] text-slate-500">${escapeHtml(ev.signer_nip)}</div>` : ''}
                </div>
              </div>
            `
                : ''
            }
          </section>

          <!-- 4. GALERI FOTO (JIKA ADA) -->
          ${
            data.gallery.length > 0
              ? `
            <section class="rounded-2xl border p-6 sm:p-8 space-y-4 ${surfaceCls}">
              <h2 class="font-display font-extrabold text-lg sm:text-xl">${isInstansi ? 'Dokumentasi & Lokasi Gedung' : 'Galeri Momen Bahagia'}</h2>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
                ${data.gallery
                  .map(
                    (g) => `
                  <figure class="rounded-xl overflow-hidden border border-slate-200/80 bg-slate-50">
                    <div class="aspect-[4/3] overflow-hidden">
                      <img src="${escapeHtml(sanitizeImgUrl(g.url))}" alt="${escapeHtml(g.caption || ev.title)}" class="w-full h-full object-cover" loading="lazy" />
                    </div>
                    ${g.caption ? `<figcaption class="px-3 py-2 text-xs text-slate-600 truncate">${escapeHtml(g.caption)}</figcaption>` : ''}
                  </figure>`
                  )
                  .join('')}
              </div>
            </section>
          `
              : ''
          }

          <!-- 5. AMPLOP DIGITAL QRIS 0% (KHUSUS MODE PERNIKAHAN) & E-TICKET QR -->
          <section class="grid grid-cols-1 ${!isInstansi && ev.gift_enabled ? 'md:grid-cols-2' : ''} gap-5">
            ${
              !isInstansi && ev.gift_enabled
                ? `
              <div class="rounded-2xl border p-6 space-y-4 ${surfaceCls}">
                <div>
                  <h2 class="font-display font-extrabold text-lg">Amplop Digital &amp; Kado</h2>
                  <p class="text-xs ${mutedCls} mt-0.5">Doa restu Anda merupakan karunia terindah. Bagi yang berhalangan hadir dapat berbagi tanda kasih secara cashless (0% potongan).</p>
                </div>
                <div class="space-y-2.5">
                  ${(ev.gift_accounts || [])
                    .map(
                      (acc) => `
                    <div class="flex items-center justify-between gap-2 p-3 rounded-xl border border-slate-200/80 bg-slate-50/70">
                      <div class="min-w-0">
                        <div class="text-xs font-bold text-slate-900">${escapeHtml(acc.bank)} · a.n. ${escapeHtml(acc.holder)}</div>
                        <div class="font-mono text-sm font-extrabold text-emerald-700">${escapeHtml(acc.number)}</div>
                      </div>
                      <button type="button" data-copy-acc="${escapeHtml(acc.number)}" class="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 shrink-0">Salin</button>
                    </div>`
                    )
                    .join('')}
                </div>
                ${
                  tenant.settings && tenant.settings.qris_static
                    ? `<button type="button" id="pub-und-qris-btn" class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors">
                        <i data-lucide="qr-code" class="w-4 h-4"></i>
                        Kirim Tanda Kasih via QRIS 0%
                      </button>`
                    : ''
                }
              </div>
            `
                : ''
            }

            <!-- E-Ticket QR Pass -->
            <div class="rounded-2xl border p-6 flex flex-col sm:flex-row items-center gap-5 ${surfaceCls}">
              <div id="pub-und-qr-box" class="w-36 h-36 rounded-xl bg-white border border-slate-200 p-2 flex items-center justify-center shrink-0"></div>
              <div class="space-y-2 text-center sm:text-left min-w-0">
                <div class="text-[11px] font-bold uppercase tracking-wider text-emerald-600">E-Ticket Registrasi Hari-H</div>
                <div class="font-display font-extrabold text-base truncate">${escapeHtml(guestName)}</div>
                <div class="font-mono text-sm font-bold text-emerald-700">${escapeHtml(guestTicket)}</div>
                <p class="text-xs ${mutedCls}">Tunjukkan QR ini atau kartu undangan gambar Anda di meja registrasi untuk check-in cepat.</p>
                <button type="button" id="pub-und-dl-eticket-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800">
                  <i data-lucide="download" class="w-3.5 h-3.5"></i>
                  Unduh Kartu + QR
                </button>
              </div>
            </div>
          </section>

          <!-- 6. FORM RSVP & DINDING UCAPAN (WISHES WALL) -->
          <section class="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form id="pub-und-rsvp-form" class="lg:col-span-5 rounded-2xl border p-6 space-y-4 ${surfaceCls}">
              <div>
                <h2 class="font-display font-extrabold text-lg">Konfirmasi Kehadiran (RSVP)</h2>
                <p class="text-xs ${mutedCls} mt-0.5">Bantu panitia menyiapkan tempat duduk &amp; konsumsi yang nyaman.</p>
              </div>
              <div>
                <label class="block text-xs font-semibold mb-1">Nama Lengkap</label>
                <input type="text" name="name" required value="${urlGuest ? escapeHtml(urlGuest) : ''}" placeholder="Nama Bapak/Ibu/Saudara/i" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
              ${
                isInstansi
                  ? `<div>
                      <label class="block text-xs font-semibold mb-1">Instansi / Jabatan</label>
                      <input type="text" name="org" placeholder="Contoh: Dinas Pendidikan / Kabid" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                    </div>`
                  : ''
              }
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-semibold mb-1">Status Kehadiran</label>
                  <select name="status" class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500">
                    <option value="Hadir">InsyaAllah Hadir</option>
                    <option value="Ragu">Masih Ragu</option>
                    <option value="Tidak Hadir">Berhalangan Hadir</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-semibold mb-1">Jumlah Tamu (Pax)</label>
                  <input type="number" name="pax" min="1" max="10" value="2" class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
              </div>
              <div>
                <label class="block text-xs font-semibold mb-1">${isInstansi ? 'Catatan / Ucapan' : 'Ucapan & Doa Restu'}</label>
                <textarea name="message" rows="3" required placeholder="${isInstansi ? 'Konfirmasi kehadiran atau delegasi perwakilan...' : 'Tuliskan doa terbaik untuk kedua mempelai...'}" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"></textarea>
              </div>
              <button type="submit" class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 transition-colors">
                <i data-lucide="send" class="w-4 h-4"></i>
                Kirim Konfirmasi &amp; Ucapan
              </button>
            </form>

            <div class="lg:col-span-7 rounded-2xl border p-6 space-y-4 ${surfaceCls}">
              <div class="flex items-center justify-between gap-2">
                <h2 class="font-display font-extrabold text-lg">${isInstansi ? 'Daftar Konfirmasi & Catatan' : 'Ucapan & Doa Restu'} (${data.wishes.length})</h2>
              </div>
              <div class="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                ${
                  data.wishes.length === 0
                    ? `<div class="text-sm ${mutedCls} py-8 text-center">Jadilah yang pertama memberikan ucapan &amp; konfirmasi kehadiran.</div>`
                    : data.wishes
                        .map((w) => {
                          const tone =
                            w.status === 'Hadir'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : w.status === 'Ragu'
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200';
                          return `
                            <div class="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-1.5">
                              <div class="flex items-center justify-between gap-2">
                                <div class="font-display font-bold text-sm text-slate-900 truncate">${escapeHtml(w.name)}</div>
                                <span class="px-2 py-0.5 rounded-md border text-[11px] font-bold shrink-0 ${tone}">${escapeHtml(w.status)}</span>
                              </div>
                              <p class="text-xs sm:text-sm text-slate-700 leading-relaxed">${escapeHtml(w.message)}</p>
                              <div class="text-[11px] text-slate-400">${escapeHtml(w.date || '')}</div>
                            </div>
                          `;
                        })
                        .join('')
                }
              </div>
            </div>
          </section>
        </div>
      `;

      // Render E-Ticket QR on public page
      const qrBox = document.getElementById('pub-und-qr-box');
      if (qrBox && typeof global.QRCode === 'function') {
        qrBox.innerHTML = '';
        try {
          new global.QRCode(qrBox, {
            text: `MDIGI-PASS|${tenant.subdomain}|${guestTicket}|${guestName}`,
            width: 124,
            height: 124,
            colorDark: '#0F172A',
            colorLight: '#FFFFFF',
          });
        } catch (e) {}
      }

      // Live Countdown update
      const updateCountdown = () => {
        const targetTs = new Date(`${ev.event_date || todayISO()}T${ev.start_time || '09:00'}:00`).getTime();
        const diff = Math.max(0, targetTs - Date.now());
        const days = Math.floor(diff / 86400000);
        const hours = Math.floor((diff % 86400000) / 3600000);
        const mins = Math.floor((diff % 3600000) / 60000);
        const secs = Math.floor((diff % 60000) / 1000);
        const vals = [days, hours, mins, secs].map((n) => String(n).padStart(2, '0'));
        container.querySelectorAll('[data-cd-unit]').forEach((el) => {
          const i = Number(el.getAttribute('data-cd-unit'));
          el.textContent = vals[i] || '00';
        });
      };
      updateCountdown();

      // Bind download image buttons
      const triggerDl = () =>
        this.downloadInvitationImage(tenant, {
          guestName,
          guestOrg: (matchedGuest && matchedGuest.org) || '',
          ticketCode: guestTicket,
          mode: ev.mode,
          theme: ev.mode === 'instansi' ? 'resmi-instansi' : ev.theme,
          format: 'portrait',
          showQr: true,
          fileType: 'png',
        });
      ['pub-und-dl-img-top', 'pub-und-dl-img-btn', 'pub-und-dl-eticket-btn'].forEach((id) => {
        const b = document.getElementById(id);
        if (b) b.addEventListener('click', triggerDl);
      });

      const icsBtn = document.getElementById('pub-und-ics-btn');
      if (icsBtn) icsBtn.addEventListener('click', () => this.downloadEventIcs(tenant));

      container.querySelectorAll('[data-copy-acc]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const num = btn.getAttribute('data-copy-acc');
          if (navigator.clipboard) navigator.clipboard.writeText(num);
          UI.toast(`Nomor rekening ${num} berhasil disalin.`, 'success');
        });
      });

      const qrisBtn = document.getElementById('pub-und-qris-btn');
      if (qrisBtn) {
        qrisBtn.addEventListener('click', () => {
          UI.openQrisModal({
            title: `Amplop Digital ${ev.groom_short} & ${ev.bride_short}`,
            subtitle: 'Scan QRIS Dinamis 0% — Pilih atau isi nominal tanda kasih',
            merchantName: tenant.name,
            staticQris: tenant.settings.qris_static,
            amount: 100000,
            waPhone,
            waName: tenant.name,
          });
        });
      }

      const rsvpForm = document.getElementById('pub-und-rsvp-form');
      if (rsvpForm) {
        rsvpForm.addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(rsvpForm);
          const nm = String(fd.get('name') || '').trim();
          const org = String(fd.get('org') || '').trim();
          const st = String(fd.get('status') || 'Hadir');
          const pax = Math.max(1, Math.min(20, parseInt(fd.get('pax'), 10) || 1));
          const msg = String(fd.get('message') || '').trim();
          if (!nm) return;

          API.updateTenant(tenant.id, (t) => {
            this.ensureData(t);
            const existing = t.data.guests.find((g) => g.name.toLowerCase() === nm.toLowerCase());
            if (existing) {
              existing.rsvp_status = st;
              existing.pax = st === 'Hadir' ? pax : 0;
              if (org) existing.org = org;
            } else {
              t.data.guests.unshift({
                id: 'g-' + Date.now(),
                name: nm,
                org,
                wa: '',
                category: isInstansi ? 'Instansi' : 'Umum',
                table_no: '',
                ticket_code: genTicketCode(tenant.subdomain.slice(0, 3)),
                rsvp_status: st,
                pax: st === 'Hadir' ? pax : 0,
                checked_in: false,
                checkin_time: '',
                souvenir_taken: false,
              });
            }
            if (msg) {
              t.data.wishes.unshift({
                id: 'w-' + Date.now(),
                name: nm,
                status: st,
                message: msg,
                date: todayISO(),
              });
            }
          });
          UI.toast('Terima kasih! Konfirmasi kehadiran & ucapan Anda telah tercatat.', 'success');
          if (onMutate) onMutate();
        });
      }
      refreshIcons();
    },

    /* ---------------- ROUTER DASHBOARD ADMIN ---------------- */
    render(container, tenant, { activeTab, role, onMutate, onNavigate }) {
      this.ensureData(tenant);
      const readOnly = !API.hasPermission('undangan', role, 'can_edit', tenant);
      const allowedTabs = this.getNavItems(role, tenant).map((n) => n.id);
      const tab = allowedTabs.includes(activeTab) ? activeTab : allowedTabs[0] || 'dashboard';

      if (tab === 'aruskas') {
        UI.renderCashflowView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'pengaturan') {
        UI.renderSettingsView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'kartu') {
        this.renderKartuStudioView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'tamu') {
        this.renderTamuView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'checkin') {
        this.renderCheckInView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'acara') {
        this.renderAcaraEditorView(container, tenant, { readOnly, onMutate });
        return;
      }
      this.renderDashboard(container, tenant, { readOnly, role, onMutate, onNavigate });
    },

    /* ---------------- 1. DASHBOARD UNDANGAN ---------------- */
    renderDashboard(container, tenant, { role, onNavigate }) {
      const data = this.ensureData(tenant);
      const ev = data.event_config;
      const guests = data.guests || [];
      const hadirList = guests.filter((g) => g.rsvp_status === 'Hadir');
      const raguList = guests.filter((g) => g.rsvp_status === 'Ragu');
      const tidakList = guests.filter((g) => g.rsvp_status === 'Tidak Hadir');
      const belumList = guests.filter((g) => !g.rsvp_status || g.rsvp_status === 'Belum');
      const totalPaxHadir = hadirList.reduce((sum, g) => sum + (Number(g.pax) || 1), 0);
      const checkedInList = guests.filter((g) => g.checked_in);
      const souvenirCount = guests.filter((g) => g.souvenir_taken).length;
      const totalAngpao = (tenant.cashflow || [])
        .filter((c) => c.type === 'in')
        .reduce((s, c) => s + (Number(c.amount) || 0), 0);

      container.innerHTML = `
        <div class="space-y-6">
          <!-- Header & Quick Action Strip -->
          <div class="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div class="flex flex-wrap items-center gap-2 text-xs font-bold text-emerald-700">
                <i data-lucide="${ev.mode === 'instansi' ? 'building-2' : 'heart-handshake'}" class="w-4 h-4"></i>
                <span>Mode Aktif: ${ev.mode === 'instansi' ? 'Acara Resmi Instansi / Korporat' : 'Pernikahan & Resepsi'}</span>
                <span class="text-slate-300">·</span>
                <span class="text-slate-600">${escapeHtml(formatIndoDateLong(ev.event_date))}</span>
              </div>
              <h1 class="font-display font-extrabold text-xl sm:text-2xl text-slate-900 mt-1">
                ${ev.mode === 'instansi' ? escapeHtml(ev.letter_subject || ev.title) : `${escapeHtml(ev.groom_short)} &amp; ${escapeHtml(ev.bride_short)}`}
              </h1>
              <p class="text-xs sm:text-sm text-slate-500 mt-0.5">${escapeHtml(ev.venue_name)} — ${escapeHtml(ev.venue_address)}</p>
            </div>
            <div class="flex flex-wrap items-center gap-2 shrink-0">
              <button type="button" data-und-goto="kartu" class="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors">
                <i data-lucide="image-down" class="w-4 h-4"></i>
                Buat &amp; Unduh Gambar Undangan
              </button>
              <button type="button" data-und-goto="checkin" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50 transition-colors">
                <i data-lucide="scan-line" class="w-4 h-4 text-cyan-600"></i>
                Pos Check-In Hari-H
              </button>
              <button type="button" id="und-dash-open-pub" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-bold hover:bg-emerald-100 transition-colors">
                <i data-lucide="globe" class="w-4 h-4"></i>
                Halaman Publik
              </button>
            </div>
          </div>

          <!-- Anti-Phishing Feature Highlight Banner -->
          <div class="rounded-2xl border border-cyan-200 bg-cyan-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="flex items-start gap-3">
              <div class="w-9 h-9 rounded-xl bg-cyan-600 text-white flex items-center justify-center shrink-0">
                <i data-lucide="shield-check" class="w-5 h-5"></i>
              </div>
              <div class="text-xs sm:text-sm text-cyan-950">
                <strong>Fitur Anti-Phishing Aktif (Unduh Gambar Tanpa Link):</strong> Kirim kartu undangan PNG/JPG bertuliskan nama masing-masing tamu + QR Check-In langsung ke WhatsApp agar tamu tenang dan tidak takut penipuan link/file <span class="font-mono">.apk</span>.
              </div>
            </div>
            <button type="button" data-und-goto="kartu" class="px-3.5 py-2 rounded-xl bg-cyan-700 text-white text-xs font-bold hover:bg-cyan-800 whitespace-nowrap shrink-0">
              Buka Studio Gambar →
            </button>
          </div>

          <!-- 4 KPI Cards -->
          <div class="grid grid-cols-2 xl:grid-cols-4 gap-4">
            <div class="bg-white rounded-2xl border border-slate-200/90 p-5">
              <div class="text-xs font-medium text-slate-500">Total Tamu Terdaftar</div>
              <div class="font-mono text-2xl font-extrabold text-slate-900 tabular-nums mt-2">${guests.length}</div>
              <div class="text-xs text-slate-500 mt-1">${guests.filter((g) => g.category === 'VIP').length} Tamu VIP · ${data.wishes.length} Ucapan</div>
            </div>

            <div class="bg-white rounded-2xl border border-slate-200/90 p-5">
              <div class="text-xs font-medium text-slate-500">RSVP Hadir (Estimasi Katering)</div>
              <div class="font-mono text-2xl font-extrabold text-emerald-600 tabular-nums mt-2">${totalPaxHadir} <span class="text-sm font-sans font-semibold text-slate-400">pax</span></div>
              <div class="text-xs text-slate-500 mt-1">${hadirList.length} Hadir · ${raguList.length} Ragu · ${tidakList.length} Tidak</div>
            </div>

            <div class="bg-white rounded-2xl border border-slate-200/90 p-5">
              <div class="text-xs font-medium text-slate-500">Sudah Check-In Hari-H</div>
              <div class="font-mono text-2xl font-extrabold text-cyan-700 tabular-nums mt-2">${checkedInList.length} <span class="text-sm font-sans font-medium text-slate-400">/ ${guests.length}</span></div>
              <div class="text-xs text-slate-500 mt-1">${souvenirCount} suvenir/kit diserahkan</div>
            </div>

            <div class="bg-white rounded-2xl border border-slate-200/90 p-5">
              <div class="text-xs font-medium text-slate-500">Rekap Amplop / Angpao Masuk</div>
              <div class="font-mono text-2xl font-extrabold text-emerald-700 tabular-nums mt-2">${formatRp(totalAngpao)}</div>
              <div class="text-xs text-slate-500 mt-1">Tercatat otomatis di Buku Kas</div>
            </div>
          </div>

          <!-- Chart RSVP + Latest Wishes -->
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div class="lg:col-span-6 bg-white rounded-2xl border border-slate-200/90 p-5 space-y-4">
              <div class="flex items-center justify-between">
                <div>
                  <h2 class="font-display font-bold text-sm text-slate-900">Statistik Konfirmasi Kehadiran (RSVP)</h2>
                  <p class="text-xs text-slate-500">Rincian status tamu untuk perencanaan kursi &amp; katering</p>
                </div>
                <button type="button" data-und-goto="tamu" class="text-xs font-bold text-emerald-700 hover:text-emerald-800">Kelola Tamu →</button>
              </div>
              <div class="h-56 relative">
                <canvas id="und-rsvp-chart"></canvas>
              </div>
            </div>

            <div class="lg:col-span-6 bg-white rounded-2xl border border-slate-200/90 p-5 space-y-3">
              <div class="flex items-center justify-between">
                <div>
                  <h2 class="font-display font-bold text-sm text-slate-900">Ucapan &amp; Konfirmasi Terbaru</h2>
                  <p class="text-xs text-slate-500">Masuk langsung dari halaman publik ${escapeHtml(tenant.subdomain)}.mdigi.my.id</p>
                </div>
                <span class="font-mono text-xs font-bold text-emerald-700">${data.wishes.length} pesan</span>
              </div>
              <div class="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                ${
                  data.wishes.length === 0
                    ? `<div class="text-xs text-slate-500 py-8 text-center">Belum ada ucapan masuk.</div>`
                    : data.wishes
                        .slice(0, 6)
                        .map(
                          (w) => `
                        <div class="rounded-xl border border-slate-100 bg-slate-50/70 p-3 space-y-1">
                          <div class="flex items-center justify-between gap-2 text-xs">
                            <span class="font-bold text-slate-900 truncate">${escapeHtml(w.name)}</span>
                            <span class="font-semibold text-emerald-700 shrink-0">${escapeHtml(w.status)}</span>
                          </div>
                          <p class="text-xs text-slate-600 line-clamp-2">${escapeHtml(w.message)}</p>
                        </div>`
                        )
                        .join('')
                }
              </div>
            </div>
          </div>

          <div id="und-owner-analytics-mount"></div>
        </div>
      `;

      // Render RSVP Doughnut/Bar Chart
      const chartEl = document.getElementById('und-rsvp-chart');
      if (chartEl && typeof global.Chart === 'function') {
        const ch = new global.Chart(chartEl, {
          type: 'bar',
          data: {
            labels: ['Hadir', 'Ragu', 'Tidak Hadir', 'Belum Konfirmasi'],
            datasets: [
              {
                label: 'Jumlah Tamu',
                data: [hadirList.length, raguList.length, tidakList.length, belumList.length],
                backgroundColor: ['#10b981', '#f59e0b', '#f43f5e', '#94a3b8'],
                borderRadius: 8,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
          },
        });
        if (global.ChartRegistry && typeof global.ChartRegistry.register === 'function') {
          global.ChartRegistry.register(ch);
        }
      }

      if (global.EnterpriseSuite && global.EnterpriseSuite.isTenantOwnerRole('undangan', role)) {
        const mount = document.getElementById('und-owner-analytics-mount');
        if (mount) global.EnterpriseSuite.renderOwnerAnalyticsWidget(mount, tenant);
      }

      container.querySelectorAll('[data-und-goto]').forEach((b) => {
        b.addEventListener('click', () => {
          if (onNavigate) onNavigate(b.getAttribute('data-und-goto'));
        });
      });
      const openPubBtn = document.getElementById('und-dash-open-pub');
      if (openPubBtn) {
        openPubBtn.addEventListener('click', () => {
          if (global.BukasApp && typeof global.BukasApp.openTenantPublic === 'function') {
            global.BukasApp.openTenantPublic(tenant.subdomain);
          }
        });
      }
      refreshIcons();
    },

    /* ---------------- 2. STUDIO KARTU UNDANGAN GAMBAR (ANTI-PHISHING) ---------------- */
    renderKartuStudioView(container, tenant) {
      const data = this.ensureData(tenant);
      const ev = data.event_config;
      const guests = data.guests || [];
      const firstGuest = guests[0] || {
        name: ev.mode === 'instansi' ? 'Kepala Dinas Pendidikan Kab. Bandung' : 'Bpk. H. Ahmad Subagyo & Ibu',
        org: ev.mode === 'instansi' ? 'Pemerintah Kabupaten Bandung' : '',
        ticket_code: 'VIP-101',
      };

      const state = {
        mode: ev.mode || 'wedding',
        theme: ev.mode === 'instansi' ? 'resmi-instansi' : ev.theme || 'royal-ivory',
        format: 'portrait',
        guestName: firstGuest.name,
        guestOrg: firstGuest.org || '',
        ticketCode: firstGuest.ticket_code || 'VIP-101',
        showQr: true,
      };

      container.innerHTML = `
        <div class="space-y-6">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 class="font-display font-extrabold text-xl text-slate-900">Studio Kartu Undangan Gambar (Anti-Phishing)</h1>
              <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Buat dan unduh gambar undangan HD bertuliskan nama tamu + QR Check-In — kirim langsung via WhatsApp tanpa mengirim link.</p>
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <!-- Controls -->
            <div class="lg:col-span-5 bg-white rounded-2xl border border-slate-200/90 p-5 space-y-4">
              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1.5">1. Format Acara</label>
                <div class="grid grid-cols-2 gap-2">
                  <button type="button" data-ks-mode="wedding" class="px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${state.mode === 'wedding' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'}">
                    Pernikahan / Resepsi
                  </button>
                  <button type="button" data-ks-mode="instansi" class="px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${state.mode === 'instansi' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'}">
                    Resmi Instansi / Dinas
                  </button>
                </div>
              </div>

              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1.5">2. Tema Desain Kartu</label>
                <div class="grid grid-cols-2 gap-2">
                  ${Object.values(THEMES)
                    .map(
                      (th) => `
                    <button type="button" data-ks-theme="${th.id}" class="p-2.5 rounded-xl border text-left transition-all ${state.theme === th.id ? 'border-emerald-500 ring-2 ring-emerald-200' : 'border-slate-200 hover:border-slate-300'}">
                      <div class="flex items-center gap-2">
                        <span class="w-4 h-4 rounded-full border shrink-0" style="background:${th.bg}; border-color:${th.border};"></span>
                        <span class="text-xs font-bold text-slate-900 truncate">${escapeHtml(th.label)}</span>
                      </div>
                    </button>`
                    )
                    .join('')}
                </div>
              </div>

              <div>
                <label class="block text-xs font-bold text-slate-700 mb-1.5">3. Pilih Tamu dari Daftar (Atau Ketik Manual)</label>
                <select id="ks-guest-select" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm bg-white mb-2">
                  <option value="">— Ketik nama tamu bebas di bawah —</option>
                  ${guests
                    .map(
                      (g, idx) =>
                        `<option value="${idx}" ${idx === 0 ? 'selected' : ''}>${escapeHtml(g.name)}${g.org ? ' · ' + escapeHtml(g.org) : ''} (${escapeHtml(g.ticket_code)})</option>`
                    )
                    .join('')}
                </select>
                <input type="text" id="ks-guest-name" value="${escapeHtml(state.guestName)}" placeholder="Contoh: Bpk. H. Ahmad Subagyo & Ibu" class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-semibold mb-2" />
                <div class="grid grid-cols-2 gap-2">
                  <input type="text" id="ks-guest-org" value="${escapeHtml(state.guestOrg)}" placeholder="Instansi / Alamat (opsional)" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs" />
                  <input type="text" id="ks-ticket-code" value="${escapeHtml(state.ticketCode)}" placeholder="Kode Tiket QR" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono uppercase" />
                </div>
              </div>

              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label class="block text-xs font-bold text-slate-700 mb-1">4. Ukuran Rasio</label>
                  <select id="ks-format" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white">
                    <option value="portrait">WA Portrait (1080×1440)</option>
                    <option value="story">Story / Full (1080×1920)</option>
                  </select>
                </div>
                <div class="flex items-end">
                  <label class="w-full flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer text-xs font-semibold text-slate-700">
                    <input type="checkbox" id="ks-show-qr" checked class="rounded border-slate-300 text-emerald-600" />
                    <span>Sertakan QR Check-In</span>
                  </label>
                </div>
              </div>

              <!-- Download & Safe WA Buttons -->
              <div class="pt-2 border-t border-slate-100 space-y-2">
                <div class="grid grid-cols-2 gap-2">
                  <button type="button" id="ks-dl-png" class="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors">
                    <i data-lucide="download" class="w-4 h-4"></i>
                    Unduh PNG HD
                  </button>
                  <button type="button" id="ks-dl-jpg" class="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors">
                    <i data-lucide="image" class="w-4 h-4"></i>
                    Unduh JPG Ringan
                  </button>
                </div>
                <button type="button" id="ks-copy-safe-wa" class="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-bold hover:bg-emerald-100 transition-colors">
                  <i data-lucide="copy" class="w-4 h-4"></i>
                  Salin Teks Pengantar WA (Aman Tanpa Link)
                </button>
              </div>

              <!-- Preview of Safe Anti-Phishing WA Text -->
              <div class="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1.5">
                <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500">Pratinjau Caption WA (Tanpa Link)</div>
                <pre id="ks-wa-preview" class="text-[11px] text-slate-700 whitespace-pre-wrap font-sans leading-relaxed max-h-40 overflow-y-auto"></pre>
              </div>
            </div>

            <!-- Live HD Canvas Preview -->
            <div class="lg:col-span-7 bg-white rounded-2xl border border-slate-200/90 p-5 space-y-3">
              <div class="flex items-center justify-between gap-2">
                <div class="text-xs font-bold text-slate-700">Pratinjau Kartu Undangan Real-Time</div>
                <span class="font-mono text-[11px] text-emerald-700 font-semibold" id="ks-dim-badge">1080 × 1440 px</span>
              </div>
              <div class="rounded-xl bg-slate-100 p-3 sm:p-5 flex items-center justify-center overflow-hidden">
                <canvas id="ks-preview-canvas" class="max-w-full h-auto max-h-[680px] rounded-xl shadow-lg border border-slate-200"></canvas>
              </div>
            </div>
          </div>
        </div>
      `;

      const canvas = document.getElementById('ks-preview-canvas');
      const waPreview = document.getElementById('ks-wa-preview');
      const dimBadge = document.getElementById('ks-dim-badge');

      const redraw = async () => {
        if (dimBadge) dimBadge.textContent = state.format === 'story' ? '1080 × 1920 px' : '1080 × 1440 px';
        if (canvas) {
          await this.renderInvitationCardToCanvas(canvas, tenant, state);
        }
        if (waPreview) {
          // Temporarily match preview mode
          const prevMode = tenant.data.event_config.mode;
          tenant.data.event_config.mode = state.mode;
          waPreview.textContent = this.buildSafeWaMessage(tenant, state.guestName, {
            includeLink: false,
            ticketCode: state.ticketCode,
          });
          tenant.data.event_config.mode = prevMode;
        }
      };

      const updateModeButtons = () => {
        container.querySelectorAll('[data-ks-mode]').forEach((btn) => {
          const m = btn.getAttribute('data-ks-mode');
          const active = m === state.mode;
          btn.className = `px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${
            active
              ? m === 'instansi'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`;
        });
      };

      const updateThemeButtons = () => {
        container.querySelectorAll('[data-ks-theme]').forEach((btn) => {
          const th = btn.getAttribute('data-ks-theme');
          btn.className = `p-2.5 rounded-xl border text-left transition-all ${
            th === state.theme ? 'border-emerald-500 ring-2 ring-emerald-200' : 'border-slate-200 hover:border-slate-300'
          }`;
        });
      };

      container.querySelectorAll('[data-ks-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.mode = btn.getAttribute('data-ks-mode');
          if (state.mode === 'instansi') state.theme = 'resmi-instansi';
          else if (state.theme === 'resmi-instansi') state.theme = 'royal-ivory';
          updateModeButtons();
          updateThemeButtons();
          redraw();
        });
      });

      container.querySelectorAll('[data-ks-theme]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.theme = btn.getAttribute('data-ks-theme');
          updateThemeButtons();
          redraw();
        });
      });

      const guestSelect = document.getElementById('ks-guest-select');
      const guestNameIn = document.getElementById('ks-guest-name');
      const guestOrgIn = document.getElementById('ks-guest-org');
      const ticketIn = document.getElementById('ks-ticket-code');
      const formatSel = document.getElementById('ks-format');
      const showQrCb = document.getElementById('ks-show-qr');

      if (guestSelect) {
        guestSelect.addEventListener('change', () => {
          const idx = guestSelect.value;
          if (idx !== '' && guests[Number(idx)]) {
            const g = guests[Number(idx)];
            state.guestName = g.name;
            state.guestOrg = g.org || '';
            state.ticketCode = g.ticket_code || 'VIP-001';
            if (guestNameIn) guestNameIn.value = state.guestName;
            if (guestOrgIn) guestOrgIn.value = state.guestOrg;
            if (ticketIn) ticketIn.value = state.ticketCode;
            redraw();
          }
        });
      }
      if (guestNameIn) guestNameIn.addEventListener('input', () => { state.guestName = guestNameIn.value; redraw(); });
      if (guestOrgIn) guestOrgIn.addEventListener('input', () => { state.guestOrg = guestOrgIn.value; redraw(); });
      if (ticketIn) ticketIn.addEventListener('input', () => { state.ticketCode = ticketIn.value; redraw(); });
      if (formatSel) formatSel.addEventListener('change', () => { state.format = formatSel.value; redraw(); });
      if (showQrCb) showQrCb.addEventListener('change', () => { state.showQr = showQrCb.checked; redraw(); });

      const dlPng = document.getElementById('ks-dl-png');
      if (dlPng) dlPng.addEventListener('click', () => this.downloadInvitationImage(tenant, { ...state, fileType: 'png' }));
      const dlJpg = document.getElementById('ks-dl-jpg');
      if (dlJpg) dlJpg.addEventListener('click', () => this.downloadInvitationImage(tenant, { ...state, fileType: 'jpeg' }));

      const copyWa = document.getElementById('ks-copy-safe-wa');
      if (copyWa) {
        copyWa.addEventListener('click', () => {
          const txt = waPreview ? waPreview.textContent : '';
          if (navigator.clipboard && txt) navigator.clipboard.writeText(txt);
          UI.toast('Teks pengantar WA (tanpa link) disalin! Tinggal kirim bersama gambar yang diunduh.', 'success');
        });
      }

      redraw();
      refreshIcons();
    },

    /* ---------------- 3. DAFTAR TAMU, IMPOR MASSAL & RSVP ---------------- */
    renderTamuView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      const guests = data.guests || [];
      let filterStatus = container.dataset.undFilter || 'Semua';
      let searchQ = container.dataset.undSearch || '';

      const filtered = guests.filter((g) => {
        if (filterStatus === 'VIP' && g.category !== 'VIP') return false;
        if (['Hadir', 'Ragu', 'Tidak Hadir'].includes(filterStatus) && g.rsvp_status !== filterStatus) return false;
        if (filterStatus === 'Belum' && g.rsvp_status && g.rsvp_status !== 'Belum') return false;
        if (searchQ) {
          const hay = `${g.name} ${g.org || ''} ${g.ticket_code || ''} ${g.wa || ''}`.toLowerCase();
          if (!hay.includes(searchQ.toLowerCase())) return false;
        }
        return true;
      });

      container.innerHTML = `
        <div class="space-y-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 class="font-display font-extrabold text-xl text-slate-900">Daftar Tamu, RSVP &amp; Unduh Gambar per Tamu</h1>
              <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Kelola daftar tamu, impor massal, unduh kartu undangan gambar khusus nama tamu, atau kirim WA tanpa link.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" id="und-export-csv-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50">
                <i data-lucide="file-spreadsheet" class="w-4 h-4 text-emerald-600"></i>
                Ekspor CSV
              </button>
              ${
                !readOnly
                  ? `<button type="button" id="und-bulk-import-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-cyan-200 bg-cyan-50 text-cyan-900 text-xs font-bold hover:bg-cyan-100">
                      <i data-lucide="list-plus" class="w-4 h-4"></i>
                      Impor Massal
                    </button>
                    <button type="button" id="und-add-guest-btn" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700">
                      <i data-lucide="user-plus" class="w-4 h-4"></i>
                      Tambah Tamu
                    </button>`
                  : ''
              }
            </div>
          </div>

          <!-- Filter & Search Bar -->
          <div class="bg-white rounded-2xl border border-slate-200/90 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-1.5">
              ${['Semua', 'VIP', 'Hadir', 'Ragu', 'Tidak Hadir', 'Belum']
                .map(
                  (f) => `
                <button type="button" data-und-filter="${f}" class="px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    filterStatus === f ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }">${f}</button>`
                )
                .join('')}
            </div>
            <div class="relative w-full sm:w-64">
              <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"></i>
              <input type="search" id="und-guest-search" value="${escapeHtml(searchQ)}" placeholder="Cari nama, instansi, tiket..." class="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm" />
            </div>
          </div>

          <!-- Guest Table -->
          <div class="bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-xs sm:text-sm">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-left text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th class="px-4 py-3">Tamu &amp; Instansi</th>
                    <th class="px-4 py-3">Tiket / Meja</th>
                    <th class="px-4 py-3">RSVP</th>
                    <th class="px-4 py-3">Check-In</th>
                    <th class="px-4 py-3 text-right">Kirim &amp; Unduh Gambar</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${
                    filtered.length === 0
                      ? `<tr><td colspan="5" class="px-4 py-10 text-center text-slate-500">Tidak ada tamu yang cocok dengan filter ini.</td></tr>`
                      : filtered
                          .map((g) => {
                            const rsvpCls =
                              g.rsvp_status === 'Hadir'
                                ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                                : g.rsvp_status === 'Ragu'
                                ? 'text-amber-700 bg-amber-50 border-amber-200'
                                : g.rsvp_status === 'Tidak Hadir'
                                ? 'text-rose-700 bg-rose-50 border-rose-200'
                                : 'text-slate-600 bg-slate-100 border-slate-200';
                            return `
                              <tr class="hover:bg-slate-50/70">
                                <td class="px-4 py-3">
                                  <div class="font-bold text-slate-900 flex items-center gap-1.5">
                                    <span>${escapeHtml(g.name)}</span>
                                    ${g.category === 'VIP' ? '<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-extrabold">VIP</span>' : ''}
                                  </div>
                                  <div class="text-[11px] text-slate-500">${escapeHtml(g.org || g.category || 'Umum')}${g.wa ? ' · ' + escapeHtml(g.wa) : ''}</div>
                                </td>
                                <td class="px-4 py-3">
                                  <div class="font-mono font-bold text-xs text-cyan-800">${escapeHtml(g.ticket_code)}</div>
                                  ${g.table_no ? `<div class="text-[11px] text-slate-500">Meja ${escapeHtml(g.table_no)}</div>` : ''}
                                </td>
                                <td class="px-4 py-3">
                                  <span class="inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-bold ${rsvpCls}">${escapeHtml(g.rsvp_status || 'Belum')}</span>
                                  ${g.rsvp_status === 'Hadir' ? `<div class="text-[11px] text-slate-500 mt-0.5">${Number(g.pax) || 1} pax</div>` : ''}
                                </td>
                                <td class="px-4 py-3">
                                  ${
                                    g.checked_in
                                      ? `<span class="text-xs font-bold text-emerald-700">✓ Hadir ${escapeHtml(g.checkin_time || '')}</span>`
                                      : `<span class="text-xs text-slate-400">Belum masuk</span>`
                                  }
                                </td>
                                <td class="px-4 py-3 text-right">
                                  <div class="inline-flex flex-wrap items-center justify-end gap-1.5">
                                    <button type="button" data-dl-guest-img="${escapeHtml(g.id)}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700" title="Unduh kartu undangan PNG khusus nama tamu ini">
                                      <i data-lucide="image-down" class="w-3.5 h-3.5"></i>
                                      Gambar PNG
                                    </button>
                                    <button type="button" data-wa-safe-guest="${escapeHtml(g.id)}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-[11px] font-bold hover:bg-emerald-100" title="Kirim / Salin teks WA aman tanpa link">
                                      <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>
                                      WA Aman
                                    </button>
                                    <button type="button" data-copy-link-guest="${escapeHtml(g.id)}" class="px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 text-[11px] font-semibold hover:bg-slate-50" title="Salin link personal ?to=">
                                      Link
                                    </button>
                                    ${
                                      !readOnly
                                        ? `<button type="button" data-del-guest="${escapeHtml(g.id)}" class="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50" title="Hapus tamu"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>`
                                        : ''
                                    }
                                  </div>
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

      container.querySelectorAll('[data-und-filter]').forEach((b) => {
        b.addEventListener('click', () => {
          container.dataset.undFilter = b.getAttribute('data-und-filter');
          this.renderTamuView(container, tenant, { readOnly, onMutate });
        });
      });
      const searchIn = document.getElementById('und-guest-search');
      if (searchIn) {
        searchIn.addEventListener('input', () => {
          container.dataset.undSearch = searchIn.value;
          this.renderTamuView(container, tenant, { readOnly, onMutate });
        });
      }

      container.querySelectorAll('[data-dl-guest-img]').forEach((b) => {
        b.addEventListener('click', () => {
          const g = guests.find((x) => x.id === b.getAttribute('data-dl-guest-img'));
          if (!g) return;
          this.downloadInvitationImage(tenant, {
            guestName: g.name,
            guestOrg: g.org || '',
            ticketCode: g.ticket_code,
            mode: data.event_config.mode,
            theme: data.event_config.mode === 'instansi' ? 'resmi-instansi' : data.event_config.theme,
            format: 'portrait',
            showQr: true,
            fileType: 'png',
          });
        });
      });

      container.querySelectorAll('[data-wa-safe-guest]').forEach((b) => {
        b.addEventListener('click', () => {
          const g = guests.find((x) => x.id === b.getAttribute('data-wa-safe-guest'));
          if (!g) return;
          const msg = this.buildSafeWaMessage(tenant, g.name, { includeLink: false, ticketCode: g.ticket_code });
          if (navigator.clipboard) navigator.clipboard.writeText(msg);
          const phone = normalizePhone(g.wa || '');
          if (phone) {
            UI.toast('Teks WA tanpa link disalin & membuka WhatsApp. Lampirkan gambar PNG yang sudah diunduh!', 'success');
            const a = document.createElement('a');
            a.href = `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            a.click();
          } else {
            UI.toast(`Teks WA aman (tanpa link) untuk ${g.name} berhasil disalin ke clipboard.`, 'success');
          }
        });
      });

      container.querySelectorAll('[data-copy-link-guest]').forEach((b) => {
        b.addEventListener('click', () => {
          const g = guests.find((x) => x.id === b.getAttribute('data-copy-link-guest'));
          if (!g) return;
          const link = getPublicShareLink(tenant, g.name);
          if (navigator.clipboard) navigator.clipboard.writeText(link);
          UI.toast(`Link personal disalin: ${link}`, 'success');
        });
      });

      container.querySelectorAll('[data-del-guest]').forEach((b) => {
        b.addEventListener('click', () => {
          const id = b.getAttribute('data-del-guest');
          API.updateTenant(tenant.id, (t) => {
            t.data.guests = (t.data.guests || []).filter((x) => x.id !== id);
          });
          UI.toast('Tamu dihapus dari daftar.', 'info');
          if (onMutate) onMutate();
        });
      });

      const addBtn = document.getElementById('und-add-guest-btn');
      if (addBtn) addBtn.addEventListener('click', () => this.openGuestModal(tenant, onMutate));

      const bulkBtn = document.getElementById('und-bulk-import-btn');
      if (bulkBtn) bulkBtn.addEventListener('click', () => this.openBulkImportModal(tenant, onMutate));

      const csvBtn = document.getElementById('und-export-csv-btn');
      if (csvBtn) {
        csvBtn.addEventListener('click', () => {
          const rows = [
            ['Nama', 'Instansi/Ket', 'WhatsApp', 'Kategori', 'Meja', 'Kode Tiket', 'RSVP', 'Pax', 'Check-In', 'Jam Masuk', 'Suvenir'],
            ...guests.map((g) => [
              g.name,
              g.org || '',
              g.wa || '',
              g.category || '',
              g.table_no || '',
              g.ticket_code || '',
              g.rsvp_status || 'Belum',
              g.pax || 0,
              g.checked_in ? 'Ya' : 'Belum',
              g.checkin_time || '',
              g.souvenir_taken ? 'Sudah' : 'Belum',
            ]),
          ];
          const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
          const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `Manifes-Tamu-${slugifyName(tenant.subdomain)}.csv`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          UI.toast('Manifes tamu CSV berhasil diunduh.', 'success');
        });
      }
      refreshIcons();
    },

    openGuestModal(tenant, onMutate) {
      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
          <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 class="font-display font-bold text-base text-slate-900">Tambah Tamu Undangan</h3>
            <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
          </div>
          <form id="und-guest-form" class="p-6 space-y-4">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap Tamu (Tampil di Kartu Gambar)</label>
              <input type="text" name="name" required placeholder="Contoh: Bpk. H. Ahmad Subagyo & Ibu" class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Instansi / Jabatan / Hubungan (Opsional)</label>
              <input type="text" name="org" placeholder="Contoh: Dinas Pendidikan / Keluarga Besar" class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">No. WhatsApp (Opsional)</label>
                <input type="tel" name="wa" placeholder="0812xxxxxxxx" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Kategori</label>
                <select name="category" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                  <option value="Umum">Umum</option>
                  <option value="VIP">VIP / Tamu Kehormatan</option>
                  <option value="Instansi">Pejabat / Instansi</option>
                  <option value="Keluarga">Keluarga</option>
                </select>
              </div>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor Meja (Opsional)</label>
                <input type="text" name="table_no" placeholder="VIP-01" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Estimasi Pax</label>
                <input type="number" name="pax" min="1" max="10" value="2" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
              </div>
            </div>
            <button type="submit" class="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700">Simpan Tamu</button>
          </form>
        </div>
      `);
      const form = document.getElementById('und-guest-form');
      if (form) {
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(form);
          const name = String(fd.get('name') || '').trim();
          if (!name) return;
          API.updateTenant(tenant.id, (t) => {
            this.ensureData(t);
            t.data.guests.unshift({
              id: 'g-' + Date.now(),
              name,
              org: String(fd.get('org') || '').trim(),
              wa: normalizePhone(fd.get('wa') || ''),
              category: String(fd.get('category') || 'Umum'),
              table_no: String(fd.get('table_no') || '').trim(),
              ticket_code: genTicketCode(t.subdomain.slice(0, 3)),
              rsvp_status: 'Belum',
              pax: Math.max(1, parseInt(fd.get('pax'), 10) || 2),
              checked_in: false,
              checkin_time: '',
              souvenir_taken: false,
            });
          });
          UI.closeModal();
          UI.toast(`Tamu "${name}" ditambahkan & siap diunduh kartu gambarnya.`, 'success');
          if (onMutate) onMutate();
        });
      }
      refreshIcons();
    },

    openBulkImportModal(tenant, onMutate) {
      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
          <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 class="font-display font-bold text-base text-slate-900">Impor Massal Daftar Tamu</h3>
            <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
          </div>
          <form id="und-bulk-form" class="p-6 space-y-4">
            <p class="text-xs text-slate-600">Tempel daftar nama tamu (1 nama per baris). Opsional format: <span class="font-mono">Nama | Instansi | Kategori</span>.</p>
            <textarea name="lines" rows="7" required placeholder="Bpk. Ir. Budi Santoso &amp; Ibu | Bappeda | VIP&#10;Ibu Dr. Ratna Sari | Universitas Padjadjaran | Instansi&#10;Sdr. Dimas Pratama &amp; Partner" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm font-mono"></textarea>
            <button type="submit" class="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700">Impor &amp; Generate Kode Tiket QR</button>
          </form>
        </div>
      `);
      const form = document.getElementById('und-bulk-form');
      if (form) {
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(form);
          const lines = String(fd.get('lines') || '')
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean);
          if (!lines.length) return;
          let added = 0;
          API.updateTenant(tenant.id, (t) => {
            this.ensureData(t);
            lines.forEach((line, i) => {
              const parts = line.split('|').map((p) => p.trim());
              if (!parts[0]) return;
              t.data.guests.unshift({
                id: 'g-' + Date.now() + '-' + i,
                name: parts[0],
                org: parts[1] || '',
                wa: '',
                category: parts[2] || 'Umum',
                table_no: '',
                ticket_code: genTicketCode(t.subdomain.slice(0, 3)),
                rsvp_status: 'Belum',
                pax: 2,
                checked_in: false,
                checkin_time: '',
                souvenir_taken: false,
              });
              added++;
            });
          });
          UI.closeModal();
          UI.toast(`${added} tamu berhasil diimpor lengkap dengan kode QR unik!`, 'success');
          if (onMutate) onMutate();
        });
      }
      refreshIcons();
    },

    /* ---------------- 4. POS CHECK-IN QR & SUVENIR HARI-H ---------------- */
    renderCheckInView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      const guests = data.guests || [];
      let q = container.dataset.ciQuery || '';

      const matches = guests.filter((g) => {
        if (!q) return true;
        const hay = `${g.ticket_code || ''} ${g.name || ''} ${g.org || ''} ${g.table_no || ''}`.toLowerCase();
        return hay.includes(q.toLowerCase());
      });
      const recentChecked = guests.filter((g) => g.checked_in);

      container.innerHTML = `
        <div class="space-y-5">
          <div class="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 class="font-display font-extrabold text-xl text-slate-900">Pos Check-In QR &amp; Penukaran Suvenir Hari-H</h1>
                <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Scan kode QR dari kartu gambar tamu (atau ketik nama / kode tiket) untuk konfirmasi masuk &amp; serah terima suvenir/kit.</p>
              </div>
              <div class="font-mono text-sm font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3.5 py-2 rounded-xl">
                Hadir: ${recentChecked.length} / ${guests.length} Tamu
              </div>
            </div>

            <div class="flex flex-col sm:flex-row gap-2.5">
              <div class="relative flex-1">
                <i data-lucide="scan-line" class="w-4 h-4 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2"></i>
                <input type="text" id="und-ci-input" value="${escapeHtml(q)}" placeholder="Scan QR / Ketik kode tiket (mis. RYN-101) atau nama tamu..." class="w-full pl-10 pr-4 py-3 rounded-xl border-2 border-emerald-300 bg-white text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
              ${q ? `<button type="button" id="und-ci-clear" class="px-4 py-3 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50">Reset</button>` : ''}
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            ${matches
              .slice(0, 14)
              .map(
                (g) => `
              <div class="bg-white rounded-2xl border ${g.checked_in ? 'border-emerald-300 bg-emerald-50/20' : 'border-slate-200/90'} p-4 flex items-center justify-between gap-3">
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5">
                    <span class="font-display font-bold text-sm text-slate-900 truncate">${escapeHtml(g.name)}</span>
                    ${g.category === 'VIP' ? '<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-extrabold">VIP</span>' : ''}
                  </div>
                  <div class="text-xs text-slate-500 mt-0.5">
                    <span class="font-mono font-bold text-cyan-800">${escapeHtml(g.ticket_code)}</span>
                    ${g.org ? ' · ' + escapeHtml(g.org) : ''}
                    ${g.table_no ? ' · Meja ' + escapeHtml(g.table_no) : ''}
                  </div>
                  ${
                    g.checked_in
                      ? `<div class="text-[11px] font-bold text-emerald-700 mt-1">✓ Check-In ${escapeHtml(g.checkin_time || '')}${g.souvenir_taken ? ' · Suvenir Diambil' : ''}</div>`
                      : ''
                  }
                </div>
                <div class="flex flex-col sm:flex-row items-end sm:items-center gap-1.5 shrink-0">
                  ${
                    !readOnly
                      ? `<button type="button" data-ci-toggle="${escapeHtml(g.id)}" class="px-3 py-2 rounded-xl text-xs font-bold transition-colors ${
                          g.checked_in
                            ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                            : 'bg-emerald-600 text-white hover:bg-emerald-700'
                        }">
                          ${g.checked_in ? 'Sudah Masuk' : 'Check-In'}
                        </button>
                        <button type="button" data-souv-toggle="${escapeHtml(g.id)}" class="px-2.5 py-2 rounded-xl border text-xs font-bold transition-colors ${
                          g.souvenir_taken
                            ? 'border-cyan-300 bg-cyan-50 text-cyan-800'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }">
                          ${g.souvenir_taken ? '✓ Suvenir' : 'Suvenir'}
                        </button>`
                      : ''
                  }
                </div>
              </div>`
              )
              .join('')}
          </div>
        </div>
      `;

      const ciInput = document.getElementById('und-ci-input');
      if (ciInput) {
        ciInput.addEventListener('input', () => {
          // Support direct QR payload string like MDIGI-PASS|sub|CODE|NAME
          let val = ciInput.value.trim();
          if (val.startsWith('MDIGI-PASS|')) {
            const segs = val.split('|');
            if (segs[2]) val = segs[2];
          }
          container.dataset.ciQuery = val;
          this.renderCheckInView(container, tenant, { readOnly, onMutate });
        });
      }
      const ciClear = document.getElementById('und-ci-clear');
      if (ciClear) {
        ciClear.addEventListener('click', () => {
          container.dataset.ciQuery = '';
          this.renderCheckInView(container, tenant, { readOnly, onMutate });
        });
      }

      container.querySelectorAll('[data-ci-toggle]').forEach((b) => {
        b.addEventListener('click', () => {
          const id = b.getAttribute('data-ci-toggle');
          const nowStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
          let targetName = '';
          let nowIn = false;
          API.updateTenant(tenant.id, (t) => {
            const g = (t.data.guests || []).find((x) => x.id === id);
            if (!g) return;
            targetName = g.name;
            g.checked_in = !g.checked_in;
            nowIn = g.checked_in;
            g.checkin_time = g.checked_in ? nowStr : '';
            if (g.checked_in && g.rsvp_status !== 'Hadir') g.rsvp_status = 'Hadir';
          });
          UI.toast(
            nowIn ? `Selamat datang, ${targetName}! Check-in tercatat pukul ${nowStr}.` : `Status check-in ${targetName} dibatalkan.`,
            nowIn ? 'success' : 'info'
          );
          if (onMutate) onMutate();
        });
      });

      container.querySelectorAll('[data-souv-toggle]').forEach((b) => {
        b.addEventListener('click', () => {
          const id = b.getAttribute('data-souv-toggle');
          API.updateTenant(tenant.id, (t) => {
            const g = (t.data.guests || []).find((x) => x.id === id);
            if (!g) return;
            g.souvenir_taken = !g.souvenir_taken;
          });
          UI.toast('Status pengambilan suvenir / seminar kit diperbarui.', 'success');
          if (onMutate) onMutate();
        });
      });
      refreshIcons();
    },

    /* ---------------- 5. EDITOR ACARA, MODE INSTANSI/PERNIKAHAN & GALERI WEBP ---------------- */
    renderAcaraEditorView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      const ev = data.event_config;

      container.innerHTML = `
        <div class="space-y-6 max-w-4xl">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 class="font-display font-extrabold text-xl text-slate-900">Editor Acara, Mode Instansi/Pernikahan &amp; Galeri WebP</h1>
              <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Ubah data acara, beralih antara Mode Pernikahan &amp; Acara Resmi Instansi, dan kompres foto galeri otomatis ≤60 KB.</p>
            </div>
            ${
              !readOnly
                ? `<div class="flex flex-wrap gap-2">
                    <button type="button" id="und-preset-wedding" class="px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-bold hover:bg-emerald-100">Preset Pernikahan</button>
                    <button type="button" id="und-preset-instansi" class="px-3 py-2 rounded-xl border border-slate-300 bg-slate-900 text-white text-xs font-bold hover:bg-slate-800">Preset Acara Resmi Instansi</button>
                  </div>`
                : ''
            }
          </div>

          <form id="und-event-form" class="space-y-5">
            <div class="bg-white rounded-2xl border border-slate-200/90 p-6 space-y-4">
              <h2 class="font-display font-bold text-base text-slate-900">1. Jenis Acara, Tema &amp; Jadwal Utama</h2>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Mode Undangan</label>
                  <select name="mode" ${readOnly ? 'disabled' : ''} class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                    <option value="wedding" ${ev.mode === 'wedding' ? 'selected' : ''}>Pernikahan / Resepsi / Keluarga</option>
                    <option value="instansi" ${ev.mode === 'instansi' ? 'selected' : ''}>Acara Resmi Instansi / Dinas / Korporat</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Tema Visual</label>
                  <select name="theme" ${readOnly ? 'disabled' : ''} class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                    ${Object.values(THEMES)
                      .map((th) => `<option value="${th.id}" ${ev.theme === th.id ? 'selected' : ''}>${escapeHtml(th.label)}</option>`)
                      .join('')}
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Tanggal Acara</label>
                  <input type="date" name="event_date" value="${escapeHtml(ev.event_date || '')}" ${readOnly ? 'disabled' : ''} class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Jam Mulai</label>
                    <input type="time" name="start_time" value="${escapeHtml(ev.start_time || '09:00')}" ${readOnly ? 'disabled' : ''} class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-600 mb-1">Jam Selesai</label>
                    <input type="time" name="end_time" value="${escapeHtml(ev.end_time || '14:00')}" ${readOnly ? 'disabled' : ''} class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
                  </div>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Gedung / Lokasi</label>
                  <input type="text" name="venue_name" value="${escapeHtml(ev.venue_name || '')}" ${readOnly ? 'disabled' : ''} class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Dresscode / Protokol</label>
                  <input type="text" name="dresscode" value="${escapeHtml(ev.dresscode || '')}" ${readOnly ? 'disabled' : ''} class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
                <div class="md:col-span-2">
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Alamat Lengkap Lokasi</label>
                  <input type="text" name="venue_address" value="${escapeHtml(ev.venue_address || '')}" ${readOnly ? 'disabled' : ''} class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
                <div class="md:col-span-2">
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Link Google Maps</label>
                  <input type="url" name="maps_url" value="${escapeHtml(ev.maps_url || '')}" ${readOnly ? 'disabled' : ''} placeholder="https://maps.google.com/?q=..." class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
                </div>
              </div>
            </div>

            <!-- Identitas Pernikahan -->
            <div class="bg-white rounded-2xl border border-slate-200/90 p-6 space-y-4">
              <h2 class="font-display font-bold text-base text-slate-900">2. Detail Mempelai (Mode Pernikahan)</h2>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Panggilan Pria</label>
                  <input type="text" name="groom_short" value="${escapeHtml(ev.groom_short || '')}" ${readOnly ? 'disabled' : ''} class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Panggilan Wanita</label>
                  <input type="text" name="bride_short" value="${escapeHtml(ev.bride_short || '')}" ${readOnly ? 'disabled' : ''} class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Lengkap &amp; Gelar Pria</label>
                  <input type="text" name="groom_name" value="${escapeHtml(ev.groom_name || '')}" ${readOnly ? 'disabled' : ''} class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Lengkap &amp; Gelar Wanita</label>
                  <input type="text" name="bride_name" value="${escapeHtml(ev.bride_name || '')}" ${readOnly ? 'disabled' : ''} class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Orang Tua Mempelai Pria</label>
                  <input type="text" name="groom_parents" value="${escapeHtml(ev.groom_parents || '')}" ${readOnly ? 'disabled' : ''} class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Orang Tua Mempelai Wanita</label>
                  <input type="text" name="bride_parents" value="${escapeHtml(ev.bride_parents || '')}" ${readOnly ? 'disabled' : ''} class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
              </div>
            </div>

            <!-- Identitas Surat Resmi Instansi -->
            <div class="bg-white rounded-2xl border border-slate-200/90 p-6 space-y-4">
              <h2 class="font-display font-bold text-base text-slate-900">3. Detail Kop Surat &amp; Pejabat (Mode Acara Resmi Instansi)</h2>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Instansi / Lembaga</label>
                  <input type="text" name="instansi_name" value="${escapeHtml(ev.instansi_name || '')}" ${readOnly ? 'disabled' : ''} class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Unit Kerja / Dinas / Fakultas</label>
                  <input type="text" name="instansi_unit" value="${escapeHtml(ev.instansi_unit || '')}" ${readOnly ? 'disabled' : ''} class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nomor Surat Undangan</label>
                  <input type="text" name="letter_no" value="${escapeHtml(ev.letter_no || '')}" ${readOnly ? 'disabled' : ''} class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Sifat Surat</label>
                  <input type="text" name="letter_nature" value="${escapeHtml(ev.letter_nature || '')}" ${readOnly ? 'disabled' : ''} class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
                <div class="md:col-span-2">
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Perihal / Judul Acara Resmi</label>
                  <input type="text" name="letter_subject" value="${escapeHtml(ev.letter_subject || '')}" ${readOnly ? 'disabled' : ''} class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Jabatan Penandatangan</label>
                  <input type="text" name="signer_role" value="${escapeHtml(ev.signer_role || '')}" ${readOnly ? 'disabled' : ''} class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Pejabat Penandatangan</label>
                  <input type="text" name="signer_name" value="${escapeHtml(ev.signer_name || '')}" ${readOnly ? 'disabled' : ''} class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
                <div class="md:col-span-2">
                  <label class="block text-xs font-semibold text-slate-600 mb-1">NIP / ID Pegawai (Opsional)</label>
                  <input type="text" name="signer_nip" value="${escapeHtml(ev.signer_nip || '')}" ${readOnly ? 'disabled' : ''} class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
                </div>
              </div>
            </div>

            ${
              !readOnly
                ? `<div class="flex justify-end">
                    <button type="submit" class="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700">
                      <i data-lucide="save" class="w-4 h-4"></i>
                      Simpan Pengaturan Acara
                    </button>
                  </div>`
                : ''
            }
          </form>

          <!-- 4. GALERI FOTO AUTO-WEBP <= 60 KB & EKSPOR STATIC JSON (0-EP) -->
          <div class="bg-white rounded-2xl border border-slate-200/90 p-6 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 class="font-display font-bold text-base text-slate-900">4. Galeri Foto (Auto-Kompres WebP ≤60 KB) &amp; Mode 0-EP</h2>
                <p class="text-xs text-slate-500 mt-0.5">Unggah foto otomatis diperkecil di browser agar hemat storage hosting, atau tempel link CDN/Cloudflare R2 (0 KB).</p>
              </div>
              <button type="button" id="und-export-static-json" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-bold hover:bg-emerald-100">
                <i data-lucide="file-json" class="w-4 h-4"></i>
                Ekspor Static JSON (0-EP)
              </button>
            </div>

            ${
              !readOnly
                ? `<div class="flex flex-wrap items-center gap-2.5">
                    <label class="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer">
                      <i data-lucide="upload" class="w-4 h-4"></i>
                      Upload Foto Auto-WebP ≤60 KB
                      <input type="file" id="und-gallery-file" accept="image/*" class="hidden" />
                    </label>
                    <input type="url" id="und-gallery-url" placeholder="Atau tempel link Cloudflare R2 / CDN (https://...)" class="flex-1 min-w-[220px] px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-mono" />
                    <button type="button" id="und-gallery-add-url" class="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50">Tambah URL</button>
                  </div>`
                : ''
            }

            <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
              ${data.gallery
                .map(
                  (g) => `
                <div class="rounded-xl border border-slate-200 overflow-hidden bg-slate-50 relative group">
                  <div class="aspect-[4/3] overflow-hidden">
                    <img src="${escapeHtml(sanitizeImgUrl(g.url))}" alt="${escapeHtml(g.caption || '')}" class="w-full h-full object-cover" />
                  </div>
                  <div class="px-2.5 py-2 flex items-center justify-between gap-1 text-[11px]">
                    <span class="truncate text-slate-600">${escapeHtml(g.caption || 'Foto Galeri')}</span>
                    ${!readOnly ? `<button type="button" data-del-gal="${escapeHtml(g.id)}" class="text-rose-600 font-bold hover:underline shrink-0">Hapus</button>` : ''}
                  </div>
                </div>`
                )
                .join('')}
            </div>
          </div>
        </div>
      `;

      const form = document.getElementById('und-event-form');
      if (form && !readOnly) {
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(form);
          API.updateTenant(tenant.id, (t) => {
            this.ensureData(t);
            const c = t.data.event_config;
            [
              'mode', 'theme', 'event_date', 'start_time', 'end_time', 'venue_name', 'venue_address',
              'maps_url', 'dresscode', 'groom_short', 'bride_short', 'groom_name', 'bride_name',
              'groom_parents', 'bride_parents', 'instansi_name', 'instansi_unit', 'letter_no',
              'letter_nature', 'letter_subject', 'signer_role', 'signer_name', 'signer_nip',
            ].forEach((k) => {
              c[k] = String(fd.get(k) || '').trim();
            });
            c.cover_image =
              c.mode === 'instansi'
                ? (global.BUKAS_CONFIG && global.BUKAS_CONFIG.images && global.BUKAS_CONFIG.images.undanganInstansi) || c.cover_image
                : (global.BUKAS_CONFIG && global.BUKAS_CONFIG.images && global.BUKAS_CONFIG.images.undanganWedding) || c.cover_image;
          });
          UI.toast('Pengaturan acara & tema berhasil disimpan!', 'success');
          if (onMutate) onMutate();
        });
      }

      const presetWed = document.getElementById('und-preset-wedding');
      if (presetWed) {
        presetWed.addEventListener('click', () => {
          API.updateTenant(tenant.id, (t) => {
            this.ensureData(t);
            t.data.event_config.mode = 'wedding';
            t.data.event_config.theme = 'royal-ivory';
            t.data.event_config.cover_image = global.BUKAS_CONFIG.images.undanganWedding;
          });
          UI.toast('Beralih ke Mode Pernikahan (Royal Ivory).', 'success');
          if (onMutate) onMutate();
        });
      }

      const presetInst = document.getElementById('und-preset-instansi');
      if (presetInst) {
        presetInst.addEventListener('click', () => {
          API.updateTenant(tenant.id, (t) => {
            this.ensureData(t);
            t.data.event_config.mode = 'instansi';
            t.data.event_config.theme = 'resmi-instansi';
            t.data.event_config.cover_image = global.BUKAS_CONFIG.images.undanganInstansi;
            t.data.event_config.sessions = [
              { id: 'si-1', title: 'Registrasi Peserta & Coffee Break', date: t.data.event_config.event_date, time: '08:00 – 09:00 WIB', location: 'Lobi Auditorium Utama' },
              { id: 'si-2', title: 'Sambutan & Peresmian Layanan Digital', date: t.data.event_config.event_date, time: '09:00 – 11:30 WIB', location: 'Auditorium Gedung Merdeka' },
            ];
          });
          UI.toast('Beralih ke Mode Acara Resmi Instansi / Dinas (Kop Surat + Nomor Surat).', 'success');
          if (onMutate) onMutate();
        });
      }

      const galFile = document.getElementById('und-gallery-file');
      if (galFile && !readOnly) {
        galFile.addEventListener('change', async () => {
          const f = galFile.files && galFile.files[0];
          if (!f) return;
          try {
            const res = await this.compressImageToWebP(f, { maxWidth: 800, maxKB: 60 });
            API.updateTenant(tenant.id, (t) => {
              this.ensureData(t);
              t.data.gallery.push({
                id: 'gal-' + Date.now(),
                caption: f.name.replace(/\.[^.]+$/, '').slice(0, 40),
                url: res.dataUrl,
              });
            });
            UI.toast(`Foto dikompres otomatis ${res.origKB} KB → ${res.finalKB} KB (WebP)!`, 'success');
            if (onMutate) onMutate();
          } catch (err) {
            UI.toast(err.message || 'Gagal mengompres foto.', 'error');
          }
        });
      }

      const galUrlBtn = document.getElementById('und-gallery-add-url');
      if (galUrlBtn && !readOnly) {
        galUrlBtn.addEventListener('click', () => {
          const inp = document.getElementById('und-gallery-url');
          const u = sanitizeImgUrl(inp ? inp.value : '');
          if (!u) {
            UI.toast('Masukkan link gambar valid berawalan https://', 'error');
            return;
          }
          API.updateTenant(tenant.id, (t) => {
            this.ensureData(t);
            t.data.gallery.push({ id: 'gal-' + Date.now(), caption: 'Foto CDN (0 KB)', url: u });
          });
          UI.toast('Foto CDN (0 KB hosting) ditambahkan ke galeri.', 'success');
          if (onMutate) onMutate();
        });
      }

      container.querySelectorAll('[data-del-gal]').forEach((b) => {
        b.addEventListener('click', () => {
          const id = b.getAttribute('data-del-gal');
          API.updateTenant(tenant.id, (t) => {
            t.data.gallery = (t.data.gallery || []).filter((x) => x.id !== id);
          });
          if (onMutate) onMutate();
        });
      });

      const staticBtn = document.getElementById('und-export-static-json');
      if (staticBtn) {
        staticBtn.addEventListener('click', () => {
          const jsonStr = this.buildStaticInvitationJson(tenant);
          const blob = new Blob([jsonStr], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `undangan-${slugifyName(tenant.subdomain)}.json`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          UI.toast(`File undangan-${tenant.subdomain}.json (0 Entry Process) berhasil diunduh.`, 'success');
        });
      }
      refreshIcons();
    },
  };

  global.AppUndangan = AppUndangan;
})(window);
