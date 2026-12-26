// Trade discovery, three-team cycles, conditional sequences, negotiation and plain words, on top of desk.mjs. Plain ES module, no dependencies.
// findTrades: 1. shortlist per direction (who can spare what, who needs what, who plays for when), 2. packages of one to three pieces, 3. price window,
// 4. cheap constraints, 5. a line-up estimate of about a microsecond for both teams, 6. the valuation engine for the few hundred survivors.
import { keyOf, isPick, twoTeam, sidesOf, tradeKey, quickLineup, createTradeDesk } from './desk.mjs';
import { kindsOf } from '../../../test/shared/js/league.mjs';
export * from './desk.mjs';

const by = (f) => (a, b) => f(b) - f(a), sum = (l, f = (x) => x) => l.reduce((s, x) => s + f(x), 0), SKIP = new Set(['K', 'DEF', 'DST']);

// ---------------------------------------------------------------- fast state: rosters as sorted arrays, single gains and losses
function fastState(D) {
  if (D.fast) return D.fast;
  const skill = D.L.universe.players.filter((p) => !SKIP.has(p.pos)), kindOf = (p) => kindsOf(p, D.slots).join('/'), kinds = [...new Set(skill.map(kindOf))], kindIx = new Map(kinds.map((k, i) => [k, i]));
  const quick = quickLineup(D.slots.filter((s) => !SKIP.has(s)), kinds.map((k) => k.split('/'))), teams = new Map(), entries = new Map();
  const entry = (a, rid) => { // what an asset adds to a line-up, seen by team rid
    if (isPick(a)) return null; const p = D.who(a); if (!p || SKIP.has(p.pos)) return null;
    const own = rid === D.me, k = own ? `m${a}` : a; let e = entries.get(k); if (!e) entries.set(k, e = { id: a, v: D.pointsOf(a, own ? D.me : -1), s: p.pActive ?? 1, k: kindIx.get(kindOf(p)) }); return e;
  };
  const wire = kinds.flatMap((k, i) => (k.includes('/') && k.split('/').every((q) => kindIx.has(q)) ? [] : { id: null, v: Math.max(...k.split('/').map((q) => D.consensus.replacement[q] ?? 0)), s: 1, k: i })); // a free agent for each position
  for (const t of D.L.teams) {
    const list = [...D.playable(t).map((id) => entry(id, t.rosterId)).filter(Boolean), ...wire].sort(by((e) => e.v)), base = { n: list.length, v: Float64Array.from(list, (e) => e.v), s: Float64Array.from(list, (e) => e.s), k: Uint8Array.from(list, (e) => e.k) };
    const act = D.active(t), over = Math.max(0, act.length - D.limit), cheap = act.map((id) => D.worth(id)).sort((a, b) => a.price - b.price).slice(0, over + 4), cut = [[0, 0]]; for (const w of cheap) cut.push([cut.at(-1)[0] + w.price, cut.at(-1)[1] + w.later]); // price and next-year value of the 1, 2, .. cheapest players: a forced cut costs about that
    teams.set(t.rosterId, { base, at: new Map(list.map((e, i) => [e.id, i])), marks: new Uint8Array(list.length), lineup: quick(base), free: D.limit - act.length, over, cut });
  }
  const line = (rid, out, add) => { const s = teams.get(rid), ix = out.map((a) => s.at.get(a)).filter((i) => i !== undefined); for (const i of ix) s.marks[i] = 1; const v = quick(s.base, s.marks, add.map((a) => entry(a, rid)).filter(Boolean).sort(by((e) => e.v))); for (const i of ix) s.marks[i] = 0; return v - s.lineup; };
  const memo = new Map(), once = (k, f) => { let v = memo.get(k); if (v === undefined) memo.set(k, v = f()); return v; };
  return (D.fast = { quick, teams, entry, line, gain: (rid, a) => (isPick(a) ? 0 : once(`g${rid}.${a}`, () => line(rid, [], [a]))), loss: (rid, a) => (isPick(a) ? 0 : once(`l${rid}.${a}`, () => -line(rid, [a], []))) });
}

// more: players received minus players given. Only cuts the trade causes: a team above the limit has to drop its `over` cheapest anyway, and gets back whom the trade saves (negative).
const cutOf = (t, more) => { const a = t.cut[Math.min(t.cut.length - 1, Math.max(0, more - t.free))]; if (!t.over) return a; const b = t.cut[t.over]; return [a[0] - b[0], a[1] - b[1]]; };
const goalOf = (D, rid) => (!D.dynasty || D.profile(rid).mode === 'contend' ? 'now' : 'later');
const LEAST = 0.004; // assets below this share of the most expensive one are ignored (they cannot move a deal)

