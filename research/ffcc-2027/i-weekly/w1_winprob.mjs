// W1 (REAL players, projections and points; SYNTHETIC rosters): does the lineup with the highest win chance beat the one with the
// highest projection? Opponents always play their highest projection. Inactive players are known (that question belongs to W2).
//   static   chosen once before the week, exact under the model (weekly-engine.mjs bestForWin)
//   live     the same choice repeated at every kickoff, using the final scores of games that are over
//   boomBust static, but every player gets his own past volatility (the popular version)
//   ceilFloor  underdog: highest total ceiling (90th percentile), favourite: highest total floor (10th percentile)
//   tieBreak   the same, but only among lineups within 1 projected point of the best
//   node research/ffcc-2027/i-weekly/w1_winprob.mjs [leagues=24] [liveLeagues=12]
import { makeWeeklyEngine, flexOrder, MIN } from './weekly-engine.mjs';
import { optimalLineup } from '../shared/js/lineup.mjs';
import { loadLeagues, eachLeagueWeek, player, DIST, ratioCI, add, save } from './lib-data.mjs';

const LEAGUES = Number(process.argv[2] || 24), LIVE = Number(process.argv[3] || 12), OFFSETS = [1, 4, 6];
const W = makeWeeklyEngine(DIST), D = loadLeagues();
const EDGES = [0, 0.2, 0.35, 0.5, 0.65, 0.8, 1.0001], NAMES = ['big underdog (<20%)', 'underdog (20-35%)', 'slight underdog (35-50%)', 'slight favourite (50-65%)', 'favourite (65-80%)', 'big favourite (>80%)'];
const bucket = (p) => EDGES.findIndex((e, i) => p >= e && p < EDGES[i + 1]);
const q = (pos, lv) => { const s = DIST.pos[pos].shape; return s.zQuantiles[s.zLevels.indexOf(lv)]; };
const ceil = (p) => p.proj + W.spread(p) * q(p.pos, 0.9), floor = (p) => Math.max(0, p.proj + W.spread(p) * q(p.pos, 0.1));
const sum = (set, f) => set.reduce((a, p) => a + f(p), 0), real = (set) => sum(set, (p) => p.actual);
const win = (x, y) => (x > y ? 1 : x === y ? 0.5 : 0);
const same = (a, b) => a.length === b.length && a.every((p) => b.includes(p));

// Follow the week: at each kickoff, re-choose the unlocked places for the best win chance given final scores so far.
function liveChoice(mine, opp, slots) {
  const times = [...new Set(mine.map((p) => p.kickoff))].sort((a, b) => a - b);
  const locked = new Map(); let changed = 0;
  for (const t of times) {
    const over = (p) => p.kickoff <= t - 180 * MIN;
    const pool = mine.filter((p) => locked.has(p) || p.kickoff >= t).map((p) => { const o = locked.has(p) ? { ...p, slot: locked.get(p) } : { ...p }; if (locked.has(p) && over(p)) o.points = p.actual; o.src = p; return o; });
    if (locked.size === slots.length) break;
    const g = W.bestForWin(pool, slots, opp.map((p) => (over(p) ? { ...p, points: p.actual } : p)));
    if (g.differs) changed++;
    const seats = flexOrder(g.win.starters, slots);
    seats.forEach((s, i) => { if (s.player && s.player.kickoff === t && !locked.has(s.player.src)) locked.set(s.player.src, i); });
  }
  return { set: [...locked.keys()], changed };
}

const out = { _meta: { label: 'REAL players, dated consensus projections and real points; SYNTHETIC rosters (12-team leagues drafted from preseason consensus, managed weekly)',
  seasons: '2020 week 6 to 2026 week 15, weeks 1 to 17', projection: 'consensus-implied points, curve from earlier seasons only (2020 in-sample)', model: 'spread, skew and correlations from shared/params/weekly_dist.json. They were estimated on the same seasons, which flatters the win-chance method.',
  interval: '95%, delete-one-season jackknife with a t distribution (7 seasons)', opponents: 'highest projection, inactives known', gainUnit: 'percentage points of win rate, chosen rule minus highest projection' } };
