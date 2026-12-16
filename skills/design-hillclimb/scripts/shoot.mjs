// node shoot.mjs (--dist <build-dir> | --url <origin>) --out <dir> [--route /path/]
// The frozen measurement shots of one route. Same build in, same bytes out (see lib.mjs).
//
// Writes, per viewport:
//   desktop-1.png, desktop-2.png, ...  1440x900 screens top to bottom at actual size
//   mobile-1.png,  mobile-2.png,  ...  390x844 phone screens at 2x, actual size
//   desktop.png, mobile.png, wide.png  full pages; a reader shrinks these about 0.5x, so judges use
//                                       them only for composition and rhythm, never for sizes
// Then runs the live page (no reduced motion) for 20 s, because an animation bug once surfaced
// only after 14 s. Prints `shots=<n> errors=<n>`; any error, 404 or horizontal overflow counts.
import { mkdirSync } from 'node:fs';
import { parseArgs, launch, openPage, markDialogScroller } from './lib.mjs';

const VIEWPORTS = [
  { tag: 'desktop', w: 1440, h: 900, mobile: false, tiles: true },
  { tag: 'wide', w: 1920, h: 1080, mobile: false, tiles: false },
  { tag: 'mobile', w: 390, h: 844, mobile: true, tiles: true },
];
const LIVE_MS = 20000;

const opts = parseArgs(process.argv.slice(2));
const route = opts.route || '/';
const out = opts.out;
if (!out) throw new Error('pass --out <dir>');
mkdirSync(out, { recursive: true });

let errors = 0, shots = 0;
const onError = (msg) => { errors++; console.log(msg); };
const browser = await launch();
for (const v of VIEWPORTS) {
  const ctxOpts = { viewport: { width: v.w, height: v.h }, deviceScaleFactor: v.mobile ? 2 : 1, isMobile: v.mobile, hasTouch: v.mobile };
  const { ctx, page } = await openPage(browser, opts, route, ctxOpts, 'reduce', onError);
  await page.waitForTimeout(1500);
  const dialog = opts.open ? await markDialogScroller(page) : null;
  if (opts.open && dialog === null) onError(`${v.tag}: --open given but no [role=dialog] is open`);
  await page.screenshot({ path: `${out}/${v.tag}.png`, fullPage: !opts.open }); shots++;
  if (v.tiles && opts.open) {
    // A dialog: the page behind it is locked, so tile the dialog's own scroll area, a screen at a time.
    const el = page.locator('[data-hc-scroll]');
    const [max, step] = dialog ? await el.evaluate((e) => [e.scrollHeight - e.clientHeight, e.clientHeight]) : [0, 1];
    for (let y = 0, i = 1; ; y += step, i++) {
      if (dialog) { await el.evaluate((e, t) => { e.scrollTop = t; }, Math.min(y, max)); await page.waitForTimeout(150); }
      await page.screenshot({ path: `${out}/${v.tag}-${i}.png` }); shots++;
      if (y >= max) break;
    }
  } else if (v.tiles) {
    const total = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0, i = 1; y < total; y += v.h, i++) {
      await page.screenshot({ path: `${out}/${v.tag}-${i}.png`, fullPage: true, clip: { x: 0, y, width: v.w, height: Math.min(v.h, total - y) } });
      shots++;
    }
  }
  const sw = await page.evaluate(() => document.documentElement.scrollWidth);
  if (sw > v.w) onError(`${v.tag} horizontal overflow: scrollWidth ${sw} > ${v.w}`);
  await ctx.close();
}
{
  const { ctx, page } = await openPage(browser, opts, route, { viewport: { width: 1440, height: 900 } }, 'no-preference', (m) => onError(`live ${m}`));
  await page.waitForTimeout(LIVE_MS);
  await ctx.close();
}
await browser.close();
console.log(`shots=${shots} errors=${errors} -> ${out}`);
process.exitCode = errors ? 1 : 0;
