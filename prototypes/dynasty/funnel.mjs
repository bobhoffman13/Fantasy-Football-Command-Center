// Measurement only (nothing here is shown on a screen): where do candidate trades die, for one team of an invented league?
// It walks the engine's own candidate space the way trades.mjs `scan` does, with the engine's own formulas, but COUNTS every gate instead of stopping at the first.
// Nothing is loosened: the gates are read from `D.params` / `D.levelOf`. Used by funnel-report.mjs (writes the numbers into OPPORTUNITIES.md) and by the tests.
import { internals, isPick, keyOf, twoTeam } from '../trade/d-trades/trades.mjs';

const LEAST = 0.004, SKIP = new Set(['K', 'DEF', 'DST']);
const sum = (l, f = (x) => x) => l.reduce((s, x) => s + f(x), 0);
export const GATES = ['generated', 'size', 'qb', 'price', 'owner', 'partner', 'legal'];
export const SHAPES = ['like-for-like', 'position swap', 'two for one (consolidation)', 'one for two (split)', 'pick plus player', 'picks for player or player for picks', 'three or more pieces'];

// The shape of a candidate, from what is on each side. a: what the owner gives, b: what the owner gets. Order of the tests matters (first match).
export function shapeOf(D, a, b) {
  const picksA = a.set.filter((x) => x.w.pick).length, picksB = b.set.filter((x) => x.w.pick).length, menA = a.n - picksA, menB = b.n - picksB;
  if ((menA === 0 && picksA) || (menB === 0 && picksB)) return 'picks for player or player for picks';
  if (picksA + picksB > 0) return 'pick plus player';
  if (a.n + b.n >= 4) return 'three or more pieces';
  if (a.n === 2 && b.n === 1) return 'two for one (consolidation)';
  if (a.n === 1 && b.n === 2) return 'one for two (split)';
  const pa = a.set[0].w.player?.pos, pb = b.set[0].w.player?.pos;
  return pa === pb ? 'like-for-like' : 'position swap';
}

// The same arithmetic as trades.mjs cutOf (not exported there): price and next-year value of the cuts a roster move forces.
const cutOf = (t, more) => { const a = t.cut[Math.min(t.cut.length - 1, Math.max(0, more - t.free))]; if (!t.over) return a; const b = t.cut[t.over]; return [a[0] - b[0], a[1] - b[1]]; };

