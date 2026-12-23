// Is the playoff simulator's score model (independent normals, pooled SD, 3 prior weeks) calibrated?
// REAL weekly points 2021-2026, SYNTHETIC rosters: 12-team Superflex drafts from the real September
// dynasty ranks, lineups set each week by the app's optimizer from real weekly consensus ranks.
// The app's own simulatePlayoffs() is asked for odds after 4, 7 and 10 weeks of a 13-week season;
// the rest of the season then really happens. Same for next week's head-to-head win chance.
//   run exp_lineup_source.py first, then: node research/ffcc-2027/a-audit/core/exp-playoff-calibration.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { optimizeLineup, weeklyRankOf } from '../../../../js/lib/lineup.js';
import { buildSeasonModel, currentStandings } from '../../../../js/lib/playoffs.js';
import { simulatePlayoffs, buildScoreModel, winProbability, normalCdf } from '../../../../js/lib/playoffsim.js';
import { rng, normal, hashSeed } from '../../shared/js/prng.mjs';

const LEAGUES = Number(process.env.LEAGUES || 40), WEEKS = 13, SPOTS = 6, N = 12;
const SLOTS = ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX', 'FLEX', 'SUPER_FLEX'], CAP = { QB: 4, RB: 10, WR: 12, TE: 4 };
const PRIORS = [0, 3, 6, 10, 15, 25];
const games = [], odds = [], within = [], between = [];

// Candidate correction: the same simulation, but each run first draws every team's true mean from what the
// weeks played so far leave open: mean ~ N(shrunk mean, sd^2 / (weeks + prior)).
function simulateWithUnknownStrength(m, prior, iterations, r, spread = 1) {
  const n = m.teams.length, sm = buildScoreModel(m), sd = sm.sd, made = new Float64Array(n);
  const info = m.teams.map((t) => { const h = m.history[t.rosterId], k = h.length, raw = h.reduce((s, v) => s + v, 0) / k; return { mu: (raw * k + sm.leagueMean * prior) / (k + prior), se: spread * sd / Math.sqrt(k + prior) }; });
  const ix = new Map(m.teams.map((t, i) => [t.rosterId, i])), G = m.remainingWeeks.map((w) => m.schedule.filter((g) => g.week === w).map((g) => [ix.get(g.a), ix.get(g.b)]));
  const w = new Float64Array(n), p = new Float64Array(n), s = new Float64Array(n), mu = new Float64Array(n);
  for (let it = 0; it < iterations; it++) {
    for (let i = 0; i < n; i++) { w[i] = m.teams[i].wp / 2; p[i] = m.teams[i].pf; mu[i] = info[i].mu + info[i].se * normal(r); }
    for (const g of G) { for (let i = 0; i < n; i++) { s[i] = mu[i] + sd * normal(r); p[i] += s[i]; } for (const [a, b] of g) w[s[a] >= s[b] ? a : b]++; }
    [...w.keys()].sort((a, b) => w[b] - w[a] || p[b] - p[a]).slice(0, m.spots).forEach((i) => { made[i]++; });
  }
  return made.map((x) => x / iterations);
}

