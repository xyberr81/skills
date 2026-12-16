// node measure.mjs (--dist <build-dir> | --url <origin>) [--route /] [--width 1440] [--open <json>] <selector> ...
// Real sizes for a judge's complaint, from the same deterministic page the shots come from.
// Judges estimate sizes by eye; check a "too small" or "too tight" claim here before acting on it.
// Prints, for every element each selector matches (first 5): box, font and margins in CSS px.
import { parseArgs, launch, openPage } from './lib.mjs';

const opts = parseArgs(process.argv.slice(2));
const width = Number(opts.width || 1440);
const mobile = width < 600;
const browser = await launch();
const { ctx, page } = await openPage(browser, opts, opts.route || '/', {
  viewport: { width, height: mobile ? 844 : 900 }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile,
}, 'reduce', (m) => console.log(m));
const rows = await page.evaluate((selectors) => selectors.flatMap((s) => {
  const els = [...document.querySelectorAll(s)];
  if (!els.length) return [`${s}: no match`];
  return els.slice(0, 5).map((e, i) => {
    const r = e.getBoundingClientRect(), c = getComputedStyle(e), y = r.top + scrollY;
    return `${s}[${i}] top ${Math.round(y)} bottom ${Math.round(y + r.height)} left ${Math.round(r.left)} w ${Math.round(r.width)} h ${Math.round(r.height)}`
      + ` | ${c.fontFamily.split(',')[0]} ${c.fontSize}/${c.lineHeight} w${c.fontWeight} ${c.color}`
      + ` | margin ${c.marginTop} ${c.marginRight} ${c.marginBottom} ${c.marginLeft}`;
  });
}), opts._);
console.log(rows.join('\n'));
await ctx.close();
await browser.close();
