import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {transformSync} from 'esbuild';
import fs from 'fs';
import path from 'path';
import vm from 'vm';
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
  'app-companyprofile.js',
  'app-whitelabel.js',
  'main.js',
];

interface OgAppMeta {
  key: string;
  label: string;
  short: string;
  title: string;
  demoTitle: string;
  description: string;
  demoDescription: string;
  image: string;
  imageWidth: number;
  imageHeight: number;
  imageAlt: string;
}

interface OgArticleMeta {
  slug: string;
  title: string;
  description: string;
  related_app: string;
  image: string;
  imageWidth: number;
  imageHeight: number;
  imageAlt: string;
}

interface OgSubdomainMeta {
  subdomain: string;
  name: string;
  app_type: string;
  bio: string;
}

interface OgCatalog {
  siteName: string;
  rootDomain: string;
  apps: Record<string, OgAppMeta>;
  articles: Record<string, OgArticleMeta>;
  subdomains: Record<string, OgSubdomainMeta>;
}

function readImageDimensions(absPath: string): {width: number; height: number} {
  try {
    if (!fs.existsSync(absPath)) return {width: 1376, height: 768};
    const buf = fs.readFileSync(absPath);
    if (buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      return {width: buf.readUInt32BE(16), height: buf.readUInt32BE(20)};
    }
    if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) {
          i += 1;
          continue;
        }
        const marker = buf.readUInt16BE(i);
        i += 2;
        if (marker === 0xffc0 || marker === 0xffc1 || marker === 0xffc2) {
          return {height: buf.readUInt16BE(i + 3), width: buf.readUInt16BE(i + 5)};
        }
        if (i + 2 > buf.length) break;
        const len = buf.readUInt16BE(i);
        if (len < 2) break;
        i += len;
      }
    }
  } catch {
    // Fallback to standard 16:9 catalog dimensions
  }
  return {width: 1376, height: 768};
}

