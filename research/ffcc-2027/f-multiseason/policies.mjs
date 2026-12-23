// The strategies, and the trades they make. A strategy is a short written policy (see `rule`) turned into numbers:
//   now     what one projected point per week THIS season is worth to the manager, in market points
//           (213 is the market's own exchange rate: 12.55 market points per point above replacement, 17 weeks; workstream B)
//   future  how much he looks at next year's price instead of today's (1 = one year of ageing counted, 2 = two years, 0 = ignores it)
//   asset   weight on market value itself (below 1 = willing to burn value)
//   pick    extra weight on rookie picks (1 = market price)
//   star    extra weight on elite players
//   sell/buy which assets he offers and which he looks for;  first/later  trades allowed at the start and in each later year
// Every trade is at fair market price plus a cost paid by the side that asks for it (RULES.tradeCost in sim.mjs).
import { key, unif } from './world.mjs';

export const ELITE = 4500;                       // market value from which a player counts as a star (about the best 36 assets)
const OLD = [31, 26, 28, 29], YOUNG = [25, 23.5, 24.5, 25]; // QB, RB, WR, TE. OLD: resale falls quickly from here (aging.json valueRetention)
const PEAK = [25, 21.5, 22.5, 23], FALL = [0.035, 0.075, 0.075, 0.06]; // straight-line summary of the measured 12-month price retention by age
const retention = (p, age) => Math.max(0.35, Math.min(1.1, 1.05 - FALL[p] * (age - PEAK[p])));

export const STRATEGIES = {
  standPat: { rule: 'No trades. Draft with your own picks, cut the worst players, use waivers.', first: 0, later: 0 },
  balanced: { rule: 'At most three trades at the start and two a year. Trade only when points this season plus next year\'s price together improve.', now: 213, future: 1, asset: 1, pick: 1, first: 3, later: 2 },
  compete: { rule: 'Win now, every year: offer picks, prospects and anything that does not start for the players who add the most points to this season\'s lineup.', now: 850, future: 0, asset: 0.7, pick: 0.6, first: 6, later: 3 },
  retool: { rule: 'Sell players at the age cliff (RB 26, WR 28, TE 29, QB 31) while they still have a price, for younger players who already score.', now: 213, future: 2, asset: 1, pick: 0.9, first: 5, later: 2, sell: (a) => a.old, buy: (a) => a.player && !a.old },
  rebuild: { rule: 'For two years ignore this season: sell every established player who will be past his peak for picks and players under 25. Return to balanced when the roster is top three in market value, or after year two.', now: 0, future: 2, asset: 1, pick: 1.25, first: 8, later: 5, sell: (a) => a.player && !a.young, buy: (a) => a.pick || a.young, until: 2, then: 'balanced' },
  hoardPicks: { rule: 'Always turn players past their peak and spare players into rookie picks; never trade a pick away.', now: 100, future: 1, asset: 1, pick: 1.45, first: 6, later: 4, sell: (a) => a.player, buy: (a) => a.pick },
  consolidate: { rule: 'Bundle two or three good assets into one elite player whenever possible and fill the bench from waivers.', now: 213, future: 1, asset: 1, pick: 0.95, star: 1.35, first: 4, later: 2, sell: (a) => a.value < ELITE, buy: (a) => a.player && a.value >= ELITE },
};
const RIVAL = { rule: 'ordinary rival' };

export function offseasonTrades(ctx, plans) {
  const { C, st } = ctx, T = C.T, mine = [];
  for (let t = 0; t < T; t++) if (plans[t]) mine.push(t);
  rivalSwaps(ctx, plans);
  for (const t of mine) {
    let plan = plans[t];
    if (plan.until !== undefined) { let better = 0; const a = worthOf(ctx, t); for (let j = 0; j < T; j++) if (j !== t && worthOf(ctx, j) > a) better++; if (ctx.year >= plan.until || (ctx.year > 0 && better < 3)) plan = STRATEGIES[plan.then]; }
    const n = ctx.year === 0 ? plan.first : plan.later; for (let k = 0; k < n; k++) if (!oneTrade(ctx, t, plan)) break;
  }
  void st;
}
const worthOf = ({ ids, len, W, b, st, price }, t) => { let v = 0; for (let k = 0; k < len[t]; k++) v += W.V[b + ids[t][k]]; for (let k = 0; k < st.pick.length; k++) if (st.pick[k] === t) v += price[k]; return v; };

