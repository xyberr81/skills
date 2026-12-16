// Shared by shoot.mjs and measure.mjs: open one route of a site in a deterministic page.
// Math.random is seeded (mulberry32) before any page script runs, so a site whose art draws one
// still frame under reduced motion gives the same pixels for the same build, every time.
import { readFileSync, existsSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';

export const HC_HOME = process.env.DESIGN_HC_HOME || join(homedir(), '.cache/design-hillclimb');
// The system Chrome or Chromium: DESIGN_HC_CHROME, else the first usual install path that exists.
const CHROME_PATHS = ['/usr/bin/google-chrome-stable', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'];
export const CHROME = process.env.DESIGN_HC_CHROME || CHROME_PATHS.find((p) => existsSync(p));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json' };
const SEED = `(() => { let a = 1; Math.random = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`;
const STATIC_ORIGIN = 'http://site.test';

// --dist <dir> serves a static build by intercepting requests (no server, no port);
// --url <origin> points at a running server instead, for sites that cannot build to static files.
// A flag takes the next word as its value unless that word is another flag; then it is true.
export function parseFlags(argv) {
  const opts = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) opts._.push(a);
    else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) opts[a.slice(2)] = argv[++i];
    else opts[a.slice(2)] = true;
  }
  return opts;
}

export function parseArgs(argv) {
  const opts = parseFlags(argv);
  if (!opts.dist && !opts.url) throw new Error('pass --dist <static build dir> or --url <origin>');
  return opts;
}

export async function launch() {
  const pw = join(HC_HOME, 'tools/node_modules/playwright-core/index.mjs');
  if (!existsSync(pw)) throw new Error(`playwright-core missing; run scripts/setup.sh (looked in ${pw})`);
  if (!CHROME) throw new Error(`no Chrome or Chromium found; set DESIGN_HC_CHROME (looked in ${CHROME_PATHS.join(', ')})`);
  const { chromium } = await import(pathToFileURL(pw).href);
  const lang = process.env.DESIGN_HC_LOCALE ? [`--lang=${process.env.DESIGN_HC_LOCALE}`] : [];
  return chromium.launch({ executablePath: CHROME, args: ['--headless=new', ...lang], env: { ...process.env, ...(lang.length ? { LANGUAGE: process.env.DESIGN_HC_LOCALE.replace('-', '_') } : {}) } });
}

// Opens `route` and waits until fonts and every image have landed: lazy images relayout the page
// when they arrive, and each relayout draws from the seeded sequence, so load them all up front.
export async function openPage(browser, site, route, ctxOpts, motion, onError) {
  // DESIGN_HC_STORAGE: a Playwright storage-state file, for pages behind a sign-in. It reaches
  // shoot, check and measure alike, because hc.mjs passes its environment through.
  const storageState = process.env.DESIGN_HC_STORAGE || undefined;
  // DESIGN_HC_LOCALE (e.g. vi-VN): the browser's locale, which native date and number inputs follow.
  const locale = process.env.DESIGN_HC_LOCALE || undefined;
  const ctx = await browser.newContext({ ...ctxOpts, reducedMotion: motion, storageState, locale });
  await ctx.addInitScript(SEED);
  // DESIGN_HC_NOW (an ISO time; hc.mjs passes the run's start): the still shots see that moment as
  // "now", so a page that prints today's date or week shoots the same on every day of the run.
  // Timers keep running; the live pass keeps the real clock.
  if (process.env.DESIGN_HC_NOW && motion === 'reduce') await ctx.clock.setFixedTime(new Date(process.env.DESIGN_HC_NOW));
  let origin = site.url?.replace(/\/$/, '');
  if (site.dist) {
    origin = STATIC_ORIGIN;
    await ctx.route(`${STATIC_ORIGIN}/**`, (r) => {
      let p = join(site.dist, decodeURIComponent(new URL(r.request().url()).pathname));
      if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
      if (!existsSync(p) && existsSync(p + '.html')) p += '.html';
      if (!existsSync(p)) {
        if (!p.endsWith('favicon.ico')) onError(`404 ${p}`);
        return r.fulfill({ status: 404, body: '' });
      }
      r.fulfill({ body: readFileSync(p), contentType: TYPES[extname(p)] || 'application/octet-stream' });
    });
  }
  const page = await ctx.newPage();
  page.on('pageerror', (e) => onError(`pageerror ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') onError(`console ${m.text()}`); });
  await page.goto(origin + route, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(async () => {
    for (const img of document.images) {
      img.loading = 'eager';
      if (!img.complete) await new Promise((r) => { img.onload = img.onerror = r; });
    }
  });
  // --open '<json>': clicks that bring up the part under test (a dialog, a sheet). Either a list of
  // steps or { desktop: [...], mobile: [...] }; a step is { click: <selector> } or { wait: <selector> },
  // in Playwright selector syntax. hc.mjs freezes them per route in run.json.
  if (site.open) {
    const spec = JSON.parse(site.open);
    const steps = Array.isArray(spec) ? spec : (ctxOpts.isMobile ? spec.mobile : spec.desktop) ?? spec.desktop ?? [];
    for (const s of steps) {
      if (s.click) await page.locator(s.click).first().click();
      if (s.wait) await page.locator(s.wait).first().waitFor();
    }
    await page.waitForTimeout(1200); // sheets slide in even under reduced motion
    await page.evaluate(() => document.fonts.ready);
  }
  return { ctx, page };
}

// The open dialog's scroll area: inside [role=dialog], the element with the most hidden overflow.
// Marked with data-hc-scroll so callers can scroll it; returns false when no dialog scrolls.
export async function markDialogScroller(page) {
  return page.evaluate(() => {
    const d = [...document.querySelectorAll('[role=dialog]')].pop();
    if (!d) return null;
    let best = null, gap = 0;
    for (const e of [d, ...d.querySelectorAll('*')]) {
      const oy = getComputedStyle(e).overflowY, g = e.scrollHeight - e.clientHeight;
      if ((oy === 'auto' || oy === 'scroll') && g > gap) { best = e; gap = g; }
    }
    if (!best) return false;
    best.setAttribute('data-hc-scroll', '');
    return true;
  });
}