// Assets team g could send to team r: a few from each of five points of view, so that one criterion cannot crowd out the rest.
export function shortlist(D, g, r, goalG, goalR, size, must = null) { // must: keys that have to be on the list, see findTrades
  const F = fastState(D), top = (D.topPrice ??= Math.max(...D.L.teams.flatMap((t) => D.assetsOf(t)).map((a) => D.worth(a).price))), mine = r === D.me ? 'gapMine' : 'gap', hold = g === D.me ? 'gapMine' : 'gap';
  const all = D.offerable(D.team.get(g)).map((a) => D.worth(a)).filter((w) => w.price >= LEAST * top && !(w.player && SKIP.has(w.player.pos))).map((w) => ({ w, gain: F.gain(r, w.asset), loss: F.loss(g, w.asset) }));
  const drift = D.dynasty ? sum(all, (x) => x.w.gap) / Math.max(1, sum(all, (x) => x.w.price)) : 0;
  const views = [
    by((x) => x.gain - x.loss),                                                                  // helps him more than it hurts me
    goalR === 'now' ? by((x) => x.gain / Math.sqrt(x.w.price)) : by((x) => x.w[mine] - drift * x.w.price), // what the receiver plays for
    goalG === 'now' ? by((x) => x.w.price / (x.loss + 0.3)) : by((x) => drift * x.w.price - x.w[hold]),    // what the giver can spare
    by((x) => x.w.price),
    by((x) => (x.w.pick ? 1e6 : 0) + x.w.price / (x.loss + 0.3)),                                          // picks and spare depth, to balance a deal
  ].map((f) => [...all].sort(f)), out = new Map(must ? all.filter((x) => must.has(x.w.key)).map((x) => [x.w.key, x]) : []);
  for (let i = 0; out.size < size && i < all.length; i++) for (const v of views) if (out.size < size) out.set(v[i].w.key, v[i]);
  return [...out.values()];
}

function packages(D, list, g, r, most, must = null) { // every set of 1 to `most` listed assets, cheapest first, with everything the inner loop needs
  const F = fastState(D), at = F.teams.get(g).at, passes = (x) => D.passers.has(x.key), need = must ? list.filter((x) => must.has(x.w.key)) : [], out = [], go = (i, set) => {
    if (set.length && need.every((x) => set.includes(x))) {
      const w = set.map((x) => x.w), head = w.reduce((a, b) => (b.price > a.price ? b : a));
      out.push({ n: set.length, men: w.reduce((c, x) => c + (x.pick ? 0 : 1), 0), set, assets: w.map((x) => x.asset), price: sum(w, (x) => x.price), later: sum(w, (x) => x.gap), laterMine: sum(w, (x) => x.gapMine), qb: sum(w, (x) => +passes(x)), qbOut: sum(w, (x) => +(passes(x) && at.get(x.asset) !== undefined)), gain: sum(set, (x) => x.gain), top: head.price, head: head.key, out: w.map((x) => at.get(x.asset)).filter((x) => x !== undefined), add: w.map((x) => F.entry(x.asset, r)).filter(Boolean).sort(by((e) => e.v)) });
    }
    if (set.length < most) for (let q = i; q < list.length; q++) go(q + 1, [...set, list[q]]);
  };
  go(0, []); return out.sort((a, b) => a.price - b.price);
}
const firstAt = (l, price) => { let a = 0, b = l.length; while (a < b) { const m = (a + b) >> 1; if (l[m].price < price) a = m + 1; else b = m; } return a; };

const plainAim = (goal, now, later) => (goal === 'now' ? now : later);
// Would a team be left with too few starting quarterbacks? Asked early, or such trades would use up the places of others (desk.mjs, `quarterbacks`).
const tooFew = (D, id, gives, gets) => gets.qb < gives.qbOut && D.passersOf(id) - gives.qbOut + gets.qb < D.params.quarterbacks.value.never;
// All quick candidates between the owner and one partner for one goal. visit(gain, level, give, get, now, later, his price edge)
function scan(D, j, goal, A, B, { total, minLevel, slack = 0, aim = plainAim }, visit, stats) {
  const F = fastState(D), me = F.teams.get(D.me), he = F.teams.get(j), V = (k) => D.params[k].value, pm = D.profile(D.me), pj = D.profile(j), max = V('maxRatio'), lnMax = Math.log(max), wide = max * Math.max(1, ...Object.values(D.starShare).map((x) => 1 / x)), minP = V('minPoints') - slack, spend = V('spend')[pm.mode] * pm.later, rate = V('perPoint')[pm.mode], minL = V('minLater'), least = V('leastLater'), giveUp = V('giveUp')[pm.mode] + slack;
  for (const a of A) {
    for (const i of a.out) me.marks[i] = 1;
    for (let q = firstAt(B, a.price / wide); q < B.length && B[q].price <= a.price * wide; q++) {
      const b = B[q]; if (a.n + b.n > total || tooFew(D, D.me, a, b) || tooFew(D, j, b, a)) continue; stats.pairs++;
      const later = b.laterMine - a.laterMine - cutOf(me, b.men - a.men)[1], size = Math.max(a.price, b.price); if (goal === 'now' ? b.gain < minP || later < -spend : later < Math.max(minL * size, least)) continue;
      const star = a.top > b.top ? (b.n > 1 ? -1 : 0) : a.n > 1 ? 1 : 0, his = hisEdge(D, a, b, star); if (his < -lnMax || his > lnMax) continue; stats.quick++;
      const now = F.quick(me.base, me.marks, b.add) - me.lineup; if (goal === 'now' ? now < minP || later < -rate * (now + slack) : now < -giveUp || later < -rate * (now + slack)) continue;
      for (const i of b.out) he.marks[i] = 1; const hisNow = F.quick(he.base, he.marks, a.add) - he.lineup; for (const i of b.out) he.marks[i] = 0;
      const c = cutOf(he, a.men - b.men), level = D.levelOf(his, hisNow, a.later - b.later - c[1], size, pj.mode, star > 0 ? -1 : star < 0 ? 1 : 0, c[0], pj.later) & 3; if (level >= minLevel) visit(aim(goal, now, later), level, a, b, now, later, his);
    }
    for (const i of a.out) me.marks[i] = 0;
  }
}
// The partner's price edge. star 1: the best piece is his and he gets several for it; star -1: the best piece is the owner's and he gives several.
const hisEdge = (D, a, b, star) => Math.log(a.price / b.price) + (star > 0 ? D.starCost(a.n) : star < 0 ? -D.starCost(b.n) : 0);

