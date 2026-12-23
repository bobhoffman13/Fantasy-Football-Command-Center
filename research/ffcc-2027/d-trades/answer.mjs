// A rival sends an offer: take it, change it, or say no. Built on desk.mjs and trades.mjs, no other dependency.
// The offer is the best evidence there is of what the rival wants, so a counter changes one piece, at most two, and keeps a main piece of the offer.
//   take        the offer reaches your goal and stays inside your limits as it stands. Whether it is "fair" to the rival does not matter: they sent it.
//   change      it does not, but a version one or two pieces away does, and still gives the rival a reason. `ask` is the best of them for you at about the full price,
//               `settle` the one closest to the offer that still keeps your limits: your last word.
//   no          no such version exists.
//   impossible  the league would refuse it, with the reason.
// There is no chance of a yes anywhere: nobody publishes refused offers.
import { keyOf, isPick, twoTeam, sidesOf, tradeKey } from './desk.mjs';
import { internals, label } from './trades.mjs';

const sum = (l, f) => l.reduce((s, x) => s + f(x), 0), men = (l) => l.filter((a) => !isPick(a)), heavy = (D, l) => l.reduce((a, b) => (D.worth(b).price > D.worth(a).price ? b : a));

export function answer(D, offer, { goals = D.dynasty ? ['now', 'later'] : ['now'], size = 8, most = 3, total = 6, tries = 40 } = {}) {
  const sides = sidesOf(offer), me = D.me, partner = [...sides.keys()].find((id) => id !== me), P = (k) => D.params[k].value;
  if (!sides.has(me) || sides.size !== 2) return { say: 'impossible', problems: [{ code: 'shape', text: 'Only offers between you and one other team can be answered.' }] };
  const problems = D.problems(offer); if (problems.length) return { say: 'impossible', problems, partner };
  const { gives: S0, gets: T0 } = sides.get(me), e = D.evaluate(offer, { method: 'linear' }), edge = D.priceEdge(e[me]), left = passers(D, sides.get(me)), short = left !== null && left < P('quarterbacks').never, dear = edge < -Math.log(P('maxRatio'));
  const base = { partner, offer, sides: e, edge, now: e[me].utility.lineupPerWeek, later: D.dynasty ? e[me].longTerm.price12 : 0, left };
  const good = short || dear ? [] : goals.map((goal) => ({ goal, gain: D.ownerGain(e[me], goal) })).filter((x) => x.gain !== null);
  if (good.length) return { say: 'take', goal: good[0].goal, goals: good.map((x) => x.goal), gain: good[0].gain, warnings: D.warn(offer, good[0].goal, e[me], left), ...base };

  // every version one or two changes away: one more piece from them, one less from you, or another piece in place of one
  const { fastState, shortlist, goalOf } = internals, F = fastState(D), ofMine = shortlist(D, me, partner, goals[0], goalOf(D, partner), size).map((x) => x.w.asset), ofTheirs = [...new Map([...goals].flatMap((g) => shortlist(D, partner, me, goalOf(D, partner), g, size)).map((x) => [x.w.key, x.w.asset])).values()];
  const mineTop = keyOf(heavy(D, S0)), theirTop = keyOf(heavy(D, T0)), has = (l, a) => l.some((x) => keyOf(x) === keyOf(a)), id = (S, T) => `${S.map(keyOf).sort().join('+')}|${T.map(keyOf).sort().join('+')}`, seen = new Set([id(S0, T0)]);
  const steps = ({ S, T }) => [
    ...ofTheirs.filter((a) => !has(T, a)).flatMap((a) => [{ S, T: [...T, a] }, ...T.map((x) => ({ S, T: T.map((y) => (y === x ? a : y)) }))]),
    ...S.map((x) => ({ S: S.filter((y) => y !== x), T })), ...ofMine.filter((a) => !has(S, a)).flatMap((a) => [{ S: [...S, a], T }, ...S.map((x) => ({ S: S.map((y) => (y === x ? a : y)), T }))]),
  ].filter((v) => v.S.length && v.T.length && v.S.length <= Math.max(most, S0.length) && v.T.length <= Math.max(most, T0.length) && v.S.length + v.T.length <= Math.max(total, S0.length + T0.length) && (v.S.some((a) => keyOf(a) === mineTop) || v.T.some((a) => keyOf(a) === theirTop)) && !seen.has(id(v.S, v.T)) && seen.add(id(v.S, v.T)));
  const quick = ({ S, T }, n) => { // the estimate of the search: both line-ups and both prices, about ten microseconds
    const price = (l) => sum(l, (a) => D.worth(a).price), give = price(S), get = price(T), top = D.worth(heavy(D, [...S, ...T])).key, star = S.some((a) => keyOf(a) === top) ? (T.length > 1 ? -1 : 0) : S.length > 1 ? 1 : 0, his = Math.log(Math.max(give, 1e-9) / Math.max(get, 1e-9)) - star * D.starCost(star > 0 ? S.length : T.length);
    const now = F.line(me, men(S), men(T)), later = sum(T, (a) => D.worth(a).gapMine) - sum(S, (a) => D.worth(a).gapMine), hisNow = F.line(partner, men(T), men(S)), hisLater = sum(S, (a) => D.worth(a).gap) - sum(T, (a) => D.worth(a).gap), mode = D.profile(partner).mode;
    const level = D.levelOf(his, hisNow, hisLater, Math.max(give, get), mode, star, 0, D.profile(partner).later) & 3, fake = { rosterId: me, mode: D.profile(me).mode, market: { give, get }, utility: { lineupPerWeek: now + 0.2 }, longTerm: { price12: later } };
    return { S, T, n, his, level, gains: goals.map((goal) => ({ goal, gain: D.ownerGain(fake, goal) })).filter((x) => x.gain !== null) };
  };
  const one = steps({ S: S0, T: T0 }), all = [...one.map((v) => quick(v, 1)), ...one.flatMap(steps).map((v) => quick(v, 2))].filter((v) => v.level >= 2 && v.gains.length && v.his >= -Math.log(P('fairRatio')));
  const exact = (v, goal) => { const trade = twoTeam(me, partner, v.S, v.T), j = D.judge(trade, goal); return j && j.level >= 2 && !D.problems(trade).length ? { trade, key: tradeKey(trade), partner, changes: v.n, his: D.priceEdge(j.sides[partner]), ...j } : null; };
  const first = (l, goal) => { for (const v of l.slice(0, tries)) { const x = exact(v, goal); if (x) return x; } return null; }, found = [];
  for (const goal of goals) {
    const l = all.filter((v) => v.gains.some((g) => g.goal === goal)), gain = (v) => v.gains.find((g) => g.goal === goal).gain; if (!l.length) continue;
    const settle = first([...l].sort((a, b) => a.n - b.n || b.his - a.his), goal); if (!settle) continue;
    const ask = first(l.filter((v) => v.n <= settle.changes && v.his <= -Math.log(P('openAt'))).sort((a, b) => gain(b) - gain(a)), goal) ?? settle; found.push(ask.gain <= settle.gain ? { goal, ask: settle, settle } : { goal, ask, settle: ask.his >= settle.his ? ask : settle });
  }
  found.sort((a, b) => a.settle.changes - b.settle.changes || b.settle.his - a.settle.his);
  return { say: found.length ? 'change' : 'no', short, dear, counters: found, checked: seen.size, ...base };
}
function passers(D, s) { // starting quarterbacks left in Superflex, null: not fewer than before
  if (!D.passers.size) return null; const n = D.engine.rosterAfter(D.me, { add: men(s.gets).map(keyOf), drop: men(s.gives).map(keyOf) }).ids.filter((x) => D.passers.has(x)).length; return n < D.passersOf(D.me) ? n : null;
}