// One asset seen by one manager. Players are 0..N-1, picks N + index.
function look(ctx, plan, a) {
  const { W, b, s, price } = ctx; if (a >= W.N) { const v = price[a - W.N]; return { a, player: false, pick: true, value: v, old: false, young: true, worth: (plan.asset ?? 1) * (plan.pick ?? 1) * v, p: -1 }; }
  const p = W.pos[a], age = W.ageOf(a, s), v = W.V[b + a], f = plan.future ?? 0, hold = f === 0 ? 1 : f === 1 ? retention(p, age) / 0.9 : retention(p, age) * retention(p, age + 1) / 0.81;
  return { a, player: true, pick: false, value: v, old: age >= OLD[p], young: age < YOUNG[p], worth: (plan.asset ?? 1) * hold * v * (v >= ELITE ? plan.star ?? 1 : 1), p };
}

// Search: my best offers (one to three pieces) for one wanted asset, and one asset of mine for up to three wanted pieces.
function oneTrade(ctx, t, plan) {
  const { C, W, R, b, st, ids, len, Mlg, wire, line, strength } = ctx, T = C.T, N = W.N, now = plan.now ?? 0, my = Array.from(ids[t].subarray(0, len[t])), base = line.strength(ids[t], len[t], Mlg, b, wire);
  const sell = [], sellable = plan.sell ?? (() => true), buyable = plan.buy ?? (() => true);
  for (const a of my) { const x = look(ctx, plan, a); if (x.value < 60 || !sellable(x)) continue; x.loss = x.worth + now * (base - line.strength(ids[t], len[t], Mlg, b, wire, a)); sell.push(x); }
  for (let k = 0; k < st.pick.length; k++) if (st.pick[k] === t && ctx.price[k] >= 60) { const x = look(ctx, plan, N + k); x.loss = x.worth; if (sellable(x)) sell.push(x); }
  sell.sort((x, z) => z.value - z.loss - (x.value - x.loss)); const offer = sell.slice(0, 14); if (!offer.length) return false;
  const want = Array.from({ length: T }, () => []); let all = [];
  for (let j = 0; j < T; j++) {
    if (j === t) continue;
    for (let k = 0; k < len[j]; k++) { const x = look(ctx, plan, ids[j][k]); if (x.value < 150 || !buyable(x)) continue; x.gain = x.worth + (now ? now * (line.strength(ids[t], len[t], Mlg, b, wire, -1, x.a) - base) : 0); x.j = j; if (x.gain > x.value * 0.9) want[j].push(x); }
    for (let k = 0; k < st.pick.length; k++) if (st.pick[k] === j && ctx.price[k] >= 150) { const x = look(ctx, plan, N + k); x.gain = x.worth; x.j = j; if (buyable(x) && x.gain > x.value * 0.9) want[j].push(x); }
    want[j].sort((x, z) => z.gain - z.value - (x.gain - x.value)); want[j] = want[j].slice(0, 9); all = all.concat(want[j]);
  }
  all.sort((x, z) => z.gain - z.value - (x.gain - x.value)); const deals = [], cost = 1 + R.tradeCost, note = (j, give, get, score) => { if (score > 0) deals.push({ j, give, get, score }); };
  for (const h of all.slice(0, 40)) { // several of mine for one of his
    for (let i = 0; i < offer.length; i++) {
      const A = offer[i], lo1 = h.value * cost, hi = lo1 * 1.08 + 30; if (A.value >= lo1 && A.value <= hi) note(h.j, [A], [h], h.gain - A.loss);
      const lo = lo1 * (h.value >= ELITE ? 1 + R.eliteTax : 1), top = lo * 1.08 + 30;
      for (let k = i + 1; k < offer.length; k++) { const B = offer[k], v2 = A.value + B.value; if (v2 >= lo && v2 <= top) note(h.j, [A, B], [h], h.gain - A.loss - B.loss); if (v2 < lo) for (let q = k + 1; q < offer.length; q++) { const D = offer[q], v3 = v2 + D.value; if (v3 >= lo && v3 <= top) note(h.j, [A, B, D], [h], h.gain - A.loss - B.loss - D.loss); } }
    }
  }
  for (const A of offer) for (let j = 0; j < T; j++) { // one of mine for several of his
    const w = want[j], hi = A.value * (A.value >= ELITE ? 1 + R.eliteTax : 1) / cost, lo = hi * 0.92 - 30;
    for (let i = 0; i < w.length; i++) for (let k = i + 1; k < w.length; k++) { const v2 = w[i].value + w[k].value; if (v2 > hi) continue; if (v2 >= lo) note(j, [A], [w[i], w[k]], w[i].gain + w[k].gain - A.loss); for (let q = k + 1; q < w.length; q++) { const v3 = v2 + w[q].value; if (v3 <= hi && v3 >= lo) note(j, [A], [w[i], w[k], w[q]], w[i].gain + w[k].gain + w[q].gain - A.loss); } }
  }
  deals.sort((x, z) => z.score - x.score);
  for (const d of deals.slice(0, 24)) { // lineup effects do not simply add up: recompute the best ones exactly, then ask the partner
    const give = d.give.map((x) => x.a), get = d.get.map((x) => x.a), after = now ? line.strength(...rosterAfter(ctx, t, give, get)) : base;
    const net = d.get.reduce((v, x) => v + x.worth, 0) - d.give.reduce((v, x) => v + x.worth, 0) + now * (after - base); if (net < 40 + 0.01 * d.give.reduce((v, x) => v + x.value, 0)) continue;
    if (!accepts(ctx, d.j, get, give, strength)) continue;
    ctx.swap(t, d.j, give, get); ctx.trades[t]++; return true;
  }
  return false;
}
const scratch = new Int16Array(120);
function rosterAfter({ ids, len, Mlg, b, wire, W }, t, out, inn) { let n = 0; for (let k = 0; k < len[t]; k++) if (!out.includes(ids[t][k])) scratch[n++] = ids[t][k]; for (const a of inn) if (a < W.N) scratch[n++] = a; return [scratch, n, Mlg, b, wire]; }

