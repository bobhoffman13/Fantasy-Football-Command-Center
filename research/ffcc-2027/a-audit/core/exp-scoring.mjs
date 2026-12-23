// Step 2 of exp_scoring.py. Uses the app's own optimizer and its own TE-premium function.
//   node research/ffcc-2027/a-audit/core/exp-scoring.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { optimizeLineup } from '../../../../js/lib/lineup.js';
import { applyTePremium } from '../../../../js/lib/weekly.js';
import { rng, normal, hashSeed } from '../../shared/js/prng.mjs';
const LEAGUES = 20;
const SF = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'FLEX', 'SUPER_FLEX'], ONE = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'FLEX'];
// row: [player, proj(half), expected rec, expected pass TD, actual half-PPR, actual rec, actual pass TD]
const L = {
  'full PPR, 1QB': { slots: ONE, fit: (x) => x[1] + 0.5 * x[2], act: (x) => x[4] + 0.5 * x[5] },
  'zero PPR, 1QB': { slots: ONE, fit: (x) => x[1] - 0.5 * x[2], act: (x) => x[4] - 0.5 * x[5] },
  '6-pt passing TD, Superflex': { slots: SF, fit: (x) => x[1] + 2 * x[3], act: (x) => x[4] + 2 * x[6] },
  'TE premium 0.5, 1QB': { slots: ONE, tep: 0.5, fit: (x, p) => x[1] + (p === 'TE' ? 0.5 * x[2] : 0), act: (x, p) => x[4] + (p === 'TE' ? 0.5 * x[5] : 0) },
  'TE premium 1.0, 1QB': { slots: ONE, tep: 1, fit: (x, p) => x[1] + (p === 'TE' ? x[2] : 0), act: (x, p) => x[4] + (p === 'TE' ? x[5] : 0) },
};
const out = [];
for (const [name, F] of Object.entries(L)) {
  const S7 = [];
  for (let season = 2020; season <= 2026; season++) {
    const D = JSON.parse(readFileSync(`/tmp/a-core/scoring/${season}.json`));
    const a = { season, n: 0, half: 0, app: 0, fit: 0, changed: 0 };
    for (let l = 0; l < LEAGUES; l++) {
      const r = rng(hashSeed('sc', season, l)); const cap = { QB: 3, RB: 6, WR: 7, TE: 2 }; const teams = Array.from({ length: 12 }, () => []);
      const board = D.pos.map((pos, i) => ({ i, pos, k: D.key[i] * Math.exp(0.15 * normal(r)) })).sort((x, y) => y.k - x.k);
      for (let rd = 0; rd < 18; rd++) for (let k = 0; k < 12; k++) { const t = teams[rd % 2 ? 11 - k : k]; const j = board.findIndex((p) => t.filter((q) => q.pos === p.pos).length < cap[p.pos]); if (j >= 0) t.push(...board.splice(j, 1)); }
      for (const W of D.weeks) {
        const by = new Map(W.rows.map((x) => [x[0], x]));
        const boosted = F.tep ? new Map(applyTePremium({ rows: W.rows.map((x) => ({ id: x[0], pos: D.pos[x[0]], proj: x[1], rec: null })) }, F.tep).rows.map((q) => [q.id, q.proj])) : null;
        for (const t of teams) {
          const P = t.filter((p) => by.has(p.i)).map((p) => ({ playerId: p.i, positions: [p.pos], startable: true, x: by.get(p.i), pos: p.pos }));
          const run = (key) => { const s = optimizeLineup(P, F.slots, { rankOf: (q) => -key(q) }).starters.filter((q) => q.player); return { pts: s.reduce((z, q) => z + F.act(q.player.x, q.player.pos), 0), ids: s.map((q) => q.player.playerId).sort().join() }; };
          const half = run((q) => q.x[1]), app = boosted ? run((q) => boosted.get(q.playerId)) : half, fit = run((q) => F.fit(q.x, q.pos));
          a.n++; a.half += half.pts; a.app += app.pts; a.fit += fit.pts; a.changed += app.ids !== fit.ids;
        }
      }
    }
    for (const k of ['half', 'app', 'fit']) a[k] /= a.n; S7.push(a);
  }
  const m = (k, R = S7) => R.reduce((s, x) => s + x[k], 0) / R.length; const r = rng(3);
  const ci = (p, q) => { const v = Array.from({ length: 4000 }, () => { const R = S7.map(() => S7[Math.floor(r() * S7.length)]); return m(p, R) - m(q, R); }).sort((x, y) => x - y); return [+v[100].toFixed(2), +v[3899].toFixed(2)]; };
  const n = S7.reduce((s, x) => s + x.n, 0);
  out.push({ league: name, teamWeeks: n, pointsWithTheAppsOrder: +m('app').toFixed(2), rightScoringMinusApp: +(m('fit') - m('app')).toFixed(2), ci95: ci('fit', 'app'), lineupDiffersPct: +(100 * S7.reduce((s, x) => s + x.changed, 0) / n).toFixed(1), appPremiumMinusNoPremium: F.tep ? +(m('app') - m('half')).toFixed(2) : null, ci95Premium: F.tep ? ci('app', 'half') : null });
}
console.table(out.map(({ ci95, ci95Premium, ...x }) => ({ ...x, ci: ci95.join('..'), ciPrem: ci95Premium?.join('..') })));
writeFileSync(new URL('./results/weekly_scoring.json', import.meta.url), JSON.stringify({ _meta: { label: 'REAL results 2020-2026, SYNTHETIC rosters, stand-in projections', caveat: 'Projections are rebuilt from weekly positional consensus rank, not PlayerProfiler files. 7 seasons; intervals resample seasons.' }, rows: out }, null, 1));