for (const shape of Object.keys(D.shapes)) {
  const { slots, tep } = D.shapes[shape], t0 = Date.now();
  const rules = ['static', 'live', 'boomBust', 'ceilFloor', 'tieBreak'];
  const acc = {}; for (const r of rules) acc[r] = Array.from({ length: 7 }, () => ({ gain: new Map(), differ: new Map(), model: new Map(), cost: new Map(), pts: new Map(), rec: [0, 0] }));
  const cal = Array.from({ length: 10 }, () => [0, 0, 0]); let checked = 0, matchups = 0, maxChecked = 0, inexact = 0; const margins = [];
  eachLeagueWeek(D, shape, ({ season, league, rosters }) => {
    const P = rosters.map((x) => x.map((i) => ({ ...player(D, i, tep), pPlay: 1 })).filter((p) => p.played));   // inactives are known here
    const vol = P.map((ps) => ps.map((p) => ({ ...p, sd: W.spread(p) * D.col.vol[p.id], src: p })));
    const best = P.map((ps) => { const n = W.nearBest(ps, slots, 1.0), sets = n.list.map((c) => c.set.map((i) => n.pool[i])); return { m: sets[0], near: sets }; });
    const extra = P.map((ps, t) => { const full = (f) => optimalLineup(ps, slots, f).starters.filter((s) => s.player).map((s) => s.player), top = (f) => best[t].near.reduce((a, s) => (sum(s, f) > sum(a, f) + 1e-9 ? s : a)); return { C: full(ceil), F: full(floor), tc: top(ceil), tf: top(floor) }; });
    for (const off of OFFSETS) for (let a = 0; a < 12; a++) {
      const b = (a + off) % 12, opp = best[b].m, g = W.bestForWin(P[a], slots, opp), pm = g.projection.p, k = bucket(pm), under = pm < 0.5;
      matchups++; checked += g.checked; maxChecked = Math.max(maxChecked, g.checked); inexact += !g.exact; if (matchups % 7 === 0) margins.push(Math.abs(g.projection.margin));
      const base = g.projection.starters, y = real(opp), wm = win(real(base), y);
      const c = cal[Math.min(9, Math.floor(pm * 10))]; c[0] += pm; c[1] += wm; c[2]++;
      const vb = vol[b].filter((p) => opp.includes(p.src)), gv = W.bestForWin(vol[a], slots, vb);
      const chosen = { static: g.win.starters, boomBust: gv.win.starters.map((p) => p.src), ceilFloor: under ? extra[a].C : extra[a].F, tieBreak: under ? extra[a].tc : extra[a].tf };
      if (league < LIVE && off !== 6) chosen.live = liveChoice(P[a], opp, slots).set;
      for (const r of rules) {
        const s = chosen[r]; if (!s) continue;
        const d = !same(s, base), dg = d ? win(real(s), y) - wm : 0, mod = d ? (r === 'live' ? NaN : W.versus(s, opp).p - pm) : 0, dp = d ? real(s) - real(base) : 0, cost = d ? sum(base, (p) => p.proj) - sum(s, (p) => p.proj) : 0;
        for (const z of [k, 6]) { const x = acc[r][z]; add(x.gain, season, dg); add(x.differ, season, d ? 1 : 0); add(x.model, season, mod); add(x.cost, season, cost, d ? 1 : 0); add(x.pts, season, dp); if (dg > 0) x.rec[0]++; else if (dg < 0) x.rec[1]++; }
      }
    }
  }, { leagues: LEAGUES });
  margins.sort((a, b) => a - b);
  const R = { matchups, medianAbsMargin: margins[margins.length >> 1], averageLineupsChecked: checked / matchups, maxLineupsChecked: maxChecked, searchCapReached: inexact, calibration: cal.map((c, i) => ({ band: `${i * 10}-${i * 10 + 10}%`, n: c[2], predicted: c[2] ? 100 * c[0] / c[2] : null, actual: c[2] ? 100 * c[1] / c[2] : null })), rules: {} };
  for (const r of rules) R.rules[r] = [...NAMES, 'all'].map((name, i) => { const x = acc[r][i]; return { group: name, n: ratioCI(x.gain).n, lineupDiffersPct: ratioCI(x.differ, 100).mean, modelGain: ratioCI(x.model, 100).mean, actualGain: ratioCI(x.gain, 100), projectedPointsGivenUpWhenDifferent: ratioCI(x.cost).mean, actualPointsChange: ratioCI(x.pts), resultsFlippedToWin: x.rec[0], resultsFlippedToLoss: x.rec[1] }; });
  out[shape] = R;
  const f = (x) => (x == null || Number.isNaN(x) ? '-' : x.toFixed(3));
  console.log(`\n${shape}: ${matchups} matchups, ${((Date.now() - t0) / 1000).toFixed(0)} s, median |margin| ${f(R.medianAbsMargin)}, lineups checked avg ${f(R.averageLineupsChecked)} max ${maxChecked}, capped ${inexact}`);
  console.log('calibration', R.calibration.map((c) => `${f(c.predicted)}>${f(c.actual)}(${c.n})`).join('  '));
  for (const r of rules) for (const x of R.rules[r]) console.log(r.padEnd(10), x.group.padEnd(27), String(x.n).padStart(7), 'differs%', f(x.lineupDiffersPct), 'model', f(x.modelGain), 'actual', f(x.actualGain.mean), `[${f(x.actualGain.lo)}, ${f(x.actualGain.hi)}]`, 'cost', f(x.projectedPointsGivenUpWhenDifferent), 'pts', f(x.actualPointsChange.mean), `flips +${x.resultsFlippedToWin}/-${x.resultsFlippedToLoss}`);
}
if (LEAGUES >= 24) save('w1_winprob', out); else console.log('small run: results not saved');
