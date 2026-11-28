/* ==========================================================================
   mdigi.my.id — app-tokoonline.js
   Modul Lengkap: MDIGI TOKO ONLINE UMKM (app_type: 'tokoonline')
   - Dashboard Toko Online & Grafik Analitik Owner otomatis (Chart.js)
   - Etalase Pembeli (Storefront Modern: Cari, Filter Kategori, Detail Varian,
     Keranjang Belanja, Hitung Ongkir & Gratis Ongkir, QRIS Dinamis 0%,
     Checkout 1-Klik ke WhatsApp & Lacak Nomor Pesanan)
   - Manajemen Pesanan Online (Menunggu Bayar → Diproses → Dikirim + No. Resi
     → Selesai / Batal dengan Pengembalian Stok & Pencatatan BKU Otomatis)
   - Manajemen Produk + Auto-Kompresi Foto WebP (<=60 KB) Langsung di Browser
     (HTML5 Canvas) & Mode Link Gambar CDN / Cloudflare R2 (0 KB Storage)
   - Pusat Hemat Hosting cPanel (EP 20 & Storage Guard): Storage Meter Real-Time,
     Audit Foto Berat, Konfigurasi Cloudflare R2 / Presigned Worker &
     1-Klik Export catalog-{subdomain}.json (Static Catalog Mode — 0 Entry Process)
   - Cetak Struk 58mm & Label Pengiriman Paket + Arus Kas (BKU) & Pengaturan
   ========================================================================== */