// Same estimate for any two lists of assets; -Infinity when a rule of the goal or of the partner is broken. Used to improve a found trade piece by piece.
function quickGain(D, j, goal, S, T, minLevel, aim = plainAim) {
  const F = fastState(D), me = F.teams.get(D.me), he = F.teams.get(j), V = (k) => D.params[k].value, pm = D.profile(D.me), pj = D.profile(j), a = S.map((x) => D.worth(x)), b = T.map((x) => D.worth(x)); const qb = (l, t) => ({ qb: sum(l, (w) => +D.passers.has(w.key)), qbOut: sum(l, (w) => +(D.passers.has(w.key) && t.at.get(w.asset) !== undefined)) }), qa = qb(a, me), qh = qb(b, he); if (tooFew(D, D.me, qa, qh) || tooFew(D, j, qh, qa)) return -Infinity;
  const pa = sum(a, (w) => w.price), pb = sum(b, (w) => w.price), men = (l) => l.reduce((c, w) => c + (w.pick ? 0 : 1), 0), size = Math.max(pa, pb);
  const later = sum(b, (w) => w.gapMine) - sum(a, (w) => w.gapMine) - cutOf(me, men(b) - men(a))[1]; if (goal === 'now' ? later < -V('spend')[pm.mode] * pm.later : later < Math.max(V('minLater') * size, V('leastLater'))) return -Infinity;
  const ta = Math.max(...a.map((w) => w.price)), tb = Math.max(...b.map((w) => w.price)), star = ta > tb ? (b.length > 1 ? -1 : 0) : a.length > 1 ? 1 : 0, his = Math.log(pa / pb) + (star > 0 ? D.starCost(a.length) : star < 0 ? -D.starCost(b.length) : 0); if (Math.abs(his) > Math.log(V('maxRatio'))) return -Infinity;
  const now = F.line(D.me, S.map(keyOf), T.map((x) => (isPick(x) ? x : keyOf(x)))); if ((goal === 'now' ? now < V('minPoints') : now < -V('giveUp')[pm.mode]) || later < -V('perPoint')[pm.mode] * now) return -Infinity;
  const c = cutOf(he, men(a) - men(b)), level = D.levelOf(his, F.line(j, T.map(keyOf), S.map((x) => (isPick(x) ? x : keyOf(x)))), sum(a, (w) => w.gap) - sum(b, (w) => w.gap) - c[1], size, pj.mode, star > 0 ? -1 : star < 0 ? 1 : 0, c[0], pj.later) & 3; return level < minLevel ? -Infinity : aim(goal, now, later);
}
const poolOf = (D, id) => D.pools?.get(id) ?? (D.pools ??= new Map()).set(id, D.offerable(D.team.get(id)).filter((a) => D.worth(a).price >= LEAST * D.topPrice && !(D.worth(a).player && SKIP.has(D.worth(a).player.pos)))).get(id);
// Local search: change, add or remove one piece at a time, over ALL assets of both teams, as long as the owner's gain grows.
function polish(D, j, goal, S, T, { most, total, minLevel, aim = plainAim, must = null }, rounds = 3) {
  const mine = poolOf(D, D.me), his = poolOf(D, j), head = keyOf(T.reduce((x, y) => (D.worth(y).price > D.worth(x).price ? y : x))); let best = quickGain(D, j, goal, S, T, minLevel, aim);
  for (let r = 0; r < rounds; r++) {
    let next = null; const look = (s, t) => { if (!s.length || !t.length || s.length > most || t.length > most || s.length + t.length > total) return; const g = quickGain(D, j, goal, s, t, minLevel, aim); if (g > best + 1e-9) { best = g; next = [s, t]; } };
    const hasS = new Set(S.map(keyOf)), hasT = new Set(T.map(keyOf)), S0 = S, T0 = T, free = (a) => !must?.has(keyOf(a));
    for (const x of [null, ...mine]) if (x === null || !hasS.has(keyOf(x))) { for (let i = 0; i < S0.length; i++) if (free(S0[i])) look([...S0.slice(0, i), ...S0.slice(i + 1), ...(x === null ? [] : [x])], T0); if (x !== null) look([...S0, x], T0); }
    for (const x of [null, ...his]) if (x === null || !hasT.has(keyOf(x))) { for (let i = 0; i < T0.length; i++) if (keyOf(T0[i]) !== head && free(T0[i])) look(S0, [...T0.slice(0, i), ...T0.slice(i + 1), ...(x === null ? [] : [x])]); if (x !== null) look(S0, [...T0, x]); }
    if (!next) break; [S, T] = next;
  }
  return { S, T, gain: best };
}

