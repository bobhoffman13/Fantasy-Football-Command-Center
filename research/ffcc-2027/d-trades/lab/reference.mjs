// The search methods that `best` in search.mjs was compared with. Lab only, not for the app.
//   exhaustive     every in-band package, every gain computed exactly (the reference)
//   complementary  the same, but only over what one roster can spare and the other can use
//   beam           grow good single swaps into packages, one asset at a time
import { SHAPES, subsets } from '../search.mjs';

export function createReference(book, finder, { band = 0.15, minGain = 1 } = {}) {
  const { assets, kernel } = book, { side, scan, spots, tradable, sideGain, make, stats, isPlayer } = finder, market = book.consensus.price, curve = kernel.makeCurve();
  const sum = (list, f) => { let s = 0; for (const i of list) s += f[i]; return s; }, others = (me) => book.ids.filter((t) => t !== me);
  const fair = (p, q) => Math.abs(p - q) <= band * Math.max(p, q);

  // Exact rate x line-up change + roster-spot effect for every pair (players out, players in) the shapes allow.
  function table(S, mine, theirs, allow) {
    const ins = subsets(theirs, 3), at = new Map(ins.map((s, i) => [s.join(), i])), rows = new Map();
    for (const out of subsets(mine, 3)) {
      const most = allow[out.length]; if (most < 0) continue;
      const row = new Float32Array(ins.length).fill(NaN);
      for (const head of ins) {
        if (head.length > Math.max(0, most - 1)) break; // ins is ordered by size
        const line = scan(S, out, head, curve) - S.before;
        if (!head.length) row[0] = S.r * line + spots(S, out, 0, curve);
        if (most < 1) continue;
        const roster = spots(S, out, head.length + 1, curve), key = head.length ? `${head.join()},` : '';
        for (let j = head.length ? theirs.indexOf(head.at(-1)) + 1 : 0; j < theirs.length; j++) { const e = S.w.entries[theirs[j]]; row[at.get(key + theirs[j])] = S.r * (line + curve.add(e.k, e.v, e.avail)) + roster; }
      }
      rows.set(out.join(), row);
    }
    return { rows, at };
  }
  // visit(other, gives, gets, myGain, otherGain, priceOut, priceIn) for every in-band package.
  function enumerate(me, other, mine, theirs, shapes, visit) {
    const A = side(me), B = side(other), pa = mine.filter(isPlayer), pb = theirs.filter(isPlayer), size = shapes.map((s) => s.split('-').map(Number)), ok = new Set(shapes);
    const allow = (f) => [0, 1, 2, 3].map((n) => Math.max(-1, ...size.filter((s) => s[f] >= n).map((s) => s[1 - f])));
    const ta = table(A, pa, pb, allow(0)), tb = table(B, pb, pa, allow(1));
    const pack = (list) => subsets(list, 3).slice(1).map((s) => ({ s, p: s.filter(isPlayer).join(), price: sum(s, market), a: sum(s, A.w.later), b: sum(s, B.w.later) })).sort((x, y) => x.price - y.price);
    const X = pack(mine), Y = pack(theirs); let from = 0;
    for (const x of X) {
      while (from < Y.length && Y[from].price < x.price * (1 - band)) from++;
      for (let j = from; j < Y.length && Y[j].price * (1 - band) <= x.price; j++) {
        const y = Y[j]; if (!ok.has(`${x.s.length}-${y.s.length}`)) continue;
        stats.candidates++; visit(other, x.s, y.s, ta.rows.get(x.p)[ta.at.get(y.p)] + y.a - x.a, tb.rows.get(y.p)[tb.at.get(x.p)] + x.b - y.b, x.price, y.price);
      }
    }
  }
  function keeper(n) { // keeps the n best without building every trade
    const top = []; let floor = -Infinity;
    const trim = () => { top.sort((a, b) => b.score - a.score); if (top.length >= n) { top.length = n; floor = top[n - 1].score; } };
    return { add(score, build) { if (score <= floor) return; top.push({ score, build }); if (top.length > 8 * n) trim(); }, done() { trim(); return top.map((x) => x.build()); } };
  }
  function exhaustive(me, { shapes = SHAPES, top = 50, from = (t) => tradable(t), visit = null } = {}) {
    const keep = keeper(top);
    for (const o of others(me)) enumerate(me, o, from(me, o), from(o, me), shapes, (t, x, y, g, h, p, q) => { visit?.(t, x, y, g, h, p, q); if (g >= minGain && h >= minGain) keep.add(Math.sqrt(g * h), () => make([[me, t, x], [t, me, y]])); });
    return keep.done();
  }

  // Value created by moving an asset from one roster to the other, best first. Next year's price cancels out.
  function surplus(from, to) {
    const a = side(from), b = side(to); scan(b, [], [], curve);
    return tradable(from).map((i) => { const e = b.w.entries[i]; return [i, (isPlayer(i) ? b.r * curve.add(e.k, e.v, e.avail) - a.r * (a.loss.get(i) ?? 0) : 0) + b.w.later[i] - a.w.later[i]]; }).sort((x, y) => y[1] - x[1]);
  }
  function complementary(me, { shapes = SHAPES, top = 50, width = 8 } = {}) { // `width` assets per direction plus three picks as small change
    const from = (a, b) => { const s = surplus(a, b), some = s.slice(0, width).map((x) => x[0]); return [...some, ...s.filter(([i]) => !isPlayer(i) && !some.includes(i)).slice(0, 3).map((x) => x[0])].sort((p, q) => market[q] - market[p]); };
    return exhaustive(me, { shapes, top, from });
  }

  // Beam: seeds are the swaps that create the most value together (fair or not); then add one asset at a time to either side.
  function beam(me, { width = 12, top = 50, shapes = SHAPES } = {}) {
    const keep = keeper(top), ok = new Set(shapes);
    for (const o of others(me)) {
      const mine = tradable(me), theirs = tradable(o), seen = new Set();
      const look = (x, y) => {
        const key = `${[...x].sort((a, b) => a - b)}|${[...y].sort((a, b) => a - b)}`; if (seen.has(key)) return null; seen.add(key); stats.candidates++;
        const g = sideGain(me, x, y), h = sideGain(o, y, x);
        if (g >= minGain && h >= minGain && fair(sum(x, market), sum(y, market))) keep.add(Math.sqrt(g * h), () => make([[me, o, x], [o, me, y]]));
        return { x, y, both: g + h };
      };
      let states = mine.flatMap((a) => theirs.map((b) => look([a], [b]))).sort((p, q) => q.both - p.both).slice(0, 2 * width);
      for (let step = 0; step < 2; step++) {
        const next = [];
        for (const { x, y } of states) { for (const a of mine) if (!x.includes(a) && ok.has(`${x.length + 1}-${y.length}`)) next.push(look([...x, a], y)); for (const b of theirs) if (!y.includes(b) && ok.has(`${x.length}-${y.length + 1}`)) next.push(look(x, [...y, b])); }
        states = next.filter(Boolean).sort((p, q) => q.both - p.both).slice(0, width);
      }
    }
    return keep.done();
  }
  return { exhaustive, complementary, beam, surplus };
}