for (let season = 2021; season <= 2026; season++) {
  const S = JSON.parse(readFileSync(`/tmp/a-core/lineups/${season}.json`));
  const weeks = S.weeks.slice(0, WEEKS); if (weeks.length < WEEKS) continue;
  for (let L = 0; L < LEAGUES; L++) {
    const r = rng(hashSeed('cal', season, L));
    const board = S.pos.map((pos, i) => ({ i, pos, rank: S.pre['dynasty-op'][i] })).filter((p) => p.rank != null).map((p) => ({ ...p, key: Math.log(p.rank) + 0.35 * normal(r) })).sort((a, b) => a.key - b.key);
    const teams = Array.from({ length: N }, () => []);
    for (let rd = 0; rd < 24; rd++) for (let k = 0; k < N; k++) { const t = teams[rd % 2 ? N - 1 - k : k]; const j = board.findIndex((p) => t.filter((q) => q.pos === p.pos).length < CAP[p.pos]); if (j >= 0) t.push(...board.splice(j, 1)); }
    const pts = weeks.map((W) => teams.map((t) => {
      const P = t.map((p) => { const x = W.rows[p.i]; return { playerId: p.i, positions: [p.pos], rank: x[1], weekly: x[4] != null ? { rank: x[4] } : null, pts: x[5], startable: !x[6] && !x[7] }; });
      return optimizeLineup(P, SLOTS, { rankOf: weeklyRankOf }).starters.reduce((s, q) => s + (q.player?.pts || 0), 0);
    }));
    const order = Array.from({ length: N }, (_, i) => i).sort(() => r() - 0.5);
    const sched = weeks.map((_, w) => { const a = order.slice(1), k = w % (N - 1), rot = [order[0], ...a.slice(k), ...a.slice(0, k)]; return Array.from({ length: N / 2 }, (_, m) => [rot[m], rot[N - 1 - m]]); });
    const league = { settings: { playoff_teams: SPOTS, playoff_week_start: WEEKS + 1 } };
    const modelAt = (done) => {
      const rec = teams.map(() => ({ w: 0, l: 0, pf: 0 })); const by = {};
      sched.forEach((g, w) => { by[w + 1] = g.flatMap(([a, b], m) => { if (w < done) { rec[pts[w][a] > pts[w][b] ? a : b].w++; rec[pts[w][a] > pts[w][b] ? b : a].l++; rec[a].pf += pts[w][a]; rec[b].pf += pts[w][b]; } return [{ roster_id: a + 1, matchup_id: m + 1, points: w < done ? pts[w][a] : 0 }, { roster_id: b + 1, matchup_id: m + 1, points: w < done ? pts[w][b] : 0 }]; }); });
      return buildSeasonModel({ league, rosters: rec.map((x, i) => ({ roster_id: i + 1, owner_id: `u${i}`, settings: { wins: x.w, losses: x.l, ties: 0, fpts: Math.floor(x.pf), fpts_decimal: Math.round((x.pf % 1) * 100) } })), matchupsByWeek: by, nameFor: () => '' });
    };
    const made = new Set(currentStandings(modelAt(WEEKS)).slice(0, SPOTS).map((t) => t.rosterId));
    for (const done of [4, 7, 10]) {
      const m = modelAt(done), o = simulatePlayoffs(m, { iterations: 2000, seed: 1 });
      const u = simulateWithUnknownStrength(m, 6, 2000, r), p6 = simulateWithUnknownStrength(m, 6, 2000, r, 0), u3 = simulateWithUnknownStrength(m, 3, 2000, r);
      for (let i = 1; i <= N; i++) odds.push({ season, done, p: o.byRoster[i].playoffPct / 100, q: u[i - 1], p6: p6[i - 1], u3: u3[i - 1], y: +made.has(i) });
    }
    for (let done = 3; done < WEEKS; done++) {
      const m = modelAt(done), sm = buildScoreModel(m), all = m.teams.flatMap((t) => m.history[t.rosterId]), lm = all.reduce((s, v) => s + v, 0) / all.length;
      const raw = teams.map((_, i) => m.history[i + 1].reduce((s, v) => s + v, 0) / done);
      for (const [a, b] of sched[done]) {
        const y = +(pts[done][a] > pts[done][b]), g = { season, done, app: winProbability(sm.params[a + 1], sm.params[b + 1]), y };
        for (const k of PRIORS) g[`k${k}`] = normalCdf(((raw[a] - raw[b]) * done / (done + k)) / (sm.sd * Math.SQRT2));
        games.push(g); void lm;
      }
    }
    const mu = teams.map((_, i) => pts.reduce((s, w) => s + w[i], 0) / WEEKS), v = teams.map((_, i) => pts.reduce((s, w) => s + (w[i] - mu[i]) ** 2, 0) / (WEEKS - 1));
    const W2 = v.reduce((s, x) => s + x, 0) / N, gm = mu.reduce((s, x) => s + x, 0) / N;
    within.push(W2); between.push(mu.reduce((s, x) => s + (x - gm) ** 2, 0) / (N - 1) - W2 / WEEKS);
  }
}
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
const seasons = [...new Set(games.map((g) => g.season))], rr = rng(8);
const boot = (rows, fn) => { const by = seasons.map((s) => rows.filter((x) => x.season === s)); const v = Array.from({ length: 800 }, () => fn(seasons.flatMap(() => by[Math.floor(rr() * by.length)]))).sort((a, b) => a - b); return [+v[20].toFixed(4), +v[779].toFixed(4)]; };
const brier = (k) => (rows) => mean(rows.map((g) => (g[k] - g.y) ** 2));
const bins = (rows, key, edges) => edges.slice(1).map((hi, i) => { const x = rows.filter((g) => g[key] >= edges[i] && g[key] < hi); return x.length ? { range: `${edges[i]}-${Math.min(1, hi)}`, n: x.length, said: +mean(x.map((g) => g[key])).toFixed(3), happened: +mean(x.map((g) => g.y)).toFixed(3) } : null; }).filter(Boolean);
const E = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.01];
const w2 = mean(within), b2 = mean(between);
const result = {
  _meta: { label: 'REAL weekly points and dated consensus ranks; SYNTHETIC rosters and schedules', seasons, leaguesPerSeason: LEAGUES, caveat: 'Static drafted rosters set by consensus. Real leagues add trades, waivers and absent managers, so true team strength may spread more than here.' },
  teamWeekSd: +Math.sqrt(w2).toFixed(1), trueTeamSd: +Math.sqrt(b2).toFixed(1), impliedPriorWeeks: +(w2 / b2).toFixed(1),
  gameWin: { n: games.length, brierApp: +brier('app')(games).toFixed(4), brierCoinFlip: 0.25, ciAppMinusCoin: boot(games, (x) => brier('app')(x) - 0.25), byPriorWeeks: Object.fromEntries(PRIORS.map((k) => [k, +brier(`k${k}`)(games).toFixed(4)])), ciPrior10MinusPrior3: boot(games, (x) => brier('k10')(x) - brier('k3')(x)), bins: bins(games, 'app', E) },
  playoff: Object.fromEntries([4, 7, 10].map((d) => { const x = odds.filter((o) => o.done === d); return [`after ${d} of ${WEEKS} weeks`, { n: x.length, brier: +mean(x.map((o) => (o.p - o.y) ** 2)).toFixed(4), brierBaseRate: 0.25, bins: bins(x, 'p', E), oneChangeAtATime: Object.fromEntries([['prior 6 weeks, strength treated as known', 'p6'], ['prior 3 weeks, unknown strength drawn', 'u3'], ['prior 6 weeks, unknown strength drawn', 'q']].map(([label, k]) => [label, { brier: +mean(x.map((o) => (o[k] - o.y) ** 2)).toFixed(4), ciMinusApp: boot(x, (z) => mean(z.map((o) => (o[k] - o.y) ** 2 - (o.p - o.y) ** 2))), saidAbove90: (() => { const h = x.filter((o) => o[k] >= 0.9); return { n: h.length, said: +mean(h.map((o) => o[k])).toFixed(3), happened: +mean(h.map((o) => o.y)).toFixed(3), ciSaidMinusHappened: boot(h, (z) => mean(z.map((o) => o[k] - o.y))) }; })() }])), appSaidAbove90: { ciSaidMinusHappened: boot(x.filter((o) => o.p >= 0.9), (z) => mean(z.map((o) => o.p - o.y))), bySeason: Object.fromEntries(seasons.map((s) => { const h = x.filter((o) => o.p >= 0.9 && o.season === s); return [s, { n: h.length, said: +mean(h.map((o) => o.p)).toFixed(3), happened: +mean(h.map((o) => o.y)).toFixed(3) }]; })) }, withUnknownStrength: { brier: +mean(x.map((o) => (o.q - o.y) ** 2)).toFixed(4), ciMinusApp: boot(x, (z) => mean(z.map((o) => (o.q - o.y) ** 2 - (o.p - o.y) ** 2))), bins: bins(x, 'q', E) } }]; })),
};
console.log(JSON.stringify({ ...result, playoff: Object.fromEntries(Object.entries(result.playoff).map(([k, v]) => [k, { brier: v.brier, fix: v.withUnknownStrength.brier, ci: v.withUnknownStrength.ciMinusApp, low: [v.bins[0], v.withUnknownStrength.bins[0]], high: [v.bins.at(-1), v.withUnknownStrength.bins.at(-1)] }])) }, null, 1).slice(0, 6000));
writeFileSync(new URL('./results/playoff_calibration.json', import.meta.url), JSON.stringify(result, null, 1));