const signed = (x, d = 1) => `${x >= 0 ? '+' : '-'}${Math.abs(x).toFixed(d)}`, whole = (x) => `${x >= 0 ? '+' : '-'}${Math.round(Math.abs(x)).toLocaleString('en-US')}`, names = (D, l) => l.map((a) => label(D, a)).join(' + ');
export function describeAnswer(D, r) {
  if (r.say === 'impossible') return ['This offer cannot be carried out.', ...r.problems.map((p) => p.text)];
  const what = `${signed(r.now)} points a week${D.dynasty ? `, next-year value ${whole(r.later)}` : ''}`, times = Math.exp(Math.abs(r.edge)).toFixed(2), get = sidesOf(r.offer).get(D.me).gets, look = men(get).length ? [`Look at the news about ${names(D, [heavy(D, men(get))])} first. They may know something you do not.`] : [];
  if (r.say === 'take') return [`Take it: ${what}.`, ...r.warnings.filter((w) => w.code !== 'price').map((w) => w.text), ...look];
  const limit = D.params.perPoint.value[D.profile(D.me).mode], why = r.short ? `You would be left with ${r.left === 1 ? 'one starting quarterback' : 'no starting quarterback'}.` : r.dear ? `You would give ${times} times what you get.` : r.now >= D.params.minPoints.value ? `It brings ${signed(r.now)} points a week, but costs ${Math.round(-r.later).toLocaleString('en-US')} of next-year value. Your limit is ${Math.round(Math.min(limit * r.now, D.params.spend.value[D.profile(D.me).mode] * D.profile(D.me).later)).toLocaleString('en-US')}.` : !D.dynasty ? (r.now > 0 ? `It brings only ${signed(r.now)} points a week.` : `You lose ${(-r.now).toFixed(1)} points a week.`)
    : r.now > 0 && r.later > 0 ? `${signed(r.now)} points a week and ${whole(r.later)} next year: too little of both.` : r.now > 0 ? `It brings only ${signed(r.now)} points a week and costs ${Math.round(-r.later).toLocaleString('en-US')} of next-year value.`
    : r.later > 0 ? `It costs you ${(-r.now).toFixed(1)} points a week and brings ${whole(r.later)} next year. For you that is not worth it.` : `You lose on both counts: ${what}.`;
  if (r.say === 'no') return [`Say no. ${why}`, 'No version one or two pieces away works for both of you.'];
  // a counter is told as the change, not as the whole deal
  const was = sidesOf(r.offer).get(D.me), minus = (l, m) => l.filter((x) => !m.some((y) => keyOf(y) === keyOf(x))), moves = (x) => {
    const t = sidesOf(x.trade).get(D.me), swap = (out, into, verb, less) => (out.length && into.length ? `${verb} ${names(D, into)} instead of ${names(D, out)}` : into.length ? `${verb} ${names(D, into)} as well` : out.length ? less(names(D, out)) : '');
    return [swap(minus(was.gives, t.gives), minus(t.gives, was.gives), 'send', (n) => `keep ${n}`), swap(minus(was.gets, t.gets), minus(t.gets, was.gets), 'get', (n) => `leave them ${n}`)].filter(Boolean).join(', ');
  }, worth = (x) => { const u = x.sides[D.me]; return `${signed(u.utility.lineupPerWeek)} points a week${D.dynasty ? `, ${whole(u.longTerm.price12)} next year` : ''}`; }, c = r.counters[0];
  return [`Not like this. ${why}`, `Ask to ${moves(c.ask)}: ${worth(c.ask)} for you.`, `Their reason: ${c.ask.others[0].plus.map((p) => p.text).slice(0, 2).join('; ')}.`, ...(c.settle.key !== c.ask.key ? [`Your last word: ${moves(c.settle)}: ${worth(c.settle)}.`] : []), ...c.ask.warnings.filter((w) => w.code !== 'price' || c.settle.key === c.ask.key).map((w) => w.text)];
}
