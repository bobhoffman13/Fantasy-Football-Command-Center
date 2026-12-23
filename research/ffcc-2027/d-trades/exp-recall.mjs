// SYNTHETIC: how much does the quick search miss compared with looking at every trade?
// Run: node research/ffcc-2027/d-trades/exp-recall.mjs [seeds]   -> results/recall.json (about 4 minutes of CPU time)
// "Every trade": all packages of all assets inside the price window, line-up estimate with 1 point of slack, then the valuation engine on the best 3,000 per goal.
import { writeFileSync } from 'node:fs';
import { makeLeague } from '../shared/js/fixtures.mjs';
import { PRESETS } from '../shared/js/league.mjs';
import { deskFor } from './node.mjs';
import { findTrades, internals, twoTeam, keyOf, tradeKey } from './trades.mjs';

const seeds = Number(process.argv[2] || 6), { packages, scan, goalOf, fastState } = internals, cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
const small = (p, teams, bench) => { const r = p.roster_positions.filter((s) => !['BN', 'K', 'DEF'].includes(s)); return { ...p, total_rosters: teams, roster_positions: [...r, ...Array(bench).fill('BN')], settings: { ...p.settings, taxi_slots: 0, reserve_slots: 0, playoff_teams: Math.min(4, teams), num_teams: teams } }; };

