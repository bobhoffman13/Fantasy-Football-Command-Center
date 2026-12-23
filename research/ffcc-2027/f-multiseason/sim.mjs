// Multi-season dynasty league simulator (SYNTHETIC leagues on a REAL-calibrated player world, see world.mjs).
// One season: trades -> rookie draft -> cuts and free agents -> 17 weeks with waivers and lineups -> playoffs.
// Everything random is addressed by name (seed, season, team, player), so two strategies replayed on the same world meet
// exactly the same injuries, scores, rookies and schedule. The only thing that differs is what the managers do.
import { startingSlots, activeRosterLimit, SLOT_ELIGIBILITY } from '../shared/js/league.mjs';
import { POS, WEEKS, compileParams, makeWorld, valueOfRank, key, unif, gauss, shuffled } from './world.mjs';
import { offseasonTrades, STRATEGIES } from './policies.mjs';

export { compileParams, makeWorld, STRATEGIES };
export const ROUNDS = 4, YEARS_AHEAD = 3; // tradable rookie rounds; picks of this and the next two drafts exist

// League-wide knobs that are ASSUMED, not measured. Sensitivity runs move them.
export const RULES = {
  tradeCost: 0.10,   // every trade costs the side that asks 10% of what it receives
  eliteTax: 0.10,    // several pieces for one star: the star's side is paid 10% more
  pickPrice: 1,      // price of rookie picks relative to expert consensus (1.43 = the rookie premium is fully priced in)
  pickDiscount: 0.85, // price of a pick one year further away (picks.json placeholder)
  taste: 0.15,       // how far managers' opinions of a player spread around the market (log scale)
  rivalTrades: 3,    // fair contender/rebuilder swaps between rivals each offseason
};

// ------------------------------------------------------------ league rules, compiled
export function compileLeague(league) {
  const slots = startingSlots(league).filter((s) => (SLOT_ELIGIBILITY[s] || [s]).some((p) => POS.includes(p))); // kickers and defences are the same for everybody
  const masks = POS.map((p) => slots.reduce((m, s, i) => ((SLOT_ELIGIBILITY[s] || [s]).includes(p) ? m | (1 << i) : m), 0));
  const bits = (m) => { let n = 0; for (; m; m &= m - 1) n++; return n; }, cap = masks.map(bits), step = [1]; for (let p = 1; p < 4; p++) step[p] = step[p - 1] * (cap[p - 1] + 1);
  const size = step[3] * (cap[3] + 1), count = (s, p) => Math.floor(s / step[p]) % (cap[p] + 1), legal = new Uint8Array(size), next = new Int32Array(size * 4).fill(-1);
  for (let s = 0; s < size; s++) { // Hall's condition: a set of starters is legal if every group of positions finds enough slots
    legal[s] = 1; for (let g = 1; g < 16; g++) { let need = 0, have = 0; for (let p = 0; p < 4; p++) if (g >> p & 1) { need += count(s, p); have |= masks[p]; } if (need > bits(have)) legal[s] = 0; }
  }
  for (let s = 0; s < size; s++) for (let p = 0; p < 4; p++) if (legal[s] && count(s, p) < cap[p] && legal[s + step[p]]) next[s * 4 + p] = s + step[p];
  const st = league.settings, T = league.total_rosters, P = Math.min(T, Number(st.playoff_teams) || 6), start = (Number(st.playoff_week_start) || 15) - 1;
  if (T % 2 || T > 16) throw new Error('even number of teams up to 16 expected');
  return { T, slots: slots.length, cap, next, limit: activeRosterLimit(league), taxi: Number(st.taxi_slots) || 0, reserve: Number(st.reserve_slots) || 0, P, start, rounds: Math.ceil(Math.log2(P)), median: !!st.league_average_match, sf: cap[0] > 1 };
}