// Walk every package pair of the two shortlists. Returns counters, and the survivors of the quick gates (for the exact check).
// opts.size: shortlist size per side (the engine's findTrades default is 11). most / total: pieces per side / in all (3 and 5 in the engine).
export function funnel(D, { size = 11, most = 3, total = 5, partners = null, exact = true, keepSurvivors = false } = {}) {
  const { fastState, shortlist, goalOf, packages } = internals, F = fastState(D), me = F.teams.get(D.me), V = (k) => D.params[k].value, pm = D.profile(D.me), minP = V('minPoints'), minL = V('minLater'), least = V('leastLater');
  const spend = V('spend')[pm.mode] * pm.later, rate = V('perPoint')[pm.mode], giveUp = V('giveUp')[pm.mode], lnMax = Math.log(V('maxRatio')), lnFair = Math.log(V('fairRatio'));
  const wide = V('maxRatio') * Math.max(1, ...Object.values(D.starShare).map((x) => 1 / x));
  const gate = Object.fromEntries(GATES.map((g) => [g, 0])), why = { owner: { minPoints: 0, minLater: 0, spend: 0, giveUp: 0 }, partner: { fairRatio: 0, level0: 0, level1: 0 }, price: { aboveMax: 0, belowMax: 0 } };
  const byShape = Object.fromEntries(SHAPES.map((s) => [s, Object.fromEntries(GATES.map((g) => [g, 0]))])), survivors = [], marginal = { qb: 0, price: 0, ownerNow: 0, ownerLater: 0, partner: 0, minPoints: 0, minLaterGate: 0, fair: 0, seen: 0 };
  const tooFew = (id, gives, gets) => gets.qb < gives.qbOut && D.passersOf(id) - gives.qbOut + gets.qb < V('quarterbacks').never;
  const ids = partners ?? D.L.teams.map((t) => t.rosterId).filter((x) => x !== D.me);
  for (const j of ids) {
    const he = F.teams.get(j), pj = D.profile(j);
    const mk = (g, r, goalG, goalR) => shortlist(D, g, r, goalG, goalR, size);
    const merge = (l1, l2) => [...new Map([...l1, ...l2].map((x) => [x.w.key, x])).values()];
    const A = packages(D, merge(mk(D.me, j, 'now', goalOf(D, j)), mk(D.me, j, 'later', goalOf(D, j))), D.me, j, most), B = packages(D, merge(mk(j, D.me, goalOf(D, j), 'now'), mk(j, D.me, goalOf(D, j), 'later')), j, D.me, most);
    gate.generated += A.length * B.length;
    for (const a of A) {
      for (const i of a.out) me.marks[i] = 1;
      for (const b of B) {
        const sh = shapeOf(D, a, b), S = byShape[sh]; S.generated++;
        if (a.n + b.n > total) continue; // too many pieces in all
        gate.size++; S.size++;
        const sizeP = Math.max(a.price, b.price), star = a.top > b.top ? (b.n > 1 ? -1 : 0) : a.n > 1 ? 1 : 0, his = Math.log(a.price / b.price) + (star > 0 ? D.starCost(a.n) : star < 0 ? -D.starCost(b.n) : 0);
        const qbBad = tooFew(D.me, a, b) || tooFew(j, b, a); if (qbBad) { marginal.qb++; continue; } gate.qb++; S.qb++;
        if (b.price > a.price * wide || b.price < a.price / wide || his < -lnMax || his > lnMax) { why.price.aboveMax++; continue; } gate.price++; S.price++; // the price window: the partner's edge within maxRatio (1.58)
        marginal.seen++;
        const later = b.laterMine - a.laterMine - cutOf(me, b.men - a.men)[1], now = F.quick(me.base, me.marks, b.add) - me.lineup;
        const nowOk = now >= minP && later >= -Math.min(spend, rate * now), laterOk = later >= Math.max(minL * sizeP, least, -rate * now) && now >= -giveUp;
        if (now < minP) why.owner.minPoints++; if (later < Math.max(minL * sizeP, least)) why.owner.minLater++; if (later < -Math.min(spend, rate * now) && now >= minP) why.owner.spend++; if (now < -giveUp) why.owner.giveUp++;
        if (nowOk) marginal.ownerNow++; if (laterOk) marginal.ownerLater++;
        if (!nowOk && !laterOk) continue; gate.owner++; S.owner++;
        for (const i of b.out) he.marks[i] = 1; const hisNow = F.quick(he.base, he.marks, a.add) - he.lineup; for (const i of b.out) he.marks[i] = 0;
        const c = cutOf(he, a.men - b.men), level = D.levelOf(his, hisNow, a.later - b.later - c[1], sizeP, pj.mode, star > 0 ? -1 : star < 0 ? 1 : 0, c[0], pj.later) & 3;
        if (his < -lnFair) { why.partner.fairRatio++; marginal.fair++; }
        if (level === 0) why.partner.level0++; else if (level === 1) why.partner.level1++;
        if (level < 2) continue; gate.partner++; S.partner++; marginal.partner++;
        survivors.push({ j, a, b, now, later, level, shape: sh, goal: nowOk ? 'now' : 'later' });
      }
      for (const i of a.out) me.marks[i] = 0;
    }
  }
  // the quick gates passed; the exact gate: the league's own rules (roster limits, lineup, forced cuts), the quarterback rule on real rosters, and the exact valuation (D.judge)
  const seen = new Set(), exactSurvivors = [];
  if (exact) for (const s of survivors) {
    const S = s.a.assets, T = s.b.assets, trade = twoTeam(D.me, s.j, S, T), key = `${s.j}|${S.map(keyOf).sort()}|${T.map(keyOf).sort()}`; if (seen.has(key)) continue; seen.add(key);
    const good = D.judge(trade, s.goal) ?? D.judge(trade, s.goal === 'now' ? 'later' : 'now'), legal = good && !D.problems(trade).length && good.level >= 2;
    s.exactOk = !!legal; if (legal) { gate.legal++; byShape[s.shape].legal++; exactSurvivors.push({ ...s, trade, judged: good }); }
  }
  return { gate, why, byShape, marginal, survivors: keepSurvivors ? exactSurvivors : undefined, quickSurvivors: survivors.length, distinct: seen.size, exactSurvivors: exactSurvivors.length };
}
