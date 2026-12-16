#!/usr/bin/env node
// hc.mjs : run state for a design hillclimb. One run = one site, a fixed route list, a target, a
// fixed judge panel and frozen rubrics. Everything lives in the run dir; nothing in the repo.
//
//   init   --profile <dir> --routes <r,r> --target <score> [--name <run>] [--panel <file>]
//          [--threshold 0.3] [--band 0.3]
//   shoot  <run> <route> <version> --dist <dir> | --url <origin>   frozen shots into the run
//   check  <run> <route> --dist <dir> | --url <origin>            shoot twice, prove identical bytes
//   prep   <run> <route> <version> [--tiebreak]                    blind folders + prompt files
//   score  <run> <route> <version> <s1> <s2> ... [--tiebreak "<A|B|TIE> ..."]   the verdict (no write)
//   log    <run> <route> <version> <s1> <s2> ... [--tiebreak ...] --verdict <v> [--hypothesis --change --gate --note]
//   status <run>
//
// <run> is a run name or path. Scores are in panel order, tiebreak votes in the order prep printed
// its sends. Verdicts: baseline, kept, reverted.
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, existsSync, readdirSync, copyFileSync, rmSync } from 'node:fs';
import { join, resolve, dirname, basename } from 'node:path';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { HC_HOME, parseFlags } from './lib.mjs';

const SKILL = dirname(dirname(fileURLToPath(import.meta.url)));
const BLIND = join(HC_HOME, 'blind');
const TSV_HEAD = ['id', 'route', 'version', 'hypothesis', 'change', 'scores', 'median', 'before', 'delta', 'gate', 'verdict', 'note'];

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
const writeJson = (p, v) => writeFileSync(p, JSON.stringify(v, null, 2) + '\n');
const slug = (route) => route.replace(/^\/+|\/+$/g, '').replace(/[^a-zA-Z0-9]+/g, '-') || 'home';
const median = (xs) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const fmt = (x) => (Math.round(x * 100) / 100).toString();
const signed = (x) => (x >= 0 ? '+' : '') + fmt(x);
const clean = (s = '') => String(s).replace(/[\t\n]+/g, ' ');
// Function replacements, so a `$&` or `$1` in the owner's text reaches the judge as written.
const fill = (text, vars) => Object.entries(vars).reduce((t, [k, v]) => t.replaceAll(`{${k}}`, () => v), text);

function runDir(nameOrPath) {
  if (existsSync(join(nameOrPath, 'run.json'))) return resolve(nameOrPath);
  const runs = join(HC_HOME, 'runs');
  for (const site of existsSync(runs) ? readdirSync(runs) : []) {
    const d = join(runs, site, nameOrPath);
    if (existsSync(join(d, 'run.json'))) return d;
  }
  throw new Error(`no run "${nameOrPath}" under ${runs}`);
}

// The judge panel: --panel, else the site profile's panel.json, else the user's default in HC_HOME.
function findPanel(o, profileDir) {
  const tried = [o.panel && resolve(o.panel), join(profileDir, 'panel.json'), join(HC_HOME, 'panel.json')].filter(Boolean);
  const hit = tried.find(existsSync);
  if (!hit) throw new Error(`no judge panel; looked in ${tried.join(', ')}. Copy ${join(SKILL, 'panel.example.json')} to one of them and name your judges.`);
  return readJson(hit);
}

// A route resolves to one page of the profile; a locale prefix (e.g. /vi) adds the locale's note.
function resolvePage(profile, route) {
  const locale = (profile.locales || []).find((l) => route === l.prefix || route.startsWith(l.prefix + '/'));
  const bare = locale ? route.slice(locale.prefix.length) || '/' : route;
  const page = profile.pages.find((p) => new RegExp(p.match).test(bare));
  if (!page) throw new Error(`route ${route} matches no page in the profile (pages: ${profile.pages.map((p) => p.name).join(', ')})`);
  return { page, locale };
}

// The rubric's parts, frozen per route. Each template takes them; {DIR} stays for prep to fill.
function rubricParts(profileDir, profile, route) {
  const { page, locale } = resolvePage(profile, route);
  const pageCriteria = page.criteria || profile.criteria;
  return {
    CONTEXT: readFileSync(join(profileDir, page.context || profile.context), 'utf8').trim(),
    PAGE: page.about + (locale ? ' ' + locale.note : ''),
    CRITERIA: [page.hierarchy, ...pageCriteria, 'Overall'].map((c, i) => `${i + 1}. ${c}`).join('\n'),
  };
}