// Exact best lineup for any mix of flex slots: legal sets of starters form a matroid, so taking players from best to worst
// whenever the set stays legal is optimal. value decides, score (default value) is added up. Values <= 0 cannot start.
const DEEP = 20;
function makeLineup(C, pos) {
  const top = Array.from({ length: 4 }, () => new Float64Array(DEEP)), who = Array.from({ length: 4 }, () => new Int32Array(DEEP)), n = new Int32Array(4), h = new Int32Array(4), out = { total: 0, filled: 0, state: 0, second: 0 };
  const put = (p, v, i) => { const t = top[p], q = who[p]; let m = n[p]; if (m === DEEP) { if (v <= t[m - 1]) return; m--; } else n[p]++; while (m > 0 && t[m - 1] < v) { t[m] = t[m - 1]; q[m] = q[m - 1]; m--; } t[m] = v; q[m] = i; };
  const fill = (score, base) => { let s = 0, sum = 0, k = 0; for (; k < C.slots; k++) { let b = -1, bv = 0; for (let p = 0; p < 4; p++) if (h[p] < n[p] && C.next[s * 4 + p] >= 0 && top[p][h[p]] > bv) { b = p; bv = top[p][h[p]]; } if (b < 0) break; sum += score ? score[base + who[b][h[b]]] : bv; h[b]++; s = C.next[s * 4 + b]; } out.filled = k; out.state = s; return sum; };
  return {
    out,
    week(ids, len, value, base, score, taxi) { n.fill(0); h.fill(0); for (let k = 0; k < len; k++) { const i = ids[k], v = value[base + i]; if (v > 0 && !taxi[i]) put(pos[i], v, i); } out.total = fill(score, base); return out; },
    // Projected strength of a roster: 82% first lineup, 18% second lineup (starters miss about 18% of games), waiver players fill holes.
    strength(ids, len, value, base, wire, skip = -1, add = -1, add2 = -1, add3 = -1) {
      n.fill(0); h.fill(0); for (let p = 0; p < 4; p++) { put(p, wire[p], -1); put(p, wire[p], -1); }
      for (let k = 0; k < len; k++) if (ids[k] !== skip) put(pos[ids[k]], value[base + ids[k]], ids[k]);
      if (add >= 0) put(pos[add], value[base + add], add); if (add2 >= 0) put(pos[add2], value[base + add2], add2); if (add3 >= 0) put(pos[add3], value[base + add3], add3);
      const a = fill(null, 0), b = fill(null, 0); return 0.82 * a + 0.18 * b;
    },
  };
}

// ------------------------------------------------------------ league state: who owns what
export function emptyState(W, C) {
  const Y = W.S + YEARS_AHEAD, pick = new Int8Array(Y * ROUNDS * C.T); for (let k = 0; k < pick.length; k++) pick[k] = k % C.T; // every pick starts with its own team
  return { owner: new Int8Array(W.N).fill(-1), taxi: new Uint8Array(W.N), pick, order: Int8Array.from({ length: C.T }, (_, i) => i) };
}
export const cloneState = (s) => ({ owner: s.owner.slice(), taxi: s.taxi.slice(), pick: s.pick.slice(), order: s.order.slice() });
export const pickId = (C, y, r, o) => (y * ROUNDS + r) * C.T + o;

// Startup draft: snake, market price with personal taste, light roster needs.
export function startupDraft(W, C, { seed = W.seed, taste = 0.25, season = 0 } = {}) {
  const st = emptyState(W, C), T = C.T, V = W.V, b = season * W.N, ids = W.active[season], cap = [C.sf ? (T > 10 ? 4 : 5) : 3, 11, 14, 4], cnt = new Int8Array(T * 4), order = shuffled(T, key(seed, 20)), per = C.limit + Math.min(C.taxi, 2);
  for (let r = 0; r < per; r++) for (let q = 0; q < T; q++) {
    const t = order[r % 2 ? T - 1 - q : q]; let best = -1, bv = -1;
    for (const i of ids) { if (st.owner[i] >= 0) continue; const p = W.pos[i], c = cnt[t * 4 + p]; if (c >= cap[p]) continue; const v = V[b + i] * Math.exp(taste * gauss(key(seed, 21, t, i), 0)) * (p === 0 && C.sf && c < 2 ? 1.25 : 1) * (p === 3 && c > 1 ? 0.6 : 1); if (v > bv) { bv = v; best = i; } }
    if (best >= 0) { st.owner[best] = t; cnt[t * 4 + W.pos[best]]++; }
  }
  return st;
}

