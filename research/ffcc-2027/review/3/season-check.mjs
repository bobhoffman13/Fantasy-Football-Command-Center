// Sleeper-shaped synthetic seasons with a known truth: which week is finished, who is told to rebuild, are the odds honest?
//   FFCC_COPIES=/tmp/review3 node review/3/season-check.mjs
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { rng, normal, shuffle } from '../../shared/js/prng.mjs';
import { writeFileSync } from 'node:fs';
const load = async (v) => { const m = (f) => import(pathToFileURL(join(process.env.FFCC_COPIES, v, 'js/lib', f)).href); return { plan: await m('actionplan.js'), po: await m('playoffs.js'), sim: await m('playoffsim.js') }; };
const base = await load('base'), fixed = await load('fixed');
function season(r, { n = 12, median = 0, start = 1, spots = 6, end = 14, trueSd = 8, weekSd = 22 }) { // every week: pairs and points; an odd team out has no opponent
  const mu = Array.from({ length: n }, () => 110 + trueSd * normal(r)), weeks = {}, played = [];
  let order = shuffle(r, [...Array(n + (n & 1)).keys()]); const m = order.length;
  for (let w = start; w <= end; w++) {
    const k = (w - start) % (m - 1); if (w > start && k === 0) order = shuffle(r, order); const c = [order[0], ...order.slice(1).slice(k), ...order.slice(1, 1 + k)], pts = mu.map((x) => Math.round((x + weekSd * normal(r)) * 100) / 100), pairs = [];
    for (let i = 0; i < m / 2; i++) { const a = c[i], b = c[m - 1 - i]; if (a < n && b < n) pairs.push([a, b]); }
    played.push({ w, pairs, pts });
  }
  const at = (week) => { // everything Sleeper knows after `week` finished weeks
    const rec = mu.map(() => ({ wins: 0, losses: 0, ties: 0, pf: 0 }));
    for (const { w, pairs, pts } of played) { const done = w <= week; weeks[w] = pairs.flatMap(([a, b], i) => [a, b].map((t) => ({ roster_id: t + 1, matchup_id: i + 1, points: done ? pts[t] : 0 }))).concat(n & 1 ? [...Array(n).keys()].filter((t) => !pairs.flat().includes(t)).map((t) => ({ roster_id: t + 1, matchup_id: null, points: done ? pts[t] : 0 })) : []);
      if (!done) continue; for (const [a, b] of pairs) { const [x, y] = pts[a] >= pts[b] ? [a, b] : [b, a]; rec[x].wins++; rec[y].losses++; } pts.forEach((p, t) => { rec[t].pf += p; });
      if (median) { const o = [...pts.keys()].sort((x, y) => pts[y] - pts[x]); o.forEach((t, i) => { if (i < Math.floor(n / 2)) rec[t].wins++; else rec[t].losses++; }); } }
    const rosters = rec.map((x, t) => ({ roster_id: t + 1, owner_id: `u${t + 1}`, settings: { wins: x.wins, losses: x.losses, ties: 0, fpts: Math.floor(x.pf), fpts_decimal: Math.round(100 * (x.pf % 1)) } }));
    return { league: { settings: { playoff_teams: spots, playoff_week_start: end + 1, league_average_match: median, start_week: start } }, rosters, matchupsByWeek: structuredClone(weeks) };
  };
  const table = (s) => s.rosters.map((x) => ({ ownerId: x.owner_id, rosterId: x.roster_id, wins: x.settings.wins, losses: x.settings.losses, ties: 0, pf: x.settings.fpts + x.settings.fpts_decimal / 100 })).sort((a, b) => b.wins - a.wins || b.pf - a.pf);
  return { at, table, made: new Set(table(at(end)).slice(0, spots).map((x) => x.ownerId)) };
}
const res = {}, r = rng(77), all = { weeksChecked: 0, wrongInTodaysApp: 0, wrongInRepairedApp: 0 };
// 1. Which week is finished?
for (const n of [8, 9, 10, 11, 12, 14]) for (const median of [0, 1]) for (const start of [1, 3]) { const bad = { base: 0, fixed: 0 }; let c = 0; for (let k = 0; k < 6; k++) { const s = season(r, { n, median, start, spots: 4 }); for (let w = start; w <= 14; w++) { c++; for (const [v, A] of [['base', base], ['fixed', fixed]]) if (A.po.buildSeasonModel(s.at(w)).completedWeeks !== w) bad[v]++; } } all.weeksChecked += c; all.wrongInTodaysApp += bad.base; all.wrongInRepairedApp += bad.fixed; if (bad.base || bad.fixed) (res.finishedWeekWrong ??= {})[`${n} teams, median ${median}, starts week ${start}`] = `base ${bad.base}, fixed ${bad.fixed} of ${c}`; }
res.finishedWeek = all;
// 2. "Rebuilding: this year is gone": how many of those teams still reach the play-offs?
for (const median of [0, 1]) for (const [v, A] of [['base', base], ['fixed', fixed]]) { const q = rng(5); let told = 0, still = 0, leagues = 0; const teams = new Set(); for (let k = 0; k < 3000; k++) { const s = season(q, { median }); for (let w = 8; w <= 13; w++) { const t = s.table(s.at(w - 1)); for (const x of t) { const p = A.plan.leaguePosture({ isDynasty: true, standings: t, myOwnerId: x.ownerId, playoffSpots: 6, week: w, inSeason: true, playoffWeekStart: 15 }); if (p.key === 'rebuilding') { told++; if (s.made.has(x.ownerId)) still++; } } } }
  (res.rebuilding ??= {})[`${median ? 'median league' : 'normal league'}, ${v}`] = { told, stillMadeIt: +(100 * still / told).toFixed(1) + '%' }; }
// 3. Honest odds? Predicted against what happened, by my own seasons (true spread between teams 8 points, weekly spread 22).
for (const [v, A] of [['base', base], ['fixed', fixed]]) { const q = rng(9), rows = []; for (let k = 0; k < 260; k++) { const s = season(q, {}); for (const w of [3, 7]) { const m = A.po.buildSeasonModel(s.at(w)), o = A.sim.simulatePlayoffs(m, { iterations: 400, seed: k }); for (const t of m.teams) rows.push([w, o.byRoster[t.rosterId].playoffPct / 100, s.made.has(t.ownerId) ? 1 : 0]); } }
  for (const w of [3, 7]) { const x = rows.filter((z) => z[0] === w), mean = (a, i) => a.reduce((s, z) => s + z[i], 0) / a.length, hi = x.filter((z) => z[1] >= 0.85), lo = x.filter((z) => z[1] <= 0.15); (res.odds ??= {})[`after week ${w}, ${v}`] = { brier: +(x.reduce((s, z) => s + (z[1] - z[2]) ** 2, 0) / x.length).toFixed(4), 'said 85% or more': `${(100 * mean(hi, 1)).toFixed(0)}% said, ${(100 * mean(hi, 2)).toFixed(0)}% came true (n ${hi.length})`, 'said 15% or less': `${(100 * mean(lo, 1)).toFixed(0)}% said, ${(100 * mean(lo, 2)).toFixed(0)}% came true (n ${lo.length})` }; } }
console.log(JSON.stringify(res, null, 1));
