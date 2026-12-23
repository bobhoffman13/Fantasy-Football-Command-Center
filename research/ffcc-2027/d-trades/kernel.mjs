// Exact line-up arithmetic for trade search: one pass over a roster gives the value of adding ANY player.
//
// b-valuation's lineupModel gives the expected optimal line-up of one roster (random availability, any mix of flex slots).
// A trade search asks that question tens of thousands of times. Two facts make it cheap:
//   1. A player of kind k worth v starts exactly when the better available players leave a legal place for a k.
//      Call that chance h_k(v). Walking the roster from best to worst gives h_k at every level, so
//         line-up          = sum of avail_i * h_k(i)(v_i) * v_i
//         gain of adding x = avail_x * integral of h_k from 0 to v_x          (x not on the roster yet)
//      One pass (about 30 microseconds) therefore replaces hundreds of separate line-up calculations.
//   2. The line-up is a weighted matroid rank function, so it is submodular: adding two players never gains more than the
//      two single gains, and losing two never costs less than the two single losses. Single numbers are true bounds.
// kernel.test.mjs checks both facts against lineupModel. No dependencies, runs in the browser.
import { SLOT_ELIGIBILITY } from '../shared/js/league.mjs';

const bits = (m) => { let n = 0; for (; m; m &= m - 1) n++; return n; };
const TINY = 1e-8; // line-up compositions rarer than this are ignored (total error below 1e-4 points, see the test)

// slots: starting slots. kindSets: distinct position lists of the players, for example [['QB'], ['RB'], ['RB', 'WR']].
export function lineupKernel(slots, kindSets) {
  const K = kindSets.length, masks = kindSets.map((ps) => slots.reduce((m, s, i) => (ps.some((p) => (SLOT_ELIGIBILITY[s] || [s]).includes(p)) ? m | (1 << i) : m), 0));
  const groups = [], where = new Array(K).fill(null), h = new Float64Array(K);
  masks.forEach((m, k) => { // kinds that share a slot depend on each other, the rest are separate small problems
    if (!m) return;
    const hit = groups.filter((g) => g.mask & m);
    for (const g of hit) groups.splice(groups.indexOf(g), 1);
    groups.push({ mask: hit.reduce((a, g) => a | g.mask, m), kinds: [k, ...hit.flatMap((g) => g.kinds)] });
  });
  for (const g of groups) { // table of all legal line-up compositions: how many of each kind can start together
    const m = g.kinds.map((k) => masks[k]), n = m.length, cap = m.map(bits), step = [], size = cap.reduce((a, c, i) => { step[i] = a; return a * (c + 1); }, 1);
    const count = (s, i) => Math.floor(s / step[i]) % (cap[i] + 1), id = new Int32Array(size).fill(-1);
    let S = 0;
    for (let s = 0; s < size; s++) {
      let legal = true;
      for (let sub = 1; sub < 1 << n && legal; sub++) { // Hall's condition: every subset of kinds needs enough slots
        let need = 0, have = 0;
        for (let i = 0; i < n; i++) if ((sub >> i) & 1) { need += count(s, i); have |= m[i]; }
        legal = need <= bits(have);
      }
      if (legal) id[s] = S++;
    }
    const next = new Int32Array(S * n).fill(-1), open = new Int32Array(S);
    for (let s = 0; s < size; s++) if (id[s] >= 0) for (let i = 0; i < n; i++) {
      if (count(s, i) < cap[i] && id[s + step[i]] >= 0) { next[id[s] * n + i] = id[s + step[i]]; open[id[s]] |= 1 << i; }
    }
    Object.assign(g, { n, next, open, p: new Float64Array(S), top: 0 });
    g.kinds.forEach((k, i) => { where[k] = { g, i }; });
  }

  // entries: [{ k, v, avail }] sorted by v, best first, waiver fill-ins included. Returns the expected optimal line-up
  // and fills `curve` if given.
  function scan(entries, curve = null) {
    let total = 0;
    if (curve) curve.n = 0;
    for (let k = 0; k < K; k++) h[k] = masks[k] ? 1 : 0;
    for (const g of groups) { g.p.fill(0); g.p[0] = 1; g.top = 0; }
    for (let e = 0; e < entries.length; e++) {
      const x = entries[e];
      if (x.k < 0 || !(x.avail > 0) || h[x.k] < TINY) continue; // someone who can never start changes nothing
      if (curve) curve.push(x.v, h);
      total += x.avail * h[x.k] * x.v;
      const { g, i } = where[x.k], { n, next, open, p, kinds } = g, a = x.avail;
      let reach = g.top;
      for (let s = g.top; s >= 0; s--) { // each composition either gains this player (chance a) or stays
        const ps = p[s];
        if (ps < TINY) continue;
        const to = next[s * n + i];
        if (to < 0) continue;
        const q = ps * a;
        p[s] = ps - q; p[to] += q;
        if (to > reach) reach = to;
        for (let shut = open[s] & ~open[to]; shut; shut &= shut - 1) h[kinds[31 - Math.clz32(shut & -shut)]] -= q; // places that closed
      }
      g.top = reach;
    }
    if (curve) { curve.push(0, h); curve.close(); }
    return total;
  }

  // The add curve: breakpoints (roster values, best first) with the start chance just above each of them.
  function makeCurve(capacity = 80) {
    const v = new Float64Array(capacity), hs = new Float64Array(capacity * K), cum = new Float64Array(capacity * K);
    return {
      n: 0,
      push(value, chance) { const j = this.n++; v[j] = value; for (let k = 0; k < K; k++) hs[j * K + k] = Math.max(0, chance[k]); },
      close() { // integrate the start chance from 0 upwards
        const last = this.n - 1;
        for (let k = 0; k < K; k++) { cum[last * K + k] = 0; for (let j = last - 1; j >= 0; j--) cum[j * K + k] = cum[(j + 1) * K + k] + hs[(j + 1) * K + k] * (v[j] - v[j + 1]); }
      },
      // Expected line-up points gained by adding a player of kind k worth `value`, available with chance `avail`.
      add(k, value, avail) {
        if (k < 0 || !(value > 0)) return 0;
        let lo = 0, hi = this.n - 1; // first breakpoint not above value
        while (lo < hi) { const m = (lo + hi) >> 1; if (v[m] <= value) hi = m; else lo = m + 1; }
        return avail * (cum[lo * K + k] + hs[lo * K + k] * (value - v[lo]));
      },
    };
  }
  const kindOf = (positions) => kindSets.findIndex((s) => s.length === positions.length && s.every((p, i) => p === positions[i]));
  return { scan, makeCurve, kindOf };
}