// ------------------------------------------------------------ play seasons from..to-1. plans[t] = strategy of team t (null = ordinary rival)
export function playLeague({ W, C, P, state, plans = [], from = 0, to = W.S, seed = W.seed, rules = {}, onSeason = null, focal = null }) {
  const R = { ...RULES, ...rules }, { T, limit } = C, { N, pos, V, M } = W, st = state, line = makeLineup(C, pos), S = to - from, WIRE = [10, 5.5, 5.5, 4.5];
  const out = { title: new Int8Array(S), champ: new Int8Array(S), playoffs: new Uint8Array(S * T), wins: new Float32Array(S * T), points: new Float32Array(S * T), place: new Uint8Array(S * T), strength: new Float32Array(S * T), assets: new Float32Array((S + 1) * T), picksValue: new Float32Array((S + 1) * T), trades: new Uint8Array(S * T), scores: onSeason ? new Float32Array(WEEKS * T) : null };
  const ids = Array.from({ length: T }, () => new Int16Array(80)), len = new Int32Array(T), Mlg = new Float32Array((W.S + 1) * N), wire = new Float64Array(4), pf = new Float64Array(T), win = new Float64Array(T), wk = new Float64Array(T), hurt = new Int16Array(T);
  for (let s = from; s <= Math.min(to, W.S); s++) for (const i of W.active[s]) Mlg[s * N + i] = M[s * N + i] * P.mult[pos[i]];
  const add = (t, i) => { st.owner[i] = t; ids[t][len[t]++] = i; }, drop = (t, i) => { st.owner[i] = -1; st.taxi[i] = 0; const a = ids[t]; let k = 0; while (a[k] !== i) k++; a[k] = a[--len[t]]; };
  const keep = (s, i) => V[s * N + i] + 100 * Math.max(0, Mlg[s * N + i] - WIRE[pos[i]]);

  for (let s = from; s <= Math.min(to, W.S); s++) {
    const b = s * N, y = s - from, live = W.active[s];
    // 1. a new year: everybody knows the new projections and prices; players who left the league disappear
    len.fill(0); const here = new Uint8Array(N); for (const i of live) here[i] = 1; for (let i = 0; i < N; i++) if (st.owner[i] >= 0) { if (here[i]) ids[st.owner[i]][len[st.owner[i]]++] = i; else { st.owner[i] = -1; st.taxi[i] = 0; } }
    for (let p = 0; p < 4; p++) { const f = []; for (const i of live) if (st.owner[i] < 0 && pos[i] === p && !(W.rookie[i] && W.entry[i] === s)) f.push(Mlg[b + i]); f.sort((x, z) => z - x); wire[p] = f[2] || 1; }
    const strength = Float64Array.from({ length: T }, (_, t) => line.strength(ids[t], len[t], Mlg, b, wire)), rank = [...strength.keys()].sort((x, z) => strength[z] - strength[x]), rankOf = new Int8Array(T); rank.forEach((t, r) => { rankOf[t] = r; });
    const price = pickPrices(W, C, P, R, s, st, rankOf);
    const ctx = { W, C, P, R, s, b, st, ids, len, Mlg, wire, line, strength, rankOf, price, seed, year: y, trades: new Uint8Array(T), swap: (t, j, give, get) => { for (const a of give) (a < N ? (drop(t, a), add(j, a)) : (st.pick[a - N] = j)); for (const a of get) (a < N ? (drop(j, a), add(t, a)) : (st.pick[a - N] = t)); } };
    const worth = (dst) => { for (let t = 0; t < T; t++) { let v = 0, k0 = 0; for (let k = 0; k < len[t]; k++) v += V[b + ids[t][k]]; for (let k = 0; k < st.pick.length; k++) if (st.pick[k] === t) k0 += price[k]; dst[y * T + t] = v + k0; out.picksValue[y * T + t] = k0; } };
    worth(out.assets); if (s === to) break; // the last pass only measures what is left

    // 2. trades, best projected teams last so that nobody profits from acting first in a fixed order
    offseasonTrades(ctx, plans); out.trades.set(ctx.trades, y * T);

    // 3. rookie draft, worst team first; everybody takes the best player available in his own opinion
    const cls = W.rookieOrder[s], taken = new Uint8Array(cls.length);
    for (let r = 0; r < ROUNDS; r++) for (let q = 0; q < T; q++) { const t = st.pick[pickId(C, s, r, st.order[q])]; let best = -1, bv = -1; for (let k = 0; k < cls.length; k++) { if (taken[k]) continue; const v = V[b + cls[k]] * Math.exp(R.taste * gauss(key(seed, 22, t, cls[k]), 0)); if (v > bv) { bv = v; best = k; } if (k > r * T + q + 14) break; } if (best >= 0) { taken[best] = 1; add(t, cls[best]); } }

    // 4. cuts and free agents: legal rosters before week 1
    for (let t = 0; t < T; t++) { for (let k = 0; k < len[t]; k++) st.taxi[ids[t][k]] = 0; trim(t, s, b); }
    let fa = []; for (const i of live) if (st.owner[i] < 0) fa.push(i); fa.sort((x, z) => keep(s, z) - keep(s, x));
    for (let round = 0; round < limit; round++) { let moved = false; for (let q = 0; q < T; q++) { const t = st.order[q]; let act = 0; for (let k = 0; k < len[t]; k++) act += !st.taxi[ids[t][k]]; if (act < limit && fa.length) { add(t, fa.shift()); moved = true; } } if (!moved) break; }
    for (let t = 0; t < T; t++) out.strength[y * T + t] = line.strength(ids[t], len[t], Mlg, b, wire);

    // 5. the season
    playSeason(s, y, b, live);
  }
  return out;

  // Keep the most useful players; the least useful young ones go to the taxi squad while there is room.
  function trim(t, s, b) {
    const a = Array.from(ids[t].subarray(0, len[t])).sort((x, z) => keep(s, z) - keep(s, x)), young = (i) => W.ageOf(i, s) > 0 && s - W.entry[i] <= 1 && W.entry[i] >= 0;
    let taxi = 0; const act = []; for (const i of a) { if (act.length < limit) act.push(i); else if (young(i) && taxi < C.taxi) { st.taxi[i] = 1; taxi++; } else drop(t, i); }
    for (const i of act.filter(young).sort((x, z) => Mlg[b + x] - Mlg[b + z])) if (taxi < C.taxi && Mlg[b + i] < WIRE[pos[i]] + 1) { st.taxi[i] = 1; taxi++; }
  }

  function playSeason(s, y, b, live) {
    const { pts, fc, bye } = W, sched = shuffled(T, key(seed, 23, s)); pf.fill(0); win.fill(0); let alive = null, bracket = null; const out4 = new Int8Array(T).fill(-1), order = [];
    const free = Int16Array.from(live), score = new Float64Array(N);
    for (let w = 0; w < WEEKS; w++) {
      const bw = (s * WEEKS + w) * N, inPlay = w < C.start || (alive && alive.length > 1); if (!inPlay) break;
      // in-season worth: market price plus what he now looks like scoring
      for (const i of live) score[i] = V[b + i] + 100 * Math.max(0, Math.abs(fc[bw + i]) - WIRE[pos[i]]);
      const best = []; for (const i of free) if (st.owner[i] < 0) { if (best.length < T + 4) { best.push(i); best.sort((x, z) => score[z] - score[x]); } else if (score[i] > score[best[best.length - 1]]) { best[best.length - 1] = i; for (let k = best.length - 1; k > 0 && score[best[k]] > score[best[k - 1]]; k--) [best[k], best[k - 1]] = [best[k - 1], best[k]]; } }
      for (let q = 0; q < T; q++) {
        const t = sched[(q + w) % T], a = ids[t]; let act = 0, worst = -1, ws = Infinity; hurt[t] = 0;
        for (let k = 0; k < len[t]; k++) { const i = a[k]; if (st.taxi[i]) { if (Math.abs(fc[bw + i]) > 9 && fc[bw + i] > 0) st.taxi[i] = 0; else continue; } act++; if (fc[bw + i] < 0 && bye[s * N + i] !== w) hurt[t]++; if (score[i] < ws) { ws = score[i]; worst = i; } }
        let room = limit + Math.min(C.reserve, hurt[t]) - act;
        while (room < 0) { drop(t, worst); room++; ws = Infinity; for (let k = 0; k < len[t]; k++) { const i = a[k]; if (!st.taxi[i] && score[i] < ws) { ws = score[i]; worst = i; } } }
        const c = best[0]; if (c !== undefined && (room > 0 || score[c] > ws + 80)) { best.shift(); if (room <= 0) drop(t, worst); add(t, c); }
      }
      for (let t = 0; t < T; t++) {
        let o = line.week(ids[t], len[t], fc, bw, pts, st.taxi);
        if (o.filled < C.slots) { // a hole: stream the best available player who fits
          let c = -1, cv = 0; for (const i of free) if (st.owner[i] < 0 && fc[bw + i] > cv && C.next[o.state * 4 + pos[i]] >= 0) { c = i; cv = fc[bw + i]; }
          if (c >= 0) { let worst = -1, ws = Infinity; for (let k = 0; k < len[t]; k++) { const i = ids[t][k]; if (!st.taxi[i] && fc[bw + i] < 0 && score[i] < ws) { ws = score[i]; worst = i; } } if (worst >= 0) { drop(t, worst); add(t, c); o = line.week(ids[t], len[t], fc, bw, pts, st.taxi); } }
        }
        wk[t] = o.total; if (out.scores) out.scores[w * T + t] = o.total;
      }
      if (w < C.start) {
        const k = w % (T - 1), at = (j) => (j === 0 ? sched[0] : sched[1 + ((j - 1 + k) % (T - 1))]); for (let j = 0; j < T / 2; j++) { const x = at(j), z = at(T - 1 - j); if (wk[x] >= wk[z]) win[x]++; else win[z]++; }
        if (C.median) { const m = Array.from(wk).sort((x, z) => x - z); const mid = (m[T / 2 - 1] + m[T / 2]) / 2; for (let t = 0; t < T; t++) if (wk[t] > mid) win[t]++; }
        for (let t = 0; t < T; t++) pf[t] += wk[t];
        if (w === C.start - 1) { const table = [...pf.keys()].sort((x, z) => win[z] - win[x] || pf[z] - pf[x]); for (let q = T - 1; q >= C.P; q--) order.push(table[q]); alive = table.slice(0, C.P); for (const t of alive) out.playoffs[y * T + t] = 1; bracket = seeds(1 << C.rounds).map((k2) => (k2 < C.P ? alive[k2] : -1)); }
      } else {
        const nx = [], lost = []; for (let k = 0; k < bracket.length; k += 2) { const x = bracket[k], z = bracket[k + 1]; if (x < 0 || z < 0) nx.push(x < 0 ? z : x); else { const a = wk[x] >= wk[z] ? x : z; nx.push(a); lost.push(a === x ? z : x); } }
        lost.sort((x, z) => win[x] - win[z] || pf[x] - pf[z]); order.push(...lost); bracket = nx; alive = nx;
      }
    }
    const champ = bracket[0]; order.push(champ); st.order = Int8Array.from(order); out.champ[y] = champ;
    const byPts = [...pf.keys()].sort((x, z) => pf[z] - pf[x]); byPts.forEach((t, r) => { out.place[y * T + t] = r + 1; }); for (let t = 0; t < T; t++) { out.wins[y * T + t] = win[t]; out.points[y * T + t] = pf[t]; }
    if (onSeason) onSeason(s, out, st, ids, len);
  }
}
const seeds = (n) => { let a = [0]; while (a.length < n) { const m = a.length * 2; a = a.flatMap((x) => [x, m - 1 - x]); } return a; };

// Market price of every pick. This year's slot and class are known; later ones follow the original owner's strength only loosely.
export function pickPrices(W, C, P, R, s, st, rankOf) {
  const T = C.T, price = new Float64Array(st.pick.length), slot = (k) => valueOfRank(P.slotRank[Math.min(P.slotRank.length - 1, k)]), cls = W.rookieOrder[s] || [], at = new Int8Array(T); st.order.forEach((t, q) => { at[t] = q; });
  for (let y = s; y < Math.min(s + YEARS_AHEAD, price.length / (ROUNDS * T)); y++) for (let r = 0; r < ROUNDS; r++) {
    let mean = 0; for (let q = 0; q < T; q++) mean += slot(r * T + q) / T;
    for (let o = 0; o < T; o++) { const k = pickId(C, y, r, o); if (y === s) price[k] = (cls[r * T + at[o]] !== undefined ? W.V[s * W.N + cls[r * T + at[o]]] : 0) * R.pickPrice; else { const f = y === s + 1 ? 0.4 : 0.15; price[k] = (f * slot(r * T + (T - 1 - rankOf[o])) + (1 - f) * mean) * R.pickPrice * R.pickDiscount ** (y - s); } }
  }
  return price;
}
