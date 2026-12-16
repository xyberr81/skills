// hc.mjs end to end on a throwaway home, with fake PNGs in place of shots: no browser needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const HC = fileURLToPath(new URL('../scripts/hc.mjs', import.meta.url));

function setup(panel) {
  const home = mkdtempSync(join(tmpdir(), 'hc-test-'));
  const profile = join(home, 'profile');
  mkdirSync(profile);
  writeFileSync(join(profile, 'profile.json'), JSON.stringify({
    site: 'demo', repo: home, criteria: ['Readability'], context: 'context.txt',
    pages: [{ name: 'home', match: '^/$', route: '/', about: 'the homepage.', hierarchy: 'Hierarchy' }],
  }));
  writeFileSync(join(profile, 'context.txt'), 'Prices are $5 and $& stays literal.');
  writeFileSync(join(home, 'panel.json'), JSON.stringify(panel));
  const hc = (...args) => execFileSync('node', [HC, ...args], { env: { ...process.env, DESIGN_HC_HOME: home }, encoding: 'utf8', stdio: 'pipe' });
  const shots = (v, tag) => {
    const d = join(home, 'runs/demo/r/shots/home', v);
    mkdirSync(d, { recursive: true });
    writeFileSync(join(d, 'desktop-1.png'), tag);
  };
  return { home, profile, hc, shots, run: () => JSON.parse(readFileSync(join(home, 'runs/demo/r/run.json'), 'utf8')) };
}

const sendsOf = (out) => [...out.matchAll(/Read (\S+\.txt)/g)].map((m) => m[1]);

test('scored rounds, and an A/B tiebreak on a close call', () => {
  const t = setup([{ name: 'j1', via: 'agent', model: 'm1' }, { name: 'j2', via: 't3', model: 'm2', providerInstanceId: 'p' }]);
  t.hc('init', '--profile', t.profile, '--routes', 'home', '--target', '8', '--name', 'r');
  const rubric = readFileSync(join(t.home, 'runs/demo/r/rubrics/home.ab.txt'), 'utf8');
  assert.match(rubric, /Prices are \$5 and \$& stays literal\./);
  assert.match(rubric, /2\. Readability\n3\. Overall/);

  t.shots('v0', 'old');
  const base = t.hc('prep', 'r', '/', 'v0');
  assert.match(base, /scored/);
  assert.match(base, /providerInstanceId=p/);
  assert.equal(sendsOf(base).length, 2);
  assert.throws(() => t.hc('prep', 'r', '/', 'v0', '--tiebreak'), /no incumbent/);
  t.hc('log', 'r', '/', 'v0', '6', '7', '--verdict', 'baseline');
  assert.equal(readdirSync(join(t.home, 'blind')).length, 0, 'logging frees the blind folders');

  t.shots('v1', 'new');
  t.hc('prep', 'r', '/', 'v1');
  assert.doesNotMatch(t.hc('score', 'r', '/', 'v1', '7.5', '8'), /close call/, 'a clear win skips the tiebreak');
  assert.doesNotMatch(t.hc('score', 'r', '/', 'v1', '6.3', '7.3'), /close call/, 'exact +0.3 threshold beats noise without tiebreak');
  assert.match(t.hc('score', 'r', '/', 'v1', '6.3', '7.3'), /beats noise/);
  assert.doesNotMatch(t.hc('score', 'r', '/', 'v1', '5.5', '6.5'), /close call/, 'a clear loss skips the tiebreak');
  assert.match(t.hc('score', 'r', '/', 'v1', '6', '7'), /delta \+0.*within noise.*\nclose call/, 'exact tie triggers tiebreak');
  assert.match(t.hc('score', 'r', '/', 'v1', '6.5', '7'), /delta \+0.25.*within noise.*\nclose call/);

  const out = t.hc('prep', 'r', '/', 'v1', '--tiebreak');
  assert.match(out, /tiebreak against v0/);
  assert.equal(sendsOf(out).length, 2, 'one send per judge');
  const sends = JSON.parse(readFileSync(join(t.home, 'runs/demo/r/shots/home/v1.tiebreak.json'), 'utf8'));
  assert.notEqual(sends[0].candidate, sends[1].candidate, 'letters alternate between judges');
  for (const s of sends) {
    const dir = join(t.home, 'blind', s.id);
    assert.equal(readFileSync(join(dir, s.candidate, 'desktop-1.png'), 'utf8'), 'new');
    assert.equal(readFileSync(join(dir, s.candidate === 'A' ? 'B' : 'A', 'desktop-1.png'), 'utf8'), 'old');
    assert.match(readFileSync(join(t.home, 'blind', s.id + '.txt'), 'utf8'), /what the other version does better[\s\S]*WINNER: <A\|B\|TIE>/);
  }

  // Both judges pick A: one picked the version, one the incumbent. No win.
  assert.match(t.hc('score', 'r', '/', 'v1', '6.5', '7', '--tiebreak', 'A A'), /the version does not win: revert/);
  const winVotes = `${sends[0].candidate},TIE`;
  assert.match(t.hc('score', 'r', '/', 'v1', '6.5', '7', '--tiebreak', winVotes), /j1=W j2=T; the version wins: keep/);
  t.hc('log', 'r', '/', 'v1', '6.5', '7', '--tiebreak', winVotes, '--verdict', 'kept', '--note', '-0.3 is not a flag');
  assert.equal(t.run().incumbents['/'].version, 'v1');
  assert.equal(readdirSync(join(t.home, 'blind')).length, 0, 'the tiebreak folders go too');
  const row = readFileSync(join(t.home, 'runs/demo/r/decision.tsv'), 'utf8').trim().split('\n')[2];
  assert.match(row, /j1=6.5 j2=7\t6.75\t6.5\t\+0.25\t-\tkept\ttiebreak vs v0: j1=W j2=T; -0.3 is not a flag/);
});

test('a lone judge gets both orders in a tiebreak; old runs refuse one', () => {
  const t = setup([{ name: 'a', via: 'agent', model: 'x' }]);
  t.hc('init', '--profile', t.profile, '--routes', '/', '--target', '8', '--name', 'r');
  t.shots('v0', 'x');
  t.hc('prep', 'r', '/', 'v0');
  t.hc('log', 'r', '/', 'v0', '7', '--verdict', 'baseline');
  t.shots('v1', 'y');
  assert.match(t.hc('score', 'r', '/', 'v1', '8.1'), /target 8 reached/);
  assert.equal(sendsOf(t.hc('prep', 'r', '/', 'v1', '--tiebreak')).length, 2);
  rmSync(join(t.home, 'runs/demo/r/rubrics/home.ab.txt'));
  assert.throws(() => t.hc('prep', 'r', '/', 'v1', '--tiebreak'), /predates tiebreaks/);
});

test('init explains where a panel goes when there is none', () => {
  const t = setup([]);
  rmSync(join(t.home, 'panel.json'));
  assert.throws(() => t.hc('init', '--profile', t.profile, '--routes', '/', '--target', '8', '--name', 'r'), /no judge panel; looked in .*panel\.example\.json/s);
});