function trimOgText(input: string, maxLen = 160): string {
  const clean = String(input || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return clean.slice(0, maxLen - 1).replace(/[\s,.;:-]+$/, '') + '…';
}

function escapeOgAttr(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildOgMetaCatalog(publicDir: string, rootDir: string): OgCatalog {
  const configPath = path.join(publicDir, 'config.js');
  const empty: OgCatalog = {
    siteName: 'mdigi.my.id',
    rootDomain: 'mdigi.my.id',
    apps: {},
    articles: {},
    subdomains: {},
  };
  if (!fs.existsSync(configPath)) return empty;

  try {
    const code = fs.readFileSync(configPath, 'utf8');
    const noop = () => {};
    const store = new Map<string, string>();
    const sandbox: Record<string, unknown> = {
      window: {
        addEventListener: noop,
        matchMedia: () => ({matches: false, addEventListener: noop}),
      },
      localStorage: {
        getItem: (k: string) => (store.has(k) ? store.get(k) : null),
        setItem: (k: string, v: string) => store.set(k, String(v)),
        removeItem: (k: string) => store.delete(k),
      },
      document: {
        documentElement: {
          classList: {toggle: noop, add: noop, remove: noop, contains: () => false},
          style: {},
        },
        createElement: () => ({style: {}}),
        querySelector: () => null,
        querySelectorAll: () => [],
        addEventListener: noop,
      },
      navigator: {userAgent: ''},
      location: {
        hostname: 'mdigi.my.id',
        origin: 'https://mdigi.my.id',
        pathname: '/',
        search: '',
        href: 'https://mdigi.my.id/',
      },
      console,
      URL,
      Date,
      Math,
      JSON,
      Object,
      Array,
      String,
      Number,
      Boolean,
      RegExp,
      parseInt,
      parseFloat,
      isNaN,
      isFinite,
      encodeURIComponent,
      decodeURIComponent,
      setTimeout,
      clearTimeout,
    };
    sandbox.global = sandbox;
    sandbox.self = sandbox;
    vm.runInNewContext(code, sandbox);

    const win = sandbox.window as Record<string, any>;
    const cfg = win.BUKAS_CONFIG || {};
    const seo = win.SEO_CONFIG || cfg.seo || {};
    const api = win.API || {};
    const siteName = String(seo.siteName || 'mdigi.my.id');
    const rootDomain = String(seo.rootDomain || 'mdigi.my.id').toLowerCase();
    const images: Record<string, string> = cfg.images || {};
    const appMetaMap: Record<string, any> = cfg.appMeta || {};
    const seoApps: Record<string, any> = seo.apps || {};

    const dimCache = new Map<string, {width: number; height: number}>();
    const resolveImageInfo = (imgPath: string) => {
      const clean = String(imgPath || '').trim() || '/src/assets/images/hero_mdigi_showcase_1796887418688.jpg';
      if (/^https?:\/\//i.test(clean)) {
        return {image: clean, width: 1376, height: 768};
      }
      const normalized = clean.startsWith('/') ? clean : '/' + clean;
      let dims = dimCache.get(normalized);
      if (!dims) {
        const abs = path.join(rootDir, normalized.replace(/^\/+/, ''));
        dims = readImageDimensions(abs);
        dimCache.set(normalized, dims);
      }
      return {image: normalized, width: dims.width, height: dims.height};
    };

    const apps: Record<string, OgAppMeta> = {};
    for (const [key, meta] of Object.entries(appMetaMap)) {
      if (!meta || typeof meta !== 'object') continue;
      const appSeo = seoApps[key] || {};
      const label = String(meta.label || key);
      const short = String(meta.short || label);
      const tagline = String(meta.tagline || '');
      const imgKey = String(appSeo.imageKey || key);
      const imgPath = images[imgKey] || images[key] || images.hero || '/src/assets/images/hero_mdigi_showcase_1796887418688.jpg';
      const imgInfo = resolveImageInfo(imgPath);
      const defaultTitle = String(appSeo.defaultTitle || `${label} Gratis Coba — ${siteName}`);
      const demoTitle = defaultTitle;
      const demoDescription = trimOgText(
        `Coba GRATIS tanpa login ${label}. ${tagline || 'Aplikasi kasir & operasional UMKM lengkap dengan QRIS 0% dan cetak struk 58mm.'}`,
        160
      );
      const description = trimOgText(
        `Demo GRATIS & fitur lengkap ${label}. ${tagline || 'Gratis potongan QRIS 0%, laporan keuangan otomatis & siap pakai di HP/laptop.'}`,
        160
      );
      apps[key] = {
        key,
        label,
        short,
        title: defaultTitle,
        demoTitle,
        description,
        demoDescription,
        image: imgInfo.image,
        imageWidth: imgInfo.width,
        imageHeight: imgInfo.height,
        imageAlt: `${label} — Demo Gratis di ${siteName}`,
      };
    }

    const articles: Record<string, OgArticleMeta> = {};
    const defaultArticles: any[] = Array.isArray(cfg.defaultArticles) ? cfg.defaultArticles : [];
    for (const art of defaultArticles) {
      if (!art || typeof art !== 'object' || !art.slug || !art.title) continue;
      const slug = String(art.slug).trim().toLowerCase();
      const relApp = String(art.related_app || '').trim().toLowerCase();
      const rawImg =
        art.cover_image && /^https?:\/\//i.test(String(art.cover_image))
          ? String(art.cover_image)
          : images[relApp] || images.hero || '/src/assets/images/hero_mdigi_showcase_1796887418688.jpg';
      const imgInfo = resolveImageInfo(rawImg);
      articles[slug] = {
        slug,
        title: String(art.title),
        description: trimOgText(String(art.excerpt || art.title), 160),
        related_app: relApp,
        image: imgInfo.image,
        imageWidth: imgInfo.width,
        imageHeight: imgInfo.height,
        imageAlt: String(art.title),
      };
    }

    const subdomains: Record<string, OgSubdomainMeta> = {};
    const addSubdomainEntry = (t: any) => {
      if (!t || !t.subdomain) return;
      const sub = String(t.subdomain).trim().toLowerCase();
      if (!sub || subdomains[sub]) return;
      subdomains[sub] = {
        subdomain: sub,
        name: String(t.name || sub),
        app_type: String(t.app_type || ''),
        bio: String((t.settings && t.settings.public_bio) || ''),
      };
    };
    const seedTenants: any[] = typeof api.getTenants === 'function' ? api.getTenants() : [];
    for (const t of seedTenants) addSubdomainEntry(t);
    if (typeof api.getDemoSandboxTenantByApp === 'function') {
      for (const key of Object.keys(appMetaMap)) {
        addSubdomainEntry(api.getDemoSandboxTenantByApp(key));
      }
    }

    return {siteName, rootDomain, apps, articles, subdomains};
  } catch (err) {
    console.warn('[mdigi-og] Failed to extract OG catalog from config.js:', err);
    return empty;
  }
}

function patchHtmlWithOgMeta(
  html: string,
  reqUrl: string,
  reqHost: string,
  reqProto: string,
  catalog: OgCatalog
): string {
  try {
    const origin = `${reqProto}://${reqHost}`;
    const parsed = new URL(reqUrl, origin);
    const pathname = parsed.pathname || '/';
    const cleanSlug = (v: string | null, max = 120) =>
      String(v || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9\-_]/g, '')
        .slice(0, max);

    let demoKey = cleanSlug(parsed.searchParams.get('demo'), 48);
    const appKey = cleanSlug(parsed.searchParams.get('app'), 48);
    const articleSlug = cleanSlug(parsed.searchParams.get('artikel'), 140);
    let subSlug = cleanSlug(
      parsed.searchParams.get('subdomain') || parsed.searchParams.get('sub') || parsed.searchParams.get('s'),
      64
    );

    let pathMode = '';
    const demoMatch = !demoKey && pathname.match(/^\/demo\/([a-z0-9\-_]+)\/?$/i);
    if (demoMatch) {
      demoKey = cleanSlug(demoMatch[1], 48);
      pathMode = 'demo_path';
    }
    const subMatch = !subSlug && pathname.match(/^\/s\/([a-z0-9\-_]+)(?:\/login)?\/?$/i);
    if (subMatch) {
      subSlug = cleanSlug(subMatch[1], 64);
      pathMode = 'sub_path';
    }

    const toAbsImage = (img: string) =>
      /^https?:\/\//i.test(img) ? img : `${origin}${img.startsWith('/') ? img : '/' + img}`;

    let meta: {
      title: string;
      description: string;
      url: string;
      type: string;
      image: string;
      imageWidth: number;
      imageHeight: number;
      imageAlt: string;
    } | null = null;

    if (demoKey && catalog.apps[demoKey]) {
      const a = catalog.apps[demoKey];
      meta = {
        title: a.demoTitle || a.title,
        description: a.demoDescription || a.description,
        url: pathMode === 'demo_path' ? `${origin}/demo/${encodeURIComponent(demoKey)}` : `${origin}/?demo=${encodeURIComponent(demoKey)}`,
        type: 'website',
        image: toAbsImage(a.image),
        imageWidth: a.imageWidth || 1376,
        imageHeight: a.imageHeight || 768,
        imageAlt: a.imageAlt || a.label,
      };
    } else if (appKey && catalog.apps[appKey]) {
      const a = catalog.apps[appKey];
      meta = {
        title: a.title,
        description: a.description,
        url: `${origin}/?app=${encodeURIComponent(appKey)}`,
        type: 'website',
        image: toAbsImage(a.image),
        imageWidth: a.imageWidth || 1376,
        imageHeight: a.imageHeight || 768,
        imageAlt: a.imageAlt || a.label,
      };
    } else if (articleSlug && catalog.articles[articleSlug]) {
      const art = catalog.articles[articleSlug];
      meta = {
        title: `${art.title} — ${catalog.siteName}`,
        description: art.description,
        url: `${origin}/?artikel=${encodeURIComponent(articleSlug)}`,
        type: 'article',
        image: toAbsImage(art.image),
        imageWidth: art.imageWidth || 1376,
        imageHeight: art.imageHeight || 768,
        imageAlt: art.imageAlt || art.title,
      };
    } else if (subSlug && catalog.subdomains[subSlug]) {
      const t = catalog.subdomains[subSlug];
      const a = catalog.apps[t.app_type];
      const title = a ? `${t.name} — ${a.label}` : `${t.name} — ${catalog.siteName}`;
      meta = {
        title,
        description: t.bio || (a && a.demoDescription) || title,
        url: pathMode === 'sub_path' ? `${origin}/s/${encodeURIComponent(subSlug)}` : `${origin}/?s=${encodeURIComponent(subSlug)}`,
        type: 'website',
        image: toAbsImage((a && a.image) || '/src/assets/images/hero_mdigi_showcase_1796887418688.jpg'),
        imageWidth: (a && a.imageWidth) || 1376,
        imageHeight: (a && a.imageHeight) || 768,
        imageAlt: title,
      };
    }

    if (!meta) return html;

    const safeTitle = escapeOgAttr(meta.title);
    const safeDesc = escapeOgAttr(meta.description);
    const safeUrl = escapeOgAttr(meta.url);
    const safeType = escapeOgAttr(meta.type);
    const safeImg = escapeOgAttr(meta.image);
    const safeImgType = /\.png(?:\?|$)/i.test(meta.image)
      ? 'image/png'
      : /\.webp(?:\?|$)/i.test(meta.image)
      ? 'image/webp'
      : 'image/jpeg';
    const safeW = escapeOgAttr(String(meta.imageWidth));
    const safeH = escapeOgAttr(String(meta.imageHeight));
    const safeAlt = escapeOgAttr(meta.imageAlt);

    const rep = (doc: string, re: RegExp, next: string) => doc.replace(re, () => next);
    let out = html;
    out = rep(out, /<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
    out = rep(out, /<meta\s+name=["']description["'][^>]*>/i, `<meta name="description" content="${safeDesc}" />`);
    out = rep(out, /<link\s+rel=["']canonical["'][^>]*>/i, `<link rel="canonical" href="${safeUrl}" />`);
    out = rep(out, /<link\s+rel=["']alternate["']\s+hreflang=["']id-ID["'][^>]*>/i, `<link rel="alternate" hreflang="id-ID" href="${safeUrl}" />`);
    out = rep(out, /<link\s+rel=["']alternate["']\s+hreflang=["']x-default["'][^>]*>/i, `<link rel="alternate" hreflang="x-default" href="${safeUrl}" />`);
    out = rep(out, /<meta\s+property=["']og:type["'][^>]*>/i, `<meta property="og:type" content="${safeType}" />`);
    out = rep(out, /<meta\s+property=["']og:url["'][^>]*>/i, `<meta property="og:url" content="${safeUrl}" />`);
    out = rep(out, /<meta\s+property=["']og:title["'][^>]*>/i, `<meta property="og:title" content="${safeTitle}" />`);
    out = rep(out, /<meta\s+property=["']og:description["'][^>]*>/i, `<meta property="og:description" content="${safeDesc}" />`);
    out = rep(out, /<meta\s+property=["']og:image["'][^>]*>/i, `<meta property="og:image" content="${safeImg}" />`);
    out = rep(out, /<meta\s+property=["']og:image:secure_url["'][^>]*>/i, `<meta property="og:image:secure_url" content="${safeImg}" />`);
    out = rep(out, /<meta\s+property=["']og:image:type["'][^>]*>/i, `<meta property="og:image:type" content="${safeImgType}" />`);
    out = rep(out, /<meta\s+property=["']og:image:width["'][^>]*>/i, `<meta property="og:image:width" content="${safeW}" />`);
    out = rep(out, /<meta\s+property=["']og:image:height["'][^>]*>/i, `<meta property="og:image:height" content="${safeH}" />`);
    out = rep(out, /<meta\s+property=["']og:image:alt["'][^>]*>/i, `<meta property="og:image:alt" content="${safeAlt}" />`);
    out = rep(out, /<meta\s+name=["']twitter:url["'][^>]*>/i, `<meta name="twitter:url" content="${safeUrl}" />`);
    out = rep(out, /<meta\s+name=["']twitter:title["'][^>]*>/i, `<meta name="twitter:title" content="${safeTitle}" />`);
    out = rep(out, /<meta\s+name=["']twitter:description["'][^>]*>/i, `<meta name="twitter:description" content="${safeDesc}" />`);
    out = rep(out, /<meta\s+name=["']twitter:image["'][^>]*>/i, `<meta name="twitter:image" content="${safeImg}" />`);
    out = rep(out, /<meta\s+name=["']twitter:image:alt["'][^>]*>/i, `<meta name="twitter:image:alt" content="${safeAlt}" />`);
    return out;
  } catch {
    return html;
  }
}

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
      // minified mdigi-bundle.js (full fallback), minified individual app-*.js modules,
      // and per-product/article OpenGraph metadata (dist/og-meta.json + dev HTML injection).
      // Placed before VitePWA so dist/mdigi-core.js is written in writeBundle before SW precaching.
      {
        name: 'mdigi-single-bundle',
        configureServer(server) {
          const publicDir = path.resolve(__dirname, 'public');
          const cache = new Map<string, {sig: string; code: string}>();
          let ogCache: {sig: string; catalog: OgCatalog} | null = null;

          const getOgCatalog = (): OgCatalog => {
            const cfgPath = path.join(publicDir, 'config.js');
            const st = fs.existsSync(cfgPath) ? fs.statSync(cfgPath) : null;
            const sig = st ? `${st.mtimeMs}:${st.size}` : 'none';
            if (ogCache && ogCache.sig === sig) return ogCache.catalog;
            const catalog = buildOgMetaCatalog(publicDir, __dirname);
            ogCache = {sig, catalog};
            return catalog;
          };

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

          server.middlewares.use(async (req, res, next) => {
            const fullUrl = req.url || '/';
            const rawUrl = fullUrl.split('?')[0];
            const queryStr = fullUrl.includes('?') ? fullUrl.slice(fullUrl.indexOf('?') + 1) : '';

            // Dynamic per-product / per-article OpenGraph injection in Vite dev server
            if (
              req.method === 'GET' &&
              ((rawUrl === '/' || rawUrl === '/index.html') && /(?:^|&)(?:demo|app|artikel|subdomain|sub|s)=[^&]+/i.test(queryStr) ||
                /^\/(?:demo|s)\/[^/]+(?:\/login)?\/?$/i.test(rawUrl))
            ) {
              try {
                const indexPath = path.resolve(__dirname, 'index.html');
                const rawHtml = fs.readFileSync(indexPath, 'utf8');
                const transformed = await server.transformIndexHtml(fullUrl, rawHtml);
                const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'mdigi.my.id').split(',')[0].trim();
                const protoHeader = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
                const proto = protoHeader === 'https' || protoHeader === 'http' ? protoHeader : host.includes('localhost') || host.startsWith('127.') ? 'http' : 'https';
                const patched = patchHtmlWithOgMeta(transformed, fullUrl, host, proto, getOgCatalog());
                res.statusCode = 200;
                res.setHeader('Content-Type', 'text/html; charset=utf-8');
                res.setHeader('Cache-Control', 'no-cache');
                res.end(patched);
                return;
              } catch (e) {
                next(e);
                return;
              }
            }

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

          // Generate per-product & per-article OpenGraph metadata JSON for public/og-render.php
          const ogCatalog = buildOgMetaCatalog(publicDir, __dirname);
          fs.writeFileSync(path.join(distDir, 'og-meta.json'), JSON.stringify(ogCatalog), 'utf8');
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
            'Coba GRATIS 36 aplikasi kasir POS Android, Web Profil Perusahaan (5 template modern responsive), PAMSIMAS/HIPPAM Air Desa, Agen BRILink & PPOB, Bank Sampah Digital, Catering Nasi Box PO, Kontraktor RAB, Depot Galon & Gas LPG, ZISWAF & LAZ (PSAK 109), Gereja, Travel Umroh, Pet Shop, Kas RT/RW & DKM Masjid, Gym, Koperasi KSP, Billing WiFi RT-RW Net, Kost, Cafe & Resto, Sekolah, Pesantren, Apotek, Klinik & UMKM dengan akses offline dan gratis potongan QRIS 0%.',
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