// Would this rival agree? The price is already fair or better for him; his own situation decides the rest.
//   top third     does not weaken this year's lineup by more than a point a week
//   bottom third  does not swap picks and youth for older players
function accepts(ctx, j, gives, gets) {
  const { C, W, b, s, price, line, ids, len, Mlg, wire, rankOf } = ctx, third = C.T / 3, before = line.strength(ids[j], len[j], Mlg, b, wire), after = line.strength(...rosterAfter(ctx, j, gives, gets));
  if (rankOf[j] < third) return after >= before - 1; if (rankOf[j] < 2 * third) return after >= before - 5;
  const youth = (list) => { let y = 0, v = 0; for (const a of list) { const x = a < W.N ? W.V[b + a] : price[a - W.N]; v += x; if (a >= W.N || W.ageOf(a, s) < YOUNG[W.pos[a]] + 1) y += x; } return v ? y / v : 0; }; return youth(gets) >= youth(gives) - 0.15;
}

// Ordinary rivals: every offseason a few contenders buy an older player from a rebuilding team for picks or youth at the market price.
function rivalSwaps(ctx, plans) {
  const { C, W, R, b, s, st, ids, len, price, rankOf, seed } = ctx, T = C.T, N = W.N, third = Math.floor(T / 3), rich = [], poor = []; for (let t = 0; t < T; t++) if (!plans[t]) { if (rankOf[t] < third) rich.push(t); else if (rankOf[t] >= T - third) poor.push(t); }
  for (let n = 0; n < Math.min(R.rivalTrades, rich.length, poor.length); n++) {
    const u = key(seed, 24, s, n), B = rich[Math.floor(unif(u, 0) * rich.length)], S = poor[Math.floor(unif(u, 1) * poor.length)]; let star = -1; // the seller's best player past his peak
    for (let k = 0; k < len[S]; k++) { const i = ids[S][k], v = W.V[b + i]; if (v > 500 && W.ageOf(i, s) >= OLD[W.pos[i]] - 1 && (star < 0 || v > W.V[b + star])) star = i; } if (star < 0) continue;
    const pay = []; for (let k = 0; k < len[B]; k++) { const i = ids[B][k]; if (W.V[b + i] > 100 && W.ageOf(i, s) < YOUNG[W.pos[i]]) pay.push([i, W.V[b + i]]); } for (let k = 0; k < st.pick.length; k++) if (st.pick[k] === B && price[k] > 100) pay.push([N + k, price[k]]);
    const need = W.V[b + star]; let best = null, gap = 0.12 * need; for (let i = 0; i < pay.length; i++) { const d1 = Math.abs(pay[i][1] - need); if (d1 < gap) { gap = d1; best = [pay[i][0]]; } for (let k = i + 1; k < pay.length; k++) { const d2 = Math.abs(pay[i][1] + pay[k][1] - need); if (d2 < gap) { gap = d2; best = [pay[i][0], pay[k][0]]; } } }
    if (best) { ctx.swap(B, S, best, [star]); ctx.trades[B]++; ctx.trades[S]++; }
  }
}
void RIVAL;
