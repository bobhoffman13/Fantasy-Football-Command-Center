// Second look, after the corrections: the page of every team in leagues that were not used before. Rows (with real names) go to /tmp only; the summary has no names.
// node review/2/second.mjs august 2021,2022,2023,2024,2025,2026 11,12 /tmp/rev2/s_august.json
// Switches: PQB=1 no partner is left with fewer than two starting quarterbacks; NEVER=0 the owner's own quarterback rule off; OWN=0.35 a noisy list of the owner, the market's order as `crowd`; MINP=0.5 the old lower limit; MID=1 middle teams keep the full limits.
import { writeFileSync } from 'node:fs';
import { build, desk, world, findTrades, isPick, keyOf } from './league.mjs';
import { played } from './arrived.mjs';
import { rng, hashSeed, normal } from '../../shared/js/prng.mjs';
const [stage = 'august', seasons = '2021,2022', seeds = '11', out = '', show = '5'] = process.argv.slice(2), E = process.env, rows = [], pages = [];
const curve = (r) => 10000 * ((r + 12) / 13) ** -1.333, NEXT = { 1: 858, 2: 334, 3: 198, 4: 146 }, men = (l) => l.filter((a) => !isPick(a)).map(keyOf), sum = (l, f) => l.reduce((q, a) => q + f(a), 0);
export function leagueOf(y, seed, stage) {
  const W = world(y), byPos = W.seasonal[stage], crowd = E.OWN ? new Map(['QB', 'RB', 'WR', 'TE'].flatMap((pos) => byPos[pos].map((i, x) => [i, { value: 1000 - x }]))) : null, r = rng(hashSeed('own', y, seed)), noise = new Map();
  const distort = E.OWN ? (rank, p, i) => { if (!noise.has(i)) noise.set(i, Math.exp(Number(E.OWN) * normal(r))); return rank * noise.get(i); } : null;
  const B = build(W, { seed, stage, crowd, distort }), later = W.dynasty.later ? new Map(W.dynasty.later.filter((i) => B.P[i]).map((i, k) => [i, k + 1])) : null, rookies = later ? [...later.keys()].filter((i) => B.P[i].drafted === y + 1) : [], worst = [...B.line].reverse(), dec = W.dynasty.december ? B.value('december') : null;
  const nextYear = (a) => (isPick(a) ? (Number(a.season) === y + 1 ? (rookies.length > 30 ? curve(later.get(rookies[(a.round - 1) * 12 + worst.indexOf(a.origRosterId)]) ?? 400) : NaN) : later ? NEXT[a.round] : NaN) : later ? curve(later.get(keyOf(a)) ?? 400) : NaN);
  return { B, nextYear, dec };
}
export function deskOf(B, me, over = {}) {
  const params = { ...(E.NEVER !== undefined ? { quarterbacks: { never: Number(E.NEVER), warn: 3, starting: 26 } } : {}), ...(E.MINP ? { minPoints: Number(E.MINP) } : {}), ...(over.params ?? {}) }, X = desk(B, { me, sims: 200, ...over, params }), D = X.D;
  D.count = (ids) => ids.filter((i) => D.passers.has(i)).length; D.after = (id, g) => D.engine.rosterAfter(id, { add: men(g.gets), drop: men(g.gives) }).ids;
  if (E.PQB) { const j0 = D.judge; D.judge = (t, goal, opt) => { const v = j0(t, goal, opt); if (!v) return v; for (const o of v.others) { const was = D.count(D.playable(D.team.get(o.rosterId))), is = D.count(D.after(o.rosterId, v.sides[o.rosterId])); if (is < was && is < 2) return null; } return v; }; }
  return X;
}
export function rowOf(B, D, x, ctx) {
  const me = D.me, s = x.sides[me], h = x.sides[x.partner], act = D.playable(D.team.get(me)), hisAct = D.playable(D.team.get(x.partner)), after = D.after(me, s), hisAfter = D.after(x.partner, h), all = D.L.teams;
  const d = (a) => { const w = D.worth(a), q = isPick(a) ? null : B.P[keyOf(a)], k = keyOf(a); return isPick(a) ? { pick: `${a.season} R${a.round}`, round: a.round, season: Number(a.season), orig: a.origRosterId, place: B.line.indexOf(a.origRosterId) + 1, price: w.price, gap: w.gap, later: w.later, real: ctx.nextYear(a) } : { name: q.name, pos: q.pos, age: B.age(k), pr: B.posNow.get(k) ?? 99, dyn: B.dyn.get(k) ?? 999, price: w.price, gap: w.gap, later: w.later, ppg: D.pointsOf(k, me), st: D.who(k).status ?? null, team: B.P[k].team, taxi: all.some((t) => t.taxi.includes(k)), real: ctx.nextYear(a), dec: ctx.dec ? ctx.dec(k) : NaN }; };
  const was = ctx.was ?? played(B, act, B.week, 15), hisWas = played(B, hisAct, B.week, 15), real = (g) => sum(g.gets, ctx.nextYear) - sum(g.gives, ctx.nextYear) - sum(g.utility.cuts, ctx.nextYear);
  return { goal: x.goal, mode: D.profile(me).mode, title: D.profile(me).title, place: B.line.indexOf(me) + 1, rec: B.rec.get(me), level: x.level, often: x.direction?.often, promised: s.utility.lineupPerWeek, arrived: played(B, after, B.week, 15) - was, later: s.longTerm.price12, laterReal: real(s), ratio: s.market.ratio, give: s.market.give, warn: x.warnings.map((w) => w.text), gives: s.gives.map(d), gets: s.gets.map(d), cuts: s.utility.cuts.map((c) => d(c)),
    partner: x.partner, pmode: D.profile(x.partner).mode, ptitle: D.profile(x.partner).title, pnow: h.utility.lineupPerWeek, plater: h.longTerm.price12, parrived: played(B, hisAfter, B.week, 15) - hisWas, qb: [D.count(act), D.count(after)], pqb: [D.count(hisAct), D.count(hisAfter)], plus: x.others[0].plus.map((q) => q.code), minus: x.others[0].minus.map((q) => q.code) };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  for (const y of seasons.split(',').map(Number)) for (const seed of seeds.split(',').map(Number)) { const L = leagueOf(y, seed, stage), { B } = L;
    for (let me = 1; me <= 12; me++) { const { D, gate } = deskOf(B, me), was = played(B, D.playable(D.team.get(me)), B.week, 15), list = gate.answers.trades.ok ? findTrades(D, { show: Number(show) }) : []; const n = { now: 0, later: 0 };
      for (const x of list) rows.push({ y, seed, stage, me, n: ++n[x.goal], ...rowOf(B, D, x, { ...L, was }) }); pages.push({ y, seed, stage, me, ok: gate.answers.trades.ok, mode: D.profile(me).mode, title: D.profile(me).title, qb: D.passersNow, now: n.now, later: n.later }); }
    console.log(y, seed, 'done', rows.length); }
  if (out) writeFileSync(out, JSON.stringify({ rows, pages }));
}
