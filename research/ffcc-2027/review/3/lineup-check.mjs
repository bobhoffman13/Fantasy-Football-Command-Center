// Line-ups checked against an independent exact solver (dynamic programme over sets of slots, no matching, no greedy).
//   FFCC_COPIES=/tmp/review3 node review/3/lineup-check.mjs
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { optimalLineup, makeLineupScorer } from '../../shared/js/lineup.mjs';
import { rng, shuffle } from '../../shared/js/prng.mjs';
const app = (v) => import(pathToFileURL(join(process.env.FFCC_COPIES, v, 'js/lib/lineup.js')).href);
const base = await app('base'), fixed = await app('fixed');
const OK = { FLEX: ['RB', 'WR', 'TE'], SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'], REC_FLEX: ['WR', 'TE'], WRRB_FLEX: ['RB', 'WR'] }, fits = (s, p) => p.positions.some((x) => (OK[s] || [s]).includes(x));
export function exact(players, slots) { // best total; every slot may stay empty
  let dp = new Float64Array(1 << slots.length).fill(-Infinity); dp[0] = 0;
  for (const p of players) { if (!Number.isFinite(p.value)) continue; const nx = dp.slice(); for (let m = 0; m < dp.length; m++) if (dp[m] > -Infinity) slots.forEach((s, i) => { if (!(m >> i & 1) && fits(s, p)) nx[m | 1 << i] = Math.max(nx[m | 1 << i], dp[m] + p.value); }); dp = nx; }
  return Math.max(...dp);
}
const LEAGUES = { 'Superflex 1-2-3-1-2-1': ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX', 'FLEX', 'SUPER_FLEX'], '1QB with K and DEF': ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'K', 'DEF'], 'two different flexes': ['QB', 'RB', 'WR', 'TE', 'REC_FLEX', 'WRRB_FLEX', 'FLEX'] };
const r = rng(31), duo = [['RB', 'WR'], ['QB', 'TE'], ['TE', 'WR'], ['WR', 'RB']], single = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'], W = [0.14, 0.3, 0.34, 0.14, 0.04, 0.04];
const draw = () => { let u = r(), i = 0; while (u > W[i] && i < 5) u -= W[i++]; return single[i]; };
const roster = (n, dual, low = 0) => Array.from({ length: n }, (_, i) => { const positions = i < dual ? duo[Math.floor(r() * 4)] : [draw()], value = Math.round((low + r() * 22) * 10) / 10; return { id: `p${i}`, playerId: `p${i}`, name: `p${i}`, pos: positions[0], positions, value, rank: 100, startable: true, weekly: { proj: value, rank: 1 } }; });
const total = (l) => l.starters.reduce((s, x) => s + (x.player ? x.player.value : 0), 0);
const out = [];
for (const [name, slots] of Object.entries(LEAGUES)) for (const dual of [0, 1, 3]) {
  const N = 1500, bad = { 'lab optimalLineup': [0, 0], 'lab makeLineupScorer': [0, 0], 'app today': [0, 0], 'app repaired': [0, 0] };
  for (let t = 0; t < N; t++) {
    const ps = shuffle(r, roster(4 + Math.floor(r() * 20), dual)), best = exact(ps, slots), v = Float64Array.from(ps, (p) => p.value);
    const got = { 'lab optimalLineup': optimalLineup(ps, slots).total, 'lab makeLineupScorer': makeLineupScorer(ps, slots)(v), 'app today': total(base.optimizeLineup(ps, slots, { rankOf: (p) => -p.value })), 'app repaired': total(fixed.optimizeLineup(ps, slots, { rankOf: fixed.weeklyRankOf })) };
    for (const [k, g] of Object.entries(got)) if (Math.abs(g - best) > 1e-9) { bad[k][0]++; bad[k][1] += best - g; }
  }
  out.push([name, `${dual} two-position players`, ...Object.entries(bad).map(([k, [n, s]]) => `${k}: ${(100 * n / N).toFixed(1)}% not best${n ? `, ${(s / n).toFixed(1)} points short` : ''}`)].join(' | '));
}
console.log(out.join('\n'));
// Values below zero, missing and zero: do the two functions of the same file agree with each other and with the best?
const S = ['RB', 'FLEX', 'DEF'], q = (pos, value) => ({ id: pos + value, pos, positions: [pos], value }), show = (t, ps, slots = S) => console.log(`${t}: best ${exact(ps, slots)}, optimalLineup ${optimalLineup(ps, slots).total}, makeLineupScorer ${makeLineupScorer(ps, slots)(Float64Array.from(ps, (p) => p.value ?? NaN))}`);
show('a defense projected below zero ', [q('RB', 12), q('WR', 9), q('DEF', -1.5)]);
show('a missing projection in between', [q('RB', 12), q('WR', undefined), q('WR', 9), q('DEF', 6)]);
let differ = 0, seen = 0; for (let t = 0; t < 2000; t++) { const ps = roster(14, 0).map((p) => (r() < 0.15 ? { ...p, value: undefined } : p)), sl = LEAGUES['Superflex 1-2-3-1-2-1'], b = exact(ps, sl), g = makeLineupScorer(ps, sl)(Float64Array.from(ps, (p) => p.value ?? NaN)); seen++; if (!(Math.abs(g - b) < 1e-9)) differ++; }
console.log(`makeLineupScorer with 15% missing projections: wrong total in ${(100 * differ / seen).toFixed(1)}% of ${seen} rosters`);
console.log('unknown positions share one bit in makeLineupScorer: a linebacker in a DL slot scores', makeLineupScorer([{ pos: 'LB' }], ['DL'])(Float64Array.from([9])), '(optimalLineup:', optimalLineup([{ pos: 'LB', value: 9 }], ['DL']).total + ')');