function everything(D, goal, most, total, limit = 3000) {
  const F = fastState(D), all = [], stats = { pairs: 0, quick: 0 };
  for (const t of D.L.teams) if (t.rosterId !== D.me) {
    const j = t.rosterId, list = (g, r) => D.assetsOf(D.team.get(g)).map((a) => D.worth(a)).filter((w) => w.price > 0 && !(w.player && ['K', 'DEF'].includes(w.player.pos))).map((w) => ({ w, gain: F.gain(r, w.asset), loss: F.loss(g, w.asset) }));
    scan(D, j, goal, packages(D, list(D.me, j), D.me, j, most), packages(D, list(j, D.me), j, D.me, most), { total, minLevel: 1, slack: goal === 'now' ? 1 : 0.5 }, (gain, level, a, b) => { all.push({ gain, j, a: a.assets, b: b.assets, head: b.head }); if (all.length > 4e5) { all.sort((x, y) => y.gain - x.gain); all.length = 2e5; } }, stats);
  }
  const out = []; for (const c of all.sort((x, y) => y.gain - x.gain).slice(0, limit)) { const trade = twoTeam(D.me, c.j, c.a, c.b), v = D.judge(trade, goal); if (v && v.level >= 2 && !D.problems(trade).length) out.push({ gain: v.gain, quick: c.gain, head: c.head, j: c.j, key: tradeKey(trade) }); }
  return { list: out.sort((x, y) => y.gain - x.gain), stats, candidates: all.length };
}
const top = (l, n) => { const s = new Map(); for (const x of l) if (!s.has(x.head)) { s.set(x.head, x.gain); if (s.size >= n) break; } return s; };
const cases = [['6 teams, 14 players, up to 2 for 2', 'dynastySfTep', 6, 6, 2, 4], ['6 teams, 14 players, up to 2 for 2', 'dynasty1QbTep', 6, 6, 2, 4], ['6 teams, 14 players, up to 2 for 2', 'redraftHalf', 6, 6, 2, 4], ['4 teams, 12 players, up to 3 for 2 and 2 for 3', 'dynastySfTep', 4, 4, 3, 5], ['full league, up to 2 for 2', 'dynastySfTep', 0, 0, 2, 4], ['full league, up to 2 for 2', 'redraftHalf', 0, 0, 2, 4]];
const rows = [], corr = [];
for (const [name, preset, nt, bn, most, total] of cases) for (let seed = 1; seed <= (nt ? seeds : Math.ceil(seeds / 2)); seed++) {
  const L = makeLeague(nt ? small(PRESETS[preset], nt, bn) : preset, { seed: 100 + seed }), D = deskFor(L, { me: 1 + (seed % L.teams.length) });
  for (const goal of D.dynasty ? ['now', 'later'] : ['now']) {
    const ref = everything(D, goal, most, total); if (!ref.list.length) { rows.push({ name, preset, seed, goal, none: true, foundAnyway: findTrades(D, { goals: [goal], most, total, show: 40, rankBy: 'gain' }).length }); continue; }
    corr.push(...ref.list.slice(0, 400).map((x) => [x.quick, x.gain, goal])); const want = top(ref.list, 10), r = { name, preset, seed, goal, targets: want.size, best: ref.list[0].gain, exhaustiveQuick: ref.stats.quick };
    for (const size of [7, 9, 11, 14, 18]) { const st = {}, t = cpu(), f = findTrades(D, { goals: [goal], most, total, size, show: 60, repeat: 99, rankBy: 'gain', stats: st }), ms = cpu() - t, got = new Map(f.map((x) => [x.head, x.gain])); r[size] = { best: Math.min(1, (f[0]?.gain ?? 0) / ref.list[0].gain), recall10: [...want.keys()].filter((h) => got.has(h)).length / want.size, share: [...want].reduce((s, [h, g]) => s + Math.min(1, Math.max(0, (got.get(h) ?? 0) / g)), 0) / want.size, ms, quick: st.quick, exact: st.exact }; }
    rows.push(r);
  }
}
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length, groups = new Map(); for (const r of rows) { const k = `${r.name} | ${r.preset} | ${r.goal}`; groups.set(k, [...(groups.get(k) ?? []), r]); }
const boot = (l) => { let s = 5; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, m = Array.from({ length: 1000 }, () => mean(l.map(() => l[Math.floor(rnd() * l.length)]))).sort((a, b) => a - b); return [mean(l), m[25], m[974]].map((x) => +x.toFixed(3)); };
const table = {}; for (const [k, l] of groups) { const q = l.filter((r) => !r.none); table[k] = { leagues: l.length, withoutAnyTrade: l.length - q.length }; if (q.length) for (const size of [7, 9, 11, 14, 18]) table[k][`shortlist ${size}`] = { bestGainShare: boot(q.map((r) => r[size].best)), top10TargetsFound: boot(q.map((r) => r[size].recall10)), gainShareOfTop10: boot(q.map((r) => r[size].share)), cpuMs: Math.round(mean(q.map((r) => r[size].ms))), quickCandidates: Math.round(mean(q.map((r) => r[size].quick))), exact: Math.round(mean(q.map((r) => r[size].exact))) }; if (q.length) table[k].exhaustiveQuickCandidates = Math.round(mean(q.map((r) => r.exhaustiveQuick))); }
const pear = (g) => { const c = corr.filter((x) => x[2] === g), x = c.map((q) => q[0]), y = c.map((q) => q[1]), a = mean(x), b = mean(y); return { n: c.length, correlation: +(c.reduce((s, q) => s + (q[0] - a) * (q[1] - b), 0) / Math.sqrt(x.reduce((s, v) => s + (v - a) ** 2, 0) * y.reduce((s, v) => s + (v - b) ** 2, 0))).toFixed(3), meanAbsoluteDifference: +mean(c.map((q) => Math.abs(q[0] - q[1]))).toFixed(3) }; };
const all = rows.filter((r) => !r.none), overall = Object.fromEntries([7, 9, 11, 14, 18].map((s) => [`shortlist ${s}`, { bestGainShare: boot(all.map((r) => r[s].best)), top10TargetsFound: boot(all.map((r) => r[s].recall10)), gainShareOfTop10: boot(all.map((r) => r[s].share)), worstBestGainShare: +Math.min(...all.map((r) => r[s].best)).toFixed(3) }]));
writeFileSync(new URL('./results/recall.json', import.meta.url), JSON.stringify({ _meta: { label: 'SYNTHETIC', what: 'quick search against all trades in the price window; bestGainShare = best gain found / best gain that exists, top10TargetsFound = share of the ten best targets found', interval: '95%, leagues and goals resampled' }, overall, table, quickAgainstEngine: { now: pear('now') } }, null, 1));
console.log(JSON.stringify(overall, null, 0).replaceAll('},', '},\n')); for (const [k, v] of Object.entries(table)) console.log(k, v.leagues, v.withoutAnyTrade, JSON.stringify(v['shortlist 11'] ?? {}), 'all', v.exhaustiveQuickCandidates); console.log(pear('now'));