// ---------------------------------------------------------------- two-team trades
// must: players or picks that have to be part of the deal, on either side ("what would he cost me?", "who pays for him?"). Raise `variants` for several offers for the same player.
// rankBy 'usual': the owner's gain times how often accepted trades go in that direction (REAL, 0.6 to 1.8). 'gain': the owner's gain alone. An order, not a chance.
export function findTrades(D, { goals = D.dynasty ? ['now', 'later'] : ['now'], partners = null, size = 11, most = 3, total = 5, keep = 8, tries = 24, improve = 24, minLevel = 2, show = 10, variants = 1, repeat = 3, rankBy = 'usual', must = [], stats = {} } = {}) {
  const need = must.length ? new Set(must.map(keyOf)) : null, has = (id) => D.assetsOf(D.team.get(id)).filter((a) => need.has(keyOf(a))).length, mine = need ? has(D.me) : 0;
  // What the search climbs on. 'surplus': the points that are left after paying for the lost next-year value at the owner's own limit per point, and the other way round.
  const rate = D.params.perPoint.value[D.profile(D.me).mode], aim = rankBy === 'surplus' && D.dynasty ? (goal, now, later) => (goal === 'now' ? now + Math.min(0, later) / rate : later + Math.min(0, now) * rate) : plainAim, net = (x) => aim(x.goal, x.sides[D.me].utility.lineupPerWeek, x.sides[D.me].longTerm.price12);
  Object.assign(stats, { pairs: 0, quick: 0, exact: 0, improved: 0 }); const found = [], check = (S, T, j, goal, quick) => { const trade = twoTeam(D.me, j, S, T), v = D.judge(trade, goal), heavy = (l) => l.reduce((a, b) => (D.worth(b).price > D.worth(a).price ? b : a)); stats.exact++; return v && v.level >= minLevel && !D.problems(trade).length ? { trade, key: tradeKey(trade), partner: j, head: keyOf(heavy(T)), mine: keyOf(heavy(S)), quick, ...v } : null; };
  for (const j of (partners ?? D.L.teams.map((t) => t.rosterId).filter((x) => x !== D.me)).filter((j) => !need || mine + has(j) === need.size)) for (const goal of goals) {
    const A = packages(D, shortlist(D, D.me, j, goal, goalOf(D, j), size, need), D.me, j, most, need), B = packages(D, shortlist(D, j, D.me, goalOf(D, j), goal, size, need), j, D.me, most, need), best = new Map();
    // the three best quick variants per pair of main pieces; the next one is only checked when the one before fails the exact check
    scan(D, j, goal, A, B, { total, minLevel: Math.max(1, minLevel - 1), slack: goal === 'now' ? 0.2 : 0.1, aim }, (gain, level, a, b) => { const k = `${b.head}|${a.head}|${level >= minLevel}`; let l = best.get(k); if (!l) best.set(k, l = []); if (l.length < 3 || gain > l.at(-1).gain) { l.push({ gain, sure: level >= minLevel, k: `${b.head}|${a.head}`, a, b }); l.sort((x, y) => y.gain - x.gain); if (l.length > 3) l.pop(); } }, stats);
    const done = new Set(); let ok = 0, n = 0; for (const c of [...best.values()].flat().sort((x, y) => y.sure - x.sure || y.gain - x.gain)) { if (done.has(c.k)) continue; if (ok >= keep || n++ >= tries) break; const p = check(c.a.assets, c.b.assets, j, goal, c.gain); if (p) { ok++; done.add(c.k); found.push(p); } }
  }
  const out = [], score = (x) => net(x) * (rankBy === 'gain' ? 1 : x.direction.often);
  for (const goal of goals) {
    const l = found.filter((x) => x.goal === goal).sort(by(score)), heads = new Map(); for (const p of l) { const k = need ? `${p.head}|${p.mine}` : p.head; if (heads.size < improve && !heads.has(k)) heads.set(k, p); } // the best version of each target, improved piece by piece
    for (const p of heads.values()) { const [x, y] = p.trade.legs[0].from === D.me ? p.trade.legs : [...p.trade.legs].reverse(), q = polish(D, p.partner, goal, x.assets, y.assets, { most, total, minLevel, aim, must: need }); if (q.gain > p.quick + 1e-6) { const r = check(q.S, q.T, p.partner, goal, q.gain); if (r && net(r) > net(p)) { stats.improved++; l.push(r); } } }
    // the same target once, the same main piece of the owner at most `repeat` times
    const seen = new Map(), add = (k) => seen.set(k, (seen.get(k) ?? 0) + 1), n = (k) => seen.get(k) ?? 0; let c = 0;
    for (const p of l.sort(by(score))) if (n(`>${p.head}`) < variants && n(`<${p.mine}`) < repeat) { add(`>${p.head}`); add(`<${p.mine}`); out.push(p); if (++c >= show) break; }
  }
  return out;
}

// The same deal with fewer pieces: both main pieces stay, the reason to say yes stays as good, and at least `keep` of the owner's gain is left. null: every piece is needed.
// Real trades have five or more pieces in 30% of the cases, proposals in 76% (review/2-football.md, second look).
export function simpler(D, p, { keep = 0.75 } = {}) {
  if (p.trade.legs.length !== 2) return null; const [x, y] = p.trade.legs[0].from === D.me ? p.trade.legs : [...p.trade.legs].reverse(), pieces = (l) => l.assets.length;
  const sets = (l) => { const top = l.assets.reduce((a, b) => (D.worth(b).price > D.worth(a).price ? b : a)), rest = l.assets.filter((a) => a !== top); return Array.from({ length: 1 << rest.length }, (_, m) => [top, ...rest.filter((_, i) => m >> i & 1)]); };
  const all = sets(x).flatMap((S) => sets(y).map((T) => ({ S, T, n: S.length + T.length }))).filter((c) => c.n < pieces(x) + pieces(y)).sort((a, b) => a.n - b.n);
  for (let i = 0; i < all.length;) {
    const n = all[i].n, same = []; for (; i < all.length && all[i].n === n; i++) { const trade = twoTeam(D.me, p.partner, all[i].S, all[i].T), v = D.judge(trade, p.goal); if (v && v.level >= p.level && v.gain >= keep * p.gain && !D.problems(trade).length) same.push({ trade, key: tradeKey(trade), partner: p.partner, head: p.head, mine: p.mine, ...v }); }
    if (same.length) return same.sort(by((v) => v.gain))[0];
  }
  return null;
}

