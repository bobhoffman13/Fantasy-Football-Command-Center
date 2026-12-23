// SYNTHETIC. How often does the app's slot-by-slot greedy leave points on the bench?
// Compares js/lib/lineup.js with the exact solver over random rosters whose projections
// come from the measured points-by-positional-rank curves (shared/params/base.json).
//   node research/ffcc-2027/a-audit/core/exp-lineup-order.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { optimizeLineup } from '../../../../js/lib/lineup.js';
import { optimalLineup } from '../../shared/js/lineup.mjs';
import { rng, normal } from '../../shared/js/prng.mjs';

const BASE = JSON.parse(readFileSync(new URL('../../shared/params/base.json', import.meta.url))).pos;
const N = Number(process.env.N || 20000);
const CORE = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE'];
// "sleeper" = the order Sleeper itself uses (no counterexample among 147 real leagues, results/sleeper_payload_facts.json).
const ORDERS = {
  'QB RB2 WR2 TE FLEX': [...CORE, 'FLEX'],
  'QB RB2 WR2 TE FLEX2 SUPER_FLEX (sleeper order)': [...CORE, 'FLEX', 'FLEX', 'SUPER_FLEX'],
  'QB RB2 WR2 TE SUPER_FLEX FLEX2 (never seen on Sleeper)': [...CORE, 'SUPER_FLEX', 'FLEX', 'FLEX'],
  'QB RB2 WR2 TE FLEX WRRB_FLEX (sleeper order)': [...CORE, 'FLEX', 'WRRB_FLEX'],
  'QB RB2 WR2 TE FLEX REC_FLEX (sleeper order)': [...CORE, 'FLEX', 'REC_FLEX'],
  'QB RB2 WR2 TE FLEX WRRB_FLEX REC_FLEX SUPER_FLEX (sleeper order)': [...CORE, 'FLEX', 'WRRB_FLEX', 'REC_FLEX', 'SUPER_FLEX'],
};
const DEPTH = { QB: [2, 3], RB: [4, 6], WR: [5, 7], TE: [1, 3] };
const LAST = { QB: 36, RB: 66, WR: 84, TE: 30 };

function roster(r, multi) {
  const out = [];
  for (const pos of ['QB', 'RB', 'WR', 'TE']) {
    const n = DEPTH[pos][0] + Math.floor(r() * (DEPTH[pos][1] - DEPTH[pos][0] + 1));
    for (let k = 0; k < n; k++) {
      const curve = BASE[pos].ppgByPreseasonRank;
      const proj = Math.max(0.5, curve[Math.min(curve.length - 1, Math.floor(r() * LAST[pos]))] + 1.5 * normal(r));
      const positions = multi && k === 0 && pos === 'WR' ? ['RB', 'WR'] : [pos];
      out.push({ playerId: `${pos}${k}`, name: `${pos}${k}`, positions, startable: true, proj: Math.round(proj * 10) / 10 + k * 1e-4 });
    }
  }
  return out;
}

const res = [];
for (const [name, slots] of Object.entries(ORDERS)) for (const multi of [false, true]) {
  const r = rng(20261222);
  // The proposed correction, simulated from outside: let the app fill the same slots, narrowest flex first.
  const WIDTH = { WRRB_FLEX: 2, REC_FLEX: 2, FLEX: 3, SUPER_FLEX: 4 }, narrow = [...slots].sort((a, b) => (WIDTH[a] || 1) - (WIDTH[b] || 1));
  let worse = 0, total = 0, max = 0, worseN = 0, totalN = 0; const lost = [];
  for (let i = 0; i < N; i++) {
    const p = roster(r, multi);
    const app = optimizeLineup(p, slots, { rankOf: (x) => -x.proj }).starters.reduce((s, x) => s + (x.player?.proj || 0), 0);
    const best = optimalLineup(p, slots, (x) => x.proj).total;
    const d = best - app, dn = best - optimizeLineup(p, narrow, { rankOf: (x) => -x.proj }).starters.reduce((s, x) => s + (x.player?.proj || 0), 0);
    if (dn > 0.05) { worseN++; totalN += dn; }
    if (d > 0.05) { worse++; total += d; lost.push(d); max = Math.max(max, d); }
  }
  lost.sort((a, b) => a - b);
  res.push({ slots: name, onePlayerWithTwoPositions: multi, rosters: N, wrongPct: +(100 * worse / N).toFixed(2), medianLossWhenWrong: +(lost[lost.length >> 1] || 0).toFixed(1), meanLossPerWeek: +(total / N).toFixed(3), maxLoss: +max.toFixed(1), narrowestFlexFirst: { wrongPct: +(100 * worseN / N).toFixed(2), meanLossPerWeek: +(totalN / N).toFixed(3) } });
}
console.table(res);
writeFileSync(new URL('./results/lineup_order.json', import.meta.url), JSON.stringify({ _meta: { label: 'SYNTHETIC', script: 'exp-lineup-order.mjs', seed: 20261222, note: 'random 12 to 19 man rosters; projections = measured points curve + noise (sd 1.5)' }, rows: res }, null, 1));
