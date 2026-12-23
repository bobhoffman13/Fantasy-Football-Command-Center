// node --test research/ffcc-2027/f-seasons/tests/seasons.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import { model } from '../params.mjs'; import { World, WEEKS } from '../world.mjs'; import { League } from '../league.mjs'; import { make, NAMES } from '../policies.mjs'; import { runWorld, START, YEARS, NF } from '../strategies.mjs';
import { optimalLineup } from '../../shared/js/lineup.mjs'; import { PRESETS, startingSlots } from '../../shared/js/league.mjs';
const M = model(), Y = START + YEARS, W = new World(M, Y), T = M.nTeams, POS = ['QB', 'RB', 'WR', 'TE'];
const consistent = (L, y) => { const seen = new Set(); for (let t = 0; t < L.T; t++) for (let j = 0; j < L.cnt[t]; j++) { const i = L.ros[t * 64 + j]; assert.ok(!seen.has(i), 'one owner per player'); seen.add(i); assert.equal(L.own[i], t); } let owned = 0; for (let i = 0; i < W.N; i++) if (L.own[i] >= 0) owned++; assert.equal(owned, seen.size); for (const o of L.pk) assert.ok(o >= 0 && o < L.T, 'every pick has exactly one owner'); };
const play = (L, s, seasons, f) => { for (let y = s; y < s + seasons; y++) { if (y) L.offseason(y); L.season(y); f?.(y); } };

test('line-ups are exactly optimal', () => {
  W.generate(3); const L = new League(M, W); L.startup(3); play(L, 0, 2); const slots = startingSlots(M.league);
  for (let t = 0; t < T; t++) { const P = Array.from({ length: L.cnt[t] }, (_, j) => { const i = L.ros[t * 64 + j]; return { id: String(i), pos: POS[W.pos[i]], proj: W.m2[1 * W.N + i] }; }); const best = optimalLineup(P, slots, (p) => p.proj).total; assert.ok(Math.abs(best - L.line(t, W.m2, W.N, -1, -1, -1, -1, -1, -1, true)) < 1e-3); }
});
test('players and picks are conserved and rosters are legal in every season and for every strategy', () => {
  for (const nm of NAMES) { W.generate(5); const L = new League(M, W); L.startup(5); let checks = 0; L.opt.check = (l, y) => { checks++; consistent(l, y); for (let t = 0; t < T; t++) { assert.ok(l.cnt[t] <= l.limit(t, y), 'roster limit'); assert.ok(l.cnt[t] >= M.active - 2, `roster nearly full: ${l.cnt[t]}`); for (let j = 0; j < l.cnt[t]; j++) assert.ok(W.p2[y * W.N + l.ros[t * 64 + j]] > 0, 'only active players'); } }; play(L, 0, 2); L.opt.policies[4] = make(2)[nm]; L.opt.policies[7] = make(2)[nm]; play(L, 2, 5); assert.equal(checks, 35); }
});
test('every season: one champion, six playoff places, wins add up, chances add up', () => {
  W.generate(8); const luck = League.luck(M, W, 8), L = new League(M, W); L.startup(8); play(L, 0, Y, (y) => { L.replay(y, luck); const s = (a) => [...a].reduce((x, z) => x + z, 0); assert.ok(Math.abs(s(L.wins) - T / 2 * 14) < 1e-9); assert.ok(Math.abs(s(L.title) - 1) < 1e-9); assert.ok(Math.abs(s(L.playoffs) - 6) < 1e-9); assert.ok(Math.abs(s(L.low) - 4) < 1e-9); assert.ok(Math.abs(s(L.xw) - T / 2 * 14) < 1e-6); assert.deepEqual([...L.finish].sort((a, b) => a - b), Array.from({ length: T }, (_, i) => i)); });
});
test('same seed, same result; other seed, other result', () => { const run = (s) => { const base = new League(M, W), L = new League(M, W); return [...runWorld(M, W, base, L, s, {}, ['hold', 'rebuild'], ['middle'])]; }; const a = run(11); assert.deepEqual(a, run(11)); assert.notDeepEqual(a, run(12)); });
test('matched worlds: no strategy changes the players, and doing nothing twice gives the same seasons', () => {
  W.generate(13); const h = () => { let x = 0; for (const a of [W.pts, W.p1, W.p3, W.m2]) for (let i = 0; i < a.length; i += 7) x = (Math.imul(x, 31) + Math.round(a[i] * 1000)) | 0; return x; }, before = h(), base = new League(M, W), L = new League(M, W), r = [...runWorld(M, W, base, L, 13, {}, ['hold', 'compete', 'hold'], ['weak'])]; assert.equal(h(), before); assert.deepEqual(r.slice(0, NF), r.slice(2 * NF)); assert.notDeepEqual(r.slice(0, NF), r.slice(NF, 2 * NF));
});
test('infinite friction turns every strategy into hold', () => { const X = model({ friction: 1e9 }), w = new World(X, Y), a = runWorld(X, w, new League(X, w), new League(X, w), 17, {}, NAMES, ['strong']); for (let p = 1; p < NAMES.length; p++) assert.deepEqual([...a.slice(p * NF, (p + 1) * NF)], [...a.slice(0, NF)]); });
test('no free money: in every window our teams give at least the market price plus friction', () => {
  for (const nm of NAMES.slice(1)) { W.generate(19); const L = new League(M, W); L.startup(19); play(L, 0, 2); L.opt.policies[2] = make(2)[nm]; L.log = []; play(L, 2, 5); const by = {}; for (const x of L.log) { const k = `${x.y}-${x.phase}`; by[k] ??= [0, 0]; by[k][0] += x.pg; by[k][1] += x.due; } assert.ok(L.log.length > 3, nm); for (const v of Object.values(by)) assert.ok(v[0] >= v[1] - 1e-6, `${nm}: ${v}`); }
});
test('equal teams win one title in twelve', () => {
  const n = 60, sum = new Float64Array(T); let m = 0; const L = new League(M, W), per = []; for (let s = 0; s < n; s++) { W.generate(700 + s); const luck = League.luck(M, W, s); L.startup(700 + s); const a = new Float64Array(T); play(L, 0, 4, (y) => { L.replay(y, luck); for (let t = 0; t < T; t++) a[t] += L.title[t] / 4; }); m++; for (let t = 0; t < T; t++) sum[t] += a[t]; per.push(a); }
  for (let t = 0; t < T; t++) { const x = per.map((a) => a[t]), av = sum[t] / m, se = Math.sqrt(x.reduce((q, z) => q + (z - av) ** 2, 0) / (m - 1) / m); assert.ok(Math.abs(av - 1 / T) < 4 * se, `seat ${t}: ${av} +- ${se}`); }
});
test('another future of the same league keeps its past', () => { const at = (b) => { W.generate(29, b, 2); return [W.p1.slice(0, 3 * W.N), W.pts.slice(0, 2 * W.N * WEEKS), W.p2.slice(2 * W.N, 3 * W.N)]; }, a = at(1), b = at(2); assert.deepEqual(a[0], b[0]); assert.deepEqual(a[1], b[1]); assert.notDeepEqual(a[2], b[2]); });
test('other league formats run', () => { for (const lg of [PRESETS.dynastySfDeep, PRESETS.dynasty1QbTep]) { const X = model({}, lg), w = new World(X, 3), L = new League(X, w); w.generate(23); L.startup(23); L.opt.policies[1] = make(1).compete; for (let y = 0; y < 3; y++) { if (y) L.offseason(y); L.season(y); } assert.ok(L.champion >= 0); } });