// Season simulation, rival effect and conflicts for the few trades that are shown.
export function refine(D, list) {
  return list.map((p) => {
    const sides = D.evaluate(p.trade, { method: 'season' }), used = new Set(p.trade.legs.flatMap((l) => l.assets.map(keyOf)));
    return { ...p, sides, rivals: D.rivals(p.trade), conflicts: list.map((q, i) => (q !== p && q.trade.legs.some((l) => l.assets.some((a) => used.has(keyOf(a)))) ? i + 1 : 0)).filter(Boolean) };
  });
}

// ---------------------------------------------------------------- three-team cycles: me -> j -> k -> me, every team has to gain
export function findCycles(D, { goals = D.dynasty ? ['now', 'later'] : ['now'], size = 6, most = 2, keep = 60, beat = {}, minLevel = 2, show = 5, stats = {} } = {}) {
  const F = fastState(D), me = D.me, ids = D.L.teams.map((t) => t.rosterId).filter((x) => x !== me), V = (k) => D.params[k].value, pm = D.profile(me), fair = V('fairRatio') * 1.1, spend = V('spend')[pm.mode] * pm.later, out = []; Object.assign(stats, { quick: 0, exact: 0 });
  const legs = new Map(), leg = (g, r, goal) => { const k = `${g}>${r}.${g === me || r === me ? goal : ''}`; if (!legs.has(k)) legs.set(k, packages(D, shortlist(D, g, r, g === me ? goal : goalOf(D, g), r === me ? goal : goalOf(D, r), size), g, r, most)); return legs.get(k); };
  const move = (rid, give, get) => { const s = F.teams.get(rid); for (const i of give.out) s.marks[i] = 1; const v = F.quick(s.base, s.marks, get.add) - s.lineup; for (const i of give.out) s.marks[i] = 0; return v; };
  const okFor = (rid, give, get, now) => { const star = give.top > get.top ? (get.n > 1 ? -1 : 0) : give.n > 1 ? 1 : 0; return D.levelOf(Math.log(get.price / give.price) + (star < 0 ? D.starCost(get.n) : star > 0 ? -D.starCost(give.n) : 0), now, get.later - give.later, Math.max(get.price, give.price), D.profile(rid).mode, star, 0, D.profile(rid).later) & 3; };
  for (const goal of goals) {
    const cand = [];
    for (const j of ids) for (const k of ids) if (j !== k) {
      const X = leg(me, j, goal), Y = leg(j, k, goal), Z = leg(k, me, goal);
      for (const x of X) for (let a = firstAt(Y, x.price / fair); a < Y.length && Y[a].price <= x.price * fair; a++) {
        const y = Y[a]; if (tooFew(D, j, y, x)) continue; stats.quick++; const jNow = move(j, y, x); if (okFor(j, y, x, jNow) < minLevel) continue;
        for (let b = firstAt(Z, x.price / fair); b < Z.length && Z[b].price <= x.price * fair; b++) {
          const z = Z[b], later = z.laterMine - x.laterMine; if (tooFew(D, me, x, z) || tooFew(D, k, z, y) || z.price > y.price * fair || z.price < y.price / fair || (goal === 'now' ? z.gain < V('minPoints') || later < -spend : later < Math.max(V('minLater') * Math.max(z.price, x.price), V('leastLater')))) continue; stats.quick++;
          const now = move(me, x, z); if ((goal === 'now' ? now < V('minPoints') : now < -V('giveUp')[pm.mode]) || later < -V('perPoint')[pm.mode] * now) continue; if (okFor(k, z, y, move(k, z, y)) < minLevel) continue; cand.push({ gain: goal === 'now' ? now : later, j, k, x, y, z });
        }
      }
    }
    const seen = new Set(); let n = 0;
    for (const c of cand.sort(by((q) => q.gain))) {
      const h = `${c.z.head}|${c.j}`; if (seen.has(h)) continue; if (n++ >= keep) break; const trade = { legs: [{ from: me, to: c.j, assets: c.x.assets }, { from: c.j, to: c.k, assets: c.y.assets }, { from: c.k, to: me, assets: c.z.assets }] }, v = D.judge(trade, goal); stats.exact++;
      if (v && v.level >= minLevel && v.gain > (beat[goal] ?? 0) && !D.problems(trade).length) { seen.add(h); out.push({ trade, key: tradeKey(trade), head: c.z.head, ...v }); if (out.filter((q) => q.goal === goal).length >= show) break; }
    }
  }
  return out;
}

