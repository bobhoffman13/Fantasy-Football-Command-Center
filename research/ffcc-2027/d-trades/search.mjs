// Trade discovery: find trades that help EVERY side.
//   best       all two-team packages (up to 3-for-1 and 2-for-2 by default), exact: bound, sort, confirm
//   cycles     three-team trades: A gives to B, B to C, C to A, and every team gains
//   sequences  "if trade A happens, then trade B": B is searched on the rosters A leaves behind and is never offered alone
//
// A trade is { score, sides: { rosterId: { gives: [asset numbers], gets: [...], gain, priceOut, priceIn } } }.
// A gain is in price points: rate x change in weekly line-up + next year's price received - given - forced cuts + pickups.
// Why `best` is exact without trying everything: the line-up is submodular (kernel.mjs), so the gain from a package is never
// more than the sum of what each incoming player adds on his own. That bound needs one line-up pass per set of players given.
// Packages are confirmed exactly in order of their bound until no remaining bound can reach the list.
// The slower methods it was compared with (brute force, complementarity pruning, beam) are in lab/reference.mjs.

export const SHAPES = ['1-1', '2-1', '1-2', '2-2', '3-1', '1-3'];
// One number for ranking: geometric mean of the gains, so no side can be sacrificed. Negative when any side loses.
export const jointScore = (gains) => { const low = Math.min(...gains); return low <= 0 ? low : gains.reduce((a, g) => a * g, 1) ** (1 / gains.length); };
export const tradeKey = (t) => Object.keys(t.sides).sort((a, b) => a - b).map((id) => `${id}:${[...t.sides[id].gives].sort((a, b) => a - b).join()}`).join('|');
export function subsets(list, max) { // [] first, then singles, pairs, triples, each in list order
  const all = [[]]; let last = [[[], 0]];
  for (let n = 1; n <= max; n++) { const next = []; for (const [s, from] of last) for (let j = from; j < list.length; j++) { const x = [...s, list[j]]; next.push([x, j + 1]); all.push(x); } last = next; }
  return all;
}