const rubricFile = (dir, route, kind) => join(dir, 'rubrics', `${slug(route)}${kind === 'ab' ? '.ab' : ''}.txt`);
const sendsFile = (dir, route, version, tiebreak) => join(dir, 'shots', slug(route), `${version}.${tiebreak ? 'tiebreak' : 'judges'}.json`);

// Where to shoot from, the route's frozen open steps (a dialog to bring up), and the run's clock.
function shootArgs(o, dir, route) {
  const run = readJson(join(dir, 'run.json'));
  const open = run.open?.[route];
  return {
    args: [...(o.dist ? ['--dist', resolve(o.dist)] : ['--url', o.url]), ...(open ? ['--open', JSON.stringify(open)] : [])],
    env: { ...process.env, ...(run.now ? { DESIGN_HC_NOW: run.now } : {}) },
  };
}

function shootInto(o, dir, route, out) {
  const { args, env } = shootArgs(o, dir, route);
  execFileSync('node', [join(SKILL, 'scripts/shoot.mjs'), ...args, '--out', out, '--route', route], { stdio: 'inherit', env });
}

// One blind folder per send under a random name. A scored send holds the version's PNGs; an A/B
// send holds A/ and B/, and the run remembers which letter is the candidate. Nothing in a path
// names the run, the version or a score.
function makeSend(rubric, judge, layout) {
  const id = randomBytes(6).toString('hex');
  const folder = join(BLIND, id);
  for (const [sub, shots] of Object.entries(layout)) {
    mkdirSync(join(folder, sub), { recursive: true });
    for (const f of readdirSync(shots).filter((f) => f.endsWith('.png'))) copyFileSync(join(shots, f), join(folder, sub, f));
  }
  const prompt = join(BLIND, id + '.txt');
  writeFileSync(prompt, fill(rubric, { DIR: folder }));
  return { judge, id, prompt };
}

// A tiebreak's votes, mapped through each send's letter: +1 the candidate won, -1 the incumbent did.
function tallyVotes(run, sends, raw) {
  const votes = raw.map((v) => v.toUpperCase());
  if (votes.length !== sends.length || votes.some((v) => !['A', 'B', 'TIE'].includes(v)))
    throw new Error(`need ${sends.length} tiebreak votes (A, B or TIE) in send order: ${sends.map((s) => s.judge).join(', ')}`);
  const marks = sends.map((s, i) => (votes[i] === 'TIE' ? 0 : votes[i] === s.candidate ? 1 : -1));
  const wins = marks.filter((m) => m > 0).length, losses = marks.filter((m) => m < 0).length;
  const letter = (m) => (m > 0 ? 'W' : m < 0 ? 'L' : 'T');
  const byJudge = run.panel.map((j) => `${j.name}=` + sends.map((s, i) => (s.judge === j.name ? letter(marks[i]) : '')).join(''));
  return { wins, losses, total: sends.length, byJudge: byJudge.join(' ') };
}