// ---------------------------------------------------------------- state after a trade, and trades that depend on each other
export function applyTrade(L, trade, D) { // the league after the trade, forced cuts included; other proposals must be checked again against it
  const sides = sidesOf(trade), cuts = new Set(), after = L.teams.map((t) => {
    const s = sides.get(t.rosterId); if (!s) return t; const out = new Set(s.gives.map(keyOf)), add = s.gets.filter((a) => !isPick(a)).map(keyOf), drop = s.gives.filter((a) => !isPick(a)).map(keyOf), res = D.engine.rosterAfter(t.rosterId, { add, drop }), cut = res.cuts; cut.forEach((c) => { cuts.add(c); out.add(c); });
    const taxi = [...(t.taxi ?? []).filter((x) => !out.has(x)), ...res.taxi], reserve = [...(t.reserve ?? []).filter((x) => !out.has(x)), ...res.reserve]; // moves to taxi / injured reserve the rosterAfter decided
    return { ...t, players: [...t.players.filter((x) => !out.has(x)), ...add.filter((x) => !out.has(x))], taxi, reserve, picks: [...(t.picks ?? []).filter((p) => !out.has(keyOf(p))), ...s.gets.filter(isPick).map((p) => ({ ...p, ownerRosterId: t.rosterId }))] };
  });
  return { ...L, teams: after, freeAgents: [...L.freeAgents, ...cuts] };
}
// Is a proposal made earlier still possible in the league as it is now?
export const stillValid = (L, trade, opts) => createTradeDesk(L, { ...opts, sims: 100 }).problems(trade);

// Pairs "do B only if A was accepted". A has to be good on its own, so a refused B leaves nobody worse off than planned.
export function findSequences(D, first, { tries = 3, show = 3, find = {} } = {}) {
  const out = [];
  for (const a of first.slice(0, tries)) {
    const L2 = applyTrade(D.L, a.trade, D), D2 = createTradeDesk(L2, { ...D.opts, me: D.me, modes: { ...Object.fromEntries(D.L.teams.map((t) => [t.rosterId, D.profile(t.rosterId).mode])), ...(D.opts.modes ?? {}) } }), got = new Set(sidesOf(a.trade).get(D.me).gets.map(keyOf));
    for (const b of findTrades(D2, { goals: [a.goal], show: 6, ...find })) {
      const flips = b.trade.legs.some((l) => l.from === D.me && l.assets.some((x) => got.has(keyOf(x)))), alone = flips || D.problems(b.trade).length ? null : D.judge(b.trade, a.goal)?.gain ?? null, extra = b.gain - (alone ?? 0);
      if (flips || alone === null || extra > 0.25 * Math.abs(b.gain)) out.push({ goal: a.goal, first: a, then: b, needsFirst: flips || alone === null, why: flips ? 'uses what the first trade brings' : alone === null ? 'is not worth it (or not possible) before the first trade' : 'is worth clearly more after the first trade', gain: a.gain + b.gain, check: (L) => stillValid(L, b.trade, D.opts) });
    }
  }
  return out.sort(by((x) => x.gain)).slice(0, show);
}

// ---------------------------------------------------------------- negotiation: a ladder of real, legal packages for the same target
// The price axis is the partner's edge (how much more than he gives he gets, at market price). His lower end: the first package he has a reason to
// accept. The owner's upper end: the last package that still keeps his goal, his spending limit and beats his best other deal. No fixed percentages.
// others: the deals still open if this one fails, so pass the proposals ranked below it.
export function negotiate(D, p, { others = [], size = 13, spreadShare = 1 } = {}) {
  const j = p.partner, goal = p.goal, F = fastState(D), V = (k) => D.params[k].value, want = p.trade.legs.find((l) => l.to === D.me).assets, wantKeys = want.map(keyOf), give0 = p.trade.legs.find((l) => l.from === D.me).assets.map(keyOf), cost = D.dynasty ? 'laterMine' : 'price', stats = { pairs: 0, quick: 0 };
  const row = (g, r, a) => ({ w: D.worth(a), gain: F.gain(r, a), loss: F.loss(g, a) }), listA = shortlist(D, D.me, j, goal, goalOf(D, j), size); for (const a of p.trade.legs.find((l) => l.from === D.me).assets) if (!listA.some((x) => x.w.key === keyOf(a))) listA.push(row(D.me, j, a));
  const A = packages(D, listA, D.me, j, 3), core = want.map((a) => row(j, D.me, a)), extra = shortlist(D, j, D.me, goalOf(D, j), goal, 8).filter((x) => !wantKeys.includes(x.w.key) && x.w.price < 0.35 * sum(core, (c) => c.w.price)), B = [core, ...extra.map((x) => [...core, x])].flatMap((l) => packages(D, l, j, D.me, 4).filter((x) => x.n === l.length)).sort((a, b) => a.price - b.price), all = [];
  const alt = others.filter((o) => o.goal === goal && o.partner !== j && !o.trade.legs.some((l) => l.assets.some((a) => wantKeys.includes(keyOf(a))))).sort(by((o) => o.gain))[0], limit = (x) => !alt || (goal === 'now' ? x.now >= alt.gain || x.keep >= alt.sides[D.me].longTerm.price12 : x.keep >= alt.gain);
  scan(D, j, goal, A, B, { total: 6, minLevel: 1 }, (gain, level, a, b, now, later, his) => { const rel = Math.sqrt(sum([...a.set, ...b.set], (x) => x.w.spread ** 2)) / Math.max(1, (a.price + b.price) / 2); all.push({ level, a, b, now, keep: b[cost] - a[cost], his, rel, plain: b.n === core.length }); }, stats);
  const fine = (x) => { x.trade ??= twoTeam(D.me, j, x.a.assets, x.b.assets); x.v ??= D.judge(x.trade, goal) ?? 0; return x.v && !D.problems(x.trade).length; }, first = (l) => { for (const x of l.slice(0, 25)) if (fine(x)) return x; return null; };
  const good = all.filter((x) => x.level >= 2 && x.plain), top = first(good.filter(limit).sort(by((x) => x.his))); if (!top) return { zone: false, why: alt ? `No package they have a reason to accept beats your other deal for ${label(D, alt.trade.legs.find((l) => l.to === D.me).assets[0])}.` : 'No package gives both sides a reason.', alt };
  const low = first(good.sort((a, b) => a.his - b.his || b.keep - a.keep)) ?? top, open = first(all.filter((x) => x.his >= -spreadShare * x.rel - 1e-9 && x.his <= low.his + 1e-9 && x.keep >= low.keep - 1e-9).sort(by((x) => x.keep))) ?? low, mid = (low.his + top.his) / 2, near = (x) => -Math.abs(x.his - mid);
  const target = first(good.filter((x) => x.his >= low.his && x.his <= top.his).sort(by((x) => near(x) + (x.a.assets.some((a) => give0.includes(keyOf(a))) ? 0.02 : 0)))) ?? low, has = new Set(target.a.assets.map(keyOf));
  const sweet = first(good.filter((x) => x.a.n === target.a.n + 1 && [...has].every((k) => x.a.assets.some((a) => keyOf(a) === k)) && x.his > target.his && limit(x)).sort(by((x) => (x.his - target.his) / (target.keep - x.keep + 1)))), swap = first(good.filter((x) => x.a.head !== target.a.head && !x.a.assets.some((a) => keyOf(a) === target.a.head) && Math.abs(x.his - target.his) < 0.15).sort(by((x) => x.keep)));
  return { zone: true, open, target, stop: top, more: sweet, other: swap, alt, checked: stats.quick };
}