export function createFinder(book, { minPrice = 150, band = 0.15, minGain = 1 } = {}) {
  const { assets, squads, kernel, wire, limit, dynasty, waiver, rate } = book, market = book.consensus.price;
  const stats = { scans: 0, candidates: 0, confirmed: 0 }, curve = kernel.makeCurve(), buf = [], known = new Map(), lists = new Map();
  const isPlayer = (i) => assets[i].kind === 'player', others = (me) => book.ids.filter((t) => t !== me);
  const sum = (list, f) => { let s = 0; for (const i of list) s += f[i]; return s; };
  const fair = (out, inn) => Math.abs(out - inn) <= band * Math.max(out, inn);
  function tradable(t) { // assets worth talking about, most valuable first
    if (!lists.has(t)) { const s = squads.get(t); lists.set(t, [...s.players, ...s.picks].filter((i) => !assets[i].streamed && assets[i].price >= minPrice).sort((a, b) => assets[b].price - assets[a].price)); }
    return lists.get(t);
  }

  // ---- one team
  function side(t) { // what does not depend on the trade: roster, line-up, cost of losing each player, who is cut first
    if (known.has(t)) return known.get(t);
    const w = book.viewOf(t), s = squads.get(t), base = s.active.map((i) => w.entries[i]).concat(wire).sort((a, b) => b.v - a.v);
    const S = { t, w, base, active: new Set(s.active), r: rate.get(t), loss: new Map() };
    S.before = kernel.scan(base); for (const i of s.active) S.loss.set(i, S.before - scan(S, [i], []));
    const keep = (i) => (dynasty ? w.price[i] : w.entries[i].v * 100) + 1000 * S.loss.get(i); // the valuation engine's cut rule
    S.cutOrder = [...s.active].sort((a, b) => keep(a) - keep(b)).slice(0, 8);
    known.set(t, S); return S;
  }
  function scan(S, out, inn, into = null) { // expected line-up of S after a change; fills an add curve if asked
    const E = S.w.entries, add = inn.length > 1 ? [...inn].sort((a, b) => E[b].v - E[a].v) : inn; let n = 0, j = 0;
    for (const x of S.base) { while (j < add.length && E[add[j]].v >= x.v) buf[n++] = E[add[j++]]; if (x.i === undefined || !out.includes(x.i)) buf[n++] = x; }
    while (j < add.length) buf[n++] = E[add[j++]];
    buf.length = n; stats.scans++; return kernel.scan(buf, into);
  }
  // Roster spots: over the limit somebody is cut and paid for; a spot opened by the trade goes to the best free agent.
  function spots(S, out, nIn, c) {
    let left = 0; for (const i of out) if (S.active.has(i)) left++;
    const size = S.active.size - left + nIn; let over = size - limit, g = 0;
    for (const i of S.cutOrder) { if (over <= 0) break; if (out.includes(i)) continue; g -= S.w.later[i] + S.r * S.loss.get(i); over--; }
    if (size < Math.min(limit, S.active.size)) { let best = 0; for (const i of waiver) best = Math.max(best, S.r * c.add(assets[i].k, assets[i].v, assets[i].avail) + S.w.later[i]); g += best; }
    return g;
  }
  function sideGain(t, gives, gets) { // exact gain of one team (byes aside; settle() in adapter.mjs adds those)
    const S = side(t), out = gives.filter(isPlayer), inn = gets.filter(isPlayer), last = inn.at(-1);
    let line = scan(S, out, inn.slice(0, -1), curve) - S.before;
    if (last !== undefined) { const e = S.w.entries[last]; line += curve.add(e.k, e.v, e.avail); }
    return S.r * line + spots(S, out, inn.length, curve) + sum(gets, S.w.later) - sum(gives, S.w.later);
  }
  // Any trade from its moves [[from, to, [assets]], ...], two teams or more.
  function make(moves) {
    const sides = {};
    for (const [a, b, list] of moves) for (const i of list) { (sides[a] ??= { gives: [], gets: [] }).gives.push(i); (sides[b] ??= { gives: [], gets: [] }).gets.push(i); }
    for (const [t, s] of Object.entries(sides)) { s.gain = sideGain(Number(t), s.gives, s.gets); s.priceOut = sum(s.gives, market); s.priceIn = sum(s.gets, market); }
    return { score: jointScore(Object.values(sides).map((s) => s.gain)), sides };
  }

  // ---- two teams
  // For every set of up to `max` players team t could give: what that costs, and what each newcomer would add afterwards.
  function giveTable(t, max, newcomers) {
    const S = side(t), rows = new Map();
    for (const out of subsets(tradable(t).filter(isPlayer), max)) {
      const line = S.r * (scan(S, out, [], curve) - S.before), add = new Float32Array(newcomers.length);
      for (let j = 0; j < newcomers.length; j++) { const e = S.w.entries[newcomers[j]]; add[j] = S.r * curve.add(e.k, e.v, e.avail) + S.w.later[newcomers[j]]; }
      rows.set(out.join(), { stay: [0, 1, 2, 3].map((n) => line + spots(S, out, n, curve)), add });
    }
    return rows;
  }
  function packs(t, max, newcomers) { // every package team t could send, cheapest first
    const S = side(t), rows = giveTable(t, max, newcomers);
    return subsets(tradable(t), max).slice(1).map((s) => { const p = s.filter(isPlayer); return { s, n: p.length, size: s.length, price: sum(s, market), later: sum(s, S.w.later), row: rows.get(p.join()) }; }).sort((a, b) => a.price - b.price);
  }
  function best(me, { top = 50, shapes = SHAPES, partners = others(me), accept = null } = {}) {
    const size = shapes.map((s) => s.split('-').map(Number)), giveMax = Math.max(...size.map((s) => s[0])), getMax = Math.max(...size.map((s) => s[1])), ok = size.reduce((m, [a, b]) => m | (1 << (a * 4 + b)), 0);
    const pool = partners.flatMap(tradable), at = new Int32Array(assets.length); pool.forEach((i, j) => { at[i] = j; });
    const X = packs(me, giveMax, pool), mine = tradable(me), my = new Int32Array(assets.length); mine.forEach((i, j) => { my[i] = j; });
    const found = [];
    for (const o of partners) {
      const Y = packs(o, getMax, mine); let from = 0;
      for (const x of X) {
        while (from < Y.length && Y[from].price < x.price * (1 - band)) from++;
        for (let j = from; j < Y.length && Y[j].price * (1 - band) <= x.price; j++) {
          const y = Y[j]; if (!((ok >> (x.size * 4 + y.size)) & 1)) continue;
          stats.candidates++;
          let g = x.row.stay[y.n] - x.later; for (const i of y.s) g += x.row.add[at[i]]; if (g < minGain) continue;
          let h = y.row.stay[x.n] - y.later; for (const i of x.s) h += y.row.add[my[i]]; if (h < minGain) continue;
          found.push({ o, x, y, bound: Math.sqrt(g * h) });
        }
      }
    }
    found.sort((a, b) => b.bound - a.bound);
    const list = []; let floor = -Infinity;
    for (const f of found) {
      if (list.length >= top && f.bound <= floor) break;
      const t = make([[me, f.o, f.x.s], [f.o, me, f.y.s]]); stats.confirmed++;
      if (t.score < minGain || (accept && !accept(t))) continue;
      list.push(t); if (list.length >= top) { list.sort((a, b) => b.score - a.score); list.length = top; floor = list.at(-1).score; }
    }
    return list.sort((a, b) => b.score - a.score);
  }

  // ---- three teams: cycles in the graph "this asset is worth more over there". me gives a to X, X gives x to Y, Y gives y to me.
  function cycles(me, { top = 50 } = {}) {
    const all = book.ids.flatMap(tradable), at = new Int32Array(assets.length); all.forEach((i, j) => { at[i] = j; });
    const swap = new Map(book.ids.map((t) => [t, new Map(packs(t, 1, all).map((p) => [p.s[0], p]))])); // one pass per asset given
    const gain = (t, give, get) => { const p = swap.get(t).get(give); return p.row.stay[isPlayer(get) ? 1 : 0] - p.later + p.row.add[at[get]]; };
    const found = [];
    for (const X of others(me)) for (const Y of others(me)) if (X !== Y) for (const a of tradable(me)) for (const y of tradable(Y)) {
      if (!fair(market[a], market[y])) continue;
      const g = gain(me, a, y); if (g < minGain) continue;
      for (const x of tradable(X)) {
        if (!fair(market[x], market[a]) || !fair(market[y], market[x])) continue;
        stats.candidates++; const p = gain(X, x, a), q = p < minGain ? 0 : gain(Y, y, x);
        if (q >= minGain) found.push({ score: Math.cbrt(g * p * q), moves: [[me, X, [a]], [X, Y, [x]], [Y, me, [y]]] });
      }
    }
    return found.sort((a, b) => b.score - a.score).slice(0, top).map((f) => make(f.moves));
  }

  // ---- "if A happens, then B". replay(A) returns the book for the rosters after A (desk.mjs), so B is judged on real state.
  function sequences(me, replay, { first = 5, top = 10 } = {}) {
    const out = [];
    for (const A of diverse(book, best(me, { top: 200 }), first)) {
      const next = replay(A), f = createFinder(next, { minPrice, band, minGain }), got = new Set(A.sides[me].gets.map((i) => assets[i].key));
      for (const B of f.best(me, { top: 40 })) if (B.sides[me].gives.some((i) => got.has(next.assets[i].key))) out.push({ first: A, then: B, book: next, requires: 'first', gain: A.sides[me].gain + B.sides[me].gain, ifOnlyFirst: A.sides[me].gain });
      for (const k of Object.keys(stats)) stats[k] += f.stats[k];
    }
    return out.sort((a, b) => b.gain - a.gain).slice(0, top);
  }
  return { best, cycles, sequences, make, sideGain, tradable, side, scan, spots, stats, isPlayer };
}

// The raw top list is dozens of versions of one idea. Keep at most `per` trades around the same main asset.
export function diverse(book, trades, n = 10, per = 1) {
  const used = new Map(), out = [], price = book.consensus.price;
  for (const t of trades) {
    const main = Object.values(t.sides).map((s) => s.gets.reduce((a, b) => (price[b] > price[a] ? b : a)));
    if (main.some((i) => (used.get(i) ?? 0) >= per)) continue;
    for (const i of main) used.set(i, (used.get(i) ?? 0) + 1);
    out.push(t); if (out.length >= n) break;
  }
  return out;
}