const cmds = {
  init(o) {
    const profileDir = resolve(o.profile || '.');
    const profile = readJson(join(profileDir, 'profile.json'));
    if (!o.routes || !o.target) throw new Error('init needs --routes and --target');
    const routes = o.routes.split(',').map((r) => r.trim()).filter(Boolean)
      .map((r) => r.startsWith('/') ? r : profile.pages.find((p) => p.name === r)?.route ?? r);
    const name = o.name || new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-');
    const dir = join(HC_HOME, 'runs', profile.site, name);
    if (existsSync(join(dir, 'run.json'))) throw new Error(`run ${dir} exists; pick another --name`);
    const panel = findPanel(o, profileDir);
    mkdirSync(join(dir, 'rubrics'), { recursive: true });
    const templates = { score: readFileSync(join(SKILL, 'templates/judge.txt'), 'utf8'), ab: readFileSync(join(SKILL, 'templates/judge-ab.txt'), 'utf8') };
    for (const r of routes) {
      const parts = rubricParts(profileDir, profile, r);
      writeFileSync(rubricFile(dir, r, 'score'), fill(templates.score, parts));
      writeFileSync(rubricFile(dir, r, 'ab'), fill(templates.ab, parts));
    }
    const created = new Date().toISOString();
    writeJson(join(dir, 'run.json'), {
      site: profile.site, repo: profile.repo, profile: profileDir, routes, panel, created,
      // Pages that print "today" shoot as of this moment for the whole run.
      now: created,
      target: Number(o.target), threshold: o.threshold !== undefined ? Number(o.threshold) : 0.3,
      // A delta in [threshold - band, threshold) is a close call, settled by an A/B tiebreak.
      band: o.band !== undefined ? Number(o.band) : 0.3,
      incumbents: {},
      open: Object.fromEntries(routes.flatMap((r) => { const { page } = resolvePage(profile, r); return page.open ? [[r, page.open]] : []; })),
    });
    writeFileSync(join(dir, 'decision.tsv'), TSV_HEAD.join('\t') + '\n');
    console.log(`run ${name}\n  dir ${dir}\n  routes ${routes.join(' ')}\n  panel ${panel.map((j) => j.name).join(', ')}\n  rubrics frozen in ${join(dir, 'rubrics')}`);
  },

  shoot(o) {
    const dir = runDir(o._[0]); const [, route, version] = o._;
    const out = join(dir, 'shots', slug(route), version);
    if (existsSync(out)) rmSync(out, { recursive: true });
    shootInto(o, dir, route, out);
  },

  check(o) {
    const dir = runDir(o._[0]); const route = o._[1];
    const a = join(dir, 'check', 'a'), b = join(dir, 'check', 'b');
    rmSync(join(dir, 'check'), { recursive: true, force: true });
    for (const out of [a, b]) shootInto(o, dir, route, out);
    const files = readdirSync(a).sort();
    const diff = files.filter((f) => !existsSync(join(b, f)) || !readFileSync(join(a, f)).equals(readFileSync(join(b, f))));
    console.log(diff.length ? `NOT deterministic: ${diff.join(' ')}` : `deterministic: ${files.length} files byte-identical`);
    if (diff.length) process.exitCode = 1;
  },

  // A scored round sends the version alone. A tiebreak (--tiebreak) puts it beside the route's
  // incumbent as A and B, one send per judge with the letters alternating between judges, so a
  // judge that favours whichever page comes first cancels out; a lone judge gets both orders.
  prep(o) {
    const dir = runDir(o._[0]); const [, route, version] = o._;
    const run = readJson(join(dir, 'run.json'));
    const shots = (v) => join(dir, 'shots', slug(route), v);
    if (!existsSync(shots(version)) || !readdirSync(shots(version)).some((f) => f.endsWith('.png'))) throw new Error(`no shots in ${shots(version)}; run hc.mjs shoot first`);
    const inc = run.incumbents[route];
    const tiebreak = Boolean(o.tiebreak);
    mkdirSync(BLIND, { recursive: true });
    let sends;
    if (tiebreak) {
      if (!inc) throw new Error(`${route} has no incumbent to break a tie against`);
      if (!existsSync(rubricFile(dir, route, 'ab'))) throw new Error('this run predates tiebreaks; open a new run to use them');
      const rubric = readFileSync(rubricFile(dir, route, 'ab'), 'utf8');
      const judges = run.panel.length === 1 ? [run.panel[0], run.panel[0]] : run.panel;
      const flip = randomBytes(1)[0] & 1;
      sends = judges.map((judge, i) => {
        const candidate = (i + flip) % 2 ? 'A' : 'B';
        const layout = candidate === 'B' ? { A: shots(inc.version), B: shots(version) } : { A: shots(version), B: shots(inc.version) };
        return { ...makeSend(rubric, judge, layout), candidate };
      });
    } else {
      const rubric = readFileSync(rubricFile(dir, route, 'score'), 'utf8');
      sends = run.panel.map((judge) => makeSend(rubric, judge, { '.': shots(version) }));
    }
    writeJson(sendsFile(dir, route, version, tiebreak),
      sends.map(({ judge, id, candidate }) => ({ judge: judge.name, id, ...(tiebreak ? { candidate, vs: inc.version } : {}) })));
    console.log(`${route} ${version}: ${tiebreak ? `tiebreak against ${inc.version}` : 'scored'}. Send each line to its judge, all at once, each as a fresh agent:`);
    for (const { judge, prompt } of sends) {
      const extra = Object.entries(judge).filter(([k]) => !['name', 'via', 'model'].includes(k)).map(([k, v]) => ` ${k}=${v}`).join('');
      console.log(`- ${judge.name} [via ${judge.via} model=${judge.model}${extra}]: Read ${prompt} and do exactly what it says.`);
    }
    console.log(tiebreak
      ? `Then: hc.mjs score ${basename(dir)} ${route} ${version} <the scores again> --tiebreak "<WINNER per send, in this order>"`
      : `Then: hc.mjs score ${basename(dir)} ${route} ${version} <OVERALL per judge, in panel order>`);
  },

  score(o, write = false) {
    const dir = runDir(o._[0]); const [, route, version, ...raw] = o._;
    const run = readJson(join(dir, 'run.json'));
    const scores = raw.map(Number);
    if (scores.length !== run.panel.length || scores.some(Number.isNaN)) throw new Error(`need ${run.panel.length} scores in panel order: ${run.panel.map((j) => j.name).join(', ')}`);
    const m = Math.round(median(scores) * 100) / 100;
    const inc = run.incumbents[route];
    const delta = inc ? Math.round((m - inc.median) * 100) / 100 : null;
    const perJudge = inc ? run.panel.map((j, i) => `${j.name} ${signed(scores[i] - inc.scores[i])}`).join(', ') : '';
    const floor = Math.round((run.threshold - run.band) * 100) / 100;
    const close = inc && run.band > 0 && delta >= floor && delta < run.threshold;
    let line = `${route} ${version}: median ${fmt(m)}` + (inc
      ? ` vs incumbent ${inc.version} ${fmt(inc.median)}: delta ${signed(delta)} (${perJudge}); ${delta >= run.threshold ? `beats noise (>= +${run.threshold})` : `within noise (< +${run.threshold})`}`
      : ' (no incumbent: this is the baseline)');
    let tb = null;
    if (o.tiebreak) {
      const sends = readJson(sendsFile(dir, route, version, true));
      const t = tallyVotes(run, sends, String(o.tiebreak).split(/[\s,]+/).filter(Boolean));
      tb = `tiebreak vs ${sends[0].vs}: ${t.byJudge}`;
      line += `\n${tb}; ${t.wins > t.losses ? 'the version wins: keep' : 'the version does not win: revert'}`;
    } else if (close) {
      line += `\nclose call (${signed(floor)} to < +${run.threshold}): run hc.mjs prep ${basename(dir)} ${route} ${version} --tiebreak, then score again with --tiebreak`;
    }
    if (m >= run.target) line += `\ntarget ${run.target} reached on ${route}`;
    console.log(line);
    if (!write) return;
    const verdict = o.verdict;
    if (!['baseline', 'kept', 'reverted'].includes(verdict)) throw new Error('--verdict baseline|kept|reverted');
    const tsv = join(dir, 'decision.tsv');
    const id = readFileSync(tsv, 'utf8').trim().split('\n').length;
    const note = [tb, o.note].filter(Boolean).join('; ');
    appendFileSync(tsv, [id, route, version, o.hypothesis || (verdict === 'baseline' ? 'baseline' : ''), o.change || '-',
      run.panel.map((j, i) => `${j.name}=${scores[i]}`).join(' '), fmt(m), inc ? fmt(inc.median) : '-', inc ? signed(delta) : '-',
      o.gate || '-', verdict, note].map(clean).join('\t') + '\n');
    if (verdict !== 'reverted') run.incumbents[route] = { version, median: m, scores, commit: o.commit || null };
    writeJson(join(dir, 'run.json'), run);
    // The judges are done with this version: their folders only cost disk from here.
    for (const f of [sendsFile(dir, route, version, false), sendsFile(dir, route, version, true)].filter(existsSync))
      for (const s of readJson(f)) rmSync(join(BLIND, s.id), { recursive: true, force: true }), rmSync(join(BLIND, s.id + '.txt'), { force: true });
    console.log(`logged row ${id} to ${tsv}`);
  },

  log(o) { cmds.score(o, true); },

  status(o) {
    const dir = runDir(o._[0]);
    const run = readJson(join(dir, 'run.json'));
    console.log(`run ${basename(dir)} (${run.site}), target ${run.target}, panel ${run.panel.map((j) => j.name).join(', ')}, keep at >= +${run.threshold}`);
    for (const r of run.routes) {
      const inc = run.incumbents[r];
      console.log(`  ${r}: ${inc ? `${inc.version} median ${fmt(inc.median)} [${inc.scores.join(', ')}]${inc.median >= run.target ? ' TARGET MET' : ''}` : 'no baseline yet'}`);
    }
    console.log(readFileSync(join(dir, 'decision.tsv'), 'utf8').trim().split('\n').slice(-8).join('\n'));
  },
};

const [cmd, ...rest] = process.argv.slice(2);
if (!cmds[cmd]) { console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 16).map((l) => l.replace(/^\/\/ ?/, '')).join('\n')); process.exit(cmd ? 1 : 0); }
cmds[cmd](parseFlags(rest));
