import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { exposure, sharedRisk, tieBreak, PARAMS } from './portfolio.mjs';
import { rng } from '../shared/js/prng.mjs';

const T = [{ league: 'A', players: ['p1', 'p2', 'p3', 'p4'], starters: ['p1', 'p2', 'p3', '0'] }, { league: 'B', players: ['p1', 'p2', 'p5'], starters: ['p1', 'p2', 'p5'] }, { league: 'C', players: ['p1', 'p6', 'p7'], starters: ['p6', 'p7'] }];
const read = (f) => JSON.parse(readFileSync(new URL(`./results/${f}`, import.meta.url)));

test('constants match the measurements on real leagues', () => {
  const d = read('portfolio_dynasty.json'), avg = (f) => (f(d['2019']) + f(d['2020'])) / 2;
  PARAMS.weeklyR.forEach((r, n) => assert.ok(Math.abs(r - avg((y) => y.weekly_by_shared_starters_that_week[n].r)) < 0.02, `${n} ${avg((y) => y.weekly_by_shared_starters_that_week[n].r)}`));
  ['1', '2', '3', '4+'].forEach((j, i) => assert.ok(Math.abs(PARAMS.regularsOut[i + 1] - avg((y) => y.regulars_missing.points.bye[j].effect)) < 0.3, `${j} ${avg((y) => y.regulars_missing.points.bye[j].effect)}`));
});

test('exposure counts leagues, line-ups and value once per league', () => {
  const e = exposure(T, { value: (id) => (id === 'p1' ? 10 : 5) }); assert.equal(e[0].id, 'p1'); assert.deepEqual([e[0].n, e[0].of, e[0].starts], [3, 3, ['A', 'B']]);
  assert.ok(Math.abs(e.reduce((s, x) => s + x.shareOfValue, 0) - 1) < 1e-9); assert.equal(exposure([{ league: 'A', players: ['x', 'x'], starters: ['x'] }])[0].n, 1); assert.deepEqual(exposure([]), []);
});

test('shared risk: pairs, byes, one injury on several teams, empty slots ignored', () => {
  const P = { p1: { name: 'One', bye: 9, out: true }, p2: { name: 'Two', bye: 7 }, p3: { name: 'Three', bye: 7 }, p5: { bye: 5 } }, o = sharedRisk(T.map((t) => ({ ...t, regulars: t.league === 'A' ? ['p1', 'p2', 'p3', 'p4'] : undefined })), 7, (id) => P[id]);
  assert.equal(o.pairs.find((x) => x.a === 'A' && x.b === 'B').shared, 2); assert.equal(o.pairs.find((x) => x.a === 'A' && x.b === 'C').shared, 0); assert.ok(o.pairs[0].r > o.pairs[1].r);
  assert.deepEqual(o.missing[0], { league: 'A', bye: ['p2', 'p3'], hurt: ['p1'], points: PARAMS.regularsOut[3] }); assert.deepEqual(o.hurtTwice.map((x) => [x.id, x.leagues]), [['p1', ['A', 'B']]]); assert.match(o.text[0], /One is out: that hits two teams \(A and B\)/);
  assert.deepEqual(sharedRisk([], 1).text, []); assert.match(sharedRisk([T[0], T[2]], 1).text[0], /No player starts for you in two leagues/);
});

test('tie-break: value always first, exposure only between equals', () => {
  const o = [{ id: 'a', value: 10 }, { id: 'b', value: 9.8 }, { id: 'c', value: 9.5 }];
  assert.equal(tieBreak(o, { a: 4 }).pick, 'b'); assert.equal(tieBreak(o, { a: 4, b: 1 }).pick, 'b'); assert.equal(tieBreak(o, { a: 1, b: 1, c: 0 }).pick, 'a'); // c is outside the band
  assert.equal(tieBreak(o, { a: 4 }, { tie: 0.5 }).pick, 'b', 'nobody can widen the band'); assert.equal(tieBreak(o, new Map([['a', 4]]), { tie: 0 }).pick, 'a'); assert.equal(tieBreak([], {}), null); assert.equal(tieBreak([{ id: 'x', value: NaN }]), null);
  assert.match(tieBreak([{ id: 'a', value: 10 }], { a: 4 }).text, /no reason to pass/);
  const r = rng(3); for (let i = 0; i < 3000; i++) { const q = Array.from({ length: 6 }, (_, k) => ({ id: `q${k}`, value: 20 * r() - 4 })), own = Object.fromEntries(q.map((x) => [x.id, Math.floor(5 * r())])), t = tieBreak(q, own), v = (id) => q.find((x) => x.id === id).value, best = Math.max(...q.map((x) => x.value)); assert.ok(best - v(t.pick) <= PARAMS.tie * Math.abs(best) + 1e-9); assert.ok(own[t.pick] <= own[t.best]); }
});

test('proof behind the rule (SYNTHETIC): giving up value to spread players costs titles and even the chance of one title', () => {
  const s = read('portfolio_sim.json')['own opinion at 24%'].rules, base = s['same list everywhere'];
  for (const n of ['give up to 30%', 'never own a player twice']) for (const k of ['pointsPerWeek', 'titles', 'atLeastOne']) assert.ok(s[n][k].diffCi[1] < 0, `${n} ${k}`);
  const free = s['tie-break within 3%']; assert.ok(Math.abs(free.pointsPerWeek.diff) < 0.05); assert.ok(free.atLeastOne.diff >= 0 && base.titles.v > 0.4 && base.titles.v < 1.2);
});
