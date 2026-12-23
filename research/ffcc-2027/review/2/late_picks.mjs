// Fault 1: on the adapter's path a late-round pick is said to gain several times its own price in a year. No names. node review/2/late_picks.mjs [invented]
// "invented" uses the lab's own invented league (adapter/run.mjs, seed 1, week 9), so it runs without the data in /tmp.
import { params } from '../../adapter/run.mjs';
import { sleeperApp } from '../../adapter/sleeper.mjs';
import { toLab } from '../../adapter/adapter.mjs';
import { picks } from '../../b-valuation/params.mjs';
import { createPicks } from '../../c-picks/picks.mjs';
import { deskFor } from '../../d-trades/node.mjs';
import { findTrades, isPick } from '../../d-trades/trades.mjs';
let runs; const mean = (l) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length);
if (process.argv[2] === 'invented') runs = [1, 2, 3, 4].map((seed) => { const app = sleeperApp('dynastySfTep', { seed, week: 9 }).app; app.pickRows = []; const lab = toLab(app, params), board = createPicks({ params: picks, ...lab.board }); return { lab, D: deskFor(lab, { ...lab.desk, sims: 200, pickValue: board.pickValue }) }; });
else { const { build, desk, world } = await import('./league.mjs'); runs = [1, 2].map((seed) => desk(build(world(2026), { seed, stage: 'week9' }), { me: 9, sims: 200 })); }
const D = runs[0].D, rows = {}; for (const { D } of runs) for (const t of D.L.teams) for (const a of t.picks) { const w = D.worth(a); (rows[`${a.season} round ${a.round}`] ??= []).push([w.price, w.gap, w.later, w.engine.market.value, w.engine.longTerm.price12]); }
console.log('average pick       price on the rank curve | what it adds to "next-year value" | times its price || engine: today, in a year (consensus scale)');
for (const [k, l] of Object.entries(rows).sort()) { const m = [0, 1, 2, 3, 4].map((i) => mean(l.map((x) => x[i]))); console.log(k.padEnd(18), m[0].toFixed(0).padStart(6), '|', m[1].toFixed(0).padStart(6), '|', (m[1] / m[0]).toFixed(1).padStart(5), '||', m[3].toFixed(0).padStart(5), m[4].toFixed(0).padStart(6)); }
const all = D.L.universe.players.filter((p) => D.owner.has(p.id) && ['QB', 'RB', 'WR', 'TE'].includes(p.pos)).map((p) => D.worth(p.id)); console.log('average owned player', mean(all.map((w) => w.gap / w.price)).toFixed(2), 'times its price');
let n = 0, late = 0, share = []; for (const r of runs) for (const t of r.D.L.teams) { const E = deskFor(r.lab, { ...r.D.opts, me: t.rosterId, sims: 100 }); for (const x of findTrades(E, { goals: ['later'], show: 5 })) { const g = x.sides[t.rosterId], l = [...g.gets].filter((a) => isPick(a) && a.round >= 3).map((a) => E.worth(a).gap).reduce((a, b) => a + b, 0); n++; if (l > 0) late++; share.push(l / g.longTerm.price12); } }
console.log(`proposals "more value for next year", every team, top five: ${n}; with a third or fourth round pick coming in: ${late} (${Math.round(100 * late / n)}%); those picks supply ${Math.round(100 * mean(share))}% of the promised gain on average`);
