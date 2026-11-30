import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'sw-push-handler.js',
        ],
        manifest: {
          id: '/',
          name: 'mdigi.my.id — Aplikasi Kasir & Pembukuan UMKM',
          short_name: 'mdigi.my.id',
          description:
            '18 aplikasi E-Office Persuratan & Arsip, HRIS Payroll, kasir POS, toko online, undangan digital & pembukuan online UMKM dengan akses laporan keuangan offline dan QRIS Dinamis 0% potongan.',
          theme_color: '#059669',
          background_color: '#f8fafc',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          lang: 'id',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          importScripts: ['/sw-push-handler.js'],
          globPatterns: ['**/*.{js,css,html,ico,png,svg,jpg,woff,woff2}'],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [
            // 1. Data Laporan Keuangan (GET): NetworkFirst agar selalu segar saat online,
            //    otomatis fallback ke cache lokal saat offline + broadcast update ke tab aktif.
            {
              urlPattern:
                /\/(?:api\/)?(?:reports?|laporan|keuangan|cashflow|aruskas|bku|laba-rugi|neraca|analytics|finance)(?:\/.*)?(?:\?.*)?$/i,
              method: 'GET',
              handler: 'NetworkFirst',
              options: {
                cacheName: 'mdigi-financial-reports-cache',
                networkTimeoutSeconds: 5,
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 60 * 60 * 24 * 30, // 30 hari
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
                broadcastUpdate: {
                  channelName: 'mdigi-financial-reports-updates',
                  options: {
                    headersToCheck: ['content-length', 'etag', 'last-modified', 'x-mdigi-cached-at'],
                  },
                },
              },
            },
            // 2. Sinkronisasi Otomatis Laporan Keuangan (POST/PUT/PATCH):
            //    Antre otomatis di IndexedDB saat offline dan kirim ulang saat koneksi pulih.
            {
              urlPattern:
                /\/(?:api\/)?(?:reports?|laporan|keuangan|cashflow|aruskas|bku|laba-rugi|neraca|analytics|finance)(?:\/.*)?(?:\?.*)?$/i,
              method: 'POST',
              handler: 'NetworkOnly',
              options: {
                backgroundSync: {
                  name: 'mdigi-financial-reports-sync-queue',
                  options: {
                    maxRetentionTime: 24 * 60, // Simpan antrean hingga 24 jam
                  },
                },
              },
            },
            {
              urlPattern:
                /\/(?:api\/)?(?:reports?|laporan|keuangan|cashflow|aruskas|bku|laba-rugi|neraca|analytics|finance)(?:\/.*)?(?:\?.*)?$/i,
              method: 'PUT',
              handler: 'NetworkOnly',
              options: {
                backgroundSync: {
                  name: 'mdigi-financial-reports-sync-queue',
                  options: {
                    maxRetentionTime: 24 * 60,
                  },
                },
              },
            },
            {
              urlPattern:
                /\/(?:api\/)?(?:reports?|laporan|keuangan|cashflow|aruskas|bku|laba-rugi|neraca|analytics|finance)(?:\/.*)?(?:\?.*)?$/i,
              method: 'PATCH',
              handler: 'NetworkOnly',
              options: {
                backgroundSync: {
                  name: 'mdigi-financial-reports-sync-queue',
                  options: {
                    maxRetentionTime: 24 * 60,
                  },
                },
              },
            },
            // 3. Snapshot JSON Laporan Keuangan & App Bundle (StaleWhileRevalidate):
            //    Akses instan dari cache saat offline sambil memperbarui diam-diam saat online.
            {
              urlPattern:
                /\/(?:mdigi-bundle\.js|data\/.*(?:laporan|report|keuangan|bku|cashflow).*\.json)$/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'mdigi-financial-exports-cache',
                expiration: {
                  maxEntries: 40,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/cdn\.(tailwindcss\.com|jsdelivr\.net)\/.*/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'mdigi-cdn-assets',
                expiration: {
                  maxEntries: 30,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      // Serves & builds an atomic mdigi-bundle.js (all 9 scripts combined in order)
      // so neither dev preview nor cPanel hosting ever fails halfway through a 9-file waterfall.
      {
        name: 'mdigi-single-bundle',
        configureServer(server) {
          const publicDir = path.resolve(__dirname, 'public');
          const scriptOrder = [
            'config.js',
            'app-enterprise.js',
            'app-notifications.js',
            'app-sekolah.js',
            'app-percetakan.js',
            'app-toko.js',
            'app-laundry.js',
            'app-apotek.js',
            'app-klinik.js',
            'app-bengkel.js',
            'app-bimbel.js',
            'app-pesantren.js',
            'app-paud.js',
            'app-cucimobil.js',
            'app-barbershop.js',
            'app-servishp.js',
            'app-rental.js',
            'app-tokoonline.js',
            'app-undangan.js',
            'app-hris.js',
            'app-eoffice.js',
            'app-whitelabel.js',
            'main.js',
          ];
          server.middlewares.use((req, res, next) => {
            const rawUrl = (req.url || '').split('?')[0];
            if (rawUrl === '/mdigi-bundle.js' || rawUrl === '/public/mdigi-bundle.js') {
              try {
                const combined = scriptOrder
                  .map((file) => {
                    const fp = path.join(publicDir, file);
                    return fs.existsSync(fp) ? fs.readFileSync(fp, 'utf8') : '';
                  })
                  .filter(Boolean)
                  .join('\n;\n');
                res.statusCode = 200;
                res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
                res.setHeader('Cache-Control', 'no-store');
                res.end(combined);
                return;
              } catch (e) {
                next(e);
                return;
              }
            }
            // Also serve any public/*.js directly from disk in case watch:null missed newly added files
            const cleanName = rawUrl.replace(/^\/(?:public\/)?/, '');
            if (scriptOrder.includes(cleanName)) {
              const fp = path.resolve(publicDir, cleanName);
              if (fp.startsWith(publicDir + path.sep) && fs.existsSync(fp)) {
                res.statusCode = 200;
                res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
                res.setHeader('Cache-Control', 'no-store');
                res.end(fs.readFileSync(fp, 'utf8'));
                return;
              }
            }
            next();
          });
        },
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const publicDir = path.resolve(__dirname, 'public');
          const distDir = path.resolve(__dirname, 'dist');
          const scriptOrder = [
            'config.js',
            'app-enterprise.js',
            'app-notifications.js',
            'app-sekolah.js',
            'app-percetakan.js',
            'app-toko.js',
            'app-laundry.js',
            'app-apotek.js',
            'app-klinik.js',
            'app-bengkel.js',
            'app-bimbel.js',
            'app-pesantren.js',
            'app-paud.js',
            'app-cucimobil.js',
            'app-barbershop.js',
            'app-servishp.js',
            'app-rental.js',
            'app-tokoonline.js',
            'app-undangan.js',
            'app-hris.js',
            'app-eoffice.js',
            'app-whitelabel.js',
            'main.js',
          ];
          if (fs.existsSync(distDir)) {
            const combined = scriptOrder
              .map((file) => {
                const fp = path.join(publicDir, file);
                return fs.existsSync(fp) ? fs.readFileSync(fp, 'utf8') : '';
              })
              .filter(Boolean)
              .join('\n;\n');
            fs.writeFileSync(path.join(distDir, 'mdigi-bundle.js'), combined, 'utf8');
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
