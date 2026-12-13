import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {transformSync} from 'esbuild';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const CORE_SCRIPT_ORDER = ['config.js', 'cloud-sync.js', 'app-notifications.js', 'app-powertools.js', 'main.js'];
const FULL_SCRIPT_ORDER = [
  'config.js',
  'cloud-sync.js',
  'app-enterprise.js',
  'app-notifications.js',
  'app-powertools.js',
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
  'app-caferesto.js',
  'app-kost.js',
  'app-rtrwnet.js',
  'app-olahraga.js',
  'app-koperasi.js',
  'app-gym.js',
  'app-warga.js',
  'app-petshop.js',
  'app-umroh.js',
  'app-gereja.js',
  'app-ziswaf.js',
  'app-pamsimas.js',
  'app-brilink.js',
  'app-banksampah.js',
  'app-catering.js',
  'app-kontraktor.js',
  'app-galongas.js',
  'app-whitelabel.js',
  'main.js',
];

function minifyJsSafe(code: string, sourcefile: string): string {
  try {
    return transformSync(code, {
      loader: 'js',
      minify: true,
      target: 'es2020',
      sourcefile,
    }).code;
  } catch {
    return code;
  }
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Serves & builds minified mdigi-core.js (fast landing & shell boot),
      // minified mdigi-bundle.js (full fallback), and minified individual app-*.js modules.
      // Placed before VitePWA so dist/mdigi-core.js is written in writeBundle before SW precaching.
      {
        name: 'mdigi-single-bundle',
        configureServer(server) {
          const publicDir = path.resolve(__dirname, 'public');
          const cache = new Map<string, {sig: string; code: string}>();

          const readMinifiedFile = (file: string): string => {
            const fp = path.join(publicDir, file);
            if (!fs.existsSync(fp)) return '';
            const stat = fs.statSync(fp);
            const sig = `${stat.mtimeMs}:${stat.size}`;
            const hit = cache.get(file);
            if (hit && hit.sig === sig) return hit.code;
            const raw = fs.readFileSync(fp, 'utf8');
            const min = minifyJsSafe(raw, file);
            cache.set(file, {sig, code: min});
            return min;
          };

          const buildMinifiedBundle = (key: string, files: string[]): string => {
            const sigParts: string[] = [];
            for (const f of files) {
              const fp = path.join(publicDir, f);
              if (fs.existsSync(fp)) {
                const st = fs.statSync(fp);
                sigParts.push(`${f}:${st.mtimeMs}:${st.size}`);
              }
            }
            const sig = sigParts.join('|');
            const hit = cache.get(key);
            if (hit && hit.sig === sig) return hit.code;
            const combined = files
              .map((f) => readMinifiedFile(f))
              .filter(Boolean)
              .join('\n;\n');
            cache.set(key, {sig, code: combined});
            return combined;
          };

          server.middlewares.use((req, res, next) => {
            const rawUrl = (req.url || '').split('?')[0];
            if (rawUrl === '/mdigi-core.js' || rawUrl === '/public/mdigi-core.js') {
              try {
                const code = buildMinifiedBundle('__core__', CORE_SCRIPT_ORDER);
                res.statusCode = 200;
                res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
                res.setHeader('Cache-Control', 'no-cache');
                res.end(code);
                return;
              } catch (e) {
                next(e);
                return;
              }
            }
            if (rawUrl === '/mdigi-bundle.js' || rawUrl === '/public/mdigi-bundle.js') {
              try {
                const code = buildMinifiedBundle('__bundle__', FULL_SCRIPT_ORDER);
                res.statusCode = 200;
                res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
                res.setHeader('Cache-Control', 'no-cache');
                res.end(code);
                return;
              } catch (e) {
                next(e);
                return;
              }
            }
            // Serve minified individual public/*.js modules for fast on-demand loading
            const cleanName = rawUrl.replace(/^\/(?:public\/)?/, '');
            if (FULL_SCRIPT_ORDER.includes(cleanName)) {
              const fp = path.resolve(publicDir, cleanName);
              if (fp.startsWith(publicDir + path.sep) && fs.existsSync(fp)) {
                try {
                  const code = readMinifiedFile(cleanName);
                  res.statusCode = 200;
                  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
                  res.setHeader('Cache-Control', 'no-cache');
                  res.end(code);
                  return;
                } catch (e) {
                  next(e);
                  return;
                }
              }
            }
            // Prevent Vite SPA HTML fallback from returning 200 text/html for missing .js/.mjs files
            if (
              /\.(?:js|mjs)$/i.test(rawUrl) &&
              !rawUrl.startsWith('/@') &&
              !rawUrl.startsWith('/src/') &&
              !rawUrl.startsWith('/node_modules/') &&
              rawUrl !== '/dev-sw.js' &&
              !rawUrl.startsWith('/workbox-')
            ) {
              const rel = rawUrl.replace(/^\/+/, '');
              const inPublic = path.resolve(publicDir, rel);
              const inRoot = path.resolve(__dirname, rel);
              const existsInPublic = inPublic.startsWith(publicDir + path.sep) && fs.existsSync(inPublic);
              const existsInRoot = inRoot.startsWith(__dirname + path.sep) && fs.existsSync(inRoot);
              if (!existsInPublic && !existsInRoot) {
                res.statusCode = 404;
                res.setHeader('Content-Type', 'text/plain; charset=utf-8');
                res.setHeader('Cache-Control', 'no-store');
                res.end('Not found');
                return;
              }
            }
            next();
          });
        },
        writeBundle(): void {
          const publicDir = path.resolve(__dirname, 'public');
          const distDir = path.resolve(__dirname, 'dist');
          if (!fs.existsSync(distDir)) return;

          const minifiedMap = new Map<string, string>();
          for (const file of FULL_SCRIPT_ORDER) {
            const fp = path.join(publicDir, file);
            if (!fs.existsSync(fp)) continue;
            const raw = fs.readFileSync(fp, 'utf8');
            const min = minifyJsSafe(raw, file);
            minifiedMap.set(file, min);
            // Overwrite individual dist/*.js with minified version for fast lazy loading & smaller cPanel uploads
            fs.writeFileSync(path.join(distDir, file), min, 'utf8');
          }

          const coreCombined = CORE_SCRIPT_ORDER.map((f) => minifiedMap.get(f) || '')
            .filter(Boolean)
            .join('\n;\n');
          fs.writeFileSync(path.join(distDir, 'mdigi-core.js'), coreCombined, 'utf8');

          const fullCombined = FULL_SCRIPT_ORDER.map((f) => minifiedMap.get(f) || '')
            .filter(Boolean)
            .join('\n;\n');
          fs.writeFileSync(path.join(distDir, 'mdigi-bundle.js'), fullCombined, 'utf8');
        },
      },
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
          name: 'mdigi.my.id — Aplikasi Kasir POS Gratis Coba & Pembukuan UMKM',
          short_name: 'mdigi.my.id',
          description:
            'Coba GRATIS 35 aplikasi kasir POS Android, PAMSIMAS/HIPPAM Air Desa, Agen BRILink & PPOB, Bank Sampah Digital, Catering Nasi Box PO, Kontraktor RAB, Depot Galon & Gas LPG, ZISWAF & LAZ (PSAK 109), Gereja, Travel Umroh, Pet Shop, Kas RT/RW & DKM Masjid, Gym, Koperasi KSP, Billing WiFi RT-RW Net, Kost, Cafe & Resto, Sekolah, Pesantren, Apotek, Klinik & UMKM dengan akses offline dan gratis potongan QRIS 0%.',
          theme_color: '#ea580c',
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
          // Only precache lightweight core shell on first visit (avoid bandwidth storm of 30 images & 20 app modules)
          globPatterns: ['index.html', 'mdigi-core.js', 'icon.svg', 'pwa-*.png', 'apple-touch-icon.png', 'sw-push-handler.js', 'assets/*.{js,css}'],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          navigateFallback: '/index.html',
          // Never serve index.html for API calls or requests targeting static files with extensions (.js, .css, .json, etc.)
          navigateFallbackDenylist: [/^\/api\//, /^\/api\.php/i, /\/[^/?]+\.[^/?]+$/],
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
            // 3. Snapshot JSON Laporan Keuangan & Core/Bundle Scripts (NetworkFirst + bumped cache name)
            {
              urlPattern:
                /\/(?:mdigi-(?:core|bundle)\.js|data\/.*(?:laporan|report|keuangan|bku|cashflow).*\.json)$/i,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'mdigi-scripts-v2-cache',
                networkTimeoutSeconds: 3,
                expiration: {
                  maxEntries: 40,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            // 4. Lazy-loaded vertical app modules (NetworkFirst + bumped cache name)
            {
              urlPattern: /\/app-[a-z0-9-]+\.js$/i,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'mdigi-modules-v2-cache',
                networkTimeoutSeconds: 3,
                expiration: {
                  maxEntries: 40,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            // 5. Catalog & hero images (CacheFirst on demand)
            {
              urlPattern: /\/src\/assets\/images\/.*\.(?:jpg|jpeg|png|webp|svg)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'mdigi-images-cache',
                expiration: {
                  maxEntries: 60,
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
          type: 'classic',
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
