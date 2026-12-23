// REAL weeks: does the line-up with the highest chance to win beat the line-up with the highest projection?
// node exp/winprob_real.mjs deal_sf 5 | deal_1qb 3 | real_2020 1      (dump, opponents per team and week)
import { maxWin } from '../winprob.mjs';
import { optimalLineup } from '../../shared/js/lineup.mjs';
import { read, players, ratioCi, save } from './lib.mjs';
import { normCdf } from '../winprob.mjs';

const [name = 'deal_sf', K = '3'] = process.argv.slice(2), D = read(name);
const EDGES = [-30, -20, -10, 0, 10, 20], LABEL = ['underdog by 30 or more', 'underdog by 20 to 30', 'underdog by 10 to 20', 'underdog by 0 to 10', 'favourite by 0 to 10', 'favourite by 10 to 20', 'favourite by 20 or more'];
const layout = ([qb, rb, wr]) => ['QB', ...Array(rb).fill('RB'), ...Array(wr).fill('WR'), 'TE', ...Array(10 - 2 - rb - wr - (qb - 1)).fill('FLEX'), ...(qb > 1 ? ['SUPER_FLEX'] : [])];
const cell = () => ({ n: 0, differ: 0, moves: 0, pred: 0, real: 0, smooth: 0, given: 0, realPts: 0, flips: 0 });
const W = [], t0 = Date.now();
for (const w of D.weeks) {
  const P = players(w), cells = [...EDGES, 0].map(cell);
  for (let L = 0; L * 12 < w.teams.length; L++) {
    const slots = D.slots || layout(w.layout[L]);
    const T = w.teams.slice(L * 12, L * 12 + 12).map((t) => t.map((i) => P[i])), S = T.map((t) => optimalLineup(t, slots, (p) => p.mean).starters.map((s) => s.player).filter(Boolean));
    const pts = (s) => s.reduce((a, p) => a + p.pts, 0);
    for (let t = 0; t < 12; t++) for (let k = 1; k <= +K; k++) {
      const o = (t + k * (1 + (w.week + L) % 2 * 4) + (k > 6 ? 1 : 0)) % 12;
      if (o === t || S[t].length < slots.length - 1) continue;
      const r = maxWin(T[t], slots, S[o]), d = r.plain.mean - S[o].reduce((a, p) => a + p.mean, 0);
      let b = 0; while (b < EDGES.length && d >= EDGES[b]) b++;
      const c = cells[b]; c.n++;
      if (!r.changes) continue;
      const a = pts(r.plain.players), z = pts(r.win.players), h = pts(S[o]), v = (x) => (x > h ? 1 : x < h ? 0 : 0.5);
      c.differ++; c.moves += r.changes; c.pred += r.gain; c.given += r.pointsGivenUp; c.realPts += z - a; c.real += v(z) - v(a); c.flips += v(z) !== v(a) ? 1 : 0;
      // same comparison with the players both line-ups share replaced by what the model expects of them (less noise)
      const both = new Set(r.win.players.filter((p) => r.plain.players.includes(p))), out = r.plain.players.filter((p) => !both.has(p)), inn = r.win.players.filter((p) => !both.has(p));
      const m = [...both].reduce((q, p) => q + p.mean, 0) - S[o].reduce((q, p) => q + p.mean, 0), sd = Math.sqrt([...both, ...S[o]].reduce((q, p) => q + p.sd ** 2, 0));
      c.smooth += normCdf((m + pts(inn)) / sd) - normCdf((m + pts(out)) / sd);
    }
  }
  W.push({ season: w.season, week: w.week, cells });
}
const table = (pick) => {
  const rows = (f) => W.map((x) => { const c = x.cells.filter((_, i) => pick(i)); return { season: x.season, week: x.week, n: c.reduce((a, q) => a + q.n, 0), s: c.reduce((a, q) => a + q[f], 0) }; }).filter((r) => r.n);
  const tot = (f) => rows(f).reduce((a, r) => a + r.s, 0), n = rows('n').reduce((a, r) => a + r.n, 0), dif = tot('differ');
  return { matchups: n, shareDifferent: dif / n, playersMovedWhenDifferent: tot('moves') / dif, promisedWinPctPoints: 100 * tot('pred') / n, promisedWhenDifferent: 100 * tot('pred') / dif, realWinPctPoints: ratioCi(rows('real'), 100),
    realSmoothed: ratioCi(rows('smooth'), 100), projectedPointsGivenUp: tot('given') / n, realPointsChange: ratioCi(rows('realPts')), resultFlippedPer1000: 1000 * tot('flips') / n };
};
const all = table(() => true);
save(`winprob_${name}`, { _meta: { label: name === 'real_2020' ? 'REAL rosters, players, points and scoring (one season: resampled by week)' : 'REAL players, ranks and points; SYNTHETIC rosters dealt from dated consensus',
  question: 'highest chance to win against highest projection, opponent plays his highest projection', units: 'percentage points of win probability per matchup; wins = 14 matchups', seasons: [...new Set(W.map((x) => x.season))] },
  all, winsPerSeason: { promised: 0.14 * all.promisedWinPctPoints, real: ratioCi(W.map((x) => ({ season: x.season, week: x.week, n: x.cells.reduce((a, q) => a + q.n, 0), s: x.cells.reduce((a, q) => a + q.real, 0) })), 14),
    smoothed: ratioCi(W.map((x) => ({ season: x.season, week: x.week, n: x.cells.reduce((a, q) => a + q.n, 0), s: x.cells.reduce((a, q) => a + q.smooth, 0) })), 14) },
  byMargin: Object.fromEntries(LABEL.map((l, i) => [l, table((j) => j === i)])) });
const f = (c) => `${c.pooled.toFixed(3)} [${(c.lo ?? c.weekLo).toFixed(3)}, ${(c.hi ?? c.weekHi).toFixed(3)}]`;
console.log(name, 'n', all.matchups, 'differ', all.shareDifferent.toFixed(3), 'promised', all.promisedWinPctPoints.toFixed(3), 'real', f(all.realWinPctPoints), 'smooth', f(all.realSmoothed), 'pts', f(all.realPointsChange), ((Date.now() - t0) / 1000).toFixed(0) + 's');
LABEL.forEach((l, i) => { const c = table((j) => j === i); console.log(' ', l.padEnd(26), String(c.matchups).padStart(6), 'differ', c.shareDifferent.toFixed(2), 'promised', c.promisedWinPctPoints.toFixed(2), 'real', f(c.realWinPctPoints), 'smooth', f(c.realSmoothed)); });
