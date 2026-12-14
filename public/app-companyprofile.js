/**
 * ============================================================================
 * Aplikasi Web Profil Perusahaan — Multi-Template Modern Responsive (Modul #36)
 * - 5 Pilihan Template Modern Responsive:
 *   1. Executive Corporate (Navy & Cobalt)
 *   2. Editorial Studio & Agency (Bento Asimetris & Tipografi Bold)
 *   3. Obsidian Enterprise Dark (Teknologi, Startup & Industri Modern)
 *   4. Industrial & Konstruksi (Legalitas, Sertifikasi & Portofolio Proyek)
 *   5. Clean Minimalist (Bersih, Tenang & Profesional)
 * - Editor CMS Lengkap: Profil/Hero/Visi-Misi, Layanan, Portofolio, Tim/Testimoni/FAQ, Kotak Masuk Leads/RFQ
 * - Pratinjau Live Responsif (Desktop / Tablet / HP) + Buka Website Publik Penuh
 * - Kompresi Foto WebP Otomatis + Ekspor HTML Statis 1-File Siap Upload Hosting
 * ============================================================================
 */
(function (global) {
  'use strict';

  const Utils = {
    escapeHtml: (s) => (typeof global.escapeHtml === 'function' ? global.escapeHtml(s) : String(s == null ? '' : s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]))),
    todayISO: () => (typeof global.todayISO === 'function' ? global.todayISO() : new Date().toISOString().slice(0, 10)),
    formatDate: (d) => (typeof global.formatDateID === 'function' ? global.formatDateID(d) : String(d || '-')),
    normalizePhone: (p) => {
      const digits = String(p || '').replace(/\D/g, '');
      if (!digits) return '';
      if (digits.startsWith('0')) return '62' + digits.slice(1);
      if (digits.startsWith('62')) return digits;
      return '62' + digits;
    },
    sanitizeUrl: (u) => {
      const raw = String(u || '').trim();
      if (!raw) return '';
      if (/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(raw)) return raw;
      if (/^https?:\/\//i.test(raw)) return raw;
      if (raw.startsWith('/')) return raw;
      return '';
    },
    openWhatsApp: (phone, message, recipientName) => {
      if (global.UI && typeof global.UI.openWaModal === 'function') {
        global.UI.openWaModal({
          phone: phone || '',
          recipientName: recipientName || 'Klien',
          title: 'Balas / Hubungi via WhatsApp',
          message: message || '',
        });
      } else if (phone) {
        const clean = Utils.normalizePhone(phone);
        if (clean) window.open(`https://wa.me/${clean}?text=${encodeURIComponent(message || '')}`, '_blank', 'noopener');
      }
    },
  };

  const DEFAULT_IMAGES = {
    hero: '/src/assets/images/cp_hero_corporate_1797235976616.jpg',
    tower: '/src/assets/images/cp_portfolio_tower_1797235972114.jpg',
    factory: '/src/assets/images/cp_portfolio_factory_1797235974824.jpg',
    showcase: '/src/assets/images/card_companyprofile_1797235975033.jpg',
  };

  const TEMPLATES = {
    'corporate-navy': {
      id: 'corporate-navy',
      name: 'Executive Corporate',
      tagline: 'PT, Manufaktur, Logistik & Konsultan',
      desc: 'Tata letak korporat tegas dengan hero split arsitektural, metrik terukur, layanan bernomor editorial, dan formulir permintaan penawaran.',
      dark: false,
      defaultAccent: '#1D4ED8',
      previewColors: ['#0F172A', '#1D4ED8', '#F8FAFC'],
    },
    'editorial-studio': {
      id: 'editorial-studio',
      name: 'Editorial Studio',
      tagline: 'Agensi Kreatif, Arsitek & Software House',
      desc: 'Tipografi editorial bold, grid layanan asimetris (bento), galeri portofolio interaktif dengan filter kategori, dan nuansa modern kontemporer.',
      dark: false,
      defaultAccent: '#D97706',
      previewColors: ['#09090B', '#D97706', '#FAFAFA'],
    },
    'obsidian-tech': {
      id: 'obsidian-tech',
      name: 'Obsidian Enterprise',
      tagline: 'Teknologi, Energi, Fintech & SaaS B2B',
      desc: 'Antarmuka gelap obsidian berkelas dengan kontras tinggi, aksen biru langit tajam, dan blok studi kasus berorientasi angka hasil.',
      dark: true,
      defaultAccent: '#0EA5E9',
      previewColors: ['#090D16', '#0EA5E9', '#111827'],
    },
    'industrial-amber': {
      id: 'industrial-amber',
      name: 'Industrial & Proyek',
      tagline: 'Kontraktor, Pabrik OEM & Supplier B2B',
      desc: 'Menonjolkan legalitas NIB/ISO, rekam jejak proyek lapangan, kapabilitas teknis, serta tombol permintaan RAB dan survei cepat.',
      dark: false,
      defaultAccent: '#EA580C',
      previewColors: ['#1E293B', '#EA580C', '#F8FAFC'],
    },
    'minimal-emerald': {
      id: 'minimal-emerald',
      name: 'Clean Minimalist',
      tagline: 'Klinik Korporat, Agribisnis & Jasa Profesional',
      desc: 'Desain lapang super bersih dengan palet hijau zamrud menenangkan, fokus pada visi-misi, struktur tim profesional, dan kepercayaan klien.',
      dark: false,
      defaultAccent: '#047857',
      previewColors: ['#064E3B', '#047857', '#FFFFFF'],
    },
  };

  const ACCENT_PRESETS = [
    { id: 'auto', label: 'Bawaan Template', hex: '' },
    { id: 'cobalt', label: 'Cobalt Blue', hex: '#1D4ED8' },
    { id: 'emerald', label: 'Forest Emerald', hex: '#047857' },
    { id: 'amber', label: 'Warm Amber', hex: '#D97706' },
    { id: 'orange', label: 'Industrial Orange', hex: '#EA580C' },
    { id: 'sky', label: 'Electric Sky', hex: '#0284C7' },
    { id: 'slate', label: 'Charcoal Slate', hex: '#0F172A' },
  ];

  const uiState = {
    previewDevice: 'desktop', // 'desktop' | 'tablet' | 'mobile'
    portfolioFilter: 'Semua',
    openFaqIndex: 0,
    leadFilter: 'Semua',
    leadSearch: '',
    mobileMenuOpen: false,
    editingServiceId: null,
    editingPortfolioId: null,
    editingTeamId: null,
  };

  function getTemplate(templateId) {
    return TEMPLATES[templateId] || TEMPLATES['corporate-navy'];
  }

  function resolveAccent(cfg) {
    const tpl = getTemplate(cfg && cfg.template_id);
    if (cfg && cfg.accent_color && /^#[0-9a-f]{6}$/i.test(cfg.accent_color)) {
      return cfg.accent_color;
    }
    return tpl.defaultAccent;
  }

  function saveData(tenantId, d) {
    if (global.API && typeof global.API.updateTenant === 'function') {
      global.API.updateTenant(tenantId, (t) => {
        t.data = d;
      });
    }
  }

  function compressImageToWebP(file, opts) {
    const maxWidth = (opts && opts.maxWidth) || 1280;
    const quality = (opts && opts.quality) || 0.82;
    return new Promise((resolve, reject) => {
      if (!file || !file.type || !file.type.startsWith('image/')) {
        reject(new Error('File harus berupa gambar (JPG, PNG, atau WebP).'));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const ratio = img.width > maxWidth ? maxWidth / img.width : 1;
          const w = Math.max(1, Math.round(img.width * ratio));
          const h = Math.max(1, Math.round(img.height * ratio));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/webp', quality);
          resolve({
            dataUrl,
            origKB: Math.max(1, Math.round(file.size / 1024)),
            finalKB: Math.max(1, Math.round((dataUrl.length * 0.75) / 1024)),
          });
        };
        img.onerror = () => reject(new Error('Gagal membaca file gambar.'));
        img.src = reader.result;
      };
      reader.onerror = () => reject(new Error('Gagal membaca file.'));
      reader.readAsDataURL(file);
    });
  }

  function ensureData(tenant) {
    if (!tenant.data || typeof tenant.data !== 'object') tenant.data = {};
    const d = tenant.data;
    const s = (tenant && tenant.settings) || {};

    const defaultConfig = {
      template_id: 'corporate-navy',
      accent_color: '',
      company_name: tenant.name || 'PT Nusantara Karya Mandiri',
      industry: 'Konstruksi, Rekayasa & Solusi Infrastruktur B2B',
      founded_year: '2012',
      legal_credentials: 'ISO 9001:2015 · SMK3 Tersertifikasi · NIB Terverifikasi',
      hero_headline: 'Membangun Infrastruktur Komersial & Fasilitas Industri yang Presisi dan Tepat Waktu',
      hero_subheadline: 'Mitra terpercaya bagi perusahaan manufaktur, properti komersial, dan pengelola kawasan industri di seluruh Indonesia sejak 2012.',
      hero_cta_label: 'Ajukan Penawaran Proyek',
      hero_secondary_label: 'Lihat Portofolio',
      hero_image: DEFAULT_IMAGES.hero,
      about_title: 'Komitmen Kualitas & Transparansi di Setiap Tahap Eksekusi',
      about_description: 'PT Nusantara Karya Mandiri memadukan keahlian teknik sipil, manajemen proyek berbasis jadwal terukur, dan standar keselamatan kerja tinggi. Setiap proyek dikelola langsung oleh tim insinyur bersertifikat dengan laporan progres mingguan yang dapat dipantau klien secara terbuka.',
      vision: 'Menjadi mitra rekayasa dan pembangunan fasilitas komersial paling dipercaya di Indonesia melalui ketepatan mutu, biaya, dan waktu.',
      mission: 'Menghadirkan solusi rancang-bangun terintegrasi yang efisien, menerapkan standar keselamatan K3 tanpa kompromi, serta membangun kemitraan jangka panjang yang transparan.',
      address: s.address || 'Jl. Jenderal Sudirman Kav. 45, Gedung Graha Nusantara Lt. 8, Jakarta Selatan',
      city: 'Jakarta Selatan, DKI Jakarta',
      email: 'halo@nusantarakarya.co.id',
      phone: s.admin_wa || '085946000019',
      operating_hours: s.operating_hours || 'Senin – Jumat, 08:30 – 17:30 WIB',
      maps_url: 'https://maps.google.com/?q=Sudirman+Jakarta+Selatan',
      instagram: 'https://instagram.com/nusantarakarya.id',
      linkedin: 'https://linkedin.com/company/nusantarakarya',
      youtube: '',
      stats: [
        { value: '14+ Thn', label: 'Pengalaman Industri' },
        { value: '185+', label: 'Proyek Selesai Tepat Waktu' },
        { value: '98%', label: 'Tingkat Kepuasan Klien' },
        { value: '62 Orang', label: 'Insinyur & Tenaga Ahli' },
      ],
      clients: [
        'PT Sinar Logistik Nusantara',
        'Graha Properti Utama',
        'PT Agro Pangan Sentosa',
        'Kawan Lama Industri',
        'Bina Medika Group',
        'PT Surya Energi Mandiri',
      ],
    };

    if (!d.cp_config || typeof d.cp_config !== 'object') {
      d.cp_config = { ...defaultConfig };
    } else {
      Object.keys(defaultConfig).forEach((k) => {
        if (d.cp_config[k] === undefined) {
          d.cp_config[k] = defaultConfig[k];
        }
      });
    }

    if (!Array.isArray(d.cp_services)) {
      d.cp_services = [
        {
          id: 'srv-1',
          category: 'Rancang Bangun',
          title: 'Konstruksi Gedung Kantor & Komersial',
          price_hint: 'Mulai Rp 5,5 Jt / m²',
          description: 'Perencanaan arsitektur, struktur baja/beton bertulang, hingga serah terima siap pakai untuk gedung perkantoran, showroom, dan ruko modern.',
          highlights: 'Gambar kerja DED & RAB rinci, pengawasan insinyur tetap, garansi struktur 5 tahun',
        },
        {
          id: 'srv-2',
          category: 'Industri',
          title: 'Gudang Logistik & Fasilitas Pabrik OEM',
          price_hint: 'Skema Turnkey / EPC',
          description: 'Pembangunan gudang bentang lebar, lantai epoxy heavy-duty, ruang produksi higienis, serta instalasi utilitas mekanikal & elektrikal.',
          highlights: 'Standar lantai rata presisi tinggi, sistem drainase & pemadam kebakaran lengkap',
        },
        {
          id: 'srv-3',
          category: 'Interior',
          title: 'Fit-Out Interior Kantor & Ruang Publik',
          price_hint: 'Estimasi 45–90 Hari',
          description: 'Penataan ruang kerja modern yang ergonomis, ruang rapat akustik, lobi resepsionis, dan sistem pencahayaan hemat energi.',
          highlights: 'Visualisasi 3D sebelum pengerjaan, pengerjaan rapi minim gangguan operasional',
        },
        {
          id: 'srv-4',
          category: 'Konsultasi',
          title: 'Audit Struktur, Renovasi & Manajemen Proyek',
          price_hint: 'Survei Awal Gratis',
          description: 'Pendampingan kelayakan teknis, revitalisasi gedung eksisting, serta kontrol jadwal dan mutu bagi pemilik proyek korporat.',
          highlights: 'Laporan audit tertulis, rekomendasi efisiensi biaya material hingga 15%',
        },
      ];
    }

    if (!Array.isArray(d.cp_portfolios)) {
      d.cp_portfolios = [
        {
          id: 'prt-1',
          title: 'Menara Perkantoran Meridian Centre 12 Lantai',
          client: 'Graha Properti Utama',
          category: 'Komersial',
          year: '2025',
          metric: 'Selesai 3 Minggu Lebih Cepat · 14.200 m²',
          description: 'Pembangunan struktur utama, fasad curtain wall hemat panas, dan penataan plaza lanskap publik di kawasan bisnis inti.',
          image: DEFAULT_IMAGES.tower,
        },
        {
          id: 'prt-2',
          title: 'Pusat Distribusi & Gudang Otomatis Cikarang',
          client: 'PT Sinar Logistik Nusantara',
          category: 'Industri',
          year: '2025',
          metric: '+42% Kapasitas Penyimpanan · Zero Accident',
          description: 'Konstruksi fasilitas logistik 9.800 m² dengan lantai epoxy beban berat, mezanin baja modular, dan sistem ventilasi alami.',
          image: DEFAULT_IMAGES.factory,
        },
        {
          id: 'prt-3',
          title: 'Atrium Kantor Pusat & Executive Lounge',
          client: 'PT Surya Energi Mandiri',
          category: 'Interior',
          year: '2024',
          metric: '-28% Konsumsi Listrik Pencahayaan',
          description: 'Transformasi lobi utama dan ruang kolaborasi multi-lantai dengan pencahayaan alami skylight kayu-baja modern.',
          image: DEFAULT_IMAGES.hero,
        },
      ];
    }

    if (!Array.isArray(d.cp_team)) {
      d.cp_team = [
        {
          id: 'tm-1',
          name: 'Ir. Hendra Wijaya, M.T.',
          role: 'Direktur Utama',
          bio: '18 tahun memimpin proyek gedung bertingkat dan kawasan industri nasional.',
          linkedin: '',
        },
        {
          id: 'tm-2',
          name: 'Rina Kartikasari, S.Ars.',
          role: 'Kepala Divisi Arsitektur & Desain',
          bio: 'Spesialis desain bangunan komersial hemat energi dan tata ruang korporat.',
          linkedin: '',
        },
        {
          id: 'tm-3',
          name: 'Bagus Pratama, S.T.',
          role: 'Manajer Konstruksi & K3',
          bio: 'Tersertifikasi Ahli K3 Utama dengan rekam jejak zero-accident di 40+ proyek.',
          linkedin: '',
        },
      ];
    }

    if (!Array.isArray(d.cp_testimonials)) {
      d.cp_testimonials = [
        {
          id: 'tst-1',
          name: 'Budi Santoso',
          role: 'Direktur Operasional',
          company: 'PT Sinar Logistik Nusantara',
          quote: 'Sebelumnya proyek gudang kami sering molor karena koordinasi vendor terpisah. Bersama PT Nusantara Karya Mandiri, laporan progres mingguan selalu jelas dan fasilitas seluas 9.800 m² selesai tepat jadwal tanpa pembengkakan anggaran.',
        },
        {
          id: 'tst-2',
          name: 'Dewi Anggraini',
          role: 'VP Property Development',
          company: 'Graha Properti Utama',
          quote: 'Ketelitian tim struktur dan kerapian hasil akhir membuat tingkat serapan penyewa gedung kami langsung mencapai 92% dalam empat bulan pertama setelah serah terima.',
        },
      ];
    }

    if (!Array.isArray(d.cp_faqs)) {
      d.cp_faqs = [
        {
          id: 'faq-1',
          question: 'Bagaimana alur permintaan penawaran harga (RAB) dan survei lokasi?',
          answer: 'Anda cukup mengisi formulir penawaran di bawah atau menghubungi tim kami via WhatsApp. Tim teknis akan menjadwalkan survei lokasi dalam 2–3 hari kerja dan menyusun estimasi RAB rinci tanpa biaya survei awal untuk area Jabodetabek dan Jawa.',
        },
        {
          id: 'faq-2',
          question: 'Apakah perusahaan melayani proyek di luar pulau Jawa?',
          answer: 'Ya, kami memiliki pengalaman menangani pembangunan gudang logistik, kantor cabang, dan fasilitas komersial di Sumatra, Kalimantan, Sulawesi, dan Bali dengan dukungan rantai pasok lokal tersertifikasi.',
        },
        {
          id: 'faq-3',
          question: 'Bagaimana skema pembayaran dan garansi pasca serah terima?',
          answer: 'Pembayaran dilakukan bertahap sesuai termin progres fisik yang diverifikasi bersama di lapangan. Setiap proyek dilengkapi masa pemeliharaan dan garansi kebocoran/struktur sesuai kontrak resmi.',
        },
      ];
    }

    if (!Array.isArray(d.cp_leads)) {
      d.cp_leads = [
        {
          id: 'ld-101',
          date: Utils.todayISO(),
          name: 'Arif Rahman',
          company: 'PT Karya Pangan Makmur',
          phone: '081298765432',
          email: 'arif@karyapangan.co.id',
          service: 'Gudang Logistik & Fasilitas Pabrik OEM',
          message: 'Mohon informasi estimasi pembangunan gudang cold-storage luas 1.500 m² di Karawang untuk kuartal depan.',
          status: 'Baru',
        },
        {
          id: 'ld-102',
          date: Utils.todayISO(),
          name: 'Siti Nurhaliza',
          company: 'Klinik Medika Sejahtera',
          phone: '081355443322',
          email: 'procurement@medikasejahtera.id',
          service: 'Fit-Out Interior Kantor & Ruang Publik',
          message: 'Kami ingin renovasi area lobi dan 3 lantai ruang layanan di Surabaya. Bisa dijadwalkan meeting online minggu ini?',
          status: 'Dihubungi',
        },
      ];
    }

    return d;
  }

  function getPublicUrlForTenant(tenant) {
    const sub = (tenant && tenant.subdomain) || 'profilperusahaan';
    const rootDomain =
      (global.BUKAS_CONFIG && global.BUKAS_CONFIG.seo && global.BUKAS_CONFIG.seo.rootDomain) || 'mdigi.my.id';
    return `https://${rootDomain}/?s=${encodeURIComponent(sub)}`;
  }

  /* ==========================================================================
     PUBLIC COMPANY PROFILE RENDERER (5 TEMPLATE MODERN RESPONSIVE)
     ========================================================================== */
  function buildWebsiteMarkup(tenant, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const d = ensureData(tenant);
    const cfg = d.cp_config;
    const tpl = getTemplate(cfg.template_id);
    const accent = resolveAccent(cfg);
    const isDark = tpl.dark;
    const isPreviewEmbed = Boolean(opts.embeddedPreview);
    const uid = opts.uid || 'cp-site';

    const isExport = Boolean(opts.forExport);
    const resolveAssetUrl = (u) => {
      const clean = Utils.sanitizeUrl(u);
      if (!clean) return '';
      if (isExport && clean.startsWith('/')) {
        const origin =
          typeof window !== 'undefined' &&
          window.location &&
          /^https?:\/\//i.test(window.location.origin) &&
          !/localhost|127\.0\.0\.1/i.test(window.location.hostname)
            ? window.location.origin
            : 'https://mdigi.my.id';
        return origin.replace(/\/$/, '') + clean;
      }
      return clean;
    };

    const e = Utils.escapeHtml;
    const companyName = cfg.company_name || tenant.name || 'Nama Perusahaan';
    const heroImg = resolveAssetUrl(cfg.hero_image) || resolveAssetUrl(DEFAULT_IMAGES.hero);
    const safeLogo = resolveAssetUrl(tenant.settings && tenant.settings.logo);

    const services = d.cp_services || [];
    const portfolios = d.cp_portfolios || [];
    const team = d.cp_team || [];
    const testimonials = d.cp_testimonials || [];
    const faqs = d.cp_faqs || [];
    const stats = Array.isArray(cfg.stats) ? cfg.stats : [];
    const clients = Array.isArray(cfg.clients) ? cfg.clients.filter(Boolean) : [];

    const categories = ['Semua', ...Array.from(new Set(portfolios.map((p) => p.category).filter(Boolean)))];
    const activeCat = isExport
      ? 'Semua'
      : categories.includes(uiState.portfolioFilter)
        ? uiState.portfolioFilter
        : 'Semua';
    const filteredPortfolios =
      activeCat === 'Semua' ? portfolios : portfolios.filter((p) => p.category === activeCat);

    // Template-specific surface tokens (strictly 60-30-10 & WCAG AA contrast)
    let pageBg = 'bg-white text-slate-900';
    let surfaceBg = 'bg-slate-50 border-slate-200';
    let cardBg = 'bg-white border-slate-200/90';
    let mutedText = 'text-slate-600';
    let subtleText = 'text-slate-500';
    let dividerBorder = 'border-slate-200';
    let navBg = 'bg-white/95 border-slate-200 text-slate-900';
    let footerBg = 'bg-slate-950 text-slate-300 border-slate-800';

    if (tpl.id === 'editorial-studio') {
      pageBg = 'bg-[#FAFAFA] text-zinc-950';
      surfaceBg = 'bg-white border-zinc-200';
      cardBg = 'bg-white border-zinc-200';
      mutedText = 'text-zinc-600';
      subtleText = 'text-zinc-500';
      dividerBorder = 'border-zinc-200';
      navBg = 'bg-[#FAFAFA]/95 border-zinc-200 text-zinc-950';
      footerBg = 'bg-zinc-950 text-zinc-300 border-zinc-800';
    } else if (tpl.id === 'obsidian-tech') {
      pageBg = 'bg-[#090D16] text-slate-100';
      surfaceBg = 'bg-[#111827] border-slate-800';
      cardBg = 'bg-[#111827] border-slate-800';
      mutedText = 'text-slate-300';
      subtleText = 'text-slate-400';
      dividerBorder = 'border-slate-800';
      navBg = 'bg-[#090D16]/95 border-slate-800 text-white';
      footerBg = 'bg-[#050810] text-slate-400 border-slate-800/90';
    } else if (tpl.id === 'industrial-amber') {
      pageBg = 'bg-[#F8FAFC] text-slate-900';
      surfaceBg = 'bg-white border-slate-200';
      cardBg = 'bg-white border-slate-200';
      mutedText = 'text-slate-600';
      subtleText = 'text-slate-500';
      dividerBorder = 'border-slate-200';
      navBg = 'bg-slate-900 border-slate-800 text-white';
      footerBg = 'bg-slate-950 text-slate-300 border-slate-800';
    } else if (tpl.id === 'minimal-emerald') {
      pageBg = 'bg-white text-zinc-900';
      surfaceBg = 'bg-zinc-50 border-zinc-200';
      cardBg = 'bg-white border-zinc-200/90';
      mutedText = 'text-zinc-600';
      subtleText = 'text-zinc-500';
      dividerBorder = 'border-zinc-200';
      navBg = 'bg-white/95 border-zinc-200 text-zinc-900';
      footerBg = 'bg-zinc-950 text-zinc-300 border-zinc-800';
    }

    const navLinkClass =
      tpl.id === 'obsidian-tech' || tpl.id === 'industrial-amber'
        ? 'text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0'
        : 'text-slate-600 hover:text-slate-950 transition-colors whitespace-nowrap shrink-0';

    const brandWordmark = safeLogo
      ? `<span class="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <img src="${e(safeLogo)}" alt="${e(companyName)}" referrerpolicy="no-referrer" class="w-8 h-8 rounded-lg object-contain bg-white border border-slate-200 p-0.5 shrink-0" />
          <span class="font-display font-extrabold text-base sm:text-lg tracking-tight">${e(companyName)}</span>
        </span>`
      : `<span class="font-display font-extrabold text-base sm:text-lg tracking-tight whitespace-nowrap shrink-0">${e(companyName)}</span>`;

    // Hero Layout Variation per Template
    let heroSectionHtml = '';
    if (tpl.id === 'editorial-studio') {
      heroSectionHtml = `
        <section id="${uid}-beranda" class="pt-10 sm:pt-16 pb-12 sm:pb-16">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8 sm:space-y-10">
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-end">
              <div class="lg:col-span-8 space-y-4">
                <div class="text-xs sm:text-sm font-medium ${subtleText}">
                  <span>${e(cfg.industry)}</span>
                  <span aria-hidden="true"> · </span>
                  <span>Berdiri ${e(cfg.founded_year)}</span>
                </div>
                <h1 class="font-display font-extrabold text-3xl sm:text-5xl lg:text-[54px] tracking-tight leading-[1.08] text-balance">
                  ${e(cfg.hero_headline)}
                </h1>
              </div>
              <div class="lg:col-span-4 space-y-5">
                <p class="text-sm sm:text-base ${mutedText} leading-relaxed">${e(cfg.hero_subheadline)}</p>
                <div class="flex flex-wrap items-center gap-3">
                  <a href="#${uid}-kontak" class="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg text-white text-sm font-semibold transition-opacity hover:opacity-90 whitespace-nowrap shrink-0" style="background-color:${accent}">
                    ${e(cfg.hero_cta_label || 'Hubungi Kami')}
                    <i data-lucide="arrow-right" class="w-4 h-4 shrink-0"></i>
                  </a>
                  <a href="#${uid}-portofolio" class="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-lg border ${dividerBorder} text-sm font-semibold hover:opacity-80 transition-opacity whitespace-nowrap shrink-0">
                    ${e(cfg.hero_secondary_label || 'Portofolio')}
                  </a>
                </div>
              </div>
            </div>
            <div class="relative rounded-2xl overflow-hidden aspect-[16/9] max-h-[520px] w-full border ${dividerBorder} bg-zinc-200">
              <img src="${e(heroImg)}" alt="${e(companyName)}" referrerpolicy="no-referrer" class="w-full h-full object-cover" onerror="this.style.display='none'" />
            </div>
          </div>
        </section>
      `;
    } else if (tpl.id === 'obsidian-tech') {
      heroSectionHtml = `
        <section id="${uid}-beranda" class="pt-10 sm:pt-16 pb-12 sm:pb-16">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
              <div class="lg:col-span-6 flex flex-col justify-center space-y-6">
                <div class="text-xs sm:text-sm font-medium text-slate-400">
                  <span>${e(cfg.industry)}</span>
                  <span aria-hidden="true"> · </span>
                  <span>${e(cfg.city)}</span>
                </div>
                <h1 class="font-display font-extrabold text-3xl sm:text-5xl tracking-tight leading-[1.1] text-white text-balance">
                  ${e(cfg.hero_headline)}
                </h1>
                <p class="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
                  ${e(cfg.hero_subheadline)}
                </p>
                <div class="flex flex-wrap items-center gap-3 pt-1">
                  <a href="#${uid}-kontak" class="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg text-white text-sm font-semibold transition-opacity hover:opacity-90 whitespace-nowrap shrink-0" style="background-color:${accent}">
                    ${e(cfg.hero_cta_label || 'Jadwalkan Diskusi')}
                    <i data-lucide="arrow-right" class="w-4 h-4 shrink-0"></i>
                  </a>
                  <a href="#${uid}-layanan" class="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg border border-slate-700 text-slate-200 text-sm font-semibold hover:bg-slate-800/80 transition-colors whitespace-nowrap shrink-0">
                    ${e(cfg.hero_secondary_label || 'Kapabilitas Kami')}
                  </a>
                </div>
                ${
                  cfg.legal_credentials
                    ? `<p class="text-xs text-slate-400 pt-2 border-t border-slate-800">${e(cfg.legal_credentials)}</p>`
                    : ''
                }
              </div>
              <div class="lg:col-span-6">
                <div class="relative rounded-2xl overflow-hidden border border-slate-800 bg-slate-900 aspect-[16/10] lg:h-full lg:min-h-[420px]">
                  <img src="${e(heroImg)}" alt="${e(companyName)}" referrerpolicy="no-referrer" class="w-full h-full object-cover" onerror="this.style.display='none'" />
                  <div class="absolute inset-0 bg-gradient-to-t from-[#090D16]/75 via-transparent to-transparent"></div>
                  <div class="absolute bottom-4 left-4 right-4 flex items-center justify-between gap-4 text-xs text-slate-200">
                    <span class="font-semibold">${e(companyName)}</span>
                    <span class="font-mono tabular-nums text-slate-300">Sejak ${e(cfg.founded_year)}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      `;
    } else if (tpl.id === 'industrial-amber') {
      heroSectionHtml = `
        <section id="${uid}-beranda" class="relative bg-slate-900 text-white overflow-hidden">
          <div class="absolute inset-0">
            <img src="${e(heroImg)}" alt="${e(companyName)}" referrerpolicy="no-referrer" class="w-full h-full object-cover opacity-35" onerror="this.style.display='none'" />
            <div class="absolute inset-0 bg-gradient-to-r from-slate-950/95 via-slate-950/80 to-slate-900/50"></div>
          </div>
          <div class="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-24">
            <div class="max-w-3xl space-y-6">
              <div class="text-xs sm:text-sm font-medium text-slate-300">
                <span>${e(cfg.industry)}</span>
                <span aria-hidden="true"> · </span>
                <span>${e(cfg.legal_credentials || (cfg.founded_year ? `Beroperasi Sejak ${cfg.founded_year}` : 'Mitra Profesional Terpercaya'))}</span>
              </div>
              <h1 class="font-display font-extrabold text-3xl sm:text-5xl tracking-tight leading-[1.1] text-white text-balance">
                ${e(cfg.hero_headline)}
              </h1>
              <p class="text-sm sm:text-lg text-slate-200 leading-relaxed max-w-2xl">
                ${e(cfg.hero_subheadline)}
              </p>
              <div class="flex flex-wrap items-center gap-3 pt-2">
                <a href="#${uid}-kontak" class="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-lg text-white text-sm font-bold transition-opacity hover:opacity-90 whitespace-nowrap shrink-0" style="background-color:${accent}">
                  ${e(cfg.hero_cta_label || 'Minta Penawaran / RAB')}
                  <i data-lucide="arrow-right" class="w-4 h-4 shrink-0"></i>
                </a>
                <a href="#${uid}-portofolio" class="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-lg border border-white/25 bg-white/10 text-white text-sm font-semibold hover:bg-white/20 transition-colors whitespace-nowrap shrink-0">
                  ${e(cfg.hero_secondary_label || 'Lihat Rekam Jejak')}
                </a>
              </div>
            </div>
          </div>
        </section>
      `;
    } else if (tpl.id === 'minimal-emerald') {
      heroSectionHtml = `
        <section id="${uid}-beranda" class="pt-12 sm:pt-20 pb-12 sm:pb-16">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div class="max-w-3xl mx-auto text-center space-y-5">
              <div class="text-xs sm:text-sm font-medium text-zinc-500">
                <span>${e(cfg.industry)}</span>
                <span aria-hidden="true"> · </span>
                <span>${e(cfg.city)}</span>
              </div>
              <h1 class="font-display font-extrabold text-3xl sm:text-5xl tracking-tight leading-[1.12] text-zinc-950 text-balance">
                ${e(cfg.hero_headline)}
              </h1>
              <p class="text-sm sm:text-base text-zinc-600 leading-relaxed max-w-2xl mx-auto">
                ${e(cfg.hero_subheadline)}
              </p>
              <div class="flex flex-wrap items-center justify-center gap-3 pt-2">
                <a href="#${uid}-kontak" class="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg text-white text-sm font-semibold transition-opacity hover:opacity-90 whitespace-nowrap shrink-0" style="background-color:${accent}">
                  ${e(cfg.hero_cta_label || 'Konsultasi Sekarang')}
                  <i data-lucide="arrow-right" class="w-4 h-4 shrink-0"></i>
                </a>
                <a href="#${uid}-layanan" class="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg border border-zinc-300 text-zinc-800 text-sm font-semibold hover:bg-zinc-50 transition-colors whitespace-nowrap shrink-0">
                  ${e(cfg.hero_secondary_label || 'Pelajari Layanan')}
                </a>
              </div>
            </div>
            <div class="rounded-2xl overflow-hidden border border-zinc-200 aspect-[16/9] max-h-[480px] w-full bg-zinc-100">
              <img src="${e(heroImg)}" alt="${e(companyName)}" referrerpolicy="no-referrer" class="w-full h-full object-cover" onerror="this.style.display='none'" />
            </div>
          </div>
        </section>
      `;
    } else {
      // Default: Executive Corporate (corporate-navy) — 2-column stretched split hero
      heroSectionHtml = `
        <section id="${uid}-beranda" class="pt-10 sm:pt-16 pb-12 sm:pb-16">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
              <div class="lg:col-span-6 flex flex-col justify-center space-y-5">
                <div class="text-xs sm:text-sm font-semibold" style="color:${accent}">
                  ${e(cfg.industry)}
                </div>
                <h1 class="font-display font-extrabold text-3xl sm:text-5xl tracking-tight leading-[1.1] text-slate-950 text-balance">
                  ${e(cfg.hero_headline)}
                </h1>
                <p class="text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
                  ${e(cfg.hero_subheadline)}
                </p>
                <div class="flex flex-wrap items-center gap-3 pt-1">
                  <a href="#${uid}-kontak" class="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg text-white text-sm font-semibold transition-opacity hover:opacity-90 whitespace-nowrap shrink-0" style="background-color:${accent}">
                    ${e(cfg.hero_cta_label || 'Ajukan Penawaran')}
                    <i data-lucide="arrow-right" class="w-4 h-4 shrink-0"></i>
                  </a>
                  <a href="#${uid}-portofolio" class="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0">
                    ${e(cfg.hero_secondary_label || 'Lihat Portofolio')}
                  </a>
                </div>
                ${
                  cfg.legal_credentials
                    ? `<div class="pt-3 border-t border-slate-200 text-xs text-slate-500">${e(cfg.legal_credentials)}</div>`
                    : ''
                }
              </div>
              <div class="lg:col-span-6">
                <div class="rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 aspect-[16/10] lg:h-full lg:min-h-[410px]">
                  <img src="${e(heroImg)}" alt="${e(companyName)}" referrerpolicy="no-referrer" class="w-full h-full object-cover" onerror="this.style.display='none'" />
                </div>
              </div>
            </div>
          </div>
        </section>
      `;
    }

    // Services layout: Editorial Studio uses asymmetric bento grid; others use clean numbered editorial grid
    const servicesHtml =
      tpl.id === 'editorial-studio'
        ? `<div class="grid grid-cols-1 md:grid-cols-3 gap-5">
            ${services
              .map((srv, idx) => {
                const spanClass = idx === 0 || idx === 3 ? 'md:col-span-2' : 'md:col-span-1';
                return `
                  <article class="${spanClass} rounded-2xl border ${cardBg} p-6 sm:p-8 flex flex-col justify-between gap-5">
                    <div class="space-y-3">
                      <div class="flex items-center justify-between gap-3 text-xs ${subtleText}">
                        <span class="font-mono tabular-nums font-semibold" style="color:${accent}">0${idx + 1}.</span>
                        <span>${e(srv.category || 'Layanan')}</span>
                      </div>
                      <h3 class="font-display font-bold text-xl sm:text-2xl tracking-tight leading-snug">${e(srv.title)}</h3>
                      <p class="text-sm ${mutedText} leading-relaxed">${e(srv.description)}</p>
                    </div>
                    <div class="pt-4 border-t ${dividerBorder} flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span class="${subtleText}">${e(srv.highlights || '')}</span>
                      ${srv.price_hint ? `<span class="font-mono font-semibold tabular-nums" style="color:${accent}">${e(srv.price_hint)}</span>` : ''}
                    </div>
                  </article>
                `;
              })
              .join('')}
          </div>`
        : `<div class="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
            ${services
              .map(
                (srv, idx) => `
              <article class="rounded-2xl border ${cardBg} p-6 sm:p-7 flex flex-col justify-between gap-4">
                <div class="space-y-3">
                  <div class="flex items-center justify-between gap-3 text-xs ${subtleText}">
                    <span class="font-mono font-bold tabular-nums" style="color:${accent}">0${idx + 1}. ${e(srv.category || 'Solusi')}</span>
                    ${srv.price_hint ? `<span class="font-mono font-semibold tabular-nums">${e(srv.price_hint)}</span>` : ''}
                  </div>
                  <h3 class="font-display font-bold text-lg sm:text-xl tracking-tight leading-snug">${e(srv.title)}</h3>
                  <p class="text-sm ${mutedText} leading-relaxed">${e(srv.description)}</p>
                </div>
                ${
                  srv.highlights
                    ? `<div class="pt-4 border-t ${dividerBorder} text-xs ${subtleText} leading-relaxed">${e(srv.highlights)}</div>`
                    : ''
                }
              </article>
            `
              )
              .join('')}
          </div>`;

    return `
      <div class="${pageBg} min-h-full flex flex-col font-sans antialiased" data-cp-site-root="${uid}">
        <!-- TOP BAR 3-ZONA -->
        <header class="${isPreviewEmbed ? 'sticky top-0' : 'sticky top-0'} z-30 border-b backdrop-blur ${navBg}">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
            <a href="#${uid}-beranda" class="min-w-0 truncate">${brandWordmark}</a>
            <nav class="hidden md:flex items-center gap-7 text-sm font-medium">
              <a href="#${uid}-tentang" class="${navLinkClass}">Tentang</a>
              <a href="#${uid}-layanan" class="${navLinkClass}">Layanan</a>
              <a href="#${uid}-portofolio" class="${navLinkClass}">Portofolio</a>
              <a href="#${uid}-tim" class="${navLinkClass}">Tim</a>
              <a href="#${uid}-kontak" class="${navLinkClass}">Kontak</a>
            </nav>
            <div class="flex items-center gap-2 shrink-0">
              <a href="#${uid}-kontak" class="hidden sm:inline-flex items-center justify-center px-4 py-2 rounded-lg text-white text-xs sm:text-sm font-semibold transition-opacity hover:opacity-90 whitespace-nowrap shrink-0" style="background-color:${accent}">
                Hubungi Kami
              </a>
              <button type="button" data-cp-mobile-toggle="${uid}" class="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border ${dividerBorder}" aria-label="Buka menu navigasi">
                <i data-lucide="menu" class="w-5 h-5"></i>
              </button>
            </div>
          </div>
          <!-- Mobile Navigation Drawer -->
          <div id="${uid}-mobile-nav" class="${uiState.mobileMenuOpen ? '' : 'hidden'} md:hidden border-t ${dividerBorder} px-4 py-3 space-y-1">
            <a href="#${uid}-tentang" data-cp-mobile-link="${uid}" class="block py-2.5 text-sm font-medium ${navLinkClass}">Tentang Perusahaan</a>
            <a href="#${uid}-layanan" data-cp-mobile-link="${uid}" class="block py-2.5 text-sm font-medium ${navLinkClass}">Layanan &amp; Solusi</a>
            <a href="#${uid}-portofolio" data-cp-mobile-link="${uid}" class="block py-2.5 text-sm font-medium ${navLinkClass}">Portofolio Proyek</a>
            <a href="#${uid}-tim" data-cp-mobile-link="${uid}" class="block py-2.5 text-sm font-medium ${navLinkClass}">Tim &amp; Testimoni</a>
            <a href="#${uid}-kontak" data-cp-mobile-link="${uid}" class="mt-2 block text-center py-2.5 rounded-lg text-white text-sm font-semibold" style="background-color:${accent}">Ajukan Penawaran</a>
          </div>
        </header>

        <!-- HERO -->
        ${heroSectionHtml}

        <!-- 4-COLUMN QUANTIFIED METRICS STRIP -->
        ${
          stats.length
            ? `<section class="border-y ${dividerBorder} ${isDark ? 'bg-[#0D1322]' : 'bg-slate-50/70'}">
                <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
                  <div class="grid grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-8">
                    ${stats
                      .slice(0, 4)
                      .map(
                        (st) => `
                      <div class="space-y-1">
                        <div class="font-mono text-2xl sm:text-3xl font-extrabold tracking-tight tabular-nums" style="color:${accent}">${e(st.value)}</div>
                        <div class="text-xs sm:text-sm font-medium ${mutedText}">${e(st.label)}</div>
                      </div>
                    `
                      )
                      .join('')}
                  </div>
                </div>
              </section>`
            : ''
        }

        <!-- TENTANG PERUSAHAAN + VISI MISI -->
        <section id="${uid}-tentang" class="py-14 sm:py-20">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
              <div class="lg:col-span-6 space-y-4">
                <div class="text-xs sm:text-sm font-semibold" style="color:${accent}">Tentang Perusahaan</div>
                <h2 class="font-display font-extrabold text-2xl sm:text-4xl tracking-tight leading-tight text-balance">
                  ${e(cfg.about_title)}
                </h2>
                <p class="text-sm sm:text-base ${mutedText} leading-relaxed">
                  ${e(cfg.about_description)}
                </p>
                ${
                  cfg.legal_credentials
                    ? `<p class="text-xs sm:text-sm ${subtleText} pt-2">Legalitas &amp; Standar: <strong class="${isDark ? 'text-slate-200' : 'text-slate-800'}">${e(cfg.legal_credentials)}</strong></p>`
                    : ''
                }
              </div>
              <div class="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div class="rounded-2xl border ${cardBg} p-6 space-y-2.5">
                  <div class="text-xs font-mono font-bold" style="color:${accent}">01. Visi</div>
                  <p class="text-sm ${mutedText} leading-relaxed">${e(cfg.vision)}</p>
                </div>
                <div class="rounded-2xl border ${cardBg} p-6 space-y-2.5">
                  <div class="text-xs font-mono font-bold" style="color:${accent}">02. Misi</div>
                  <p class="text-sm ${mutedText} leading-relaxed">${e(cfg.mission)}</p>
                </div>
              </div>
            </div>

            ${
              clients.length
                ? `<div class="mt-12 pt-8 border-t ${dividerBorder}">
                    <div class="text-xs font-medium ${subtleText} mb-4">Dipercaya oleh perusahaan &amp; mitra strategis</div>
                    <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 items-center">
                      ${clients
                        .map(
                          (cl) => `<div class="text-xs sm:text-sm font-display font-bold ${mutedText} truncate">${e(cl)}</div>`
                        )
                        .join('')}
                    </div>
                  </div>`
                : ''
            }
          </div>
        </section>

        <!-- LAYANAN & KAPABILITAS -->
        ${
          services.length
            ? `<section id="${uid}-layanan" class="py-14 sm:py-20 border-t ${dividerBorder} ${isDark ? 'bg-[#0C1220]' : 'bg-slate-50/50'}">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8 sm:space-y-10">
            <div class="max-w-2xl space-y-2.5">
              <div class="text-xs sm:text-sm font-semibold" style="color:${accent}">Layanan Utama</div>
              <h2 class="font-display font-extrabold text-2xl sm:text-4xl tracking-tight leading-tight text-balance">
                Solusi Terukur untuk Kebutuhan Bisnis Anda
              </h2>
            </div>
            ${servicesHtml}
          </div>
        </section>`
            : ''
        }

        <!-- PORTOFOLIO & STUDI KASUS -->
        ${
          portfolios.length
            ? `<section id="${uid}-portofolio" class="py-14 sm:py-20 border-t ${dividerBorder}">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div class="space-y-2">
                <div class="text-xs sm:text-sm font-semibold" style="color:${accent}">Portofolio &amp; Studi Kasus</div>
                <h2 class="font-display font-extrabold text-2xl sm:text-4xl tracking-tight leading-tight text-balance">
                  Hasil Nyata yang Telah Kami Selesaikan
                </h2>
              </div>
              ${
                categories.length > 2
                  ? `<div class="flex flex-wrap items-center gap-1.5 p-1 rounded-xl border ${dividerBorder} ${isDark ? 'bg-[#111827]' : 'bg-slate-100/80'}">
                      ${categories
                        .map((cat) => {
                          const isAct = cat === activeCat;
                          return `<button type="button" data-cp-port-cat="${e(cat)}" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                            isAct
                              ? 'text-white shadow-sm'
                              : isDark
                                ? 'text-slate-300 hover:text-white'
                                : 'text-slate-600 hover:text-slate-900'
                          }" ${isAct ? `style="background-color:${accent}"` : ''}>${e(cat)}</button>`;
                        })
                        .join('')}
                    </div>`
                  : ''
              }
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              ${filteredPortfolios
                .map((p) => {
                  const pImg = resolveAssetUrl(p.image) || resolveAssetUrl(DEFAULT_IMAGES.tower);
                  return `
                    <article data-cp-port-card="${e(p.category || 'Proyek')}" class="rounded-2xl border ${cardBg} overflow-hidden flex flex-col">
                      <div class="aspect-[4/3] w-full overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-100'}">
                        <img src="${e(pImg)}" alt="${e(p.title)}" loading="lazy" referrerpolicy="no-referrer" class="w-full h-full object-cover" onerror="this.style.display='none'" />
                      </div>
                      <div class="p-6 flex-1 flex flex-col justify-between gap-4">
                        <div class="space-y-2">
                          <div class="text-xs ${subtleText}">
                            <span>${e(p.category || 'Proyek')}</span>
                            <span aria-hidden="true"> · </span>
                            <span>${e(p.client || '')}</span>
                            <span aria-hidden="true"> · </span>
                            <span class="font-mono tabular-nums">${e(p.year || '')}</span>
                          </div>
                          <h3 class="font-display font-bold text-lg tracking-tight leading-snug">${e(p.title)}</h3>
                          <p class="text-sm ${mutedText} leading-relaxed">${e(p.description)}</p>
                        </div>
                        ${
                          p.metric
                            ? `<div class="pt-3 border-t ${dividerBorder} font-mono text-xs font-bold tabular-nums" style="color:${accent}">${e(p.metric)}</div>`
                            : ''
                        }
                      </div>
                    </article>
                  `;
                })
                .join('')}
            </div>
          </div>
        </section>`
            : ''
        }

        <!-- TIM & TESTIMONI KLIEN -->
        ${
          team.length || testimonials.length || faqs.length
            ? `<section id="${uid}-tim" class="py-14 sm:py-20 border-t ${dividerBorder} ${isDark ? 'bg-[#0C1220]' : 'bg-slate-50/50'}"><div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">`
            : ''
        }
            ${
              team.length
                ? `<div class="space-y-8">
                    <div class="max-w-2xl space-y-2">
                      <div class="text-xs sm:text-sm font-semibold" style="color:${accent}">Jajaran Pimpinan &amp; Tim Inti</div>
                      <h2 class="font-display font-extrabold text-2xl sm:text-4xl tracking-tight leading-tight">
                        Dikelola oleh Praktisi Berpengalaman
                      </h2>
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                      ${team
                        .map((m) => {
                          const initials = String(m.name || 'TM')
                            .replace(/^(Ir\.|Dr\.|H\.|Hj\.)\s*/i, '')
                            .split(/\s+/)
                            .slice(0, 2)
                            .map((w) => w[0] || '')
                            .join('')
                            .toUpperCase();
                          return `
                            <article class="rounded-2xl border ${cardBg} p-6 space-y-3">
                              <div class="flex items-center gap-3.5">
                                <div class="w-12 h-12 rounded-xl text-white font-display font-bold text-sm flex items-center justify-center shrink-0" style="background-color:${accent}">
                                  ${e(initials || 'TM')}
                                </div>
                                <div class="min-w-0">
                                  <h3 class="font-display font-bold text-base truncate">${e(m.name)}</h3>
                                  <div class="text-xs font-medium ${subtleText} truncate">${e(m.role)}</div>
                                </div>
                              </div>
                              <p class="text-sm ${mutedText} leading-relaxed">${e(m.bio)}</p>
                            </article>
                          `;
                        })
                        .join('')}
                    </div>
                  </div>`
                : ''
            }

            ${
              testimonials.length
                ? `<div class="space-y-6 pt-4 border-t ${dividerBorder}">
                    <div class="text-xs sm:text-sm font-semibold" style="color:${accent}">Kata Klien Kami</div>
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
                      ${testimonials
                        .map(
                          (t) => `
                        <blockquote class="rounded-2xl border ${cardBg} p-6 sm:p-7 flex flex-col justify-between gap-5">
                          <p class="text-sm sm:text-base ${mutedText} leading-relaxed">"${e(t.quote)}"</p>
                          <footer class="pt-4 border-t ${dividerBorder} text-xs sm:text-sm">
                            <div class="font-display font-bold">${e(t.name)}</div>
                            <div class="${subtleText}">${e(t.role)} · ${e(t.company)}</div>
                          </footer>
                        </blockquote>
                      `
                        )
                        .join('')}
                    </div>
                  </div>`
                : ''
            }

            ${
              faqs.length
                ? `<div class="space-y-6 pt-4 border-t ${dividerBorder}">
                    <div class="max-w-2xl space-y-2">
                      <div class="text-xs sm:text-sm font-semibold" style="color:${accent}">Pertanyaan Umum</div>
                      <h2 class="font-display font-extrabold text-2xl sm:text-3xl tracking-tight">Informasi Kerja Sama</h2>
                    </div>
                    <div class="divide-y ${isDark ? 'divide-slate-800 border-slate-800' : 'divide-slate-200 border-slate-200'} border-y">
                      ${faqs
                        .map((f, idx) => {
                          const isOpen = isExport ? idx === 0 : uiState.openFaqIndex === idx;
                          return `
                            <div>
                              <button type="button" data-cp-faq-idx="${idx}" class="w-full py-4 flex items-center justify-between gap-4 text-left font-display font-bold text-sm sm:text-base">
                                <span>${e(f.question)}</span>
                                <i data-lucide="${isOpen ? 'minus' : 'plus'}" class="w-4 h-4 shrink-0" style="color:${accent}"></i>
                              </button>
                              <div data-cp-faq-panel="${idx}" class="${isOpen ? 'pb-4' : 'hidden'} text-sm ${mutedText} leading-relaxed max-w-3xl">
                                ${e(f.answer)}
                              </div>
                            </div>
                          `;
                        })
                        .join('')}
                    </div>
                  </div>`
                : ''
            }
        ${team.length || testimonials.length || faqs.length ? '</div></section>' : ''}

        <!-- KONTAK & FORMULIR PENAWARAN (RFQ) -->
        <section id="${uid}-kontak" class="py-14 sm:py-20 border-t ${dividerBorder}">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
              <div class="lg:col-span-5 space-y-6">
                <div class="space-y-2">
                  <div class="text-xs sm:text-sm font-semibold" style="color:${accent}">Hubungi Kami</div>
                  <h2 class="font-display font-extrabold text-2xl sm:text-4xl tracking-tight leading-tight">
                    Diskusikan Kebutuhan Perusahaan Anda
                  </h2>
                  <p class="text-sm sm:text-base ${mutedText} leading-relaxed">
                    Kirimkan detail kebutuhan Anda melalui formulir di samping atau hubungi tim kami langsung melalui WhatsApp pada jam kerja.
                  </p>
                </div>

                <div class="space-y-3.5 text-sm ${mutedText} pt-2">
                  <div class="flex items-start gap-3">
                    <i data-lucide="map-pin" class="w-4 h-4 shrink-0 mt-1" style="color:${accent}"></i>
                    <div>
                      <div class="font-semibold ${isDark ? 'text-white' : 'text-slate-900'}">Alamat Kantor</div>
                      <div>${e(cfg.address)}</div>
                    </div>
                  </div>
                  <div class="flex items-start gap-3">
                    <i data-lucide="clock" class="w-4 h-4 shrink-0 mt-1" style="color:${accent}"></i>
                    <div>
                      <div class="font-semibold ${isDark ? 'text-white' : 'text-slate-900'}">Jam Operasional</div>
                      <div>${e(cfg.operating_hours)}</div>
                    </div>
                  </div>
                  <div class="flex items-start gap-3">
                    <i data-lucide="phone" class="w-4 h-4 shrink-0 mt-1" style="color:${accent}"></i>
                    <div>
                      <div class="font-semibold ${isDark ? 'text-white' : 'text-slate-900'}">Telepon / WhatsApp &amp; Email</div>
                      <div class="font-mono text-xs sm:text-sm">${e(cfg.phone)} · ${e(cfg.email)}</div>
                    </div>
                  </div>
                </div>

                <div class="flex flex-wrap items-center gap-3 pt-2">
                  ${
                    cfg.phone
                      ? `<a href="https://wa.me/${Utils.normalizePhone(cfg.phone)}?text=${encodeURIComponent(`Halo ${companyName}, saya melihat website profil perusahaan Anda dan ingin berkonsultasi.`)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0">
                          <i data-lucide="message-circle" class="w-4 h-4 shrink-0"></i>
                          Chat WhatsApp
                        </a>`
                      : ''
                  }
                  ${
                    cfg.maps_url
                      ? `<a href="${e(cfg.maps_url)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border ${dividerBorder} text-xs sm:text-sm font-semibold hover:opacity-80 transition-opacity whitespace-nowrap shrink-0">
                          <i data-lucide="navigation" class="w-4 h-4 shrink-0"></i>
                          Buka Google Maps
                        </a>`
                      : ''
                  }
                </div>
              </div>

              <div class="lg:col-span-7">
                <form data-cp-lead-form="${uid}" class="rounded-2xl border ${cardBg} p-6 sm:p-8 space-y-4">
                  <div>
                    <h3 class="font-display font-bold text-lg">Formulir Permintaan Penawaran</h3>
                    <p class="text-xs ${subtleText} mt-0.5">Pesan Anda langsung masuk ke dasbor admin perusahaan dan dapat ditindaklanjuti via WhatsApp.</p>
                  </div>
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label class="block text-xs font-semibold mb-1.5">Nama Lengkap *</label>
                      <input type="text" name="name" required placeholder="Nama Anda" class="w-full px-3.5 py-2.5 rounded-lg border ${isDark ? 'bg-[#090D16] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'} text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold mb-1.5">Nama Perusahaan / Instansi</label>
                      <input type="text" name="company" placeholder="PT / CV / Lembaga" class="w-full px-3.5 py-2.5 rounded-lg border ${isDark ? 'bg-[#090D16] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'} text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold mb-1.5">Nomor WhatsApp *</label>
                      <input type="tel" name="phone" required placeholder="0812xxxxxxxx" class="w-full px-3.5 py-2.5 rounded-lg border ${isDark ? 'bg-[#090D16] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'} text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/30" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold mb-1.5">Email</label>
                      <input type="email" name="email" placeholder="nama@perusahaan.co.id" class="w-full px-3.5 py-2.5 rounded-lg border ${isDark ? 'bg-[#090D16] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'} text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30" />
                    </div>
                  </div>
                  <div>
                    <label class="block text-xs font-semibold mb-1.5">Layanan yang Dibutuhkan</label>
                    <select name="service" class="w-full px-3.5 py-2.5 rounded-lg border ${isDark ? 'bg-[#090D16] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'} text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30">
                      ${services.map((s) => `<option value="${e(s.title)}">${e(s.title)}</option>`).join('')}
                      <option value="Konsultasi Umum">Konsultasi Umum / Lainnya</option>
                    </select>
                  </div>
                  <div>
                    <label class="block text-xs font-semibold mb-1.5">Ringkasan Kebutuhan *</label>
                    <textarea name="message" rows="3" required placeholder="Ceritakan lokasi, skala kebutuhan, atau target waktu Anda..." class="w-full px-3.5 py-2.5 rounded-lg border ${isDark ? 'bg-[#090D16] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'} text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"></textarea>
                  </div>
                  <div class="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <span data-cp-lead-feedback="${uid}" class="text-xs font-medium text-emerald-600 hidden"></span>
                    <button type="submit" class="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg text-white text-sm font-semibold transition-opacity hover:opacity-90 whitespace-nowrap shrink-0" style="background-color:${accent}">
                      <i data-lucide="send" class="w-4 h-4 shrink-0"></i>
                      Kirim Permintaan Penawaran
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        </section>

        <!-- FOOTER -->
        <footer class="border-t ${footerBg} mt-auto">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 text-xs sm:text-sm">
            <div class="space-y-1">
              <div class="font-display font-bold text-white text-base">${e(companyName)}</div>
              <div class="text-slate-400">${e(cfg.city)} · ${e(cfg.operating_hours)}</div>
            </div>
            <div class="flex flex-wrap items-center gap-5 text-slate-400">
              <a href="#${uid}-tentang" class="hover:text-white transition-colors">Tentang</a>
              <a href="#${uid}-layanan" class="hover:text-white transition-colors">Layanan</a>
              <a href="#${uid}-portofolio" class="hover:text-white transition-colors">Portofolio</a>
              <a href="#${uid}-kontak" class="hover:text-white transition-colors">Kontak</a>
              ${cfg.instagram ? `<a href="${e(cfg.instagram)}" target="_blank" rel="noopener noreferrer" class="hover:text-white transition-colors">Instagram</a>` : ''}
              ${cfg.linkedin ? `<a href="${e(cfg.linkedin)}" target="_blank" rel="noopener noreferrer" class="hover:text-white transition-colors">LinkedIn</a>` : ''}
            </div>
          </div>
        </footer>
      </div>
    `;
  }

  function bindWebsiteInteractions(container, tenant, uid, onMutate) {
    const toggleBtn = container.querySelector(`[data-cp-mobile-toggle="${uid}"]`);
    const mobileNav = container.querySelector(`#${uid}-mobile-nav`);
    if (toggleBtn && mobileNav) {
      toggleBtn.addEventListener('click', () => {
        uiState.mobileMenuOpen = !uiState.mobileMenuOpen;
        mobileNav.classList.toggle('hidden', !uiState.mobileMenuOpen);
      });
    }
    container.querySelectorAll(`[data-cp-mobile-link="${uid}"]`).forEach((lnk) => {
      lnk.addEventListener('click', () => {
        uiState.mobileMenuOpen = false;
        if (mobileNav) mobileNav.classList.add('hidden');
      });
    });

    container.querySelectorAll('[data-cp-port-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        uiState.portfolioFilter = btn.getAttribute('data-cp-port-cat') || 'Semua';
        if (onMutate) onMutate();
      });
    });

    container.querySelectorAll('[data-cp-faq-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-cp-faq-idx'));
        uiState.openFaqIndex = uiState.openFaqIndex === idx ? -1 : idx;
        if (onMutate) onMutate();
      });
    });

    const leadForm = container.querySelector(`[data-cp-lead-form="${uid}"]`);
    if (leadForm) {
      leadForm.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const fd = new FormData(leadForm);
        const name = String(fd.get('name') || '').trim();
        const phone = String(fd.get('phone') || '').trim();
        const message = String(fd.get('message') || '').trim();
        if (!name || !phone || !message) {
          if (global.UI) global.UI.toast('Mohon lengkapi nama, nomor WhatsApp, dan kebutuhan Anda.', 'warning');
          return;
        }
        const d = ensureData(tenant);
        d.cp_leads.unshift({
          id: 'ld-' + Date.now(),
          date: Utils.todayISO(),
          name,
          company: String(fd.get('company') || '').trim() || '-',
          phone,
          email: String(fd.get('email') || '').trim() || '-',
          service: String(fd.get('service') || 'Konsultasi Umum'),
          message,
          status: 'Baru',
        });
        saveData(tenant.id, d);
        leadForm.reset();
        const fb = container.querySelector(`[data-cp-lead-feedback="${uid}"]`);
        if (fb) {
          fb.textContent = 'Terima kasih! Pesan penawaran Anda telah diterima dan tercatat di sistem.';
          fb.classList.remove('hidden');
        }
        if (global.UI) global.UI.toast('Permintaan penawaran berhasil dikirim!', 'success');
      });
    }
  }

  function exportStandaloneHtml(tenant) {
    const d = ensureData(tenant);
    const cfg = d.cp_config;
    const companyName = cfg.company_name || tenant.name || 'Profil Perusahaan';
    const accent = resolveAccent(cfg);
    const tpl = getTemplate(cfg.template_id);
    const waPhone = Utils.normalizePhone(cfg.phone || '');
    const safeJson = (val) => JSON.stringify(val).replace(/</g, '\\u003c');
    const bodyHtml = buildWebsiteMarkup(tenant, { uid: 'site', embeddedPreview: false, forExport: true });
    const fullDoc = `<!doctype html>
<html lang="id" class="scroll-smooth">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${Utils.escapeHtml(companyName)} — ${Utils.escapeHtml(cfg.industry || 'Profil Perusahaan')}</title>
  <meta name="description" content="${Utils.escapeHtml(cfg.hero_subheadline || cfg.about_description || companyName)}" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;700&family=Plus+Jakarta+Sans:wght@600;700;800&family=Public+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <script src="https://cdn.tailwindcss.com"></script>
  <script>tailwind.config={theme:{extend:{fontFamily:{display:['"Plus Jakarta Sans"','sans-serif'],sans:['"Public Sans"','sans-serif'],mono:['"JetBrains Mono"','monospace']}}}}</script>
  <script defer src="https://cdn.jsdelivr.net/npm/lucide@0.460.0/dist/umd/lucide.min.js" onload="window.lucide&&window.lucide.createIcons()"></script>
  <style>.tabular-nums{font-variant-numeric:tabular-nums}.text-balance{text-wrap:balance}</style>
</head>
<body class="m-0 p-0">
${bodyHtml}
<script>
document.addEventListener('DOMContentLoaded', function() {
  var ACCENT = ${safeJson(accent)};
  var IS_DARK = ${safeJson(Boolean(tpl.dark))};
  var COMPANY_NAME = ${safeJson(companyName)};
  var WA_PHONE = ${safeJson(waPhone)};
  if (window.lucide) window.lucide.createIcons();

  var t = document.querySelector('[data-cp-mobile-toggle="site"]');
  var nav = document.getElementById('site-mobile-nav');
  if (t && nav) t.addEventListener('click', function(){ nav.classList.toggle('hidden'); });
  document.querySelectorAll('[data-cp-mobile-link="site"]').forEach(function(a){
    a.addEventListener('click', function(){ if (nav) nav.classList.add('hidden'); });
  });

  var portBtns = Array.prototype.slice.call(document.querySelectorAll('[data-cp-port-cat]'));
  var portCards = Array.prototype.slice.call(document.querySelectorAll('[data-cp-port-card]'));
  portBtns.forEach(function(btn) {
    btn.addEventListener('click', function() {
      var cat = btn.getAttribute('data-cp-port-cat') || 'Semua';
      portBtns.forEach(function(b) {
        var active = b === btn;
        b.style.backgroundColor = active ? ACCENT : '';
        b.classList.toggle('text-white', active);
        b.classList.toggle('shadow-sm', active);
        if (!active) {
          b.classList.add(IS_DARK ? 'text-slate-300' : 'text-slate-600');
        } else {
          b.classList.remove('text-slate-300', 'text-slate-600');
        }
      });
      portCards.forEach(function(card) {
        var cardCat = card.getAttribute('data-cp-port-card') || '';
        card.classList.toggle('hidden', cat !== 'Semua' && cardCat !== cat);
      });
    });
  });

  var faqBtns = Array.prototype.slice.call(document.querySelectorAll('[data-cp-faq-idx]'));
  faqBtns.forEach(function(btn) {
    btn.addEventListener('click', function() {
      var idx = btn.getAttribute('data-cp-faq-idx');
      var panel = document.querySelector('[data-cp-faq-panel="' + idx + '"]');
      if (!panel) return;
      var willOpen = panel.classList.contains('hidden');
      document.querySelectorAll('[data-cp-faq-panel]').forEach(function(p) {
        p.classList.add('hidden');
        p.classList.remove('pb-4');
      });
      if (willOpen) {
        panel.classList.remove('hidden');
        panel.classList.add('pb-4');
      }
    });
  });

  var form = document.querySelector('[data-cp-lead-form="site"]');
  if (form) {
    form.addEventListener('submit', function(e) {
      e.preventDefault();
      var fd = new FormData(form);
      var msg = 'Halo ' + COMPANY_NAME + ', saya ' + (fd.get('name') || '') + ' (' + (fd.get('company') || '-') + ') ingin menanyakan layanan: ' + (fd.get('service') || '') + '.\\nDetail: ' + (fd.get('message') || '');
      var fb = document.querySelector('[data-cp-lead-feedback="site"]');
      if (WA_PHONE) {
        window.open('https://wa.me/' + WA_PHONE + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
      }
      if (fb) {
        fb.textContent = WA_PHONE
          ? 'Permintaan Anda siap dikirim melalui WhatsApp.'
          : 'Terima kasih! Silakan hubungi tim kami melalui kontak yang tersedia.';
        fb.classList.remove('hidden');
      }
      form.reset();
    });
  }
});
</script>
</body>
</html>`;
    const blob = new Blob([fullDoc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = String(tenant.subdomain || companyName || 'company-profile').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    a.download = `web-profil-${slug || 'perusahaan'}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (global.UI) global.UI.toast('File HTML statis siap upload ke hosting berhasil diunduh!', 'success');
  }

  function exportLeadsCsv(leads, companyName) {
    const header = ['Tanggal', 'Nama', 'Perusahaan', 'WhatsApp', 'Email', 'Layanan', 'Status', 'Pesan'];
    const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = [header.map(esc).join(',')].concat(
      (leads || []).map((l) => [l.date, l.name, l.company, l.phone, l.email, l.service, l.status, l.message].map(esc).join(','))
    );
    const blob = new Blob(['\uFEFF' + rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `prospek-${String(companyName || 'perusahaan').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (global.UI) global.UI.toast('Daftar prospek berhasil diekspor ke CSV.', 'success');
  }

  /* ==========================================================================
     ADMIN DASHBOARD TABS
     ========================================================================== */
  function renderPreviewTab(container, tenant, onMutate) {
    const d = ensureData(tenant);
    const cfg = d.cp_config;
    const activeTpl = getTemplate(cfg.template_id);
    const activeAccent = cfg.accent_color || '';
    const publicUrl = getPublicUrlForTenant(tenant);
    const e = Utils.escapeHtml;

    const deviceWidthClass =
      uiState.previewDevice === 'mobile'
        ? 'max-w-[390px] mx-auto shadow-xl border border-slate-300 rounded-2xl overflow-hidden'
        : uiState.previewDevice === 'tablet'
          ? 'max-w-[768px] mx-auto shadow-xl border border-slate-300 rounded-2xl overflow-hidden'
          : 'w-full border border-slate-200 rounded-2xl overflow-hidden';

    container.innerHTML = `
      <div class="space-y-6">
        <!-- Header Aksi Cepat -->
        <div class="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div class="space-y-1">
            <h2 class="font-display font-extrabold text-lg sm:text-xl text-slate-900">Pilih Template Modern Responsive</h2>
            <p class="text-xs sm:text-sm text-slate-600">Ganti desain website perusahaan kapan saja dengan 1 klik — seluruh isi profil, layanan, dan portofolio otomatis menyesuaikan.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" id="cp-open-public-btn" class="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors whitespace-nowrap">
              <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
              Buka Website Publik
            </button>
            <button type="button" id="cp-copy-link-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap">
              <i data-lucide="copy" class="w-3.5 h-3.5"></i>
              Salin Link
            </button>
            <button type="button" id="cp-export-html-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors whitespace-nowrap">
              <i data-lucide="download" class="w-3.5 h-3.5"></i>
              Unduh HTML Statis
            </button>
          </div>
        </div>

        <!-- Pilihan 5 Template Modern -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          ${Object.values(TEMPLATES)
            .map((t) => {
              const isSelected = t.id === activeTpl.id;
              return `
                <button type="button" data-select-tpl="${t.id}" class="text-left rounded-2xl border p-4 transition-all flex flex-col justify-between gap-3 ${
                  isSelected
                    ? 'border-orange-500 bg-orange-50/50 ring-2 ring-orange-500/20'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }">
                  <div class="space-y-2.5">
                    <div class="h-14 rounded-xl border border-slate-200/80 overflow-hidden flex">
                      <div class="w-1/2 h-full" style="background:${t.previewColors[0]}"></div>
                      <div class="w-1/4 h-full" style="background:${t.previewColors[1]}"></div>
                      <div class="w-1/4 h-full" style="background:${t.previewColors[2]}"></div>
                    </div>
                    <div>
                      <div class="flex items-center justify-between gap-2">
                        <span class="font-display font-bold text-sm text-slate-900">${e(t.name)}</span>
                        ${isSelected ? '<span class="text-[10px] font-bold text-orange-700">Aktif</span>' : ''}
                      </div>
                      <p class="text-[11px] text-slate-500 mt-0.5 leading-snug">${e(t.tagline)}</p>
                    </div>
                  </div>
                  <p class="text-[11px] text-slate-600 leading-relaxed line-clamp-2">${e(t.desc)}</p>
                </button>
              `;
            })
            .join('')}
        </div>

        <!-- Bar Warna Aksen & Mode Layar -->
        <div class="bg-white rounded-2xl border border-slate-200 px-4 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-xs font-semibold text-slate-700 mr-1">Warna Aksen:</span>
            ${ACCENT_PRESETS.map((ac) => {
              const isAct = activeAccent === ac.hex;
              return `
                <button type="button" data-select-accent="${ac.hex}" class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                  isAct ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }">
                  ${ac.hex ? `<span class="w-3 h-3 rounded-full border border-black/15" style="background:${ac.hex}"></span>` : ''}
                  <span>${e(ac.label)}</span>
                </button>
              `;
            }).join('')}
          </div>

          <div class="flex items-center gap-1 p-1 bg-slate-100 rounded-xl shrink-0 self-start md:self-auto">
            ${[
              { id: 'desktop', label: 'Desktop', icon: 'monitor' },
              { id: 'tablet', label: 'Tablet', icon: 'tablet' },
              { id: 'mobile', label: 'HP', icon: 'smartphone' },
            ]
              .map(
                (dv) => `
              <button type="button" data-preview-device="${dv.id}" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                uiState.previewDevice === dv.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }">
                <i data-lucide="${dv.icon}" class="w-3.5 h-3.5"></i>
                <span>${dv.label}</span>
              </button>
            `
              )
              .join('')}
          </div>
        </div>

        <!-- Live Responsive Preview Frame -->
        <div class="bg-slate-100/80 rounded-2xl border border-slate-200 p-2 sm:p-4">
          <div class="${deviceWidthClass} bg-white">
            <div class="bg-slate-900 text-slate-300 px-4 py-2 flex items-center justify-between gap-3 text-[11px] font-mono">
              <span class="truncate">${e(publicUrl.replace(/^https?:\/\//, ''))}</span>
              <span class="text-slate-400 shrink-0">${e(activeTpl.name)} · ${uiState.previewDevice === 'mobile' ? '390px' : uiState.previewDevice === 'tablet' ? '768px' : '100%'}</span>
            </div>
            <div id="cp-live-preview-mount" class="max-h-[760px] overflow-y-auto">
              ${buildWebsiteMarkup(tenant, { uid: 'cp-prev', embeddedPreview: true })}
            </div>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-select-tpl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTpl = btn.getAttribute('data-select-tpl');
        if (!TEMPLATES[nextTpl]) return;
        d.cp_config.template_id = nextTpl;
        saveData(tenant.id, d);
        if (global.UI) global.UI.toast(`Template diubah ke ${TEMPLATES[nextTpl].name}.`, 'success');
        if (onMutate) onMutate();
      });
    });

    container.querySelectorAll('[data-select-accent]').forEach((btn) => {
      btn.addEventListener('click', () => {
        d.cp_config.accent_color = btn.getAttribute('data-select-accent') || '';
        saveData(tenant.id, d);
        if (onMutate) onMutate();
      });
    });

    container.querySelectorAll('[data-preview-device]').forEach((btn) => {
      btn.addEventListener('click', () => {
        uiState.previewDevice = btn.getAttribute('data-preview-device') || 'desktop';
        if (onMutate) onMutate();
      });
    });

    const openPublicBtn = document.getElementById('cp-open-public-btn');
    if (openPublicBtn) {
      openPublicBtn.addEventListener('click', () => {
        if (global.BukasApp && typeof global.BukasApp.openTenantPublic === 'function') {
          global.BukasApp.openTenantPublic(tenant.subdomain);
        } else {
          window.location.href = `/?s=${encodeURIComponent(tenant.subdomain)}`;
        }
      });
    }

    const copyBtn = document.getElementById('cp-copy-link-btn');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(publicUrl).catch(() => {});
        }
        if (global.UI) global.UI.toast(`Link website disalin: ${publicUrl}`, 'success');
      });
    }

    const exportBtn = document.getElementById('cp-export-html-btn');
    if (exportBtn) {
      exportBtn.addEventListener('click', () => exportStandaloneHtml(tenant));
    }

    const mount = document.getElementById('cp-live-preview-mount');
    if (mount) {
      bindWebsiteInteractions(mount, tenant, 'cp-prev', onMutate);
    }
  }

  function renderProfileTab(container, tenant, onMutate) {
    const d = ensureData(tenant);
    const cfg = d.cp_config;
    const stats = Array.isArray(cfg.stats) ? cfg.stats : [];
    const e = Utils.escapeHtml;

    container.innerHTML = `
      <form id="cp-profile-form" class="space-y-6">
        <div class="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
          <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 class="font-display font-extrabold text-lg text-slate-900">Identitas, Hero Banner &amp; Legalitas</h2>
              <p class="text-xs text-slate-500 mt-0.5">Perubahan di sini otomatis tampil di seluruh 5 template website perusahaan Anda.</p>
            </div>
            <button type="submit" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-bold hover:bg-orange-700 transition-colors">
              <i data-lucide="save" class="w-4 h-4"></i>
              Simpan Perubahan
            </button>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Perusahaan *</label>
              <input type="text" name="company_name" required value="${e(cfg.company_name)}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Bidang Usaha / Industri</label>
              <input type="text" name="industry" value="${e(cfg.industry)}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Tahun Berdiri</label>
              <input type="text" name="founded_year" value="${e(cfg.founded_year)}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Legalitas / Sertifikasi (NIB, ISO, K3)</label>
              <input type="text" name="legal_credentials" value="${e(cfg.legal_credentials)}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm" />
            </div>
            <div class="md:col-span-2">
              <label class="block text-xs font-semibold text-slate-700 mb-1">Judul Utama Hero *</label>
              <input type="text" name="hero_headline" required value="${e(cfg.hero_headline)}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold" />
            </div>
            <div class="md:col-span-2">
              <label class="block text-xs font-semibold text-slate-700 mb-1">Subjudul Hero</label>
              <textarea name="hero_subheadline" rows="2" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm">${e(cfg.hero_subheadline)}</textarea>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Teks Tombol Utama (CTA)</label>
              <input type="text" name="hero_cta_label" value="${e(cfg.hero_cta_label)}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Teks Tombol Sekunder</label>
              <input type="text" name="hero_secondary_label" value="${e(cfg.hero_secondary_label)}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm" />
            </div>
            <div class="md:col-span-2 space-y-2">
              <label class="block text-xs font-semibold text-slate-700">Foto Banner Hero (Upload Otomatis Kompres WebP atau URL)</label>
              <div class="flex flex-col sm:flex-row gap-2">
                <input type="text" name="hero_image" id="cp-hero-img-input" value="${e(cfg.hero_image)}" placeholder="https://... atau upload file di samping" class="flex-1 px-3.5 py-2.5 rounded-lg border border-slate-200 text-xs font-mono" />
                <label class="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 text-xs font-semibold hover:bg-slate-100 cursor-pointer whitespace-nowrap">
                  <i data-lucide="upload" class="w-3.5 h-3.5"></i>
                  Upload Foto
                  <input type="file" id="cp-hero-file" accept="image/*" class="hidden" />
                </label>
              </div>
            </div>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
          <h3 class="font-display font-bold text-base text-slate-900">Tentang Perusahaan, Visi &amp; Misi</h3>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div class="md:col-span-2">
              <label class="block text-xs font-semibold text-slate-700 mb-1">Judul Bagian Tentang Kami</label>
              <input type="text" name="about_title" value="${e(cfg.about_title)}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm" />
            </div>
            <div class="md:col-span-2">
              <label class="block text-xs font-semibold text-slate-700 mb-1">Deskripsi Perusahaan</label>
              <textarea name="about_description" rows="3" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm">${e(cfg.about_description)}</textarea>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Visi</label>
              <textarea name="vision" rows="3" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm">${e(cfg.vision)}</textarea>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Misi</label>
              <textarea name="mission" rows="3" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm">${e(cfg.mission)}</textarea>
            </div>
          </div>

          <div class="pt-3 border-t border-slate-100">
            <div class="text-xs font-semibold text-slate-700 mb-2">4 Angka Pencapaian Perusahaan</div>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              ${[0, 1, 2, 3]
                .map((i) => {
                  const st = stats[i] || { value: '', label: '' };
                  return `
                    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                      <input type="text" name="stat_val_${i}" value="${e(st.value)}" placeholder="Contoh: 185+" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-sm font-mono font-bold" />
                      <input type="text" name="stat_lbl_${i}" value="${e(st.label)}" placeholder="Label pencapaian" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs" />
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
          <h3 class="font-display font-bold text-base text-slate-900">Kontak, Alamat, Klien &amp; Sosial Media</h3>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div class="md:col-span-2">
              <label class="block text-xs font-semibold text-slate-700 mb-1">Alamat Lengkap Kantor</label>
              <input type="text" name="address" value="${e(cfg.address)}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Kota / Provinsi</label>
              <input type="text" name="city" value="${e(cfg.city)}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Jam Operasional</label>
              <input type="text" name="operating_hours" value="${e(cfg.operating_hours)}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor WhatsApp / Telepon</label>
              <input type="tel" name="phone" value="${e(cfg.phone)}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-mono" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Email Resmi</label>
              <input type="email" name="email" value="${e(cfg.email)}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Link Google Maps</label>
              <input type="url" name="maps_url" value="${e(cfg.maps_url)}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-xs font-mono" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Link Instagram</label>
              <input type="url" name="instagram" value="${e(cfg.instagram)}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-xs font-mono" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Link LinkedIn</label>
              <input type="url" name="linkedin" value="${e(cfg.linkedin)}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-xs font-mono" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Daftar Klien / Mitra (pisahkan koma)</label>
              <input type="text" name="clients" value="${e((cfg.clients || []).join(', '))}" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm" />
            </div>
          </div>
          <div class="pt-2 flex justify-end">
            <button type="submit" class="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 transition-colors">
              <i data-lucide="save" class="w-4 h-4"></i>
              Simpan Profil Perusahaan
            </button>
          </div>
        </div>
      </form>
    `;

    const heroFile = document.getElementById('cp-hero-file');
    if (heroFile) {
      heroFile.addEventListener('change', async () => {
        const f = heroFile.files && heroFile.files[0];
        if (!f) return;
        try {
          const res = await compressImageToWebP(f, { maxWidth: 1400, quality: 0.82 });
          const inp = document.getElementById('cp-hero-img-input');
          if (inp) inp.value = res.dataUrl;
          d.cp_config.hero_image = res.dataUrl;
          saveData(tenant.id, d);
          if (global.UI) global.UI.toast(`Banner dikompres ${res.origKB} KB → ${res.finalKB} KB (WebP) dan disimpan.`, 'success');
        } catch (err) {
          if (global.UI) global.UI.toast(err.message || 'Gagal mengompres gambar.', 'error');
        }
      });
    }

    const form = document.getElementById('cp-profile-form');
    if (form) {
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const fd = new FormData(form);
        d.cp_config = {
          ...d.cp_config,
          company_name: String(fd.get('company_name') || '').trim() || tenant.name,
          industry: String(fd.get('industry') || '').trim(),
          founded_year: String(fd.get('founded_year') || '').trim(),
          legal_credentials: String(fd.get('legal_credentials') || '').trim(),
          hero_headline: String(fd.get('hero_headline') || '').trim(),
          hero_subheadline: String(fd.get('hero_subheadline') || '').trim(),
          hero_cta_label: String(fd.get('hero_cta_label') || '').trim(),
          hero_secondary_label: String(fd.get('hero_secondary_label') || '').trim(),
          hero_image: Utils.sanitizeUrl(fd.get('hero_image')) || DEFAULT_IMAGES.hero,
          about_title: String(fd.get('about_title') || '').trim(),
          about_description: String(fd.get('about_description') || '').trim(),
          vision: String(fd.get('vision') || '').trim(),
          mission: String(fd.get('mission') || '').trim(),
          address: String(fd.get('address') || '').trim(),
          city: String(fd.get('city') || '').trim(),
          operating_hours: String(fd.get('operating_hours') || '').trim(),
          phone: String(fd.get('phone') || '').trim(),
          email: String(fd.get('email') || '').trim(),
          maps_url: String(fd.get('maps_url') || '').trim(),
          instagram: String(fd.get('instagram') || '').trim(),
          linkedin: String(fd.get('linkedin') || '').trim(),
          stats: [0, 1, 2, 3]
            .map((i) => ({
              value: String(fd.get(`stat_val_${i}`) || '').trim(),
              label: String(fd.get(`stat_lbl_${i}`) || '').trim(),
            }))
            .filter((x) => x.value || x.label),
          clients: String(fd.get('clients') || '')
            .split(',')
            .map((c) => c.trim())
            .filter(Boolean),
        };
        saveData(tenant.id, d);
        if (global.UI) global.UI.toast('Profil perusahaan berhasil diperbarui.', 'success');
        if (onMutate) onMutate();
      });
    }
  }

  function renderServicesTab(container, tenant, onMutate) {
    const d = ensureData(tenant);
    const services = d.cp_services || [];
    const editing = uiState.editingServiceId ? services.find((s) => s.id === uiState.editingServiceId) : null;
    const e = Utils.escapeHtml;

    container.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form id="cp-service-form" class="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
          <div class="flex items-center justify-between gap-2">
            <h3 class="font-display font-bold text-base text-slate-900">${editing ? 'Edit Layanan' : 'Tambah Layanan Baru'}</h3>
            ${editing ? '<button type="button" id="cp-srv-cancel" class="text-xs font-semibold text-slate-500 hover:text-slate-900">Batal Edit</button>' : ''}
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Judul Layanan / Produk *</label>
            <input type="text" name="title" required value="${e(editing ? editing.title : '')}" placeholder="Contoh: Jasa Konsultasi Pajak Korporat" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Kategori</label>
              <input type="text" name="category" value="${e(editing ? editing.category : '')}" placeholder="Contoh: Konstruksi" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Estimasi Harga / Paket</label>
              <input type="text" name="price_hint" value="${e(editing ? editing.price_hint : '')}" placeholder="Mulai Rp 5 Jt" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm" />
            </div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Deskripsi Layanan *</label>
            <textarea name="description" rows="3" required placeholder="Jelaskan manfaat dan hasil konkret layanan ini..." class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm">${e(editing ? editing.description : '')}</textarea>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Poin Keunggulan Singkat</label>
            <input type="text" name="highlights" value="${e(editing ? editing.highlights : '')}" placeholder="Garansi resmi, tim tersertifikasi, laporan rutin" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm" />
          </div>
          <button type="submit" class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 transition-colors">
            <i data-lucide="${editing ? 'save' : 'plus-circle'}" class="w-4 h-4"></i>
            ${editing ? 'Simpan Perubahan' : 'Tambahkan Layanan'}
          </button>
        </form>

        <div class="lg:col-span-7 space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="font-display font-bold text-base text-slate-900">Daftar Layanan (${services.length})</h3>
          </div>
          ${services
            .map(
              (srv, idx) => `
            <div class="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div class="space-y-1.5 min-w-0">
                <div class="text-xs text-slate-500">
                  <span class="font-mono font-bold text-orange-600">0${idx + 1}.</span>
                  <span> ${e(srv.category || 'Layanan')}</span>
                  ${srv.price_hint ? `<span> · ${e(srv.price_hint)}</span>` : ''}
                </div>
                <h4 class="font-display font-bold text-base text-slate-900">${e(srv.title)}</h4>
                <p class="text-xs sm:text-sm text-slate-600 leading-relaxed">${e(srv.description)}</p>
                ${srv.highlights ? `<p class="text-xs text-slate-500">${e(srv.highlights)}</p>` : ''}
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <button type="button" data-edit-srv="${srv.id}" class="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">Edit</button>
                <button type="button" data-del-srv="${srv.id}" class="px-3 py-1.5 rounded-lg border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-50">Hapus</button>
              </div>
            </div>
          `
            )
            .join('')}
        </div>
      </div>
    `;

    const cancelBtn = document.getElementById('cp-srv-cancel');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => {
        uiState.editingServiceId = null;
        if (onMutate) onMutate();
      });
    }

    const form = document.getElementById('cp-service-form');
    if (form) {
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const fd = new FormData(form);
        const item = {
          id: editing ? editing.id : 'srv-' + Date.now(),
          title: String(fd.get('title') || '').trim(),
          category: String(fd.get('category') || '').trim() || 'Layanan',
          price_hint: String(fd.get('price_hint') || '').trim(),
          description: String(fd.get('description') || '').trim(),
          highlights: String(fd.get('highlights') || '').trim(),
        };
        if (editing) {
          d.cp_services = services.map((s) => (s.id === editing.id ? item : s));
          uiState.editingServiceId = null;
        } else {
          d.cp_services.push(item);
        }
        saveData(tenant.id, d);
        if (global.UI) global.UI.toast(editing ? 'Layanan diperbarui.' : 'Layanan baru ditambahkan.', 'success');
        if (onMutate) onMutate();
      });
    }

    container.querySelectorAll('[data-edit-srv]').forEach((b) => {
      b.addEventListener('click', () => {
        uiState.editingServiceId = b.getAttribute('data-edit-srv');
        if (onMutate) onMutate();
      });
    });
    container.querySelectorAll('[data-del-srv]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.getAttribute('data-del-srv');
        d.cp_services = services.filter((s) => s.id !== id);
        if (uiState.editingServiceId === id) uiState.editingServiceId = null;
        saveData(tenant.id, d);
        if (onMutate) onMutate();
      });
    });
  }

  function renderPortfolioTab(container, tenant, onMutate) {
    const d = ensureData(tenant);
    const items = d.cp_portfolios || [];
    const editing = uiState.editingPortfolioId ? items.find((p) => p.id === uiState.editingPortfolioId) : null;
    const e = Utils.escapeHtml;

    container.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form id="cp-portfolio-form" class="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
          <div class="flex items-center justify-between gap-2">
            <h3 class="font-display font-bold text-base text-slate-900">${editing ? 'Edit Portofolio' : 'Tambah Proyek / Studi Kasus'}</h3>
            ${editing ? '<button type="button" id="cp-prt-cancel" class="text-xs font-semibold text-slate-500 hover:text-slate-900">Batal Edit</button>' : ''}
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Proyek *</label>
            <input type="text" name="title" required value="${e(editing ? editing.title : '')}" placeholder="Contoh: Renovasi Kantor Cabang Utama" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Klien</label>
              <input type="text" name="client" value="${e(editing ? editing.client : '')}" placeholder="PT Maju Jaya" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Kategori</label>
              <input type="text" name="category" value="${e(editing ? editing.category : '')}" placeholder="Komersial / Industri" class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm" />
            </div>
          </div>
          <div class="grid grid-cols-3 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Tahun</label>
              <input type="text" name="year" value="${e(editing ? editing.year : String(new Date().getFullYear()))}" class="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm font-mono" />
            </div>
            <div class="col-span-2">
              <label class="block text-xs font-semibold text-slate-700 mb-1">Hasil Terukur / Metrik</label>
              <input type="text" name="metric" value="${e(editing ? editing.metric : '')}" placeholder="Selesai 100% Tepat Waktu" class="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm" />
            </div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Deskripsi Singkat *</label>
            <textarea name="description" rows="3" required class="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm">${e(editing ? editing.description : '')}</textarea>
          </div>
          <div class="space-y-2">
            <label class="block text-xs font-semibold text-slate-700">Foto Proyek (Upload WebP atau Link)</label>
            <div class="flex gap-2">
              <input type="text" name="image" id="cp-prt-img-input" value="${e(editing ? editing.image : DEFAULT_IMAGES.tower)}" class="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono" />
              <label class="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer hover:bg-slate-100 whitespace-nowrap">
                <i data-lucide="upload" class="w-3.5 h-3.5"></i>
                Upload
                <input type="file" id="cp-prt-file" accept="image/*" class="hidden" />
              </label>
            </div>
          </div>
          <button type="submit" class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 transition-colors">
            <i data-lucide="${editing ? 'save' : 'plus-circle'}" class="w-4 h-4"></i>
            ${editing ? 'Simpan Portofolio' : 'Tambahkan Portofolio'}
          </button>
        </form>

        <div class="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
          ${items
            .map(
              (p) => `
            <article class="bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col">
              <div class="aspect-[4/3] bg-slate-100 overflow-hidden">
                <img src="${e(Utils.sanitizeUrl(p.image) || DEFAULT_IMAGES.tower)}" alt="${e(p.title)}" referrerpolicy="no-referrer" class="w-full h-full object-cover" onerror="this.style.display='none'" />
              </div>
              <div class="p-4 flex-1 flex flex-col justify-between gap-3">
                <div class="space-y-1">
                  <div class="text-[11px] text-slate-500">${e(p.category)} · ${e(p.client)} · ${e(p.year)}</div>
                  <h4 class="font-display font-bold text-sm text-slate-900">${e(p.title)}</h4>
                  <p class="text-xs text-slate-600 line-clamp-2">${e(p.description)}</p>
                  ${p.metric ? `<div class="text-[11px] font-mono font-bold text-emerald-700 pt-1">${e(p.metric)}</div>` : ''}
                </div>
                <div class="flex items-center gap-2 pt-2 border-t border-slate-100">
                  <button type="button" data-edit-prt="${p.id}" class="flex-1 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">Edit</button>
                  <button type="button" data-del-prt="${p.id}" class="flex-1 py-1.5 rounded-lg border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-50">Hapus</button>
                </div>
              </div>
            </article>
          `
            )
            .join('')}
        </div>
      </div>
    `;

    const fileInp = document.getElementById('cp-prt-file');
    if (fileInp) {
      fileInp.addEventListener('change', async () => {
        const f = fileInp.files && fileInp.files[0];
        if (!f) return;
        try {
          const res = await compressImageToWebP(f, { maxWidth: 1000, quality: 0.8 });
          const target = document.getElementById('cp-prt-img-input');
          if (target) target.value = res.dataUrl;
          if (global.UI) global.UI.toast(`Foto proyek dikompres ${res.origKB} KB → ${res.finalKB} KB (WebP).`, 'success');
        } catch (err) {
          if (global.UI) global.UI.toast(err.message || 'Gagal mengompres foto.', 'error');
        }
      });
    }

    const cancelBtn = document.getElementById('cp-prt-cancel');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => {
        uiState.editingPortfolioId = null;
        if (onMutate) onMutate();
      });
    }

    const form = document.getElementById('cp-portfolio-form');
    if (form) {
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const fd = new FormData(form);
        const item = {
          id: editing ? editing.id : 'prt-' + Date.now(),
          title: String(fd.get('title') || '').trim(),
          client: String(fd.get('client') || '').trim() || 'Klien Korporat',
          category: String(fd.get('category') || '').trim() || 'Proyek',
          year: String(fd.get('year') || '').trim(),
          metric: String(fd.get('metric') || '').trim(),
          description: String(fd.get('description') || '').trim(),
          image: Utils.sanitizeUrl(fd.get('image')) || DEFAULT_IMAGES.tower,
        };
        if (editing) {
          d.cp_portfolios = items.map((p) => (p.id === editing.id ? item : p));
          uiState.editingPortfolioId = null;
        } else {
          d.cp_portfolios.unshift(item);
        }
        saveData(tenant.id, d);
        if (global.UI) global.UI.toast(editing ? 'Portofolio diperbarui.' : 'Portofolio ditambahkan.', 'success');
        if (onMutate) onMutate();
      });
    }

    container.querySelectorAll('[data-edit-prt]').forEach((b) => {
      b.addEventListener('click', () => {
        uiState.editingPortfolioId = b.getAttribute('data-edit-prt');
        if (onMutate) onMutate();
      });
    });
    container.querySelectorAll('[data-del-prt]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.getAttribute('data-del-prt');
        d.cp_portfolios = items.filter((p) => p.id !== id);
        if (uiState.editingPortfolioId === id) uiState.editingPortfolioId = null;
        saveData(tenant.id, d);
        if (onMutate) onMutate();
      });
    });
  }

  function renderTeamTab(container, tenant, onMutate) {
    const d = ensureData(tenant);
    const e = Utils.escapeHtml;

    container.innerHTML = `
      <div class="space-y-6">
        <!-- Direksi & Tim -->
        <div class="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
          <h3 class="font-display font-bold text-base text-slate-900">Direksi &amp; Tim Inti (${d.cp_team.length})</h3>
          <form id="cp-add-team-form" class="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input type="text" name="name" required placeholder="Nama lengkap & gelar" class="px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            <input type="text" name="role" required placeholder="Jabatan (mis. Direktur)" class="px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            <input type="text" name="bio" required placeholder="Pengalaman singkat" class="px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            <button type="submit" class="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 whitespace-nowrap">+ Tambah Anggota</button>
          </form>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            ${d.cp_team
              .map(
                (m) => `
              <div class="rounded-xl border border-slate-200 p-4 flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <div class="font-display font-bold text-sm text-slate-900 truncate">${e(m.name)}</div>
                  <div class="text-xs text-emerald-700 font-medium">${e(m.role)}</div>
                  <p class="text-xs text-slate-600 mt-1 leading-relaxed">${e(m.bio)}</p>
                </div>
                <button type="button" data-del-team="${m.id}" class="text-xs font-semibold text-rose-600 hover:underline shrink-0">Hapus</button>
              </div>
            `
              )
              .join('')}
          </div>
        </div>

        <!-- Testimoni Klien -->
        <div class="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
          <h3 class="font-display font-bold text-base text-slate-900">Testimoni Klien (${d.cp_testimonials.length})</h3>
          <form id="cp-add-tst-form" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input type="text" name="name" required placeholder="Nama lengkap klien" class="px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            <input type="text" name="role" required placeholder="Jabatan (mis. Direktur Operasional)" class="px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            <input type="text" name="company" required placeholder="Nama perusahaan klien" class="px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            <input type="text" name="quote" required placeholder="Kutipan testimoni hasil nyata..." class="px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            <div class="sm:col-span-2 flex justify-end">
              <button type="submit" class="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800">+ Tambah Testimoni</button>
            </div>
          </form>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
            ${d.cp_testimonials
              .map(
                (t) => `
              <div class="rounded-xl border border-slate-200 p-4 space-y-2">
                <p class="text-xs text-slate-700 leading-relaxed">"${e(t.quote)}"</p>
                <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                  <span class="font-semibold text-slate-900">${e(t.name)} · <span class="text-slate-500 font-normal">${e(t.role)}, ${e(t.company)}</span></span>
                  <button type="button" data-del-tst="${t.id}" class="text-rose-600 font-semibold hover:underline">Hapus</button>
                </div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>

        <!-- FAQ Perusahaan -->
        <div class="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
          <h3 class="font-display font-bold text-base text-slate-900">FAQ / Pertanyaan Umum (${d.cp_faqs.length})</h3>
          <form id="cp-add-faq-form" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input type="text" name="question" required placeholder="Pertanyaan yang sering ditanyakan klien" class="px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            <input type="text" name="answer" required placeholder="Jawaban jelas & ringkas" class="px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            <div class="sm:col-span-2 flex justify-end">
              <button type="submit" class="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800">+ Tambah FAQ</button>
            </div>
          </form>
          <div class="space-y-2.5">
            ${d.cp_faqs
              .map(
                (f) => `
              <div class="rounded-xl border border-slate-200 p-4 flex items-start justify-between gap-4">
                <div>
                  <div class="font-display font-bold text-sm text-slate-900">${e(f.question)}</div>
                  <p class="text-xs text-slate-600 mt-1 leading-relaxed">${e(f.answer)}</p>
                </div>
                <button type="button" data-del-faq="${f.id}" class="text-xs font-semibold text-rose-600 hover:underline shrink-0">Hapus</button>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      </div>
    `;

    const teamForm = document.getElementById('cp-add-team-form');
    if (teamForm) {
      teamForm.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const fd = new FormData(teamForm);
        d.cp_team.push({
          id: 'tm-' + Date.now(),
          name: String(fd.get('name') || '').trim(),
          role: String(fd.get('role') || '').trim(),
          bio: String(fd.get('bio') || '').trim(),
          linkedin: '',
        });
        saveData(tenant.id, d);
        if (onMutate) onMutate();
      });
    }
    const tstForm = document.getElementById('cp-add-tst-form');
    if (tstForm) {
      tstForm.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const fd = new FormData(tstForm);
        d.cp_testimonials.push({
          id: 'tst-' + Date.now(),
          name: String(fd.get('name') || '').trim(),
          role: String(fd.get('role') || '').trim(),
          company: String(fd.get('company') || '').trim(),
          quote: String(fd.get('quote') || '').trim(),
        });
        saveData(tenant.id, d);
        if (onMutate) onMutate();
      });
    }
    const faqForm = document.getElementById('cp-add-faq-form');
    if (faqForm) {
      faqForm.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const fd = new FormData(faqForm);
        d.cp_faqs.push({
          id: 'faq-' + Date.now(),
          question: String(fd.get('question') || '').trim(),
          answer: String(fd.get('answer') || '').trim(),
        });
        saveData(tenant.id, d);
        if (onMutate) onMutate();
      });
    }

    container.querySelectorAll('[data-del-team]').forEach((b) => {
      b.addEventListener('click', () => {
        d.cp_team = d.cp_team.filter((x) => x.id !== b.getAttribute('data-del-team'));
        saveData(tenant.id, d);
        if (onMutate) onMutate();
      });
    });
    container.querySelectorAll('[data-del-tst]').forEach((b) => {
      b.addEventListener('click', () => {
        d.cp_testimonials = d.cp_testimonials.filter((x) => x.id !== b.getAttribute('data-del-tst'));
        saveData(tenant.id, d);
        if (onMutate) onMutate();
      });
    });
    container.querySelectorAll('[data-del-faq]').forEach((b) => {
      b.addEventListener('click', () => {
        d.cp_faqs = d.cp_faqs.filter((x) => x.id !== b.getAttribute('data-del-faq'));
        saveData(tenant.id, d);
        if (onMutate) onMutate();
      });
    });
  }

  function renderLeadsTab(container, tenant, onMutate) {
    const d = ensureData(tenant);
    const leads = d.cp_leads || [];
    const e = Utils.escapeHtml;
    const statuses = ['Semua', 'Baru', 'Dihubungi', 'Penawaran', 'Deal', 'Selesai'];

    const newCount = leads.filter((l) => l.status === 'Baru').length;
    const dealCount = leads.filter((l) => l.status === 'Deal' || l.status === 'Selesai').length;

    const buildLeadsListHtml = () => {
      const q = uiState.leadSearch.trim().toLowerCase();
      const filtered = leads.filter((l) => {
        if (uiState.leadFilter !== 'Semua' && l.status !== uiState.leadFilter) return false;
        if (!q) return true;
        return `${l.name} ${l.company} ${l.phone} ${l.service} ${l.message}`.toLowerCase().includes(q);
      });
      if (filtered.length === 0) {
        return `<div class="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">Belum ada pesan atau permintaan penawaran yang cocok.</div>`;
      }
      return filtered
        .map(
          (l) => `
          <article class="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div class="flex flex-wrap items-center gap-2">
                  <h4 class="font-display font-bold text-base text-slate-900">${e(l.name)}</h4>
                  <span class="text-xs text-slate-500">· ${e(l.company)}</span>
                  <span class="text-xs font-mono text-slate-500">· ${e(Utils.formatDate(l.date))}</span>
                </div>
                <div class="text-xs text-slate-600 mt-0.5">
                  Layanan: <strong>${e(l.service)}</strong> · WA: <span class="font-mono">${e(l.phone)}</span>
                  ${l.email && l.email !== '-' ? ` · ${e(l.email)}` : ''}
                </div>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                <select data-lead-status="${l.id}" class="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold bg-slate-50">
                  ${['Baru', 'Dihubungi', 'Penawaran', 'Deal', 'Selesai']
                    .map((st) => `<option value="${st}" ${l.status === st ? 'selected' : ''}>${st}</option>`)
                    .join('')}
                </select>
                <button type="button" data-lead-wa="${l.id}" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 whitespace-nowrap">
                  <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>
                  Balas WA
                </button>
                <button type="button" data-del-lead="${l.id}" class="px-2.5 py-1.5 rounded-lg border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-50">Hapus</button>
              </div>
            </div>
            <p class="text-xs sm:text-sm text-slate-700 leading-relaxed bg-slate-50 rounded-xl p-3.5 border border-slate-100">${e(l.message)}</p>
          </article>
        `
        )
        .join('');
    };

    const bindLeadsListEvents = (listEl) => {
      if (!listEl) return;
      listEl.querySelectorAll('[data-lead-status]').forEach((sel) => {
        sel.addEventListener('change', () => {
          const id = sel.getAttribute('data-lead-status');
          d.cp_leads = leads.map((x) => (x.id === id ? { ...x, status: sel.value } : x));
          saveData(tenant.id, d);
          if (global.UI) global.UI.toast(`Status prospek diperbarui ke ${sel.value}.`, 'success');
          if (onMutate) onMutate();
        });
      });
      listEl.querySelectorAll('[data-lead-wa]').forEach((b) => {
        b.addEventListener('click', () => {
          const lead = leads.find((x) => x.id === b.getAttribute('data-lead-wa'));
          if (!lead) return;
          const msg = `Halo Bapak/Ibu ${lead.name}${lead.company && lead.company !== '-' ? ` (${lead.company})` : ''},\n\nTerima kasih telah menghubungi *${d.cp_config.company_name}* terkait layanan *${lead.service}*.\n\nKami siap membantu menyusun penawaran terbaik sesuai kebutuhan Anda. Kapan waktu yang nyaman untuk diskusi singkat?`;
          Utils.openWhatsApp(lead.phone, msg, lead.name);
        });
      });
      listEl.querySelectorAll('[data-del-lead]').forEach((b) => {
        b.addEventListener('click', () => {
          const id = b.getAttribute('data-del-lead');
          d.cp_leads = leads.filter((x) => x.id !== id);
          saveData(tenant.id, d);
          if (onMutate) onMutate();
        });
      });
      if (global.lucide && typeof global.lucide.createIcons === 'function') {
        global.lucide.createIcons();
      }
    };

    container.innerHTML = `
      <div class="space-y-5">
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div class="bg-white rounded-2xl border border-slate-200 p-4">
            <div class="text-xs text-slate-500">Total Prospek Masuk</div>
            <div class="font-mono text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">${leads.length}</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200 p-4">
            <div class="text-xs text-slate-500">Belum Ditindaklanjuti</div>
            <div class="font-mono text-2xl font-extrabold text-orange-600 mt-1 tabular-nums">${newCount}</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200 p-4">
            <div class="text-xs text-slate-500">Berhasil Deal / Selesai</div>
            <div class="font-mono text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">${dealCount}</div>
          </div>
          <div class="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between">
            <div>
              <div class="text-xs text-slate-500">Ekspor Data</div>
              <div class="text-xs font-semibold text-slate-700 mt-0.5">Format Excel / CSV</div>
            </div>
            <button type="button" id="cp-export-leads-csv" class="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 whitespace-nowrap">Ekspor CSV</button>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="flex flex-wrap gap-1.5">
            ${statuses
              .map(
                (st) => `
              <button type="button" data-lead-filter="${st}" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                uiState.leadFilter === st ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }">${st}</button>
            `
              )
              .join('')}
          </div>
          <input type="search" id="cp-lead-search" value="${e(uiState.leadSearch)}" placeholder="Cari nama / perusahaan..." class="px-3.5 py-2 rounded-lg border border-slate-200 text-xs w-full sm:w-64" />
        </div>

        <div id="cp-leads-list" class="space-y-3">
          ${buildLeadsListHtml()}
        </div>
      </div>
    `;

    const listContainer = document.getElementById('cp-leads-list');
    bindLeadsListEvents(listContainer);

    const csvBtn = document.getElementById('cp-export-leads-csv');
    if (csvBtn) {
      csvBtn.addEventListener('click', () => exportLeadsCsv(leads, d.cp_config.company_name));
    }
    const searchInp = document.getElementById('cp-lead-search');
    if (searchInp) {
      searchInp.addEventListener('input', () => {
        uiState.leadSearch = searchInp.value;
        if (listContainer) {
          listContainer.innerHTML = buildLeadsListHtml();
          bindLeadsListEvents(listContainer);
        }
      });
    }
    container.querySelectorAll('[data-lead-filter]').forEach((b) => {
      b.addEventListener('click', () => {
        uiState.leadFilter = b.getAttribute('data-lead-filter') || 'Semua';
        if (onMutate) onMutate();
      });
    });
  }

  /* ==========================================================================
     PUBLIC MODULE API (AppCompanyProfile)
     ========================================================================== */
  const AppCompanyProfile = {
    TEMPLATES,
    ensureData,
    getNavItems: (role) => {
      if (role === 'publik' || role === 'pengunjung') {
        return [{ id: 'preview', label: 'Pratinjau Web', icon: 'globe' }];
      }
      return [
        { id: 'preview', label: 'Template & Pratinjau', icon: 'layout-template' },
        { id: 'profil', label: 'Profil & Hero', icon: 'building-2' },
        { id: 'layanan', label: 'Layanan & Solusi', icon: 'briefcase' },
        { id: 'portofolio', label: 'Portofolio Proyek', icon: 'folder-kanban' },
        { id: 'tim', label: 'Tim, Testimoni & FAQ', icon: 'users' },
        { id: 'leads', label: 'Pesan & Prospek', icon: 'inbox' },
      ];
    },
    renderView: (container, tenant, role, tab, onMutate) => {
      ensureData(tenant);
      const activeTab = tab || 'preview';
      if (activeTab === 'profil') {
        renderProfileTab(container, tenant, onMutate);
      } else if (activeTab === 'layanan') {
        renderServicesTab(container, tenant, onMutate);
      } else if (activeTab === 'portofolio') {
        renderPortfolioTab(container, tenant, onMutate);
      } else if (activeTab === 'tim') {
        renderTeamTab(container, tenant, onMutate);
      } else if (activeTab === 'leads') {
        renderLeadsTab(container, tenant, onMutate);
      } else {
        renderPreviewTab(container, tenant, onMutate);
      }
      if (typeof global.refreshIcons === 'function') global.refreshIcons();
    },
    renderPublicWebsite: (container, tenant, options) => {
      const opts = options && typeof options === 'object' ? options : {};
      const d = ensureData(tenant);
      const activeTplId = d.cp_config.template_id || 'corporate-navy';
      const showDemoBar = Boolean(opts.isDemo);

      const switcherBar = showDemoBar
        ? `<div class="bg-slate-950 text-white border-b border-slate-800 px-3 sm:px-6 py-2">
            <div class="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
              <div class="text-[11px] sm:text-xs font-semibold text-slate-300">Coba Ganti Template Langsung:</div>
              <div class="flex flex-wrap items-center gap-1.5">
                ${Object.values(TEMPLATES)
                  .map(
                    (t) => `
                  <button type="button" data-pub-tpl="${t.id}" class="px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    t.id === activeTplId
                      ? 'bg-orange-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
                  }">${Utils.escapeHtml(t.name)}</button>
                `
                  )
                  .join('')}
              </div>
            </div>
          </div>`
        : '';

      container.innerHTML = `${switcherBar}${buildWebsiteMarkup(tenant, { uid: 'cp-pub', embeddedPreview: false })}`;

      container.querySelectorAll('[data-pub-tpl]').forEach((b) => {
        b.addEventListener('click', () => {
          const next = b.getAttribute('data-pub-tpl');
          if (!TEMPLATES[next]) return;
          d.cp_config.template_id = next;
          saveData(tenant.id, d);
          if (opts.onMutate) opts.onMutate();
        });
      });

      bindWebsiteInteractions(container, tenant, 'cp-pub', opts.onMutate);
      if (typeof global.refreshIcons === 'function') global.refreshIcons();
    },
  };

  global.AppCompanyProfile = AppCompanyProfile;
})(window);