(function (global) {
  'use strict';

  const ORDER_STATUSES = ['Menunggu Bayar', 'Diproses', 'Dikirim', 'Selesai', 'Batal'];
  const DEFAULT_CATEGORIES = ['Kopi & Minuman', 'Cemilan & Kue', 'Madu & Herbal', 'Sambal & Bumbu', 'Paket Hampers', 'Lainnya'];

  // Ephemeral in-memory cart per tenant so shoppers keep items while browsing
  const CART_STATE = {};

  function getCart(tenantId) {
    if (!CART_STATE[tenantId]) CART_STATE[tenantId] = [];
    return CART_STATE[tenantId];
  }

  function clearCart(tenantId) {
    CART_STATE[tenantId] = [];
  }

  function sanitizeProductImageUrl(raw) {
    const val = String(raw || '').trim();
    if (!val) return '';
    if (val.startsWith('data:image/webp;base64,') || val.startsWith('data:image/jpeg;base64,') || val.startsWith('data:image/png;base64,')) {
      return val;
    }
    if (val.startsWith('/src/assets/') || val.startsWith('/assets/')) {
      if (val.includes('..') || val.startsWith('//')) return '';
      return val;
    }
    if (/^https:\/\/[^\s"'<>]+$/i.test(val)) {
      return val;
    }
    return '';
  }

  function estimateDataUrlBytes(str) {
    const s = String(str || '');
    if (!s.startsWith('data:image/')) return 0;
    const commaIdx = s.indexOf(',');
    if (commaIdx === -1) return 0;
    const b64 = s.slice(commaIdx + 1);
    return Math.round((b64.length * 3) / 4);
  }

  function formatSizeKB(bytes) {
    const b = Math.max(0, Number(bytes) || 0);
    if (b === 0) return '0 KB';
    if (b < 1024) return `${b} B`;
    const kb = b / 1024;
    if (kb < 1024) return `${Math.round(kb * 10) / 10} KB`;
    return `${Math.round((kb / 1024) * 100) / 100} MB`;
  }

  function detectImageSourceType(imgUrl) {
    const u = String(imgUrl || '').trim();
    if (!u) return { kind: 'none', label: 'Tanpa Foto', bytes: 0 };
    if (u.startsWith('data:image/webp')) {
      const bytes = estimateDataUrlBytes(u);
      return { kind: 'webp_local', label: `WebP Lokal · ${formatSizeKB(bytes)}`, bytes };
    }
    if (u.startsWith('data:image/')) {
      const bytes = estimateDataUrlBytes(u);
      return { kind: 'img_local', label: `Foto Lokal · ${formatSizeKB(bytes)}`, bytes };
    }
    if (/^https:\/\//i.test(u)) {
      return { kind: 'cdn_url', label: 'CDN / URL · 0 KB', bytes: 0 };
    }
    return { kind: 'asset', label: 'Aset Statis · 0 KB', bytes: 0 };
  }

  function downloadFile(filename, content, mimeType) {
    try {
      const blob = new Blob([content], { type: mimeType || 'application/json;charset=utf-8' });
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

  const AppTokoOnline = {
    getNavItems(role, tenant) {
      const all = [
        { id: 'dashboard', label: 'Dashboard Toko', icon: 'layout-dashboard' },
        { id: 'etalase', label: 'Etalase Pembeli', icon: 'shopping-bag' },
        { id: 'pesanan', label: 'Pesanan Masuk', icon: 'package-check' },
        { id: 'produk', label: 'Produk & WebP', icon: 'boxes' },
        { id: 'media', label: 'Storage & CDN 0-EP', icon: 'hard-drive' },
        { id: 'aruskas', label: 'Arus Kas (BKU)', icon: 'book-open' },
        { id: 'pengaturan', label: 'Pengaturan', icon: 'settings' },
      ];
      const filtered = all.filter((item) => API.hasPermission('tokoonline', role, item.id, tenant));
      return filtered.length > 0 ? filtered : [all[1]];
    },

    ensureData(tenant) {
      if (!tenant.data) tenant.data = {};
      if (!Array.isArray(tenant.data.products)) tenant.data.products = [];
      if (!Array.isArray(tenant.data.orders)) tenant.data.orders = [];
      if (!Array.isArray(tenant.cashflow)) tenant.cashflow = [];
      if (!tenant.data.store_config || typeof tenant.data.store_config !== 'object') {
        tenant.data.store_config = {
          tagline: 'Belanja langsung dari UMKM lokal — fresh, asli & kirim cepat',
          open_hours: '08:00 – 21:00 WIB',
          free_shipping_min: 150000,
          local_courier_fee: 10000,
          expedition_fee: 18000,
          allow_cod: true,
        };
      }
      if (!tenant.data.media_config || typeof tenant.data.media_config !== 'object') {
        tenant.data.media_config = {
          max_width: 800,
          webp_quality: 0.75,
          target_max_kb: 60,
          quota_kb: 2048,
          r2_public_base_url: '',
          r2_upload_worker_url: '',
          static_catalog_mode: true,
        };
      }
      return tenant.data;
    },

    /* ---------------- CLIENT-SIDE CANVAS WEBP COMPRESSOR ---------------- */
    compressImageToWebP(file, options) {
      const cfg = Object.assign({ maxDim: 800, quality: 0.75, targetMaxKb: 60 }, options || {});
      return new Promise((resolve, reject) => {
        if (!file || !String(file.type || '').startsWith('image/')) {
          return reject(new Error('Pilih file gambar JPG, PNG, atau WebP.'));
        }
        const originalBytes = Number(file.size) || 0;
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
        reader.onload = (ev) => {
          const img = new Image();
          img.onerror = () => reject(new Error('File gambar tidak valid atau rusak.'));
          img.onload = () => {
            let w = img.naturalWidth || img.width || 800;
            let h = img.naturalHeight || img.height || 600;
            const maxDim = Math.max(320, Math.min(1400, Number(cfg.maxDim) || 800));
            if (w > maxDim || h > maxDim) {
              const scale = Math.min(maxDim / w, maxDim / h);
              w = Math.max(1, Math.round(w * scale));
              h = Math.max(1, Math.round(h * scale));
            }
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);

            let mime = 'image/webp';
            let q = Math.max(0.35, Math.min(0.92, Number(cfg.quality) || 0.75));
            let dataUrl = canvas.toDataURL(mime, q);
            if (!dataUrl || !dataUrl.startsWith('data:image/webp')) {
              mime = 'image/jpeg';
              dataUrl = canvas.toDataURL(mime, q);
            }

            // Step down quality iteratively to respect targetMaxKb (default <=60 KB)
            const targetBytes = Math.max(20, Number(cfg.targetMaxKb) || 60) * 1024;
            let compressedBytes = estimateDataUrlBytes(dataUrl);
            let tries = 0;
            while (compressedBytes > targetBytes && q > 0.36 && tries < 5) {
              q = Math.max(0.35, Math.round((q - 0.1) * 100) / 100);
              dataUrl = canvas.toDataURL(mime, q);
              compressedBytes = estimateDataUrlBytes(dataUrl);
              tries += 1;
            }

            const savedPct =
              originalBytes > 0
                ? Math.max(0, Math.round(((originalBytes - compressedBytes) / originalBytes) * 1000) / 10)
                : 0;

            resolve({
              dataUrl,
              originalBytes,
              compressedBytes,
              width: w,
              height: h,
              qualityUsed: q,
              format: mime === 'image/webp' ? 'WebP' : 'JPEG',
              savedPct,
            });
          };
          img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
      });
    },

    /* ---------------- STORAGE METER & STATIC JSON CATALOG (0-EP) ---------------- */
    computeStorageMetrics(tenant) {
      const data = this.ensureData(tenant);
      const products = data.products || [];
      let embeddedPhotoBytes = 0;
      let localWebpCount = 0;
      let externalCdnCount = 0;
      let assetStaticCount = 0;
      let noPhotoCount = 0;
      const heavyProducts = [];

      products.forEach((p) => {
        const info = detectImageSourceType(p.image);
        if (info.kind === 'webp_local' || info.kind === 'img_local') {
          localWebpCount += 1;
          embeddedPhotoBytes += info.bytes;
          if (info.bytes > 80 * 1024) {
            heavyProducts.push({ id: p.id, name: p.name, bytes: info.bytes });
          }
        } else if (info.kind === 'cdn_url') {
          externalCdnCount += 1;
        } else if (info.kind === 'asset') {
          assetStaticCount += 1;
        } else {
          noPhotoCount += 1;
        }
      });

      const catalogJsonStr = JSON.stringify({
        products: products.map((p) => ({
          id: p.id,
          sku: p.sku,
          name: p.name,
          category: p.category,
          price: p.price,
          compare_price: p.compare_price || 0,
          stock: p.stock,
          weight_gram: p.weight_gram || 250,
          variants: p.variants || [],
          description: p.description || '',
          image: p.image || '',
          active: p.active !== false,
        })),
      });
      const totalCatalogBytes = catalogJsonStr.length;
      const quotaBytes = Math.max(512, Number((data.media_config && data.media_config.quota_kb) || 2048)) * 1024;
      const usagePct = Math.min(100, Math.round((totalCatalogBytes / quotaBytes) * 1000) / 10);

      return {
        totalProducts: products.length,
        localWebpCount,
        externalCdnCount,
        assetStaticCount,
        noPhotoCount,
        embeddedPhotoBytes,
        totalCatalogBytes,
        quotaBytes,
        usagePct,
        heavyProducts,
      };
    },

    buildStaticCatalogJson(tenant) {
      const data = this.ensureData(tenant);
      const store = data.store_config || {};
      const media = data.media_config || {};
      const payload = {
        schema: 'mdigi-tokoonline-static-catalog-v1',
        generated_at: new Date().toISOString(),
        entry_process_mode: '0-EP Static JSON (Cloudflare R2 / CDN / Static Folder)',
        store: {
          name: tenant.name,
          subdomain: tenant.subdomain,
          tagline: store.tagline || '',
          address: (tenant.settings && tenant.settings.address) || '',
          open_hours: store.open_hours || '08:00 – 21:00 WIB',
          whatsapp: (tenant.settings && tenant.settings.admin_wa) || tenant.admin_wa || '',
          free_shipping_min: Number(store.free_shipping_min || 0),
          local_courier_fee: Number(store.local_courier_fee || 0),
          expedition_fee: Number(store.expedition_fee || 0),
          allow_cod: store.allow_cod !== false,
          r2_public_base_url: media.r2_public_base_url || '',
        },
        products: (data.products || [])
          .filter((p) => p.active !== false)
          .map((p) => ({
            id: p.id,
            sku: p.sku || '',
            name: p.name,
            category: p.category || 'Lainnya',
            price: Number(p.price || 0),
            compare_price: Number(p.compare_price || 0),
            stock: Number(p.stock || 0),
            weight_gram: Number(p.weight_gram || 250),
            variants: Array.isArray(p.variants) ? p.variants : [],
            description: p.description || '',
            image: sanitizeProductImageUrl(p.image),
          })),
      };
      return JSON.stringify(payload, null, 2);
    },

    /* ---------------- ROUTER ---------------- */
    render(container, tenant, { activeTab, role, onMutate, onNavigate }) {
      this.ensureData(tenant);
      const readOnly = !API.hasPermission('tokoonline', role, 'can_edit', tenant);
      const allowedTabs = this.getNavItems(role, tenant).map((n) => n.id);
      const tab = allowedTabs.includes(activeTab) ? activeTab : allowedTabs[0] || 'etalase';

      if (tab === 'aruskas') {
        UI.renderCashflowView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'pengaturan') {
        UI.renderSettingsView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'etalase') {
        this.renderEtalaseView(container, tenant, { readOnly, role, onMutate, onNavigate });
        return;
      }
      if (tab === 'pesanan') {
        this.renderPesananView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'produk') {
        this.renderProdukView(container, tenant, { readOnly, onMutate });
        return;
      }
      if (tab === 'media') {
        this.renderMediaView(container, tenant, { readOnly, onMutate });
        return;
      }
      this.renderDashboard(container, tenant, { readOnly, onMutate, onNavigate });
    },

    /* ---------------- 1. DASHBOARD TOKO ONLINE ---------------- */
    renderDashboard(container, tenant, { readOnly, onMutate, onNavigate }) {
      const data = this.ensureData(tenant);
      const today = todayISO();
      const curMonth = currentMonthISO();
      const activeOrders = data.orders.filter((o) => o.status !== 'Batal');
      const unpaidOrders = activeOrders.filter((o) => o.status === 'Menunggu Bayar');
      const packingOrders = activeOrders.filter((o) => o.status === 'Diproses');
      const shippingOrders = activeOrders.filter((o) => o.status === 'Dikirim');
      const todayOrders = activeOrders.filter((o) => o.date === today);
      const todayOmzet = todayOrders.reduce((s, o) => s + Number(o.total || 0), 0);
      const lowStockProducts = data.products.filter((p) => p.active !== false && Number(p.stock || 0) <= 5);
      const metrics = this.computeStorageMetrics(tenant);

      const totalIn = tenant.cashflow.filter((c) => c.type === 'in').reduce((s, c) => s + Number(c.amount || 0), 0);
      const totalOut = tenant.cashflow.filter((c) => c.type === 'out').reduce((s, c) => s + Number(c.amount || 0), 0);
      const saldoKas = totalIn - totalOut;
      const monthIn = tenant.cashflow
        .filter((c) => c.type === 'in' && String(c.date || '').startsWith(curMonth))
        .reduce((s, c) => s + Number(c.amount || 0), 0);
      const monthOut = tenant.cashflow
        .filter((c) => c.type === 'out' && String(c.date || '').startsWith(curMonth))
        .reduce((s, c) => s + Number(c.amount || 0), 0);
      const labaBulanIni = monthIn - monthOut;

      const pendingList = activeOrders.filter((o) => o.status === 'Menunggu Bayar' || o.status === 'Diproses' || o.status === 'Dikirim');
      const rowsHtml =
        pendingList.length === 0
          ? ''
          : pendingList
              .slice(0, 6)
              .map((o) => {
                const stColor =
                  o.status === 'Menunggu Bayar'
                    ? 'text-amber-700 font-semibold'
                    : o.status === 'Diproses'
                    ? 'text-cyan-700 font-semibold'
                    : 'text-emerald-700 font-semibold';
                const itemCount = (o.items || []).reduce((s, it) => s + Number(it.qty || 1), 0);
                return `
                  <div class="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors">
                    <div class="min-w-0">
                      <div class="flex items-center gap-2 flex-wrap">
                        <span class="font-mono text-xs font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded">${escapeHtml(o.order_no)}</span>
                        <span class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(o.customer_name)}</span>
                        <span class="text-xs ${stColor}">· ${escapeHtml(o.status)}</span>
                      </div>
                      <div class="text-xs text-slate-500 mt-0.5 truncate">
                        ${itemCount} item · ${escapeHtml(o.shipping_method || 'Kurir')} · ${escapeHtml(o.payment_method || 'QRIS')} · <strong class="font-mono text-slate-800">${formatRp(o.total)}</strong>
                      </div>
                    </div>
                    <div class="shrink-0 flex items-center gap-2">
                      ${
                        o.customer_wa
                          ? `<button type="button" data-dash-wa="${o.id}" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 transition-colors">
                              <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> WA
                            </button>`
                          : ''
                      }
                      <button type="button" data-dash-goto-orders class="px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors">
                        Kelola
                      </button>
                    </div>
                  </div>
                `;
              })
              .join('');

      UI.renderSellerDashboard(container, {
        title: `Beranda Toko Online — ${tenant.name}`,
        subtitle: `${data.products.length} produk aktif · Mode Hemat cPanel (${formatSizeKB(metrics.totalCatalogBytes)} · 0-EP Static Ready)`,
        primaryAction: { id: 'to-goto-etalase', label: 'Buka Etalase Toko', icon: 'shopping-bag', tab: 'etalase' },
        secondaryAction: !readOnly ? { id: 'to-goto-produk', label: 'Tambah Produk WebP', icon: 'plus', tab: 'produk' } : null,
        todoTitle: 'Operasional Toko Online Hari Ini',
        todos: [
          {
            label: 'Menunggu Bayar',
            value: unpaidOrders.length,
            tone: unpaidOrders.length > 0 ? 'amber' : 'emerald',
            tab: 'pesanan',
            hint: 'Konfirmasi QRIS / Transfer',
          },
          {
            label: 'Perlu Dipacking',
            value: packingOrders.length,
            tone: packingOrders.length > 0 ? 'cyan' : 'emerald',
            tab: 'pesanan',
            hint: `${shippingOrders.length} sedang dikirim`,
          },
          {
            label: 'Stok Menipis (≤5)',
            value: lowStockProducts.length,
            tone: lowStockProducts.length > 0 ? 'rose' : 'emerald',
            tab: 'produk',
            hint: `Dari ${data.products.length} SKU produk`,
          },
          {
            label: 'Storage Katalog',
            value: `${metrics.usagePct}%`,
            tone: metrics.usagePct > 75 ? 'amber' : 'emerald',
            tab: 'media',
            hint: `${formatSizeKB(metrics.totalCatalogBytes)} · WebP & CDN`,
          },
        ],
        shortcuts: !readOnly
          ? [
              { label: 'Etalase Pembeli', sub: 'Preview toko & keranjang', icon: 'shopping-bag', tab: 'etalase', accent: 'bg-emerald-50 text-emerald-700' },
              { label: 'Pesanan Masuk', sub: 'Packing, resi & WA', icon: 'package-check', tab: 'pesanan', accent: 'bg-cyan-50 text-cyan-700' },
              { label: 'Produk & WebP', sub: 'Auto-kompres ≤60 KB', icon: 'boxes', tab: 'produk', accent: 'bg-amber-50 text-amber-700' },
              { label: 'Storage & 0-EP', sub: 'Cloudflare R2 & JSON', icon: 'hard-drive', tab: 'media', accent: 'bg-slate-100 text-slate-700' },
            ]
          : [],
        kpis: [
          {
            label: 'Omzet Hari Ini',
            value: formatRp(todayOmzet),
            tone: 'emerald',
            sub: `${todayOrders.length} pesanan masuk`,
          },
          {
            label: 'Saldo Kas (BKU)',
            value: formatSignedRp(saldoKas),
            tone: saldoKas < 0 ? 'rose' : 'default',
            sub: `Masuk ${formatRp(totalIn)}`,
          },
          {
            label: labaBulanIni < 0 ? 'Rugi Bulan Ini' : 'Laba Bulan Ini',
            value: formatSignedRp(labaBulanIni),
            tone: labaBulanIni < 0 ? 'rose' : 'emerald',
            sub: `Keluar ${formatRp(monthOut)}`,
          },
          {
            label: 'Foto WebP / CDN',
            value: `${metrics.localWebpCount + metrics.externalCdnCount + metrics.assetStaticCount}/${metrics.totalProducts}`,
            tone: 'default',
            sub: `Foto lokal: ${formatSizeKB(metrics.embeddedPhotoBytes)}`,
          },
        ],
        listSection: {
          title: 'Pesanan Aktif Perlu Tindak Lanjut',
          subtitle: `${pendingList.length} pesanan sedang berjalan`,
          actionLabel: 'Buka Semua Pesanan',
          actionTab: 'pesanan',
          emptyText: 'Belum ada pesanan aktif. Uji buat pesanan dari tab Etalase Pembeli untuk melihat alur checkout otomatis!',
          rowsHtml,
        },
        tenant,
        onNavigate,
      });

      container.querySelectorAll('[data-dash-wa]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const order = data.orders.find((o) => o.id === btn.getAttribute('data-dash-wa'));
          if (order) this.sendOrderWaToCustomer(tenant, order);
        });
      });
      container.querySelectorAll('[data-dash-goto-orders]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (typeof onNavigate === 'function') onNavigate('pesanan');
        });
      });
    },

    /* ---------------- 2. ETALASE PEMBELI (STOREFRONT) ---------------- */
    renderEtalaseView(container, tenant, { role, onMutate }) {
      const data = this.ensureData(tenant);
      const store = data.store_config || {};
      let activeCategory = container.dataset.etCat || 'Semua';
      let searchQuery = container.dataset.etSearch || '';

      const draw = () => {
        container.dataset.etCat = activeCategory;
        container.dataset.etSearch = searchQuery;

        const freshTenant = API.getTenant(tenant.id) || tenant;
        const freshData = this.ensureData(freshTenant);
        const activeProducts = freshData.products.filter((p) => p.active !== false);
        const categories = ['Semua'].concat(
          Array.from(new Set(activeProducts.map((p) => p.category || 'Lainnya')))
        );
        if (!categories.includes(activeCategory)) activeCategory = 'Semua';

        const q = searchQuery.trim().toLowerCase();
        const filtered = activeProducts.filter((p) => {
          if (activeCategory !== 'Semua' && (p.category || 'Lainnya') !== activeCategory) return false;
          if (!q) return true;
          return `${p.name} ${p.sku || ''} ${p.category || ''} ${p.description || ''}`.toLowerCase().includes(q);
        });

        const cart = getCart(freshTenant.id);
        const cartCount = cart.reduce((s, it) => s + Number(it.qty || 0), 0);
        const cartSubtotal = cart.reduce((s, it) => s + Number(it.price || 0) * Number(it.qty || 0), 0);
        const freeShipMin = Number(store.free_shipping_min || 0);
        const shareUrl = `https://${freshTenant.subdomain}.mdigi.my.id`;

        container.innerHTML = `
          <div class="space-y-6">
            <!-- Storefront Header Bar (Clean Editorial Commerce) -->
            <section class="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6">
              <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div class="min-w-0 space-y-1.5">
                  <div class="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span class="font-mono font-semibold text-emerald-700">${escapeHtml(freshTenant.subdomain)}.mdigi.my.id</span>
                    <span>·</span>
                    <span>Buka ${escapeHtml(store.open_hours || '08:00 – 21:00 WIB')}</span>
                    ${
                      freeShipMin > 0
                        ? `<span>·</span><span class="font-semibold text-emerald-700">Gratis Ongkir min. ${formatRp(freeShipMin)}</span>`
                        : ''
                    }
                  </div>
                  <h1 class="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
                    ${escapeHtml(freshTenant.name)}
                  </h1>
                  <p class="text-sm text-slate-600 max-w-2xl">
                    ${escapeHtml(store.tagline || 'Belanja produk UMKM asli langsung dari penjual. Bayar mudah via QRIS 0%, Transfer, atau COD.')}
                  </p>
                </div>

                <div class="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button type="button" id="et-track-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-colors">
                    <i data-lucide="search-check" class="w-4 h-4 text-slate-500"></i>
                    Lacak Pesanan
                  </button>
                  <button type="button" id="et-share-link-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-colors">
                    <i data-lucide="share-2" class="w-4 h-4 text-slate-500"></i>
                    Salin Link Toko
                  </button>
                  <button type="button" id="et-open-cart-btn" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors shadow-sm">
                    <i data-lucide="shopping-cart" class="w-4 h-4"></i>
                    <span>Keranjang (${cartCount})</span>
                    ${cartSubtotal > 0 ? `<span class="font-mono text-xs bg-emerald-700/80 px-2 py-0.5 rounded-md tabular-nums">${formatRp(cartSubtotal)}</span>` : ''}
                  </button>
                </div>
              </div>

              <!-- Search + Category Filter Row -->
              <div class="mt-5 pt-4 border-t border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div class="flex flex-wrap items-center gap-1.5">
                  ${categories
                    .map(
                      (cat) => `
                    <button type="button" data-et-cat="${escapeHtml(cat)}" class="px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      activeCategory === cat
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                    }">
                      ${escapeHtml(cat)}
                    </button>`
                    )
                    .join('')}
                </div>
                <div class="relative w-full md:w-72">
                  <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"></i>
                  <input type="text" id="et-search-input" value="${escapeHtml(searchQuery)}" placeholder="Cari produk, kopi, madu, sambal..." class="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
              </div>
            </section>

            <!-- Product Grid (Uniform 4:3 Editorial Product Cards) -->
            ${
              filtered.length === 0
                ? `<div class="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-2">
                    <div class="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                      <i data-lucide="package-search" class="w-6 h-6"></i>
                    </div>
                    <h3 class="font-display font-bold text-base text-slate-900">Produk tidak ditemukan</h3>
                    <p class="text-xs text-slate-500">Coba ubah kata kunci pencarian atau pilih kategori "Semua".</p>
                  </div>`
                : `
              <section class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                ${filtered
                  .map((p) => {
                    const safeImg = sanitizeProductImageUrl(p.image);
                    const stock = Number(p.stock || 0);
                    const outOfStock = stock <= 0;
                    const hasDiscount = Number(p.compare_price || 0) > Number(p.price || 0);
                    const discountPct = hasDiscount
                      ? Math.round(((Number(p.compare_price) - Number(p.price)) / Number(p.compare_price)) * 100)
                      : 0;
                    const variantList = Array.isArray(p.variants) ? p.variants.filter(Boolean) : [];
                    return `
                      <article class="group bg-white rounded-2xl border border-slate-200/90 overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:border-slate-300">
                        <button type="button" data-et-detail="${p.id}" class="relative aspect-[4/3] w-full bg-slate-100 overflow-hidden text-left block">
                          ${
                            safeImg
                              ? `<img src="${escapeHtml(safeImg)}" alt="${escapeHtml(p.name)}" referrerpolicy="no-referrer" loading="lazy" onerror="this.style.display='none'" class="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03] ${outOfStock ? 'opacity-50 grayscale' : ''}" />`
                              : `<div class="w-full h-full flex flex-col items-center justify-center text-slate-400 gap-1.5">
                                  <i data-lucide="image" class="w-8 h-8"></i>
                                  <span class="text-xs font-medium">Foto Produk</span>
                                </div>`
                          }
                          ${
                            outOfStock
                              ? `<div class="absolute inset-0 bg-slate-900/45 flex items-center justify-center">
                                  <span class="px-3 py-1 rounded-lg bg-slate-900 text-white text-xs font-bold tracking-wide">Stok Habis</span>
                                </div>`
                              : ''
                          }
                        </button>

                        <div class="p-4 flex-1 flex flex-col justify-between gap-3">
                          <div class="space-y-1">
                            <div class="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-500">
                              <span class="truncate">${escapeHtml(p.category || 'Umum')}${variantList.length > 0 ? ' · ' + variantList.length + ' varian' : ''}</span>
                              ${
                                hasDiscount
                                  ? `<span class="font-bold text-rose-600 shrink-0">Hemat ${discountPct}%</span>`
                                  : `<span class="font-mono shrink-0 ${stock <= 5 ? 'text-amber-700 font-semibold' : ''}">Stok ${stock}</span>`
                              }
                            </div>
                            <button type="button" data-et-detail="${p.id}" class="text-left block w-full">
                              <h3 class="font-display font-bold text-base text-slate-900 leading-snug group-hover:text-emerald-700 transition-colors line-clamp-2">
                                ${escapeHtml(p.name)}
                              </h3>
                            </button>
                            ${
                              p.description
                                ? `<p class="text-xs text-slate-500 line-clamp-2 leading-relaxed">${escapeHtml(p.description)}</p>`
                                : ''
                            }
                          </div>

                          <div class="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                            <div class="min-w-0">
                              <div class="font-mono text-lg font-extrabold text-slate-900 tabular-nums">${formatRp(p.price)}</div>
                              ${
                                hasDiscount
                                  ? `<div class="font-mono text-[11px] text-slate-400 line-through tabular-nums">${formatRp(p.compare_price)}</div>`
                                  : `<div class="text-[11px] text-slate-400">${Number(p.weight_gram || 250)}g · Siap kirim</div>`
                              }
                            </div>
                            <button type="button" data-et-add="${p.id}" ${outOfStock ? 'disabled' : ''} class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                              outOfStock
                                ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                                : 'bg-slate-900 text-white hover:bg-emerald-600'
                            }">
                              <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                              Keranjang
                            </button>
                          </div>
                        </div>
                      </article>
                    `;
                  })
                  .join('')}
              </section>
            `
            }

            <!-- Floating Checkout Bar when Cart has Items -->
            ${
              cartCount > 0
                ? `<div class="sticky bottom-4 z-30 flex justify-center pointer-events-none">
                    <button type="button" id="et-floating-cart-btn" class="pointer-events-auto inline-flex items-center gap-4 px-5 py-3.5 rounded-2xl bg-slate-900 text-white shadow-2xl border border-slate-700 hover:bg-emerald-700 transition-colors">
                      <span class="inline-flex items-center gap-2 text-sm font-bold">
                        <i data-lucide="shopping-bag" class="w-4 h-4 text-emerald-400"></i>
                        ${cartCount} produk di keranjang
                      </span>
                      <span class="font-mono text-sm font-extrabold tabular-nums">${formatRp(cartSubtotal)}</span>
                      <span class="text-xs font-bold text-emerald-300">Checkout →</span>
                    </button>
                  </div>`
                : ''
            }
          </div>
        `;

        refreshIcons();

        container.querySelectorAll('[data-et-cat]').forEach((btn) => {
          btn.addEventListener('click', () => {
            activeCategory = btn.getAttribute('data-et-cat') || 'Semua';
            draw();
          });
        });

        const searchEl = document.getElementById('et-search-input');
        if (searchEl) {
          searchEl.addEventListener('input', (e) => {
            searchQuery = e.target.value;
            draw();
            const again = document.getElementById('et-search-input');
            if (again) {
              again.focus();
              again.setSelectionRange(again.value.length, again.value.length);
            }
          });
        }

        const shareBtn = document.getElementById('et-share-link-btn');
        if (shareBtn) {
          shareBtn.addEventListener('click', () => {
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(shareUrl).catch(() => {});
            }
            UI.toast(`Link etalase toko disalin: ${shareUrl}`, 'success');
          });
        }

        const trackBtn = document.getElementById('et-track-btn');
        if (trackBtn) {
          trackBtn.addEventListener('click', () => this.openOrderTrackerModal(freshTenant));
        }

        const openCart = () => this.openCartCheckoutModal(freshTenant, { onDone: () => { draw(); if (typeof onMutate === 'function') onMutate(); } });
        const cartBtn = document.getElementById('et-open-cart-btn');
        if (cartBtn) cartBtn.addEventListener('click', openCart);
        const floatCartBtn = document.getElementById('et-floating-cart-btn');
        if (floatCartBtn) floatCartBtn.addEventListener('click', openCart);

        container.querySelectorAll('[data-et-detail]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const prod = activeProducts.find((p) => p.id === btn.getAttribute('data-et-detail'));
            if (prod) {
              this.openProductDetailModal(freshTenant, prod, {
                onAdded: () => draw(),
              });
            }
          });
        });

        container.querySelectorAll('[data-et-add]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const prod = activeProducts.find((p) => p.id === btn.getAttribute('data-et-add'));
            if (!prod) return;
            const variants = Array.isArray(prod.variants) ? prod.variants.filter(Boolean) : [];
            if (variants.length > 1) {
              this.openProductDetailModal(freshTenant, prod, { onAdded: () => draw() });
              return;
            }
            this.addToCart(freshTenant.id, prod, variants[0] || '', 1);
            UI.toast(`"${prod.name}" masuk keranjang.`, 'success');
            draw();
          });
        });
      };

      draw();
    },

    addToCart(tenantId, product, variant, qty) {
      const cart = getCart(tenantId);
      const q = Math.max(1, Math.round(Number(qty) || 1));
      const vLabel = String(variant || '').trim();
      const key = `${product.id}__${vLabel}`;
      const existing = cart.find((c) => c.key === key);
      const maxStock = Math.max(0, Number(product.stock || 0));
      if (existing) {
        existing.qty = Math.min(maxStock, existing.qty + q);
      } else if (maxStock > 0) {
        cart.push({
          key,
          product_id: product.id,
          name: product.name,
          variant: vLabel,
          price: Number(product.price || 0),
          cost: Number(product.cost || 0),
          image: sanitizeProductImageUrl(product.image),
          weight_gram: Number(product.weight_gram || 250),
          qty: Math.min(maxStock, q),
        });
      }
    },

    openProductDetailModal(tenant, product, { onAdded }) {
      const safeImg = sanitizeProductImageUrl(product.image);
      const variants = Array.isArray(product.variants) ? product.variants.filter(Boolean) : [];
      let pickedVariant = variants[0] || '';
      let qty = 1;
      const stock = Math.max(0, Number(product.stock || 0));

      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden my-auto">
          <div class="grid grid-cols-1 md:grid-cols-12">
            <div class="md:col-span-6 bg-slate-100 aspect-[4/3] md:aspect-auto relative">
              ${
                safeImg
                  ? `<img src="${escapeHtml(safeImg)}" alt="${escapeHtml(product.name)}" referrerpolicy="no-referrer" class="w-full h-full object-cover" />`
                  : `<div class="w-full h-full min-h-[220px] flex items-center justify-center text-slate-400"><i data-lucide="image" class="w-10 h-10"></i></div>`
              }
            </div>
            <div class="md:col-span-6 p-6 flex flex-col justify-between gap-4">
              <div class="space-y-3">
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <div class="text-xs font-semibold text-slate-500">${escapeHtml(product.category || 'Umum')} · SKU ${escapeHtml(product.sku || '-')}</div>
                    <h3 class="font-display font-extrabold text-xl text-slate-900 mt-0.5">${escapeHtml(product.name)}</h3>
                  </div>
                  <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
                </div>

                <div class="flex items-baseline gap-2.5">
                  <span class="font-mono text-2xl font-extrabold text-emerald-700 tabular-nums">${formatRp(product.price)}</span>
                  ${
                    Number(product.compare_price || 0) > Number(product.price || 0)
                      ? `<span class="font-mono text-xs text-slate-400 line-through tabular-nums">${formatRp(product.compare_price)}</span>`
                      : ''
                  }
                </div>

                <p class="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  ${escapeHtml(product.description || 'Produk unggulan UMKM berkualitas tinggi, dikemas rapi dan siap dikirim ke seluruh Indonesia.')}
                </p>

                ${
                  variants.length > 0
                    ? `<div>
                        <div class="text-xs font-semibold text-slate-700 mb-1.5">Pilih Varian</div>
                        <div class="flex flex-wrap gap-1.5" id="et-detail-variants">
                          ${variants
                            .map(
                              (v, idx) => `
                            <button type="button" data-var-pick="${escapeHtml(v)}" class="px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                              idx === 0
                                ? 'border-slate-900 bg-slate-900 text-white'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                            }">
                              ${escapeHtml(v)}
                            </button>`
                            )
                            .join('')}
                        </div>
                      </div>`
                    : ''
                }

                <div class="flex items-center justify-between pt-2 border-t border-slate-100">
                  <div>
                    <div class="text-xs font-semibold text-slate-700">Jumlah</div>
                    <div class="text-[11px] text-slate-500">Tersedia ${stock} pcs · ${Number(product.weight_gram || 250)}g/pcs</div>
                  </div>
                  <div class="inline-flex items-center rounded-xl border border-slate-200 overflow-hidden">
                    <button type="button" id="et-qty-minus" class="px-3 py-1.5 text-sm font-bold text-slate-700 hover:bg-slate-100">−</button>
                    <span id="et-qty-val" class="px-3.5 py-1.5 font-mono text-sm font-bold text-slate-900 tabular-nums">1</span>
                    <button type="button" id="et-qty-plus" class="px-3 py-1.5 text-sm font-bold text-slate-700 hover:bg-slate-100">+</button>
                  </div>
                </div>
              </div>

              <button type="button" id="et-detail-add-btn" ${stock <= 0 ? 'disabled' : ''} class="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 transition-colors">
                <i data-lucide="shopping-cart" class="w-4 h-4"></i>
                ${stock <= 0 ? 'Stok Habis' : 'Masukkan ke Keranjang'}
              </button>
            </div>
          </div>
        </div>
      `);

      const qtyValEl = document.getElementById('et-qty-val');
      document.querySelectorAll('[data-var-pick]').forEach((btn) => {
        btn.addEventListener('click', () => {
          pickedVariant = btn.getAttribute('data-var-pick') || '';
          document.querySelectorAll('[data-var-pick]').forEach((b) => {
            const isAct = b === btn;
            b.className = `px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              isAct ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
            }`;
          });
        });
      });

      const minusBtn = document.getElementById('et-qty-minus');
      const plusBtn = document.getElementById('et-qty-plus');
      if (minusBtn) {
        minusBtn.addEventListener('click', () => {
          qty = Math.max(1, qty - 1);
          if (qtyValEl) qtyValEl.textContent = String(qty);
        });
      }
      if (plusBtn) {
        plusBtn.addEventListener('click', () => {
          qty = Math.min(Math.max(1, stock), qty + 1);
          if (qtyValEl) qtyValEl.textContent = String(qty);
        });
      }

      const addBtn = document.getElementById('et-detail-add-btn');
      if (addBtn) {
        addBtn.addEventListener('click', () => {
          this.addToCart(tenant.id, product, pickedVariant, qty);
          UI.closeModal();
          UI.toast(`${qty}x "${product.name}"${pickedVariant ? ' (' + pickedVariant + ')' : ''} masuk keranjang!`, 'success');
          if (typeof onAdded === 'function') onAdded();
        });
      }
    },

    openCartCheckoutModal(tenant, { onDone }) {
      const freshTenant = API.getTenant(tenant.id) || tenant;
      const data = this.ensureData(freshTenant);
      const store = data.store_config || {};
      const freeMin = Number(store.free_shipping_min || 0);
      const localFee = Number(store.local_courier_fee || 10000);
      const expFee = Number(store.expedition_fee || 18000);

      let shippingType = 'Kurir Lokal';
      let paymentMethod = 'QRIS Dinamis';

      const renderCartModal = () => {
        const cart = getCart(freshTenant.id);
        const subtotal = cart.reduce((s, it) => s + Number(it.price || 0) * Number(it.qty || 0), 0);
        const qualifiesFreeShip = freeMin > 0 && subtotal >= freeMin && shippingType !== 'Ambil di Toko';
        const shippingCost =
          shippingType === 'Ambil di Toko'
            ? 0
            : qualifiesFreeShip
            ? 0
            : shippingType === 'Ekspedisi Reguler'
            ? expFee
            : localFee;
        const grandTotal = subtotal + shippingCost;

        UI.openModal(`
          <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
            <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div>
                <h3 class="font-display font-bold text-base text-slate-900">Keranjang &amp; Checkout — ${escapeHtml(freshTenant.name)}</h3>
                <p class="text-xs text-slate-500 mt-0.5">Pesanan otomatis memotong stok, tersedia QRIS Dinamis 0% &amp; kirim rincian ke WhatsApp.</p>
              </div>
              <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
            </div>

            <div class="p-6 overflow-y-auto space-y-5">
              ${
                cart.length === 0
                  ? `<div class="py-10 text-center space-y-2">
                      <i data-lucide="shopping-cart" class="w-10 h-10 text-slate-300 mx-auto"></i>
                      <div class="font-display font-bold text-sm text-slate-800">Keranjang belanja masih kosong</div>
                      <p class="text-xs text-slate-500">Pilih produk di etalase untuk mulai berbelanja.</p>
                    </div>`
                  : `
                <!-- Daftar Item Keranjang -->
                <div class="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  ${cart
                    .map(
                      (it, idx) => `
                    <div class="px-4 py-3 flex items-center justify-between gap-3 bg-white">
                      <div class="flex items-center gap-3 min-w-0">
                        <div class="w-12 h-12 rounded-lg bg-slate-100 overflow-hidden shrink-0">
                          ${
                            it.image
                              ? `<img src="${escapeHtml(it.image)}" alt="${escapeHtml(it.name)}" referrerpolicy="no-referrer" class="w-full h-full object-cover" />`
                              : `<div class="w-full h-full flex items-center justify-center text-slate-400"><i data-lucide="package" class="w-4 h-4"></i></div>`
                          }
                        </div>
                        <div class="min-w-0">
                          <div class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(it.name)}</div>
                          <div class="text-xs text-slate-500">${it.variant ? escapeHtml(it.variant) + ' · ' : ''}<span class="font-mono">${formatRp(it.price)}</span></div>
                        </div>
                      </div>
                      <div class="flex items-center gap-2 shrink-0">
                        <div class="inline-flex items-center rounded-lg border border-slate-200">
                          <button type="button" data-cart-dec="${idx}" class="px-2 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100">−</button>
                          <span class="px-2.5 py-1 font-mono text-xs font-bold text-slate-900 tabular-nums">${it.qty}</span>
                          <button type="button" data-cart-inc="${idx}" class="px-2 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100">+</button>
                        </div>
                        <div class="w-24 text-right font-mono text-xs font-bold text-slate-900 tabular-nums">${formatRp(it.price * it.qty)}</div>
                        <button type="button" data-cart-del="${idx}" class="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
                      </div>
                    </div>`
                    )
                    .join('')}
                </div>

                <form id="et-checkout-form" class="space-y-4">
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Pembeli *</label>
                      <input type="text" name="customer_name" required placeholder="Contoh: Ibu Rina Kartika" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 mb-1">No. WhatsApp Aktif *</label>
                      <input type="tel" name="customer_wa" required placeholder="0812xxxxxxxx" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 mb-1">Metode Pengiriman</label>
                      <select name="shipping_method" id="et-ship-select" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
                        <option value="Kurir Lokal" ${shippingType === 'Kurir Lokal' ? 'selected' : ''}>Kurir Lokal / Instan (${qualifiesFreeShip ? 'GRATIS' : formatRp(localFee)})</option>
                        <option value="Ekspedisi Reguler" ${shippingType === 'Ekspedisi Reguler' ? 'selected' : ''}>Ekspedisi JNE/J&amp;T/SiCepat (${qualifiesFreeShip ? 'GRATIS' : formatRp(expFee)})</option>
                        <option value="Ambil di Toko" ${shippingType === 'Ambil di Toko' ? 'selected' : ''}>Ambil Sendiri di Toko (Rp 0)</option>
                      </select>
                    </div>
                    <div>
                      <label class="block text-xs font-semibold text-slate-700 mb-1">Metode Pembayaran</label>
                      <select name="payment_method" id="et-pay-select" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
                        <option value="QRIS Dinamis" ${paymentMethod === 'QRIS Dinamis' ? 'selected' : ''}>QRIS Dinamis (0% Potongan)</option>
                        <option value="Transfer Bank" ${paymentMethod === 'Transfer Bank' ? 'selected' : ''}>Transfer Bank</option>
                        ${store.allow_cod !== false ? `<option value="COD" ${paymentMethod === 'COD' ? 'selected' : ''}>COD (Bayar di Tempat)</option>` : ''}
                      </select>
                    </div>
                    <div class="sm:col-span-2">
                      <label class="block text-xs font-semibold text-slate-700 mb-1">Alamat Pengiriman Lengkap *</label>
                      <textarea name="shipping_address" rows="2" required placeholder="Nama jalan, nomor rumah, RT/RW, kecamatan, kota..." class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"></textarea>
                    </div>
                    <div class="sm:col-span-2">
                      <label class="block text-xs font-semibold text-slate-700 mb-1">Catatan Pembeli (Opsional)</label>
                      <input type="text" name="note" placeholder="Contoh: Packing bubble wrap ekstra / kirim sore" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                    </div>
                  </div>

                  <!-- Ringkasan Harga -->
                  <div class="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-1.5 text-xs sm:text-sm">
                    <div class="flex justify-between">
                      <span class="text-slate-600">Subtotal Produk</span>
                      <span class="font-mono font-semibold text-slate-900 tabular-nums">${formatRp(subtotal)}</span>
                    </div>
                    <div class="flex justify-between">
                      <span class="text-slate-600">Ongkos Kirim (${escapeHtml(shippingType)})</span>
                      <span class="font-mono font-semibold ${shippingCost === 0 ? 'text-emerald-700' : 'text-slate-900'} tabular-nums">${shippingCost === 0 ? 'GRATIS' : formatRp(shippingCost)}</span>
                    </div>
                    <div class="flex justify-between pt-2 border-t border-slate-200 text-base">
                      <span class="font-bold text-slate-900">Total Bayar</span>
                      <span class="font-mono font-extrabold text-emerald-700 tabular-nums">${formatRp(grandTotal)}</span>
                    </div>
                  </div>

                  <div class="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button type="button" onclick="UI.closeModal()" class="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50">Lanjut Belanja</button>
                    <button type="submit" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 transition-colors">
                      <i data-lucide="check-circle-2" class="w-4 h-4"></i>
                      Buat Pesanan (${formatRp(grandTotal)})
                    </button>
                  </div>
                </form>
              `
              }
            </div>
          </div>
        `);

        document.querySelectorAll('[data-cart-inc]').forEach((b) => {
          b.addEventListener('click', () => {
            const idx = Number(b.getAttribute('data-cart-inc'));
            const item = cart[idx];
            if (!item) return;
            const prod = data.products.find((p) => p.id === item.product_id);
            const maxStk = prod ? Number(prod.stock || 0) : item.qty + 1;
            if (item.qty < maxStk) item.qty += 1;
            else UI.toast('Mencapai batas stok tersedia.', 'warning');
            renderCartModal();
          });
        });

        document.querySelectorAll('[data-cart-dec]').forEach((b) => {
          b.addEventListener('click', () => {
            const idx = Number(b.getAttribute('data-cart-dec'));
            if (!cart[idx]) return;
            if (cart[idx].qty > 1) cart[idx].qty -= 1;
            else cart.splice(idx, 1);
            renderCartModal();
          });
        });

        document.querySelectorAll('[data-cart-del]').forEach((b) => {
          b.addEventListener('click', () => {
            const idx = Number(b.getAttribute('data-cart-del'));
            cart.splice(idx, 1);
            renderCartModal();
          });
        });

        const shipSel = document.getElementById('et-ship-select');
        if (shipSel) {
          shipSel.addEventListener('change', (e) => {
            shippingType = e.target.value;
            renderCartModal();
          });
        }
        const paySel = document.getElementById('et-pay-select');
        if (paySel) {
          paySel.addEventListener('change', (e) => {
            paymentMethod = e.target.value;
          });
        }

        const form = document.getElementById('et-checkout-form');
        if (form) {
          form.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(form);
            const customerName = String(fd.get('customer_name') || '').trim();
            const customerWa = normalizePhone(fd.get('customer_wa') || '');
            const shippingAddress = String(fd.get('shipping_address') || '').trim();
            const note = String(fd.get('note') || '').trim();
            const chosenShip = String(fd.get('shipping_method') || shippingType);
            const chosenPay = String(fd.get('payment_method') || paymentMethod);

            if (!customerName || !customerWa || cart.length === 0) {
              UI.toast('Lengkapi nama pembeli dan nomor WhatsApp.', 'error');
              return;
            }

            let createdOrder = null;
            let stockErr = '';
            API.updateTenant(freshTenant.id, (t) => {
              this.ensureData(t);
              // Validate stock
              for (let i = 0; i < cart.length; i++) {
                const ci = cart[i];
                const prd = t.data.products.find((p) => p.id === ci.product_id);
                if (!prd || Number(prd.stock || 0) < ci.qty) {
                  stockErr = `Stok "${ci.name}" tidak mencukupi.`;
                  return;
                }
              }
              let costTotal = 0;
              const orderItems = cart.map((ci) => {
                const prd = t.data.products.find((p) => p.id === ci.product_id);
                if (prd) prd.stock = Math.max(0, Number(prd.stock || 0) - ci.qty);
                const unitCost = Number((prd && prd.cost) || ci.cost || 0);
                costTotal += unitCost * ci.qty;
                return {
                  product_id: ci.product_id,
                  name: ci.name,
                  variant: ci.variant || '',
                  qty: ci.qty,
                  price: ci.price,
                  cost: unitCost,
                  subtotal: ci.price * ci.qty,
                };
              });

              const ordNo = 'ORD-' + String(Date.now()).slice(-5);
              createdOrder = {
                id: 'ord-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
                order_no: ordNo,
                date: todayISO(),
                customer_name: customerName,
                customer_wa: customerWa,
                shipping_address: shippingAddress,
                shipping_method: chosenShip,
                shipping_cost: shippingCost,
                tracking_no: '',
                courier_name: '',
                payment_method: chosenPay,
                subtotal,
                total: grandTotal,
                cost_total: costTotal,
                profit: Math.max(0, subtotal - costTotal),
                paid: 0,
                status: chosenPay === 'COD' ? 'Diproses' : 'Menunggu Bayar',
                cashflow_logged: false,
                note,
                items: orderItems,
              };
              t.data.orders.unshift(createdOrder);
            });

            if (stockErr || !createdOrder) {
              UI.toast(stockErr || 'Gagal membuat pesanan.', 'error');
              return;
            }

            clearCart(freshTenant.id);
            UI.closeModal();
            if (typeof onDone === 'function') onDone();
            this.openOrderSuccessModal(API.getTenant(freshTenant.id) || freshTenant, createdOrder, { onDone });
          });
        }
      };

      renderCartModal();
    },

    openOrderSuccessModal(tenant, order, { onDone }) {
      const storeWa = (tenant.settings && tenant.settings.admin_wa) || tenant.admin_wa || BUKAS_CONFIG.ownerWa;
      const itemsText = (order.items || [])
        .map((it) => `• ${it.qty}x ${it.name}${it.variant ? ' (' + it.variant + ')' : ''} = ${formatRp(it.subtotal)}`)
        .join('\n');
      const waToSellerMsg = [
        `Halo *${tenant.name}*, saya baru saja membuat pesanan online:`,
        '',
        `• No. Order: *${order.order_no}*`,
        `• Nama: ${order.customer_name}`,
        `• Pengiriman: ${order.shipping_method}`,
        `• Alamat: ${order.shipping_address}`,
        `• Pembayaran: ${order.payment_method}`,
        '',
        '*Rincian Pesanan:*',
        itemsText,
        `• Ongkir: ${order.shipping_cost === 0 ? 'GRATIS' : formatRp(order.shipping_cost)}`,
        `• *Total: ${formatRp(order.total)}*`,
        order.note ? `• Catatan: ${order.note}` : '',
        '',
        'Mohon segera diproses ya. Terima kasih!',
      ]
        .filter(Boolean)
        .join('\n');

      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
          <div class="px-6 py-5 bg-emerald-600 text-white flex items-center justify-between gap-3">
            <div class="flex items-center gap-3">
              <div class="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <i data-lucide="check-circle-2" class="w-5 h-5"></i>
              </div>
              <div>
                <div class="text-xs font-semibold text-emerald-100">Pesanan Berhasil Dibuat</div>
                <h3 class="font-display font-extrabold text-lg">${escapeHtml(order.order_no)}</h3>
              </div>
            </div>
            <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-emerald-100 hover:bg-white/15"><i data-lucide="x" class="w-4 h-4"></i></button>
          </div>
          <div class="p-6 space-y-4">
            <div class="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs space-y-1.5">
              <div class="flex justify-between"><span class="text-slate-500">Pembeli</span><strong class="text-slate-900">${escapeHtml(order.customer_name)}</strong></div>
              <div class="flex justify-between"><span class="text-slate-500">Metode Bayar</span><strong class="text-slate-900">${escapeHtml(order.payment_method)}</strong></div>
              <div class="flex justify-between"><span class="text-slate-500">Pengiriman</span><strong class="text-slate-900">${escapeHtml(order.shipping_method)}</strong></div>
              <div class="flex justify-between pt-1.5 border-t border-slate-200 text-sm">
                <span class="font-bold text-slate-900">Total Tagihan</span>
                <strong class="font-mono text-emerald-700">${formatRp(order.total)}</strong>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              ${
                order.payment_method === 'QRIS Dinamis'
                  ? `<button type="button" id="ord-succ-qris-btn" class="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-bold hover:bg-slate-800">
                      <i data-lucide="qr-code" class="w-4 h-4"></i>
                      Bayar QRIS Dinamis
                    </button>`
                  : ''
              }
              <button type="button" id="ord-succ-wa-btn" class="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 ${order.payment_method !== 'QRIS Dinamis' ? 'sm:col-span-2' : ''}">
                <i data-lucide="message-circle" class="w-4 h-4"></i>
                Kirim Order ke WA Toko
              </button>
              <button type="button" id="ord-succ-print-btn" class="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50">
                <i data-lucide="printer" class="w-4 h-4"></i>
                Cetak Struk / Label Paket 58mm
              </button>
            </div>
          </div>
        </div>
      `);

      const qrisBtn = document.getElementById('ord-succ-qris-btn');
      if (qrisBtn) {
        qrisBtn.addEventListener('click', () => {
          UI.closeModal();
          UI.openQrisModal({
            title: `QRIS Pembayaran ${order.order_no}`,
            subtitle: `${tenant.name} · ${order.customer_name}`,
            merchantName: tenant.name,
            staticQris: (tenant.settings && tenant.settings.qris_static) || BUKAS_CONFIG.ownerQrisStatic,
            amount: order.total,
            waPhone: storeWa,
            waName: tenant.name,
            waMessage: waToSellerMsg,
          });
        });
      }

      const waBtn = document.getElementById('ord-succ-wa-btn');
      if (waBtn) {
        waBtn.addEventListener('click', () => {
          UI.closeModal();
          UI.openWaModal({
            phone: storeWa,
            recipientName: tenant.name,
            title: `Kirim Pesanan ${order.order_no} ke Penjual`,
            message: waToSellerMsg,
          });
        });
      }

      const printBtn = document.getElementById('ord-succ-print-btn');
      if (printBtn) {
        printBtn.addEventListener('click', () => {
          UI.closeModal();
          this.printShippingLabel(tenant, order);
        });
      }
    },

    openOrderTrackerModal(tenant) {
      const data = this.ensureData(tenant);
      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden my-auto">
          <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 class="font-display font-bold text-base text-slate-900">Lacak Status Pesanan</h3>
              <p class="text-xs text-slate-500 mt-0.5">Masukkan Nomor Pesanan (contoh: ORD-70104) atau No. WA Anda.</p>
            </div>
            <button type="button" onclick="UI.closeModal()" class="p-2 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
          </div>
          <div class="p-6 space-y-4">
            <div class="flex gap-2">
              <input type="text" id="et-track-query" placeholder="ORD-70104 atau 0812..." class="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              <button type="button" id="et-track-submit" class="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-bold hover:bg-slate-800">Lacak</button>
            </div>
            <div id="et-track-result" class="text-xs text-slate-500">
              Tip demo: Coba ketik <strong class="font-mono text-slate-800">${escapeHtml((data.orders[0] && data.orders[0].order_no) || 'ORD-70104')}</strong> untuk melihat pelacakan paket.
            </div>
          </div>
        </div>
      `);

      const runSearch = () => {
        const q = String((document.getElementById('et-track-query') || {}).value || '').trim().toLowerCase();
        const resEl = document.getElementById('et-track-result');
        if (!resEl) return;
        if (!q) return;
        const found = data.orders.filter(
          (o) =>
            String(o.order_no || '').toLowerCase().includes(q) ||
            String(o.customer_wa || '').toLowerCase().includes(q) ||
            String(o.customer_name || '').toLowerCase().includes(q)
        );
        if (found.length === 0) {
          resEl.innerHTML = `<div class="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium">Pesanan dengan kode "${escapeHtml(q)}" tidak ditemukan.</div>`;
          return;
        }
        resEl.innerHTML = found
          .slice(0, 3)
          .map(
            (o) => `
            <div class="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 mb-2.5">
              <div class="flex items-center justify-between gap-2">
                <span class="font-mono font-bold text-slate-900">${escapeHtml(o.order_no)}</span>
                <span class="px-2 py-0.5 rounded-md text-[11px] font-bold ${
                  o.status === 'Selesai'
                    ? 'bg-emerald-100 text-emerald-800'
                    : o.status === 'Dikirim'
                    ? 'bg-cyan-100 text-cyan-800'
                    : o.status === 'Batal'
                    ? 'bg-rose-100 text-rose-800'
                    : 'bg-amber-100 text-amber-800'
                }">${escapeHtml(o.status)}</span>
              </div>
              <div class="text-slate-700 font-semibold">${escapeHtml(o.customer_name)} · ${formatRp(o.total)}</div>
              <div class="text-slate-500">${escapeHtml(o.shipping_method)}${o.tracking_no ? ` · Resi: <strong class="font-mono text-slate-900">${escapeHtml(o.courier_name || 'Kurir')} ${escapeHtml(o.tracking_no)}</strong>` : ''}</div>
            </div>`
          )
          .join('');
      };

      const btn = document.getElementById('et-track-submit');
      if (btn) btn.addEventListener('click', runSearch);
    },

    /* ---------------- 3. MANAJEMEN PESANAN MASUK ---------------- */
    renderPesananView(container, tenant, { readOnly, onMutate }) {
      const data = this.ensureData(tenant);
      let statusFilter = container.dataset.ordFilter || 'Semua';
      let search = container.dataset.ordSearch || '';

      const draw = () => {
        container.dataset.ordFilter = statusFilter;
        container.dataset.ordSearch = search;
        const freshTenant = API.getTenant(tenant.id) || tenant;
        const freshData = this.ensureData(freshTenant);
        const orders = freshData.orders || [];
        const q = search.trim().toLowerCase();

        const filtered = orders.filter((o) => {
          if (statusFilter !== 'Semua' && o.status !== statusFilter) return false;
          if (!q) return true;
          return `${o.order_no} ${o.customer_name} ${o.customer_wa || ''} ${o.tracking_no || ''}`.toLowerCase().includes(q);
        });

        const counts = {};
        ORDER_STATUSES.forEach((st) => {
          counts[st] = orders.filter((o) => o.status === st).length;
        });

        container.innerHTML = `
          <div class="space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 class="font-display text-xl font-bold text-slate-900">Pesanan Masuk &amp; Pengiriman</h2>
                <p class="text-sm text-slate-500 mt-0.5">Konfirmasi pembayaran otomatis masuk BKU, input resi, kirim WA pembeli &amp; cetak label paket 58mm.</p>
              </div>
              <div class="relative w-full sm:w-64">
                <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"></i>
                <input type="text" id="ord-search-input" value="${escapeHtml(search)}" placeholder="Cari no. order / pembeli / resi..." class="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
            </div>

            <!-- Status Filter Tabs -->
            <div class="flex flex-wrap items-center gap-1.5 bg-white p-1.5 rounded-xl border border-slate-200">
              ${['Semua'].concat(ORDER_STATUSES)
                .map((st) => {
                  const cnt = st === 'Semua' ? orders.length : counts[st] || 0;
                  return `
                    <button type="button" data-ord-filter="${st}" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      statusFilter === st ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                    }">
                      ${escapeHtml(st)} (${cnt})
                    </button>`;
                })
                .join('')}
            </div>

            <!-- Orders List -->
            <div class="space-y-3">
              ${
                filtered.length === 0
                  ? `<div class="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">Tidak ada pesanan pada filter ini.</div>`
                  : filtered
                      .map((o) => {
                        const badgeCls =
                          o.status === 'Selesai'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : o.status === 'Dikirim'
                            ? 'bg-cyan-50 text-cyan-800 border-cyan-200'
                            : o.status === 'Diproses'
                            ? 'bg-sky-50 text-sky-800 border-sky-200'
                            : o.status === 'Batal'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200';
                        const isPaid = Number(o.paid || 0) >= Number(o.total || 0);
                        return `
                          <div class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3.5">
                            <div class="flex flex-wrap items-start justify-between gap-3">
                              <div class="space-y-1 min-w-0">
                                <div class="flex flex-wrap items-center gap-2">
                                  <span class="font-mono text-xs font-bold bg-slate-100 text-slate-900 px-2.5 py-0.5 rounded-md">${escapeHtml(o.order_no)}</span>
                                  <span class="text-xs font-bold px-2.5 py-0.5 rounded-md border ${badgeCls}">${escapeHtml(o.status)}</span>
                                  <span class="text-xs text-slate-400">${formatDateID(o.date)}</span>
                                  ${isPaid ? `<span class="text-xs font-semibold text-emerald-700">· Lunas (${escapeHtml(o.payment_method)})</span>` : `<span class="text-xs font-semibold text-amber-700">· Belum Lunas (${escapeHtml(o.payment_method)})</span>`}
                                </div>
                                <div class="font-display font-bold text-base text-slate-900">${escapeHtml(o.customer_name)} <span class="font-mono text-xs font-normal text-slate-500">${escapeHtml(o.customer_wa || '')}</span></div>
                                <div class="text-xs text-slate-500">${escapeHtml(o.shipping_method)} · ${escapeHtml(o.shipping_address || '-')}</div>
                                ${
                                  o.tracking_no
                                    ? `<div class="text-xs font-semibold text-cyan-700">Resi Pengiriman: <span class="font-mono">${escapeHtml(o.courier_name || 'Kurir')} · ${escapeHtml(o.tracking_no)}</span></div>`
                                    : ''
                                }
                              </div>
                              <div class="text-right shrink-0">
                                <div class="font-mono text-lg font-extrabold text-slate-900 tabular-nums">${formatRp(o.total)}</div>
                                <div class="text-[11px] text-slate-500">Est. Laba: <strong class="font-mono text-emerald-700">${formatRp(o.profit || 0)}</strong></div>
                              </div>
                            </div>

                            <!-- Items Summary -->
                            <div class="rounded-xl bg-slate-50 border border-slate-100 p-3 text-xs space-y-1">
                              ${(o.items || [])
                                .map(
                                  (it) => `
                                <div class="flex justify-between gap-2">
                                  <span class="text-slate-700">${it.qty}x ${escapeHtml(it.name)}${it.variant ? ' (' + escapeHtml(it.variant) + ')' : ''}</span>
                                  <span class="font-mono font-semibold text-slate-900 tabular-nums">${formatRp(it.subtotal)}</span>
                                </div>`
                                )
                                .join('')}
                              <div class="flex justify-between gap-2 pt-1 border-t border-slate-200/70 text-slate-500">
                                <span>Ongkos Kirim (${escapeHtml(o.shipping_method)})</span>
                                <span class="font-mono">${Number(o.shipping_cost || 0) === 0 ? 'GRATIS' : formatRp(o.shipping_cost)}</span>
                              </div>
                            </div>

                            <!-- Action Buttons -->
                            <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <div class="flex flex-wrap items-center gap-2">
                                <button type="button" data-ord-print="${o.id}" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50">
                                  <i data-lucide="printer" class="w-3.5 h-3.5"></i> Label 58mm
                                </button>
                                ${
                                  o.customer_wa
                                    ? `<button type="button" data-ord-wa="${o.id}" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold hover:bg-emerald-100">
                                        <i data-lucide="message-circle" class="w-3.5 h-3.5"></i> Chat WA
                                      </button>`
                                    : ''
                                }
                              </div>
                              ${
                                !readOnly && o.status !== 'Selesai' && o.status !== 'Batal'
                                  ? `<div class="flex flex-wrap items-center gap-2">
                                      ${
                                        !isPaid
                                          ? `<button type="button" data-ord-paid="${o.id}" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700">
                                              Konfirmasi Lunas &amp; Proses
                                            </button>`
                                          : ''
                                      }
                                      ${
                                        o.status === 'Diproses'
                                          ? `<button type="button" data-ord-ship="${o.id}" class="px-3 py-1.5 rounded-lg bg-cyan-600 text-white text-xs font-bold hover:bg-cyan-700">
                                              Input Resi &amp; Kirim
                                            </button>`
                                          : ''
                                      }
                                      ${
                                        o.status === 'Dikirim'
                                          ? `<button type="button" data-ord-done="${o.id}" class="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800">
                                              Tandai Selesai
                                            </button>`
                                          : ''
                                      }
                                      <button type="button" data-ord-cancel="${o.id}" class="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-600 text-xs font-semibold hover:bg-rose-50">
                                        Batalkan
                                      </button>
                                    </div>`
                                  : ''
                              }
                            </div>
                          </div>
                        `;
                      })
                      .join('')
              }
            </div>
          </div>
        `;

        refreshIcons();

        container.querySelectorAll('[data-ord-filter]').forEach((b) => {
          b.addEventListener('click', () => {
            statusFilter = b.getAttribute('data-ord-filter') || 'Semua';
            draw();
          });
        });

        const sInput = document.getElementById('ord-search-input');
        if (sInput) {
          sInput.addEventListener('input', (e) => {
            search = e.target.value;
            draw();
            const el = document.getElementById('ord-search-input');
            if (el) {
              el.focus();
              el.setSelectionRange(el.value.length, el.value.length);
            }
          });
        }

        container.querySelectorAll('[data-ord-print]').forEach((b) => {
          b.addEventListener('click', () => {
            const ord = orders.find((o) => o.id === b.getAttribute('data-ord-print'));
            if (ord) this.printShippingLabel(freshTenant, ord);
          });
        });

        container.querySelectorAll('[data-ord-wa]').forEach((b) => {
          b.addEventListener('click', () => {
            const ord = orders.find((o) => o.id === b.getAttribute('data-ord-wa'));
            if (ord) this.sendOrderWaToCustomer(freshTenant, ord);
          });
        });

        container.querySelectorAll('[data-ord-paid]').forEach((b) => {
          b.addEventListener('click', () => {
            const oid = b.getAttribute('data-ord-paid');
            API.updateTenant(freshTenant.id, (t) => {
              this.ensureData(t);
              const target = t.data.orders.find((o) => o.id === oid);
              if (!target) return;
              target.paid = Number(target.total || 0);
              if (target.status === 'Menunggu Bayar') target.status = 'Diproses';
              if (!target.cashflow_logged) {
                t.cashflow.push({
                  id: 'cf-to-' + Date.now(),
                  date: todayISO(),
                  type: 'in',
                  category: 'Penjualan Toko Online',
                  description: `${target.order_no} · ${target.customer_name} [${target.payment_method}]`,
                  amount: Number(target.total || 0),
                  ref: target.order_no,
                });
                target.cashflow_logged = true;
              }
            });
            UI.toast('Pembayaran dikonfirmasi & otomatis masuk Buku Kas Umum (BKU)!', 'success');
            if (typeof onMutate === 'function') onMutate();
            draw();
          });
        });

        container.querySelectorAll('[data-ord-ship]').forEach((b) => {
          b.addEventListener('click', () => {
            const ord = orders.find((o) => o.id === b.getAttribute('data-ord-ship'));
            if (ord) this.openShippingResiModal(freshTenant, ord, { onDone: () => { if (typeof onMutate === 'function') onMutate(); draw(); } });
          });
        });

        container.querySelectorAll('[data-ord-done]').forEach((b) => {
          b.addEventListener('click', () => {
            const oid = b.getAttribute('data-ord-done');
            API.updateTenant(freshTenant.id, (t) => {
              this.ensureData(t);
              const target = t.data.orders.find((o) => o.id === oid);
              if (!target) return;
              target.status = 'Selesai';
              if (Number(target.paid || 0) < Number(target.total || 0)) {
                target.paid = Number(target.total || 0);
              }
              if (!target.cashflow_logged) {
                t.cashflow.push({
                  id: 'cf-to-' + Date.now(),
                  date: todayISO(),
                  type: 'in',
                  category: 'Penjualan Toko Online',
                  description: `${target.order_no} · ${target.customer_name} [${target.payment_method}]`,
                  amount: Number(target.total || 0),
                  ref: target.order_no,
                });
                target.cashflow_logged = true;
              }
            });
            UI.toast('Pesanan ditandai Selesai!', 'success');
            if (typeof onMutate === 'function') onMutate();
            draw();
          });
        });

        container.querySelectorAll('[data-ord-cancel]').forEach((b) => {
          b.addEventListener('click', () => {
            const oid = b.getAttribute('data-ord-cancel');
            API.updateTenant(freshTenant.id, (t) => {
              this.ensureData(t);
              const target = t.data.orders.find((o) => o.id === oid);
              if (!target || target.status === 'Batal') return;
              target.status = 'Batal';
              // Restore stock automatically
              (target.items || []).forEach((it) => {
                const prd = t.data.products.find((p) => p.id === it.product_id);
                if (prd) prd.stock = Number(prd.stock || 0) + Number(it.qty || 0);
              });
              if (target.cashflow_logged && Number(target.paid || 0) > 0) {
                t.cashflow.push({
                  id: 'cf-to-void-' + Date.now(),
                  date: todayISO(),
                  type: 'out',
                  category: 'Retur / Pembatalan Order',
                  description: `Pembatalan ${target.order_no} — ${target.customer_name}`,
                  amount: Number(target.paid || 0),
                  ref: 'VOID-' + target.order_no,
                  is_refund: true,
                });
              }
            });
            UI.toast('Pesanan dibatalkan & stok produk otomatis dikembalikan.', 'warning');
            if (typeof onMutate === 'function') onMutate();
            draw();
          });
        });
      };

      draw();
    },

    openShippingResiModal(tenant, order, { onDone }) {
      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden my-auto">
          <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 class="font-display font-bold text-base text-slate-900">Input Resi &amp; Kirim Paket</h3>
              <p class="text-xs text-slate-500 mt-0.5">${escapeHtml(order.order_no)} · ${escapeHtml(order.customer_name)}</p>
            </div>
            <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
          </div>
          <form id="to-resi-form" class="p-6 space-y-4">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Ekspedisi / Kurir</label>
              <select name="courier_name" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500">
                <option value="J&T Express">J&amp;T Express</option>
                <option value="JNE Reguler">JNE Reguler</option>
                <option value="SiCepat">SiCepat</option>
                <option value="SPX Express">SPX Express</option>
                <option value="Kurir Toko / GoSend">Kurir Toko / GoSend / GrabExpress</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor Resi / Kode Kirim *</label>
              <input type="text" name="tracking_no" required placeholder="Contoh: JP8841209341" value="${escapeHtml(order.tracking_no || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-cyan-500" />
            </div>
            <label class="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input type="checkbox" name="send_wa" checked class="rounded border-slate-300 text-emerald-600" />
              Langsung buka WhatsApp kirim nomor resi ke pembeli
            </label>
            <div class="flex justify-end gap-2 pt-2">
              <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
              <button type="submit" class="px-4 py-2 rounded-lg bg-cyan-600 text-white text-sm font-bold hover:bg-cyan-700">Simpan &amp; Tandai Dikirim</button>
            </div>
          </form>
        </div>
      `);

      const form = document.getElementById('to-resi-form');
      if (form) {
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(form);
          const courier = String(fd.get('courier_name') || 'Kurir').trim();
          const resi = String(fd.get('tracking_no') || '').trim().toUpperCase();
          const sendWa = fd.get('send_wa') === 'on';
          let updatedOrder = null;
          API.updateTenant(tenant.id, (t) => {
            this.ensureData(t);
            const target = t.data.orders.find((o) => o.id === order.id);
            if (!target) return;
            target.courier_name = courier;
            target.tracking_no = resi;
            target.status = 'Dikirim';
            updatedOrder = Object.assign({}, target);
          });
          UI.closeModal();
          UI.toast(`Resi ${resi} tersimpan! Status order menjadi Dikirim.`, 'success');
          if (typeof onDone === 'function') onDone();
          if (sendWa && updatedOrder && updatedOrder.customer_wa) {
            this.sendOrderWaToCustomer(tenant, updatedOrder);
          }
        });
      }
    },

    sendOrderWaToCustomer(tenant, order) {
      const lines = [
        `Halo Kak *${order.customer_name}*, terima kasih sudah berbelanja di *${tenant.name}*!`,
        '',
        `• No. Order: *${order.order_no}*`,
        `• Status: *${order.status}*`,
        `• Total: *${formatRp(order.total)}* (${order.payment_method})`,
      ];
      if (order.tracking_no) {
        lines.push(`• Kurir: ${order.courier_name || order.shipping_method}`);
        lines.push(`• No. Resi: *${order.tracking_no}*`);
      }
      lines.push('', 'Jika ada pertanyaan mengenai pesanan Anda, silakan balas pesan ini. Terima kasih!');
      UI.openWaModal({
        phone: order.customer_wa,
        recipientName: order.customer_name,
        title: `Notifikasi WhatsApp — ${order.order_no}`,
        message: lines.join('\n'),
      });
    },

    printShippingLabel(tenant, order) {
      const itemsHtml = (order.items || [])
        .map(
          (it) => `
          <div style="display:flex;justify-content:space-between;gap:6px;margin-bottom:2px;">
            <span>${it.qty}x ${escapeHtml(it.name)}${it.variant ? ' (' + escapeHtml(it.variant) + ')' : ''}</span>
            <span style="white-space:nowrap;">${formatRp(it.subtotal)}</span>
          </div>`
        )
        .join('');

      const html58 = `
        <div style="text-align:center;border-bottom:1px dashed #334155;padding-bottom:6px;margin-bottom:6px;">
          <div style="font-weight:800;font-size:12px;">${escapeHtml(tenant.name)}</div>
          <div style="font-size:9px;">${escapeHtml(tenant.subdomain)}.mdigi.my.id</div>
          <div style="font-size:9px;margin-top:2px;">LABEL KIRIM &amp; STRUK ORDER</div>
        </div>
        <div style="border-bottom:1px dashed #334155;padding-bottom:6px;margin-bottom:6px;">
          <div><strong>NO:</strong> ${escapeHtml(order.order_no)}</div>
          <div><strong>TGL:</strong> ${formatDateID(order.date)}</div>
          <div><strong>KURIR:</strong> ${escapeHtml(order.courier_name || order.shipping_method)}</div>
          ${order.tracking_no ? `<div><strong>RESI:</strong> ${escapeHtml(order.tracking_no)}</div>` : ''}
        </div>
        <div style="border-bottom:1px dashed #334155;padding-bottom:6px;margin-bottom:6px;">
          <div style="font-weight:700;">PENERIMA:</div>
          <div>${escapeHtml(order.customer_name)} (${escapeHtml(order.customer_wa || '-')})</div>
          <div>${escapeHtml(order.shipping_address || '-')}</div>
        </div>
        <div style="border-bottom:1px dashed #334155;padding-bottom:6px;margin-bottom:6px;">
          ${itemsHtml}
          <div style="display:flex;justify-content:space-between;margin-top:4px;">
            <span>Ongkir</span>
            <span>${Number(order.shipping_cost || 0) === 0 ? 'GRATIS' : formatRp(order.shipping_cost)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;font-weight:800;margin-top:3px;">
            <span>TOTAL</span>
            <span>${formatRp(order.total)}</span>
          </div>
          <div style="font-size:9px;margin-top:2px;">Bayar: ${escapeHtml(order.payment_method)} · ${Number(order.paid || 0) >= Number(order.total || 0) ? 'LUNAS' : 'BELUM LUNAS'}</div>
        </div>
        <div style="text-align:center;font-size:9px;">Terima kasih sudah belanja di ${escapeHtml(tenant.name)}!</div>
      `;

      UI.openPrintModal({
        title: `Label Pengiriman & Struk — ${order.order_no}`,
        defaultPaper: '58mm',
        renderPaper: () => html58,
      });
    },

    /* ---------------- 4. PRODUK & AUTO-KOMPRESI WEBP ---------------- */
    renderProdukView(container, tenant, { readOnly, onMutate }) {
      const draw = () => {
        const freshTenant = API.getTenant(tenant.id) || tenant;
        const data = this.ensureData(freshTenant);
        const metrics = this.computeStorageMetrics(freshTenant);
        const totalStock = data.products.reduce((s, p) => s + Number(p.stock || 0), 0);
        const lowStock = data.products.filter((p) => Number(p.stock || 0) <= 5).length;

        container.innerHTML = `
          <div class="space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 class="font-display text-xl font-bold text-slate-900">Katalog Produk &amp; Auto-Kompresi WebP</h2>
                <p class="text-sm text-slate-500 mt-0.5">Upload foto otomatis dikompres ke WebP ≤${Number((data.media_config && data.media_config.target_max_kb) || 60)} KB di browser, atau tempel URL Cloudflare R2 / CDN (0 KB).</p>
              </div>
              ${
                !readOnly
                  ? `<button type="button" id="to-add-product-btn" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors">
                      <i data-lucide="plus" class="w-4 h-4"></i>
                      Tambah Produk Baru
                    </button>`
                  : ''
              }
            </div>

            <!-- 4 KPI Strip -->
            <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div class="bg-white rounded-xl border border-slate-200 p-4">
                <div class="text-xs text-slate-500 font-medium">Total Produk Aktif</div>
                <div class="font-mono text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">${data.products.length}</div>
              </div>
              <div class="bg-white rounded-xl border border-slate-200 p-4">
                <div class="text-xs text-slate-500 font-medium">Total Unit Stok</div>
                <div class="font-mono text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">${totalStock}</div>
              </div>
              <div class="bg-white rounded-xl border border-slate-200 p-4">
                <div class="text-xs text-slate-500 font-medium">Stok Menipis (≤5)</div>
                <div class="font-mono text-2xl font-extrabold ${lowStock > 0 ? 'text-amber-600' : 'text-emerald-600'} mt-1 tabular-nums">${lowStock}</div>
              </div>
              <div class="bg-white rounded-xl border border-slate-200 p-4">
                <div class="text-xs text-slate-500 font-medium">Total Storage Foto</div>
                <div class="font-mono text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">${formatSizeKB(metrics.embeddedPhotoBytes)}</div>
                <div class="text-[11px] text-slate-500 mt-0.5">${metrics.localWebpCount} WebP lokal · ${metrics.externalCdnCount + metrics.assetStaticCount} URL/Statis</div>
              </div>
            </div>

            <!-- Product Table -->
            <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div class="overflow-x-auto">
                <table class="w-full text-left border-collapse">
                  <thead>
                    <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <th class="px-4 py-3">Produk &amp; Foto</th>
                      <th class="px-4 py-3">Kategori</th>
                      <th class="px-4 py-3 text-right">Modal (HPP)</th>
                      <th class="px-4 py-3 text-right">Harga Jual</th>
                      <th class="px-4 py-3 text-center">Stok</th>
                      <th class="px-4 py-3">Sumber Foto</th>
                      ${!readOnly ? '<th class="px-4 py-3 text-right">Aksi</th>' : ''}
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100 text-xs sm:text-sm">
                    ${
                      data.products.length === 0
                        ? `<tr><td colspan="7" class="px-4 py-10 text-center text-slate-500">Belum ada produk. Klik "Tambah Produk Baru" untuk mulai berjualan.</td></tr>`
                        : data.products
                            .map((p) => {
                              const safeImg = sanitizeProductImageUrl(p.image);
                              const srcInfo = detectImageSourceType(p.image);
                              const margin = Math.max(0, Number(p.price || 0) - Number(p.cost || 0));
                              const marginPct = Number(p.price || 0) > 0 ? Math.round((margin / Number(p.price)) * 100) : 0;
                              return `
                                <tr class="hover:bg-slate-50/70">
                                  <td class="px-4 py-3">
                                    <div class="flex items-center gap-3">
                                      <div class="w-12 h-10 rounded-lg bg-slate-100 overflow-hidden shrink-0 border border-slate-200">
                                        ${
                                          safeImg
                                            ? `<img src="${escapeHtml(safeImg)}" alt="${escapeHtml(p.name)}" referrerpolicy="no-referrer" class="w-full h-full object-cover" />`
                                            : `<div class="w-full h-full flex items-center justify-center text-slate-400"><i data-lucide="image" class="w-4 h-4"></i></div>`
                                        }
                                      </div>
                                      <div class="min-w-0">
                                        <div class="font-semibold text-slate-900 truncate max-w-[220px]">${escapeHtml(p.name)}</div>
                                        <div class="text-[11px] font-mono text-slate-500">${escapeHtml(p.sku || '-')} · ${Number(p.weight_gram || 250)}g</div>
                                      </div>
                                    </div>
                                  </td>
                                  <td class="px-4 py-3 text-slate-600 whitespace-nowrap">${escapeHtml(p.category || 'Umum')}</td>
                                  <td class="px-4 py-3 text-right font-mono text-slate-600 tabular-nums whitespace-nowrap">${formatRp(p.cost || 0)}</td>
                                  <td class="px-4 py-3 text-right whitespace-nowrap">
                                    <div class="font-mono font-bold text-slate-900 tabular-nums">${formatRp(p.price || 0)}</div>
                                    <div class="text-[10px] font-semibold text-emerald-700">Laba ${marginPct}%</div>
                                  </td>
                                  <td class="px-4 py-3 text-center whitespace-nowrap">
                                    <span class="font-mono font-bold tabular-nums ${Number(p.stock || 0) <= 5 ? 'text-rose-600' : 'text-slate-900'}">${Number(p.stock || 0)}</span>
                                  </td>
                                  <td class="px-4 py-3 whitespace-nowrap">
                                    <span class="text-xs font-medium ${srcInfo.kind === 'cdn_url' || srcInfo.kind === 'asset' ? 'text-emerald-700' : 'text-cyan-700'}">
                                      ${escapeHtml(srcInfo.label)}
                                    </span>
                                  </td>
                                  ${
                                    !readOnly
                                      ? `<td class="px-4 py-3 text-right whitespace-nowrap">
                                          <div class="inline-flex items-center gap-1.5">
                                            <button type="button" data-prd-restock="${p.id}" class="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100">+Stok</button>
                                            <button type="button" data-prd-edit="${p.id}" class="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100">Edit</button>
                                            <button type="button" data-prd-del="${p.id}" class="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50" title="Hapus & bersihkan foto"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
                                          </div>
                                        </td>`
                                      : ''
                                  }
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

        const addBtn = document.getElementById('to-add-product-btn');
        if (addBtn) {
          addBtn.addEventListener('click', () => {
            this.openProductFormModal(freshTenant, null, {
              onSaved: () => {
                if (typeof onMutate === 'function') onMutate();
                draw();
              },
            });
          });
        }

        container.querySelectorAll('[data-prd-edit]').forEach((b) => {
          b.addEventListener('click', () => {
            const prd = data.products.find((p) => p.id === b.getAttribute('data-prd-edit'));
            if (prd) {
              this.openProductFormModal(freshTenant, prd, {
                onSaved: () => {
                  if (typeof onMutate === 'function') onMutate();
                  draw();
                },
              });
            }
          });
        });

        container.querySelectorAll('[data-prd-restock]').forEach((b) => {
          b.addEventListener('click', () => {
            const pid = b.getAttribute('data-prd-restock');
            API.updateTenant(freshTenant.id, (t) => {
              const prd = (t.data.products || []).find((p) => p.id === pid);
              if (prd) prd.stock = Number(prd.stock || 0) + 10;
            });
            UI.toast('Stok produk ditambah +10 pcs.', 'success');
            if (typeof onMutate === 'function') onMutate();
            draw();
          });
        });

        container.querySelectorAll('[data-prd-del]').forEach((b) => {
          b.addEventListener('click', () => {
            const pid = b.getAttribute('data-prd-del');
            API.updateTenant(freshTenant.id, (t) => {
              t.data.products = (t.data.products || []).filter((p) => p.id !== pid);
            });
            UI.toast('Produk & foto terkait berhasil dihapus (storage dibersihkan).', 'warning');
            if (typeof onMutate === 'function') onMutate();
            draw();
          });
        });
      };

      draw();
    },

    openProductFormModal(tenant, existing, { onSaved }) {
      const data = this.ensureData(tenant);
      const mediaCfg = data.media_config || {};
      const isEdit = Boolean(existing);
      const p = existing || {
        sku: 'SKU-' + String(Date.now()).slice(-4),
        name: '',
        category: DEFAULT_CATEGORIES[0],
        cost: 20000,
        price: 35000,
        compare_price: 0,
        stock: 20,
        weight_gram: 250,
        variants: [],
        description: '',
        image: '',
      };

      let currentImage = sanitizeProductImageUrl(p.image);
      let photoMode = /^https:\/\//i.test(currentImage) ? 'url' : 'upload';

      UI.openModal(`
        <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
          <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
            <div>
              <h3 class="font-display font-bold text-base text-slate-900">${isEdit ? 'Edit Produk' : 'Tambah Produk Baru'}</h3>
              <p class="text-xs text-slate-500 mt-0.5">Auto-Kompresi WebP (maks. ${Number(mediaCfg.max_width || 800)}px · target ≤${Number(mediaCfg.target_max_kb || 60)} KB) atau Mode URL CDN 0 KB.</p>
            </div>
            <button type="button" onclick="UI.closeModal()" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
          </div>

          <form id="to-product-form" class="p-6 overflow-y-auto space-y-4">
            <!-- Dual Photo Mode Block -->
            <div class="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="text-xs font-bold text-slate-800">Foto Produk (Anti Penuh Storage cPanel)</span>
                <div class="inline-flex rounded-lg bg-white border border-slate-200 p-0.5 text-xs">
                  <button type="button" id="to-mode-upload-btn" class="px-3 py-1 rounded-md font-semibold ${photoMode === 'upload' ? 'bg-slate-900 text-white' : 'text-slate-600'}">Upload Auto-WebP</button>
                  <button type="button" id="to-mode-url-btn" class="px-3 py-1 rounded-md font-semibold ${photoMode === 'url' ? 'bg-slate-900 text-white' : 'text-slate-600'}">Link CDN / R2 (0 KB)</button>
                </div>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                <div class="sm:col-span-4">
                  <div id="to-photo-preview-box" class="aspect-[4/3] rounded-xl bg-white border border-slate-200 overflow-hidden flex items-center justify-center">
                    ${
                      currentImage
                        ? `<img src="${escapeHtml(currentImage)}" alt="Preview" referrerpolicy="no-referrer" class="w-full h-full object-cover" />`
                        : `<div class="text-center text-slate-400 p-3"><i data-lucide="image-plus" class="w-6 h-6 mx-auto"></i><div class="text-[11px] mt-1">Belum ada foto</div></div>`
                    }
                  </div>
                </div>
                <div class="sm:col-span-8 space-y-2.5">
                  <div id="to-upload-panel" class="${photoMode === 'upload' ? '' : 'hidden'} space-y-2">
                    <label class="flex flex-col items-center justify-center px-4 py-4 rounded-xl border-2 border-dashed border-slate-300 bg-white hover:border-emerald-500 cursor-pointer transition-colors text-center">
                      <i data-lucide="upload-cloud" class="w-5 h-5 text-emerald-600 mb-1"></i>
                      <span class="text-xs font-bold text-slate-800">Pilih Foto Produk dari HP / Laptop</span>
                      <span class="text-[11px] text-slate-500 mt-0.5">Otomatis resize maks ${Number(mediaCfg.max_width || 800)}px &amp; konversi WebP di browser</span>
                      <input type="file" id="to-webp-file-input" accept="image/*" class="hidden" />
                    </label>
                    <div id="to-webp-stats" class="text-[11px] font-medium text-emerald-700"></div>
                  </div>

                  <div id="to-url-panel" class="${photoMode === 'url' ? '' : 'hidden'} space-y-2">
                    <label class="block text-xs font-semibold text-slate-700">URL Gambar HTTPS (Cloudflare R2 / ImageKit / Cloudinary)</label>
                    <input type="url" id="to-image-url-input" value="${/^https:\/\//i.test(currentImage) ? escapeHtml(currentImage) : ''}" placeholder="https://media.tokoanda.com/produk-1.webp" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                    <div class="text-[11px] text-emerald-700 font-medium">Memakai 0 KB storage hosting &amp; 0 Entry Process saat dibuka pembeli!</div>
                  </div>
                </div>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div class="sm:col-span-2">
                <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Produk *</label>
                <input type="text" name="name" required value="${escapeHtml(p.name)}" placeholder="Contoh: Kopi Arabika Aceh Gayo 250g" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Kode SKU</label>
                <input type="text" name="sku" value="${escapeHtml(p.sku || '')}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Kategori</label>
                <select name="category" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
                  ${DEFAULT_CATEGORIES.map((c) => `<option value="${escapeHtml(c)}" ${(p.category || '') === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Harga Modal / HPP (Rp)</label>
                <input type="number" name="cost" min="0" value="${Number(p.cost || 0)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Harga Jual (Rp) *</label>
                <input type="number" name="price" min="100" required value="${Number(p.price || 0)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Harga Coret / Diskon (Opsional)</label>
                <input type="number" name="compare_price" min="0" value="${Number(p.compare_price || 0)}" placeholder="0 jika tidak diskon" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Stok *</label>
                  <input type="number" name="stock" min="0" required value="${Number(p.stock || 0)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Berat (gram)</label>
                  <input type="number" name="weight_gram" min="10" value="${Number(p.weight_gram || 250)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
              </div>
              <div class="sm:col-span-2">
                <label class="block text-xs font-semibold text-slate-700 mb-1">Varian Produk (Pisahkan dengan koma, opsional)</label>
                <input type="text" name="variants" value="${escapeHtml(Array.isArray(p.variants) ? p.variants.join(', ') : '')}" placeholder="Contoh: Biji Utuh, Giling Halus, Giling Sedang" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
              </div>
              <div class="sm:col-span-2">
                <label class="block text-xs font-semibold text-slate-700 mb-1">Deskripsi Singkat Produk</label>
                <textarea name="description" rows="2" placeholder="Jelaskan keunggulan rasa, komposisi, atau masa simpan produk..." class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500">${escapeHtml(p.description || '')}</textarea>
              </div>
            </div>

            <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button type="button" onclick="UI.closeModal()" class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600">Batal</button>
              <button type="submit" class="px-5 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700">${isEdit ? 'Simpan Perubahan' : 'Simpan ke Etalase'}</button>
            </div>
          </form>
        </div>
      `);

      const previewBox = document.getElementById('to-photo-preview-box');
      const uploadPanel = document.getElementById('to-upload-panel');
      const urlPanel = document.getElementById('to-url-panel');
      const btnUp = document.getElementById('to-mode-upload-btn');
      const btnUrl = document.getElementById('to-mode-url-btn');
      const statsEl = document.getElementById('to-webp-stats');
      const urlInput = document.getElementById('to-image-url-input');
      const fileInput = document.getElementById('to-webp-file-input');

      const updatePreview = (src) => {
        if (!previewBox) return;
        const safe = sanitizeProductImageUrl(src);
        if (safe) {
          previewBox.innerHTML = `<img src="${escapeHtml(safe)}" alt="Preview" referrerpolicy="no-referrer" class="w-full h-full object-cover" />`;
        } else {
          previewBox.innerHTML = `<div class="text-center text-slate-400 p-3"><i data-lucide="image-plus" class="w-6 h-6 mx-auto"></i><div class="text-[11px] mt-1">Belum ada foto</div></div>`;
          refreshIcons();
        }
      };

      const setMode = (mode) => {
        photoMode = mode;
        if (uploadPanel) uploadPanel.classList.toggle('hidden', mode !== 'upload');
        if (urlPanel) urlPanel.classList.toggle('hidden', mode !== 'url');
        if (btnUp) btnUp.className = `px-3 py-1 rounded-md font-semibold ${mode === 'upload' ? 'bg-slate-900 text-white' : 'text-slate-600'}`;
        if (btnUrl) btnUrl.className = `px-3 py-1 rounded-md font-semibold ${mode === 'url' ? 'bg-slate-900 text-white' : 'text-slate-600'}`;
      };

      if (btnUp) btnUp.addEventListener('click', () => setMode('upload'));
      if (btnUrl) btnUrl.addEventListener('click', () => setMode('url'));

      if (fileInput) {
        fileInput.addEventListener('change', (e) => {
          const file = e.target.files && e.target.files[0];
          if (!file) return;
          if (statsEl) statsEl.textContent = 'Mengompres foto ke WebP di browser...';
          this.compressImageToWebP(file, {
            maxDim: Number(mediaCfg.max_width) || 800,
            quality: Number(mediaCfg.webp_quality) || 0.75,
            targetMaxKb: Number(mediaCfg.target_max_kb) || 60,
          })
            .then((res) => {
              currentImage = res.dataUrl;
              updatePreview(currentImage);
              if (statsEl) {
                statsEl.textContent = `Asli ${formatSizeKB(res.originalBytes)} → ${res.format} ${formatSizeKB(res.compressedBytes)} (${res.width}×${res.height}px) · Hemat ${res.savedPct}% storage!`;
              }
              UI.toast(`Foto berhasil dikompres menjadi ${res.format} ${formatSizeKB(res.compressedBytes)}!`, 'success');
            })
            .catch((err) => {
              if (statsEl) statsEl.textContent = err.message || 'Gagal mengompres gambar.';
              UI.toast(err.message || 'Gagal memproses gambar.', 'error');
            });
        });
      }

      if (urlInput) {
        urlInput.addEventListener('input', () => {
          const val = urlInput.value.trim();
          currentImage = sanitizeProductImageUrl(val);
          updatePreview(currentImage);
        });
      }

      const form = document.getElementById('to-product-form');
      if (form) {
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const fd = new FormData(form);
          const name = String(fd.get('name') || '').trim();
          if (!name) return;
          if (photoMode === 'url' && urlInput) {
            currentImage = sanitizeProductImageUrl(urlInput.value.trim());
          }
          const variants = String(fd.get('variants') || '')
            .split(',')
            .map((v) => v.trim())
            .filter(Boolean);
          const payload = {
            sku: String(fd.get('sku') || '').trim() || 'SKU-' + String(Date.now()).slice(-4),
            name,
            category: String(fd.get('category') || 'Lainnya').trim(),
            cost: Math.max(0, Math.round(Number(fd.get('cost') || 0))),
            price: Math.max(100, Math.round(Number(fd.get('price') || 0))),
            compare_price: Math.max(0, Math.round(Number(fd.get('compare_price') || 0))),
            stock: Math.max(0, Math.round(Number(fd.get('stock') || 0))),
            weight_gram: Math.max(10, Math.round(Number(fd.get('weight_gram') || 250))),
            variants,
            description: String(fd.get('description') || '').trim(),
            image: currentImage,
            active: true,
          };

          API.updateTenant(tenant.id, (t) => {
            this.ensureData(t);
            if (isEdit) {
              const target = t.data.products.find((item) => item.id === existing.id);
              if (target) Object.assign(target, payload);
            } else {
              t.data.products.unshift(Object.assign({ id: 'prd-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5) }, payload));
            }
          });

          UI.closeModal();
          UI.toast(isEdit ? `Produk "${name}" diperbarui.` : `Produk "${name}" ditambahkan ke etalase!`, 'success');
          if (typeof onSaved === 'function') onSaved();
        });
      }
    },

    /* ---------------- 5. STORAGE GUARD, WEBP & CDN 0-EP (ANTI LIMIT EP 20) ---------------- */
    renderMediaView(container, tenant, { readOnly, onMutate }) {
      const draw = () => {
        const freshTenant = API.getTenant(tenant.id) || tenant;
        const data = this.ensureData(freshTenant);
        const media = data.media_config || {};
        const store = data.store_config || {};
        const m = this.computeStorageMetrics(freshTenant);
        const barColor = m.usagePct >= 80 ? 'bg-rose-500' : m.usagePct >= 50 ? 'bg-amber-500' : 'bg-emerald-500';

        container.innerHTML = `
          <div class="space-y-6">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 class="font-display text-xl font-bold text-slate-900">Mode Hemat Hosting cPanel (Storage &amp; 0-EP Guard)</h2>
                <p class="text-sm text-slate-500 mt-0.5">Dirancang khusus agar foto produk tidak memenuhi storage hosting &amp; ribuan pembeli tetap aman di batas Entry Process 20.</p>
              </div>
              <button type="button" id="to-export-static-catalog-btn" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors">
                <i data-lucide="file-json" class="w-4 h-4 text-emerald-400"></i>
                Download catalog-${escapeHtml(freshTenant.subdomain)}.json (0-EP)
              </button>
            </div>

            <!-- Live Storage Meter + 3 Architecture Pillars -->
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div class="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                <div class="flex items-center justify-between gap-2">
                  <div>
                    <h3 class="font-display font-bold text-sm text-slate-900">Meteran Storage Katalog &amp; Foto Produk</h3>
                    <p class="text-xs text-slate-500 mt-0.5">Batas aman lokal: <strong class="font-mono">${formatSizeKB(m.quotaBytes)}</strong> · Gunakan Cloudflare R2 (Gratis 10 GB) untuk katalog ratusan produk.</p>
                  </div>
                  <span class="font-mono text-lg font-extrabold ${m.usagePct >= 80 ? 'text-rose-600' : 'text-emerald-700'} tabular-nums">${m.usagePct}%</span>
                </div>

                <div class="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
                  <div class="h-full ${barColor} rounded-full transition-all" style="width:${Math.max(2, m.usagePct)}%"></div>
                </div>

                <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 text-xs">
                  <div class="rounded-xl bg-slate-50 border border-slate-200 p-3">
                    <div class="text-slate-500">Total Katalog</div>
                    <div class="font-mono font-bold text-slate-900 text-sm mt-0.5">${formatSizeKB(m.totalCatalogBytes)}</div>
                  </div>
                  <div class="rounded-xl bg-slate-50 border border-slate-200 p-3">
                    <div class="text-slate-500">WebP Lokal</div>
                    <div class="font-mono font-bold text-cyan-700 text-sm mt-0.5">${m.localWebpCount} prd (${formatSizeKB(m.embeddedPhotoBytes)})</div>
                  </div>
                  <div class="rounded-xl bg-slate-50 border border-slate-200 p-3">
                    <div class="text-slate-500">CDN / Statis (0 KB)</div>
                    <div class="font-mono font-bold text-emerald-700 text-sm mt-0.5">${m.externalCdnCount + m.assetStaticCount} produk</div>
                  </div>
                  <div class="rounded-xl bg-slate-50 border border-slate-200 p-3">
                    <div class="text-slate-500">Foto Berat (&gt;80 KB)</div>
                    <div class="font-mono font-bold ${m.heavyProducts.length > 0 ? 'text-rose-600' : 'text-emerald-700'} text-sm mt-0.5">${m.heavyProducts.length} produk</div>
                  </div>
                </div>
              </div>

              <div class="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <h3 class="font-display font-bold text-sm text-slate-900">Arsitektur Anti Limit Entry Process 20</h3>
                <ul class="space-y-2.5 text-xs text-slate-600 leading-relaxed">
                  <li class="flex items-start gap-2">
                    <i data-lucide="check-circle-2" class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"></i>
                    <span><strong>Kompresi di Browser:</strong> Foto HP 4 MB dikecilkan otomatis ke WebP ≤60 KB via Canvas sebelum diupload (0 beban CPU server).</span>
                  </li>
                  <li class="flex items-start gap-2">
                    <i data-lucide="check-circle-2" class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"></i>
                    <span><strong>Static JSON Catalog (0-EP):</strong> Pembeli membaca file statis <code class="font-mono">catalog.json</code> yang di-cache CDN — tanpa memicu proses PHP.</span>
                  </li>
                  <li class="flex items-start gap-2">
                    <i data-lucide="check-circle-2" class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"></i>
                    <span><strong>Cloudflare R2 / CDN:</strong> Arahkan foto produk ke R2 (10 GB gratis, 0 biaya egress) agar disk hosting cPanel tetap nyaris 0 KB.</span>
                  </li>
                </ul>
              </div>
            </div>

            <!-- Configuration Forms -->
            <form id="to-media-config-form" class="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
              <div class="border-b border-slate-100 pb-3">
                <h3 class="font-display font-bold text-base text-slate-900">Pengaturan Auto-WebP, Cloudflare R2 &amp; Ongkir Etalase</h3>
                <p class="text-xs text-slate-500 mt-0.5">Kunci rahasia (Secret Key) R2 jangan pernah ditaruh di browser — cukup masukkan Public Base URL atau Endpoint Presigned Worker Anda.</p>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Resolusi Maksimal Foto (px)</label>
                  <select name="max_width" ${readOnly ? 'disabled' : ''} class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                    ${[600, 800, 1024]
                      .map((v) => `<option value="${v}" ${Number(media.max_width || 800) === v ? 'selected' : ''}>${v} × ${v} px ${v === 800 ? '(Disarankan)' : ''}</option>`)
                      .join('')}
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Kualitas WebP (0.50 – 0.85)</label>
                  <input type="number" name="webp_quality" step="0.05" min="0.45" max="0.9" ${readOnly ? 'disabled' : ''} value="${Number(media.webp_quality || 0.75)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Target Maks. Ukuran Foto (KB)</label>
                  <input type="number" name="target_max_kb" min="25" max="200" ${readOnly ? 'disabled' : ''} value="${Number(media.target_max_kb || 60)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>

                <div class="sm:col-span-2">
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Cloudflare R2 / CDN Public Base URL (Opsional)</label>
                  <input type="url" name="r2_public_base_url" ${readOnly ? 'disabled' : ''} value="${escapeHtml(media.r2_public_base_url || '')}" placeholder="https://media.tokoanda.com" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Kuota Storage Lokal (KB)</label>
                  <input type="number" name="quota_kb" min="512" max="10240" ${readOnly ? 'disabled' : ''} value="${Number(media.quota_kb || 2048)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                </div>

                <div class="sm:col-span-3 pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Min. Belanja Gratis Ongkir (Rp)</label>
                    <input type="number" name="free_shipping_min" min="0" step="5000" ${readOnly ? 'disabled' : ''} value="${Number(store.free_shipping_min || 150000)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Tarif Kurir Lokal (Rp)</label>
                    <input type="number" name="local_courier_fee" min="0" step="1000" ${readOnly ? 'disabled' : ''} value="${Number(store.local_courier_fee || 10000)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Tarif Ekspedisi Reguler (Rp)</label>
                    <input type="number" name="expedition_fee" min="0" step="1000" ${readOnly ? 'disabled' : ''} value="${Number(store.expedition_fee || 18000)}" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                  </div>
                </div>
              </div>

              ${
                !readOnly
                  ? `<div class="flex justify-end pt-2 border-t border-slate-100">
                      <button type="submit" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700">
                        <i data-lucide="save" class="w-4 h-4"></i>
                        Simpan Pengaturan Media &amp; Ongkir
                      </button>
                    </div>`
                  : ''
              }
            </form>
          </div>
        `;

        refreshIcons();

        const exportBtn = document.getElementById('to-export-static-catalog-btn');
        if (exportBtn) {
          exportBtn.addEventListener('click', () => {
            const jsonText = this.buildStaticCatalogJson(freshTenant);
            const fname = `catalog-${freshTenant.subdomain || 'toko'}.json`;
            const ok = downloadFile(fname, jsonText, 'application/json;charset=utf-8');
            UI.toast(
              ok
                ? `Berhasil mengunduh ${fname} (${formatSizeKB(jsonText.length)}) — siap upload ke CDN/R2 untuk mode 0 Entry Process!`
                : 'Gagal mengunduh file katalog JSON.',
              ok ? 'success' : 'error'
            );
          });
        }

        const form = document.getElementById('to-media-config-form');
        if (form && !readOnly) {
          form.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(form);
            const r2Url = String(fd.get('r2_public_base_url') || '').trim();
            if (r2Url && !/^https:\/\//i.test(r2Url)) {
              UI.toast('Public Base URL R2/CDN harus menggunakan HTTPS.', 'error');
              return;
            }
            API.updateTenant(freshTenant.id, (t) => {
              this.ensureData(t);
              t.data.media_config.max_width = Math.max(400, Math.min(1200, Number(fd.get('max_width')) || 800));
              t.data.media_config.webp_quality = Math.max(0.45, Math.min(0.9, Number(fd.get('webp_quality')) || 0.75));
              t.data.media_config.target_max_kb = Math.max(25, Math.min(200, Number(fd.get('target_max_kb')) || 60));
              t.data.media_config.quota_kb = Math.max(512, Math.min(10240, Number(fd.get('quota_kb')) || 2048));
              t.data.media_config.r2_public_base_url = r2Url;
              t.data.store_config.free_shipping_min = Math.max(0, Math.round(Number(fd.get('free_shipping_min')) || 0));
              t.data.store_config.local_courier_fee = Math.max(0, Math.round(Number(fd.get('local_courier_fee')) || 0));
              t.data.store_config.expedition_fee = Math.max(0, Math.round(Number(fd.get('expedition_fee')) || 0));
            });
            UI.toast('Pengaturan optimasi WebP, R2/CDN & ongkir tersimpan!', 'success');
            if (typeof onMutate === 'function') onMutate();
            draw();
          });
        }
      };

      draw();
    },
  };

  global.AppTokoOnline = AppTokoOnline;
})(window);