// ---------------------------------------------------------------- words
const signed = (x, d = 1) => `${x >= 0 ? '+' : '-'}${Math.abs(x).toFixed(d)}`, whole = (x) => Math.round(x).toLocaleString('en-US'), pct = (x) => `${Math.round(100 * x)}%`, ord = (n) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th'}`;
// Whose pick it is, always: both sides can send a 2027 1st.
export function label(D, a) { if (isPick(a)) return `${a.origRosterId === D.me ? 'your' : `${D.team.get(a.origRosterId)?.name ?? a.origRosterId}'s`} ${a.season} ${ord(a.round)}-round pick`; const p = D.who(keyOf(a)); return `${p.name} (${p.pos}, ${p.age ? Math.floor(p.age) : '?'}${p.outWeeks || p.weeksOut ? `, out ${p.outWeeks || p.weeksOut} weeks` : ''})`; }
const names = (D, l) => l.map((a) => label(D, a)).join(' + ');
const titleRival = (D, p) => p.rivals?.changes.find((x) => p.others.some((o) => o.rosterId === x.rosterId) && x.before >= 1.3 / D.L.teams.length && x.change >= 0.01);
export function describe(D, p) {
  const m = p.sides[D.me], u = m.utility, lines = [], later = D.dynasty ? m.longTerm.price12 : 0, share = D.dynasty ? later / D.profile(D.me).later : 0;
  for (const [id, s] of Object.entries(p.sides)) if (+id === D.me) lines.push(`You send ${names(D, s.gives)}.`, `You get ${names(D, s.gets)}.`);
  lines.push(`For you: ${signed(u.lineupPerWeek)} points a week on paper${u.lineupPerWeek >= 0.5 ? ` (expect about ${signed(u.lineupPerWeek * D.params.arrives.value)})` : ''}${u.title === undefined ? '' : `, title chance ${pct(u.titleBefore)} to ${pct(u.titleBefore + u.title)}`}${D.dynasty ? `, next-year value about ${signed(later, 0).replace(/\d+/, (x) => whole(+x))} (${signed(100 * share)}% of your roster)` : ''}. Market price: you give ${whole(m.market.give)}, you get ${whole(m.market.get)}.`);
  if (p.context) lines.push(p.context.text); // FantasyCalc's own numbers, see context.mjs (withContext)
  if (Math.abs(m.opinion) >= 0.1) lines.push(`${signed(m.opinion)} of those points rest on your own projections instead of the consensus.`);
  for (const w of p.warnings ?? []) lines.push(w.text);
  if (u.cuts.length) lines.push(`You have to cut ${names(D, u.cuts)}${D.engine.due(D.me).length ? ', on top of the cuts that are due anyway' : ''}.`); if (u.saved.length) lines.push(`You keep ${names(D, u.saved)}, whom you would have to cut otherwise.`); if (u.spare.length) lines.push(`${names(D, u.spare)}: you would have to cut them anyway.`); if (u.taxi?.length) lines.push(`You can move ${names(D, u.taxi)} to your taxi squad instead of cutting.`); if (u.reserve?.length) lines.push(`${names(D, u.reserve)} would go on your injured reserve.`); if (u.pickups?.length) lines.push(`Free roster spot: best pickup is ${names(D, u.pickups)}.`);
  for (const o of p.others) { const s = p.sides[o.rosterId]; lines.push(`${s.name} (${{ contend: 'contender', middle: 'middle of the league', build: 'rebuilding' }[s.mode]}) sends ${names(D, s.gives)}: ${o.words}. ${[...o.plus.map((x) => `+ ${x.text}`), ...o.minus.map((x) => `- ${x.text}`)].join('; ')}.${s.utility.saved.length ? ` They keep ${names(D, s.utility.saved)}, whom they would have to cut otherwise.` : ''}`); }
  if (p.others.length === 1 && p.direction) lines.push(`Direction: ${p.direction.words}. Accepted trades look like this ${p.direction.often} times as often as other deals of the same value.`);
  const c = titleRival(D, p); if (c) lines.push(`Careful: ${c.name} is a title rival and improves from ${pct(c.before)} to ${pct(c.before + c.change)}.`);
  if (p.conflicts?.length) lines.push(`Uses the same players as proposal ${p.conflicts.join(', ')}: do only one of them, then check again.`);
  return lines;
}
// The same proposal in two lines for a phone; describe() and describeDeal() belong behind a tap. (The review of cost counted 148 words for one proposal and 11 minutes for a team.)
// The price and missing quarterbacks are said here. Everything else is at least counted ("2 notes"), so nothing is hidden without a word.
export function describeShort(D, p) {
  const m = p.sides[D.me], u = m.utility, who = (id) => D.team.get(id)?.name ?? `Team ${id}`, brief = (l) => l.map((a) => { if (isPick(a)) return label(D, a).replace('-round pick', ''); const x = D.who(keyOf(a)); return `${x.name} (${x.pos}${x.outWeeks || x.weeksOut ? ', hurt' : ''})`; }).join(' + ');
  const legs = p.trade.legs, first = p.others.length === 1 ? `Give ${brief(m.gives)}, get ${brief(m.gets)} (${who(p.others[0].rosterId)}).` : `${[...legs.filter((l) => l.from === D.me).map((l) => `Give ${who(l.to)} ${brief(l.assets)}`), ...legs.filter((l) => l.to === D.me).map((l) => `get ${brief(l.assets)} from ${who(l.from)}`)].join(', ')}.`;
  const warned = p.warnings ?? [], has = (code) => warned.some((w) => w.code === code), edge = D.priceEdge(m), x = Math.exp(Math.abs(edge)).toFixed(2), qb = has('quarterbacks') ? D.passersLeft(D.me, m) : null;
  const reason = (o) => { const s = p.sides[o.rosterId], pts = `${signed(s.utility.lineupPerWeek)} points a week`, say = { window: `${pts} for a title run`, need: pts, timeline: 'more value for next year', star: 'the best player in the deal', price: 'a good price', even: 'a fair price' }; for (const k of Object.keys(say)) if (o.plus.some((y) => y.code === k)) return say[k]; return 'little'; };
  const notes = warned.filter((w) => !['price', 'quarterbacks'].includes(w.code)).length + (u.cuts.length ? 1 : 0) + (p.conflicts?.length ? 1 : 0) + (titleRival(D, p) ? 1 : 0), points = u.lineupPerWeek * (u.lineupPerWeek >= 0.5 ? D.params.arrives.value : 1); // what arrived of such a gain, not what the paper says
  const saves = [[u, 'you'], ...p.others.map((o) => [p.sides[o.rosterId].utility, 'them'])].filter(([x]) => x.saved.length).map(([x, whom]) => `${whom} ${x.saved.length === 1 ? 'a cut' : `${x.saved.length} cuts`}`);
  return [first, [`${signed(points)} points a week${D.dynasty ? `, ${signed(m.longTerm.price12, 0).replace(/\d+/, (z) => whole(+z))} next year` : ''}.`, has('price') ? `You give ${x} times the price: ask for more first.` : x === '1.00' ? 'Even at market price.' : `You ${edge > 0 ? 'get' : 'give'} ${x} times the price.`,
    qb === null ? '' : `Leaves you ${qb || 'no'} starting quarterback${qb === 1 ? '' : 's'}.`, p.context?.lopsided ? (p.context.favours === 'you' ? 'FantasyCalc: they will likely see this as unfair.' : 'FantasyCalc: you give clearly more.') : '', `They get ${p.others.map(reason).join(' and ')}.`, saves.length ? `Saves ${saves.join(' and ')}.` : '', notes ? `${notes} note${notes > 1 ? 's' : ''}.` : ''].filter(Boolean).join(' ')];
}
export function describeDeal(D, d) {
  if (!d.zone) return [`No deal: ${d.why}`]; const side = (x) => `send ${names(D, x.a.assets)} for ${names(D, x.b.assets)}`, edge = (x) => (Math.abs(x.his) < 0.02 ? 'even for them' : `they ${x.his > 0 ? 'get' : 'give'} ${Math.exp(Math.abs(x.his)).toFixed(2)} times the other side`), out = [`Open with: ${side(d.open)} (${edge(d.open)}; single experts differ by about ${pct(d.open.rel)} on such a package, so this ${d.open.his >= -d.open.rel ? 'is a normal difference of opinion' : 'is low: expect a counter-offer'}).`, `Fair target: ${side(d.target)} (${edge(d.target)}).`, `Walk away beyond: ${side(d.stop)} (${edge(d.stop)})${d.alt ? `; after that your other deal for ${names(D, d.alt.trade.legs.find((l) => l.to === D.me).assets)} is better` : ''}.`];
  if (d.more) out.push(`If they want a little more: ${side(d.more)} (${edge(d.more)}).`); if (d.other) out.push(`If they do not like the main piece: ${side(d.other)} (${edge(d.other)}).`); return out;
}
export const internals = { fastState, packages, scan, goalOf, shortlist };
