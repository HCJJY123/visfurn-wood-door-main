#!/usr/bin/env node
/**
 * Independent Playwright runtime acceptance for VISFURN full-site AI image cleanup (OPS-20261212-001).
 * Serves built dist/ locally on 127.0.0.1, blocks all external requests, and checks PC (1440x900)
 * and Mobile (390x844) across the core sample and changed public HTML:
 *   - HTTP 200 on every page
 *   - 0 failed/404 local subresources (including /_media/v1/ & /assets/)
 *   - 0 broken/undecoded visible <img> elements (complete && naturalWidth > 0)
 *   - 0 uncaught JS pageerrors
 *   - 0 horizontal overflow (scrollWidth <= clientWidth + 2)
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'out');
fs.mkdirSync(OUT, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
};

function startDistServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      const clean = urlPath.replace(/^\/+/, '');
      const candidates = urlPath === '/'
        ? [path.join(DIST, 'index.html')]
        : [path.join(DIST, clean), path.join(DIST, clean, 'index.html'), path.join(DIST, `${clean}.html`)];
      const file = candidates.find((c) => c.startsWith(DIST) && fs.existsSync(c) && fs.statSync(c).isFile());
      if (!file) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      const ext = path.extname(file).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

const ROUTES = [
  { name: 'home', path: '/' },
  { name: 'contact', path: '/contact' },
  { name: 'wpc-category', path: '/products/wpc-doors' },
  { name: 'sku-white-moulded', path: '/products/interior-doors/white-moulded-solid-wood', expectSpecPanel: true },
  { name: 'sku-euro-apt', path: '/products/exterior-doors/modern-european-apartment-door', expectSpecPanel: true },
  { name: 'sku-charcoal', path: '/products/exterior-doors/charcoal-panel-entrance-door', expectSpecPanel: true },
  { name: 'sku-lab', path: '/products/hospital-doors/modern-laboratory-door', expectSpecPanel: true },
  { name: 'sku-steel-real', path: '/products/fire-security-doors/architectural-steel-security-entrance-door' },
  { name: 'market-saudi', path: '/markets/saudi-arabia' },
  { name: 'blog-fire', path: '/blog/fire-rated-doors-and-safety-solutions' },
  { name: 'case-iraq', path: '/case-study/iraq-residential-rebuild-glazed-double-swing-doors' },
  { name: 'ar-wpc', path: '/ar/wpc-doors' },
  { name: 'es-projects', path: '/es/puertas-para-proyectos' },
];

// Add every changed public page to both viewports. Keep stricter checks on core routes.
function includeChangedPages(file) {
  const skip = new Set(['node_modules', 'dist', '_media', 'screenshots', 'deliveries', 'docs', 'scripts', 'performance', 'src']);
  const names = fs.readFileSync(file, 'utf8').split('\0').filter(Boolean);
  for (const name of names) {
    const parts = name.split('/');
    if (parts[0] === 'source' || parts.some(p => p.startsWith('.') || skip.has(p))) continue;
    if (!/^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.html$/.test(name)) {
      throw new Error('Unsupported public HTML route. Review its URL mapping before release.');
    }
    const dest = path.join(DIST, name);
    if (!fs.existsSync(dest) || !fs.lstatSync(dest).isFile()) throw new Error('Missing built HTML: ' + name);
    const url = ('/' + name.slice(0, -5)).replace(/\/index$/, '') || '/';
    if (/^google[a-f0-9]+\.html$/.test(name)) {
      const expected = 'google-site-verification: ' + name;
      if (fs.readFileSync(dest, 'utf8').trim() !== expected) throw new Error('Invalid verification file');
      continue;
    }
    let target = url;
    if (url === '/blog/door-certifications-by-market') {
      target = '/resources/standards-documentation';
      const { redirects } = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
      if (!redirects.some(r => r.source === url && r.destination === target && r.permanent) ||
          !fs.readFileSync(dest, 'utf8').includes('content="0;url=' + target + '"')) {
        throw new Error('Legacy standards redirect changed. Check the source and destination.');
      }
    }
    let item = ROUTES.find(r => r.path === target);
    if (!item) {
      item = { name: 'changed-' + ROUTES.length, path: target };
      ROUTES.push(item);
    }
    item.changed = true;
  }
}
if (process.env.CHANGED_HTML_FILE) includeChangedPages(process.env.CHANGED_HTML_FILE);

const VIEWPORTS = [
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'mobile-390', width: 390, height: 844 },
];

(async () => {
  const { server, port } = await startDistServer();
  const base = `http://127.0.0.1:${port}`;
  const executablePath = process.env.CHROMIUM_PATH || undefined;
  const browser = await chromium.launch({ executablePath });
  const results = [];
  const failures = [];

  try {
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: vp.width, height: vp.height } });
      await context.route('**/*', (route) => {
        const u = route.request().url();
        if (u.startsWith('data:') || u.startsWith('blob:')) return route.continue();
        if (new URL(u).origin === base && ['GET', 'HEAD'].includes(route.request().method())) return route.continue();
        return route.abort();
      });
      const page = await context.newPage();

      for (const item of ROUTES) {
        const pageErrors = [];
        const failedLocal = [];
        const onErr = (err) => pageErrors.push(err.message);
        const onResp = (resp) => {
          if (resp.url().startsWith(base) && resp.status() >= 400) {
            failedLocal.push(`${resp.status()} ${resp.url().replace(base, '')}`);
          }
        };
        page.on('pageerror', onErr);
        page.on('response', onResp);

        const resp = await page.goto(base + item.path, { waitUntil: 'networkidle' });
        // Force all lazy images to eagerly load and decode against local dist/ server
        await page.evaluate(async () => {
          const imgs = [...document.querySelectorAll('img')];
          for (const im of imgs) {
            if (im.loading === 'lazy') im.loading = 'eager';
          }
          await Promise.all(imgs.map((im) => {
            const style = window.getComputedStyle(im);
            if (style.display === 'none' || style.visibility === 'hidden') return null;
            if (im.complete && im.naturalWidth > 0) return null;
            return new Promise((resolve) => {
              const timer = setTimeout(resolve, 4000);
              const done = () => { clearTimeout(timer); resolve(); };
              im.addEventListener('load', done, { once: true });
              im.addEventListener('error', done, { once: true });
            });
          }));
        });
        await page.waitForTimeout(150);

        const metrics = await page.evaluate(() => {
          const imgs = [...document.querySelectorAll('img')];
          const broken = imgs
            .filter((im) => {
              const style = window.getComputedStyle(im);
              if (style.display === 'none' || style.visibility === 'hidden') return false;
              return !im.complete || im.naturalWidth === 0;
            })
            .map((im) => im.getAttribute('src'));
          const h1 = document.querySelector('h1');
          const specPanel = document.querySelector('.vf-spec-card-panel[data-spec-module="true"]');
          const emptyGalleries = [...document.querySelectorAll('.pdp-gallery-layout, .pdp-main-stage, .pdp-media')]
            .filter((el) => !el.querySelector('img') && !el.querySelector('.vf-spec-card-panel') && el.textContent.trim().length === 0)
            .map((el) => el.className);
          return {
            hasContact: [...document.links].some(link =>
              link.origin === location.origin && link.pathname === '/contact'),
            imgTotal: imgs.length,
            brokenImgs: broken,
            clientWidth: document.documentElement.clientWidth,
            scrollWidth: document.documentElement.scrollWidth,
            hasH1: Boolean(h1 && h1.textContent.trim().length > 0),
            hasSpecPanel: Boolean(specPanel && specPanel.getBoundingClientRect().height > 80),
            emptyGalleries,
          };
        });

        await page.screenshot({ path: path.join(OUT, `cleanup-${vp.name}-${item.name}.png`), fullPage: false });

        page.off('pageerror', onErr);
        page.off('response', onResp);

        const overflow = metrics.scrollWidth - metrics.clientWidth;
        const row = {
          viewport: vp.name,
          route: item.path,
          changed: !!item.changed,
          hasContact: metrics.hasContact,
          status: resp ? resp.status() : 0,
          imgTotal: metrics.imgTotal,
          brokenImgs: metrics.brokenImgs,
          failedLocal,
          pageErrors,
          overflow,
          hasH1: metrics.hasH1,
          hasSpecPanel: metrics.hasSpecPanel,
          emptyGalleries: metrics.emptyGalleries,
        };
        results.push(row);

        if (page.url() !== base + item.path) failures.push(vp.name + ' ' + item.path + ': unexpected navigation');
        if (item.changed && !row.hasContact) failures.push(vp.name + ' ' + item.path + ': missing contact link');
        if (row.status !== 200) failures.push(`${vp.name} ${item.path}: status=${row.status}`);
        if (row.brokenImgs.length) failures.push(`${vp.name} ${item.path}: brokenImgs=${row.brokenImgs.join(',')}`);
        if (row.failedLocal.length) failures.push(`${vp.name} ${item.path}: failedLocal=${row.failedLocal.join(',')}`);
        if (row.pageErrors.length) failures.push(`${vp.name} ${item.path}: pageErrors=${row.pageErrors.join(';')}`);
        if (row.overflow > 2) failures.push(`${vp.name} ${item.path}: overflow=${row.overflow}px`);
        if (!row.hasH1) failures.push(`${vp.name} ${item.path}: missing H1`);
        if (item.expectSpecPanel && !row.hasSpecPanel) failures.push(`${vp.name} ${item.path}: missing spec panel`);
        if (row.emptyGalleries.length) failures.push(`${vp.name} ${item.path}: emptyGalleries=${row.emptyGalleries.join(',')}`);
      }
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }

  fs.writeFileSync(path.join(OUT, 'cleanup-browser-report.json'), JSON.stringify({ checked: results.length, failures, results }, null, 2) + '\n');
  console.log(`Checked ${results.length} page-viewport combinations on built dist/. Failures: ${failures.length}`);
  if (failures.length) {
    console.error(failures.join('\n'));
    process.exit(1);
  }
  console.log(`PASS: All ${results.length} desktop (1440x900) and mobile (390x844) dist/ runtime checks passed with 0 broken images, 0 404s, 0 JS errors, 0 empty galleries, and 0 overflow.`);
})();
