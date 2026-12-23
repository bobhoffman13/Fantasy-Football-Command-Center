// Twelve teams inside one World: rosters, picks, trades, rookie draft, cuts, waivers, line-ups, regular season, playoffs.
// Every decision uses only what a manager could know then (projections and prices), never the true level or future points.
// Randomness of decisions comes from a hash of (seed, year, moment, team, asset), so two strategies in one world face the same luck.
import { WEEKS, SEG } from './world.mjs';

const RMAX = 64, REG = 14, OUT = 0.16, PAIR = 1.02, KR = 24; // OUT = share of games a starter misses (injury and bye), when his back-up plays; PAIR = extra spread because team-mates score together; KR = replays of the luck per season
const fmix = (h) => { h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return (h ^ (h >>> 16)) >>> 0; };
export const STANCE = { contend: { pts: 700, old: 1.1, young: 0.95, pick: 0.85 }, neutral: { pts: 400, old: 1, young: 1, pick: 1 }, rebuild: { pts: 80, old: 0.85, young: 1.12, pick: 1.15 } };

export class League {
  constructor(M, W) {
    this.M = M; this.W = W; const n = STANCE.neutral, mixIn = (x) => Object.fromEntries(Object.keys(x).map((k) => [k, Math.max(0, n[k] + M.stance * (x[k] - n[k]))])); this.ST = [mixIn(STANCE.rebuild), n, mixIn(STANCE.contend)]; this.skill = new Float64Array(M.nTeams); const T = this.T = M.nTeams, N = W.N, Y = W.years; this.Y = Y; this.nPick = (Y + 4) * 4 * T;
    this.own = new Int8Array(N); this.ros = new Int16Array(T * RMAX); this.cnt = new Int16Array(T); this.pk = new Int8Array(this.nPick); this.drafted = new Int16Array(this.nPick);
    this.slot = new Int8Array(T); this.rank = new Int8Array(T); this.str = new Float64Array(T); this.lean = new Float64Array(T); this.act = new Float64Array(T); this.stance = new Int8Array(T); this.finish = new Int8Array(T);
    this.state = [this.own, this.ros, this.cnt, this.pk, this.slot, this.rank, this.str, this.lean, this.act, this.stance, this.finish, this.skill];
    this.TOP = new Float64Array(32); this.TID = new Int16Array(32); const S = M.S; this.K = [S.QB + S.SF + 1, S.RB + S.FLEX + S.SF + 1, S.WR + S.FLEX + S.SF + 1, S.TE + S.FLEX + S.SF + 1]; this.need = [S.QB, S.RB, S.WR, S.TE]; this.c = new Int8Array(4);
    this.pts = new Float64Array(T * WEEKS); this.mu = new Float64Array(T * WEEKS); this.sg = new Float64Array(T * WEEKS); this.title = new Float64Array(T); this.playoffs = new Float64Array(T); this.low = new Float64Array(T); this.xw = new Float64Array(T); this.rp = new Float64Array(T * WEEKS); this.wins = new Float64Array(T); this.pf = new Float64Array(T); this.ap = new Float64Array(T); this.muReg = new Float64Array(T); this.muPo = new Float64Array(T); this.day1 = new Float64Array(T);
    this.opt = { rivalsTrade: true, policies: new Array(T).fill(null) }; this.trades = 0; this.log = null; this.adds = new Int16Array(T);
    const L = () => ({ n: 0, a: new Int32Array(110), p: new Float64Array(110), u: new Float64Array(110), l: new Float64Array(110), z: new Float64Array(110) }); this.LA = L(); this.LB = L();
  }
  copyFrom(o) { for (let k = 0; k < this.state.length; k++) this.state[k].set(o.state[k]); this.seed = o.seed; this.trades = 0; this.opt.policies.fill(null); return this; }
  u(a, b, c, d) { let h = this.seed; h = Math.imul(h ^ (a + 0x9e37), 0x9e3779b1); h ^= h >>> 15; h = Math.imul(h ^ (b + 0x7f4a), 0x9e3779b1); h ^= h >>> 15; h = Math.imul(h ^ (c + 0x7c15), 0x9e3779b1); h ^= h >>> 15; h = Math.imul(h ^ (d + 0x1656), 0x9e3779b1); return fmix(h) / 4294967296; }
  g(a, b, c, d) { return this.M.GT[(this.u(a, b, c, d) * 16384) | 0]; }

  /** Line-up total for decisions: exact best line-up (strict slots, then FLEX, then SUPER_FLEX), each starter replaced by the best back-up in OUT of the weeks. Up to three players out and in. */
  line(t, val, off, g0 = -1, g1 = -1, g2 = -1, r0 = -1, r1 = -1, r2 = -1, exact = false) {
    const { TOP, K, need, c, ros, M, W } = this, pos = W.pos, b = t * RMAX, n = this.cnt[t]; TOP.fill(0);
    for (let j = 0; j < n + 3; j++) {
      const i = j < n ? ros[b + j] : j === n ? r0 : j === n + 1 ? r1 : r2; if (i < 0 || i === g0 || i === g1 || i === g2) continue;
      const v = val[off + i], q = pos[i]; let k = q * 8 + K[q] - 1; if (v <= TOP[k]) continue; while (k > q * 8 && TOP[k - 1] < v) { TOP[k] = TOP[k - 1]; k--; } TOP[k] = v;
    }
    let s = 0; for (let q = 0; q < 4; q++) { c[q] = need[q]; for (let k = 0; k < need[q]; k++) s += TOP[q * 8 + k]; }
    for (let f = 0; f < M.S.FLEX; f++) { let q = 1; if (TOP[16 + c[2]] > TOP[8 + c[1]]) q = 2; if (TOP[24 + c[3]] > TOP[q * 8 + c[q]]) q = 3; s += TOP[q * 8 + c[q]]; c[q]++; }
    for (let f = 0; f < M.S.SF; f++) { let q = 0; for (let k = 1; k < 4; k++) if (TOP[k * 8 + c[k]] > TOP[q * 8 + c[q]]) q = k; s += TOP[q * 8 + c[q]]; c[q]++; }
    if (exact) return s; let d = 0; for (let q = 0; q < 4; q++) d += c[q] * Math.max(M.faLevel[q], TOP[q * 8 + c[q]]); return (1 - OUT) * s + OUT * Math.min(s, d);
  }
  /** One week: line-up chosen by the manager's own projection, paid in real points. Writes points and true expected points. */
  week(t, y, w) {
    const { TOP, TID, K, need, c, ros, M, W } = this, pos = W.pos, b = t * RMAX, n = this.cnt[t], N = W.N, O = y * N; TOP.fill(0); TID.fill(-1);
    for (let j = 0; j < n; j++) { const i = ros[b + j], v = W.look[(O + i) * WEEKS + w], q = pos[i]; let k = q * 8 + K[q] - 1; if (v <= TOP[k]) continue; while (k > q * 8 && TOP[k - 1] < v) { TOP[k] = TOP[k - 1]; TID[k] = TID[k - 1]; k--; } TOP[k] = v; TID[k] = i; }
    let p = this.skill[t], m = p, vr = 0; const take = (k) => { const i = TID[k]; if (i >= 0) { const x = (O + i) * WEEKS + w, mm = W.mean[x], q = pos[i], z = M.wkA[q] + M.wkB[q] * mm; p += W.pts[x]; m += mm; if (mm > 0) vr += z * z; } };
    for (let q = 0; q < 4; q++) { c[q] = need[q]; for (let k = 0; k < need[q]; k++) take(q * 8 + k); }
    for (let f = 0; f < M.S.FLEX; f++) { let q = 1; if (TOP[16 + c[2]] > TOP[8 + c[1]]) q = 2; if (TOP[24 + c[3]] > TOP[q * 8 + c[q]]) q = 3; take(q * 8 + c[q]); c[q]++; }
    for (let f = 0; f < M.S.SF; f++) { let q = 0; for (let k = 1; k < 4; k++) if (TOP[k * 8 + c[k]] > TOP[q * 8 + c[q]]) q = k; take(q * 8 + c[q]); c[q]++; }
    this.pts[t * WEEKS + w] = p; this.mu[t * WEEKS + w] = m; this.sg[t * WEEKS + w] = Math.sqrt(vr) * PAIR;
  }

  add(t, i) { this.ros[t * RMAX + this.cnt[t]++] = i; this.own[i] = t; }
  drop(t, i) { const b = t * RMAX, n = this.cnt[t]; for (let j = 0; j < n; j++) if (this.ros[b + j] === i) { this.ros[b + j] = this.ros[b + n - 1]; this.cnt[t]--; this.own[i] = -1; return; } throw new Error('player not on this roster'); }
  move(a, from, to) { const N = this.W.N; if (a >= N) { if (this.pk[a - N] !== from) throw new Error('pick not owned'); this.pk[a - N] = to; } else { this.drop(from, a); this.add(to, a); } }
  limit(t, y) { let k = 0; const b = t * RMAX; for (let j = 0; j < this.cnt[t]; j++) if (y - this.W.first[this.ros[b + j]] <= 1) k++; return this.M.active + Math.min(this.M.taxi, k); }

  startup(seed) {
    const { M, W, T } = this, N = W.N; this.seed = fmix(Math.imul(seed + 1, 0x9e3779b1)); this.own.fill(-1); this.cnt.fill(0); for (let k = 0; k < this.nPick; k++) this.pk[k] = k % T;
    for (let t = 0; t < T; t++) { this.lean[t] = this.g(1, t, 0, 0); this.skill[t] = M.skill * this.g(11, t, 0, 0); this.act[t] = 0.25 + 1.75 * this.u(2, t, 0, 0) ** 2; this.finish[t] = t; }
    const n = W.nAlive[0], av = []; for (let j = 0; j < n; j++) { const i = W.alive[j]; if (W.p1[i] > 0) av.push(i); } av.sort((a, b) => W.p1[b] - W.p1[a]);
    const cap = [[3, 0.55], [8, 0.7], [11, 0.7], [2, 0.6]], cn = new Int16Array(T * 4), rounds = M.active + M.taxi;
    for (let r = 0; r < rounds; r++) for (let k = 0; k < T; k++) {
      const t = r % 2 ? T - 1 - k : k; let best = -1, bv = -1; for (let j = 0; j < Math.min(av.length, 45); j++) { const i = av[j], q = W.pos[i], c = cn[t * 4 + q]; const v = W.p1[i] * Math.exp(M.startupSpread * this.g(3, t, i, 0)) * (c >= cap[q][0] ? cap[q][1] ** (c - cap[q][0] + 1) : 1) * (r > 9 && c < this.need[q] + (q === 0 ? M.S.SF : 0) ? 3 : 1); if (v > bv) { bv = v; best = j; } }
      const i = av[best]; av.splice(best, 1); this.add(t, i); cn[t * 4 + W.pos[i]]++;
    }
  }

  strengths(y, val) { const { T, str, rank } = this; for (let t = 0; t < T; t++) str[t] = this.line(t, val, y * this.W.N); for (let t = 0; t < T; t++) { let r = 0; for (let k = 0; k < T; k++) if (str[k] > str[t] || (str[k] === str[t] && k < t)) r++; rank[t] = r; } }
  /** Who goes for it? Line-up strength against the league, the manager's own leaning, some noise. In season the standings count too. */
  stances(y, phase) {
    const { T, str } = this; let m = 0, s = 0; for (let t = 0; t < T; t++) m += str[t] / T; for (let t = 0; t < T; t++) s += (str[t] - m) ** 2 / T; s = Math.sqrt(s) || 1;
    for (let t = 0; t < T; t++) { let z = (str[t] - m) / s; if (phase) z = 0.5 * z + 0.5 * (this.wins[t] - 5.5) / 2; z += 0.45 * this.lean[t] + 0.35 * this.g(4, t, y, phase); this.stance[t] = z > 0.45 ? 2 : z < -0.45 ? 0 : 1; }
  }
  price(a, y, phase) { const { M, W, T } = this, N = W.N; if (a < N) return (phase ? W.p3 : W.p1)[y * N + a]; const c = a - N, o = c % T, rd = ((c / T) | 0) % 4, py = (c / (4 * T)) | 0, ah = py - y; return M.pickPrice(phase, ah, rd, ah === 0 ? this.slot[o] : this.rank[o]); }
  group(i, y) { const q = this.W.pos[i], a = y - this.W.born[i]; return a >= this.M.oldFrom[q] ? 2 : a < this.M.youngBelow[q] ? 0 : 1; }

  /** Everything team t can trade, with price p, worth u to `st` (tilts of its owner's plan) and line-up points l lost (own) or won (other team's view). */
  list(L, t, y, phase, minPrice = 120) {
    const { W, T, pk } = this, N = W.N, b = t * RMAX; let n = 0; for (let j = 0; j < this.cnt[t]; j++) { const i = this.ros[b + j], p = this.price(i, y, phase); if (p >= minPrice) { L.a[n] = i; L.p[n++] = p; } }
    for (let py = y + phase; py <= Math.min(y + 2 + phase, this.Y + 3); py++) for (let rd = 0; rd < 3; rd++) for (let o = 0; o < T; o++) { const c = (py * 4 + rd) * T + o; if (pk[c] === t && n < 105) { L.a[n] = N + c; L.p[n++] = this.price(N + c, y, phase); } } L.n = n; return L;
  }
  worth(a, p, st, y, t) { const N = this.W.N, f = a >= N ? st.pick : [st.young, 1, st.old][this.group(a, y)]; return p * f * Math.exp(this.M.taste * this.g(5, t, a, y)); }

  /** Trades between rivals: two managers look at a few assets of each other and swap when both think they gain. */
  rivals(y, phase) {
    const { M, T, W, LA, LB, opt } = this, N = W.N, val = phase ? W.m3 : W.m1, O = y * N, tries = M.naturalTrades[phase]; let sum = 0; for (let t = 0; t < T; t++) sum += opt.policies[t] ? 0 : this.act[t];
    const pick = (x, not) => { let s = sum - (not >= 0 ? this.act[not] : 0), v = x * s; for (let t = 0; t < T; t++) { if (opt.policies[t] || t === not) continue; v -= this.act[t]; if (v < 0) return t; } return -1; };
    for (let k = 0; k < tries; k++) {
      const a = pick(this.u(6, y * 2 + phase, k, 0), -1), b = pick(this.u(6, y * 2 + phase, k, 1), a); if (a < 0 || b < 0) continue;
      const sa = this.ST[this.stance[a]], sb = this.ST[this.stance[b]]; this.list(LA, a, y, phase); this.list(LB, b, y, phase); const A = [], B = [];
      for (const [L, X, s] of [[LA, A, 2], [LB, B, 3]]) for (let j = 0; j < 9 && L.n; j++) { const x = (this.u(7, y * 2 + phase, k * 16 + j, s) * L.n) | 0; if (!X.includes(x)) X.push(x); }
      const a0 = this.line(a, val, O), b0 = this.line(b, val, O), ga = [], gb = [], ra = [], rb = []; // ga = what a gives up, rb = what b gains from it, and so on
      for (const x of A) { const i = LA.a[x], P = LA.p[x], pl = i < N; ga.push(this.worth(i, P, sa, y, a) + sa.pts * (pl ? a0 - this.line(a, val, O, i) : 0)); rb.push(this.worth(i, P, sb, y, b) + sb.pts * (pl ? this.line(b, val, O, -1, -1, -1, i) - b0 : 0)); }
      for (const x of B) { const i = LB.a[x], P = LB.p[x], pl = i < N; gb.push(this.worth(i, P, sb, y, b) + sb.pts * (pl ? b0 - this.line(b, val, O, i) : 0)); ra.push(this.worth(i, P, sa, y, a) + sa.pts * (pl ? this.line(a, val, O, -1, -1, -1, i) - a0 : 0)); }
      let best = 0, bt = null; const test = (i, j, m, n) => { const pa = LA.p[A[i]] + (m >= 0 ? LA.p[A[m]] : 0), pb = LB.p[B[j]] + (n >= 0 ? LB.p[B[n]] : 0); if (pa > 2 * pb || pb > 2 * pa) return; const da = ra[j] + (n >= 0 ? ra[n] : 0) - ga[i] - (m >= 0 ? ga[m] : 0), db = rb[i] + (m >= 0 ? rb[m] : 0) - gb[j] - (n >= 0 ? gb[n] : 0), s = Math.min(da, db) / Math.sqrt(pa + pb); if (s > best) { best = s; bt = [i, j, m, n]; } };
      for (let i = 0; i < A.length; i++) for (let j = 0; j < B.length; j++) { test(i, j, -1, -1); for (let m = i + 1; m < A.length; m++) test(i, j, m, -1); for (let n = j + 1; n < B.length; n++) test(i, j, -1, n); }
      if (!bt || this.cnt[a] > 58 || this.cnt[b] > 58) continue; const [i, j, m, n] = bt, G = [LA.a[A[i]]], R = [LB.a[B[j]]]; if (m >= 0) G.push(LA.a[A[m]]); if (n >= 0) R.push(LB.a[B[n]]);
      for (const z of G) this.move(z, a, b); for (const z of R) this.move(z, b, a); this.trades++;
    }
  }

  /** Trades of a team with a plan, always at market price plus friction; the partner must agree from his own point of view.
   *  plan = { n: [May, deadline] trades, pts, old, prime, young, pick, elite, mid, low, three } ; see policies.mjs. Leftover change is lost. */
  planned(t, plan, y, phase) {
    const { M, W, T } = this, N = W.N, val = phase ? W.m3 : W.m1, O = y * N, max = plan.n[phase], f = M.friction + (this.opt.crowd || 0); let bank = 0, done = 0; if (!max || !(f < 10)) return 0;
    const mine = this.LA, th = this.LB, tilt = (a, p) => { const k = a >= N ? plan.pick : [plan.young, plan.prime, plan.old][this.group(a, y)], r = M.rankOfPrice(p); return p * k * (r <= 24 ? plan.elite ?? 1 : r <= 60 ? 1 : plan.low ?? 1); };
    for (let round = 0; round < max; round++) {
      const s0 = this.line(t, val, O); this.list(mine, t, y, phase, 60); let best = null, bs = plan.min ?? 120, bk = -1;
      for (let j = 0; j < mine.n; j++) { const a = mine.a[j]; mine.l[j] = a < N ? s0 - this.line(t, val, O, a) : 0; mine.u[j] = tilt(a, mine.p[j]) + plan.pts * mine.l[j]; }
      const ord = Array.from({ length: mine.n }, (_, j) => j).filter((j) => !(plan.keep && plan.keep(this, mine.a[j], y))).sort((a, b) => mine.u[a] / mine.p[a] - mine.u[b] / mine.p[b]).slice(0, 16);
      for (let o = 0; o < T; o++) {
        if (o === t || this.u(8, o, y * 2 + phase, 0) > 0.35 + 0.5 * this.act[o] || this.cnt[o] > 56) continue; const so = this.ST[this.opt.rivalsTrade ? this.stance[o] : 1], o0 = this.line(o, val, O); this.list(th, o, y, phase, 60);
        for (let j = 0; j < th.n; j++) { const a = th.a[j]; if (this.u(14, a, y * 2 + phase, o) >= M.block) { th.u[j] = 0; continue; } th.u[j] = tilt(a, th.p[j]) + (a < N && plan.pts ? plan.pts * (this.line(t, val, O, -1, -1, -1, a) - s0) : 0); th.l[j] = -1; }
        const cost = (j) => { if (th.l[j] < 0) { const a = th.a[j]; th.l[j] = this.worth(a, th.p[j], so, y, o) + (a < N ? so.pts * (o0 - this.line(o, val, O, a)) : 0); } return th.l[j]; }, gz = new Float64Array(mine.n).fill(-1), gain = (j) => { if (gz[j] < 0) { const a = mine.a[j]; gz[j] = this.worth(a, mine.p[j], so, y, o) + (a < N ? so.pts * (this.line(o, val, O, -1, -1, -1, a) - o0) : 0); } return gz[j]; };
        // one or two (three) of mine for one of theirs, or one of mine for two of theirs; cheap price test first, exact line-up last
        const tryIt = (a, b, c, x, z) => {
          const pg = mine.p[a] + (b >= 0 ? mine.p[b] : 0) + (c >= 0 ? mine.p[c] : 0), pr = th.p[x] + (z >= 0 ? th.p[z] : 0), due = pr * (1 + f); if (pg + Math.min(bank, 0.1 * pr) < due || pg > 1.35 * due) return;
          let dU = th.u[x] + (z >= 0 ? th.u[z] : 0) - mine.u[a] - (b >= 0 ? mine.u[b] : 0) - (c >= 0 ? mine.u[c] : 0); if (dU <= bs) return; const key = this.opt.casual ? this.u(15, mine.a[a] * 7 + (b >= 0 ? mine.a[b] : 0), th.a[x] * 7 + (z >= 0 ? th.a[z] : 0), y * 2 + phase) : 0; if (this.opt.casual && key <= bk) return; // a casual trader takes any deal that fits his plan, not the best one
          if (gain(a) + (b >= 0 ? gain(b) : 0) + (c >= 0 ? gain(c) : 0) - cost(x) - (z >= 0 ? cost(z) : 0) < 0) return; const P = (l, k) => (k >= 0 && l.a[k] < N ? l.a[k] : -1), T1 = (l, k) => (k >= 0 ? tilt(l.a[k], l.p[k]) : 0);
          if (plan.pts) { dU = plan.pts * (this.line(t, val, O, P(mine, a), P(mine, b), P(mine, c), P(th, x), P(th, z)) - s0) + T1(th, x) + T1(th, z) - T1(mine, a) - T1(mine, b) - T1(mine, c); if (dU <= bs) return; }
          if (this.opt.casual) bk = key; else bs = dU; best = { o, G: [a, b, c].filter((k) => k >= 0).map((k) => mine.a[k]), R: [x, z].filter((k) => k >= 0).map((k) => th.a[k]), pg, pr, due };
        };
        const good = []; for (let j = 0; j < th.n; j++) if (this.u(14, th.a[j], y * 2 + phase, o) < M.block) good.push(j); good.sort((a, b) => th.u[b] / th.p[b] - th.u[a] / th.p[a]); if (good.length > 14) good.length = 14;
        const mp = mine.p, mu = mine.u, n3 = Math.min(ord.length, 12);
        for (let r = 0; r < good.length; r++) {
          const x = good[r], px = th.p[x], lo = px * (1 + f) - Math.min(bank, 0.1 * px), hi = 1.35 * px * (1 + f);
          for (let i = 0; i < ord.length; i++) {
            const a = ord[i], pa = mp[a], ua = th.u[x] - mu[a]; if (pa > hi) { if (!plan.three) for (let s = r + 1; s < good.length; s++) if (ua + th.u[good[s]] > bs) tryIt(a, -1, -1, x, good[s]); continue; } if (pa >= lo) { if (ua > bs) tryIt(a, -1, -1, x, -1); }
            for (let j = i + 1; j < ord.length; j++) { const b = ord[j], pb = pa + mp[b], ub = ua - mu[b]; if (pb > hi || ub <= bs) continue; if (pb >= lo) tryIt(a, b, -1, x, -1); if (plan.three && i < 10) for (let k = j + 1; k < n3; k++) { const c = ord[k], pc = pb + mp[c]; if (pc >= lo && pc <= hi && ub - mu[c] > bs) tryIt(a, b, c, x, -1); } }
          }
        }
      }
      if (!best) break; bank = Math.max(0, Math.min(bank + best.pg - best.due, best.pg - best.due + bank)); for (const a of best.G) this.move(a, t, best.o); for (const a of best.R) this.move(a, best.o, t); done++; if (this.log) this.log.push({ y, phase, t, ...best });
    }
    return done;
  }

  keepValue(i, y, late) { const O = y * this.W.N; return (late ? this.W.p3 : this.W.p2)[O + i] + 40 * (late ? this.W.m3 : this.W.m2)[O + i]; }
  worst(t, y, late) { const b = t * RMAX; let k = -1, v = 1e9; for (let j = 0; j < this.cnt[t]; j++) { const x = this.keepValue(this.ros[b + j], y, late); if (x < v) { v = x; k = this.ros[b + j]; } } return k; }
  rookieDraft(y) {
    const { M, W, T } = this, av = []; for (let k = 0; k < M.classSize; k++) av.push(W.classOf[y * M.classSize + k]); const at = new Int8Array(T); for (let o = 0; o < T; o++) at[this.slot[o]] = o;
    for (let rd = 0; rd < 4; rd++) for (let s = 0; s < T; s++) { const t = this.pk[(y * 4 + rd) * T + at[s]]; let b = 0, bv = -1; for (let j = 0; j < Math.min(av.length, 14); j++) { const v = W.p1[y * W.N + av[j]] * Math.exp(M.draftNoise * this.g(9, t, av[j], y)); if (v > bv) { bv = v; b = j; } } if (this.cnt[t] < RMAX - 1) this.add(t, av[b]); this.drafted[(y * 4 + rd) * T + at[s]] = av[b]; av.splice(b, 1); }
  }
  /** August: retired players leave, everybody cuts to the limit and fills up with the best free agents. */
  august(y) {
    const { M, W, T } = this, N = W.N, O = y * N; for (let t = 0; t < T; t++) { const b = t * RMAX; for (let j = this.cnt[t] - 1; j >= 0; j--) { const i = this.ros[b + j]; if (!(W.p2[O + i] > 0) || !(W.p1[O + i] > 0)) this.drop(t, i); } while (this.cnt[t] > this.limit(t, y)) this.drop(t, this.worst(t, y, 0)); }
    const fa = []; for (let j = 0; j < W.nAlive[y]; j++) { const i = W.alive[O + j]; if (this.own[i] < 0) fa.push(i); } fa.sort((a, b) => this.keepValue(b, y, 0) - this.keepValue(a, y, 0)); this.strengths(y, W.m2); const ord = Array.from({ length: T }, (_, t) => t).sort((a, b) => this.str[a] - this.str[b]);
    for (let r = 0; r < 8; r++) for (const t of ord) { const free = this.cnt[t] < this.limit(t, y); if (!fa.length || (!free && r > 1)) continue; const s0 = this.line(t, W.m2, O); let b = 0, bv = -1; for (let j = 0; j < Math.min(fa.length, 10); j++) { const v = this.keepValue(fa[j], y, 0) + 400 * (this.line(t, W.m2, O, -1, -1, -1, fa[j]) - s0); if (v > bv) { bv = v; b = j; } } const i = fa[b]; if (!free) { const w = this.worst(t, y, 0); if (bv < 1.2 * this.keepValue(w, y, 0) || y - W.first[w] <= 1) continue; this.drop(t, w); fa.push(w); } this.add(t, i); fa.splice(b, 1); if (this.cnt[t] > this.limit(t, y)) this.drop(t, this.worst(t, y, 0)); }
  }
  /** Before weeks 4, 8, 12, 15: worst record first, free agents who help the line-up now; after week 11 also those whose price has risen. */
  waivers(y, s) {
    const { W, T } = this, N = W.N, O = y * N, val = W.seg, off = (y * 5 + s) * N, late = s >= 3, fa = [[], [], [], []], ord = Array.from({ length: T }, (_, t) => t).sort((a, b) => this.wins[a] - this.wins[b] || this.pf[a] - this.pf[b]);
    for (let j = 0; j < W.nAlive[y]; j++) { const i = W.alive[O + j]; if (this.own[i] < 0) fa[W.pos[i]].push(i); } for (const l of fa) l.sort((a, b) => val[off + b] - val[off + a]);
    for (let r = 0; r < 3; r++) for (const t of ord) { const s0 = this.line(t, val, off); let b = -1, bv = 0.15; for (let q = 0; q < 4; q++) if (fa[q].length) { const g = this.line(t, val, off, -1, -1, -1, fa[q][0]) - s0; if (g > bv) { bv = g; b = q; } } if (b < 0) continue; if (this.cnt[t] >= this.limit(t, y)) this.drop(t, this.worst(t, y, late)); this.add(t, fa[b].shift()); this.adds[t]++; if (this.cnt[t] > this.limit(t, y)) this.drop(t, this.worst(t, y, late)); }
    if (s === 3) { const all = fa.flat().sort((a, b) => this.keepValue(b, y, 1) - this.keepValue(a, y, 1)); for (let r = 0; r < 2; r++) for (const t of ord) { if (!all.length) break; const w = this.worst(t, y, 1); if (this.cnt[t] < this.limit(t, y)) { this.add(t, all.shift()); this.adds[t]++; } else if (this.keepValue(all[0], y, 1) > 1.25 * this.keepValue(w, y, 1)) { this.drop(t, w); this.add(t, all.shift()); this.adds[t]++; if (this.cnt[t] > this.limit(t, y)) this.drop(t, this.worst(t, y, 1)); } } }
  }

  /** May of year y: everybody looks at the new prices, plans, trades, then the rookie draft. */
  offseason(y) {
    const { T, W, opt } = this; for (let t = 0; t < T; t++) { const b = t * RMAX; for (let j = this.cnt[t] - 1; j >= 0; j--) if (!(W.p1[y * W.N + this.ros[b + j]] > 0)) this.drop(t, this.ros[b + j]); }
    for (let t = 0; t < T; t++) this.slot[t] = T - 1 - this.finish[t]; this.strengths(y, W.m1); this.stances(y, 0);
    for (let t = 0; t < T; t++) { const p = opt.policies[t]; if (p) { const plan = p.plan(this, t, y, 0); if (plan) this.planned(t, plan, y, 0); } } if (opt.rivalsTrade) this.rivals(y, 0); if (opt.hook) opt.hook(this, y, 0);
    this.rookieDraft(y);
  }
  season(y) {
    const { M, W, T, opt, pts, mu, wins, pf, ap } = this, O = y * W.N; this.august(y); this.strengths(y, W.m2); this.day1.set(this.str); wins.fill(0); pf.fill(0); ap.fill(0); this.adds.fill(0);
    const perm = Array.from({ length: T }, (_, t) => t).sort((a, b) => this.u(10, a, y, 0) - this.u(10, b, y, 0));
    for (let s = 0; s < 5; s++) {
      if (s === 3) { this.strengths(y, W.m3); this.stances(y, 1); for (let t = 0; t < T; t++) { const p = opt.policies[t]; if (p) { const plan = p.plan(this, t, y, 1); if (plan) this.planned(t, plan, y, 1); } } if (opt.rivalsTrade) this.rivals(y, 1); if (opt.hook) opt.hook(this, y, 1); for (let t = 0; t < T; t++) while (this.cnt[t] > this.limit(t, y)) this.drop(t, this.worst(t, y, 1)); }
      if (s > 0) this.waivers(y, s); if (opt.check) opt.check(this, y, s);
      for (let w = SEG[s]; w < SEG[s + 1]; w++) {
        for (let t = 0; t < T; t++) this.week(t, y, w); if (w >= REG) continue; const r = w % (T - 1);
        for (let t = 0; t < T; t++) { const p = pts[t * WEEKS + w]; pf[t] += p; let b = 0; for (let k = 0; k < T; k++) if (pts[k * WEEKS + w] < p) b++; ap[t] += b / (T - 1) / REG; }
        for (let k = 0; k < T / 2; k++) { const x = k === 0 ? T - 1 : (r + k) % (T - 1), z = k === 0 ? r : (r - k + T - 1) % (T - 1), a = perm[x], b = perm[z], d = pts[a * WEEKS + w] - pts[b * WEEKS + w]; if (d > 0) wins[a]++; else if (d < 0) wins[b]++; else { wins[a] += 0.5; wins[b] += 0.5; } }
      }
    }
    const seed = Array.from({ length: T }, (_, t) => t).sort((a, b) => wins[b] - wins[a] || pf[b] - pf[a]), P = M.playoffTeams, sc = (t, w) => pts[t * WEEKS + w], fin = []; this.seedOf = new Int8Array(T); seed.forEach((t, k) => { this.seedOf[t] = k; });
    const duel = (a, b, w) => (sc(a, w) > sc(b, w) || (sc(a, w) === sc(b, w) && this.seedOf[a] < this.seedOf[b]) ? [a, b] : [b, a]); let field = seed.slice(0, P); const byes = P === 6 ? 2 : 0, losers = [];
    for (let w = REG; field.length > 1 && w < WEEKS; w++) { const rest = w === REG ? byes : 0, up = field.slice(0, rest), play = field.slice(rest), lost = []; for (let k = 0; k < play.length / 2; k++) { const [x, z] = duel(play[k], play[play.length - 1 - k], w); up.push(x); lost.push(z); } field = up.sort((a, b) => this.seedOf[a] - this.seedOf[b]); losers.unshift(lost.sort((a, b) => this.seedOf[a] - this.seedOf[b])); }
    fin.push(field[0], ...losers.flat(), ...seed.slice(P)); fin.forEach((t, k) => { this.finish[t] = k; }); this.champion = field[0];
    for (let t = 0; t < T; t++) { let a = 0, b = 0; for (let w = 0; w < REG; w++) a += mu[t * WEEKS + w]; for (let w = REG; w < WEEKS; w++) b += mu[t * WEEKS + w]; this.muReg[t] = a / REG; this.muPo[t] = b / (WEEKS - REG); }
  }
  /** Players and picks of a team at May prices, as a multiple of the league mean. */
  assets(y) { const { T } = this, v = new Float64Array(T); this.strengths(y, this.W.m1); for (let t = 0; t < T; t++) this.slot[t] = T - 1 - this.finish[t]; for (let t = 0; t < T; t++) { this.list(this.LA, t, y, 0, 0); for (let j = 0; j < this.LA.n; j++) v[t] += this.LA.p[j]; } const m = v.reduce((a, b) => a + b, 0) / T; return v.map((x) => x / m); }
  /** The same season with KR other draws of weekly luck: chance of the title, the playoffs and a bottom-four place, and expected wins, without the noise of
   *  counting one season. Luck belongs to the seat (team number, week, replay), so it is the same for every strategy. */
  replay(y, luck, from = 0) { // from > 0: the first weeks happened as they did, only the rest is replayed
    const { T, M, mu, sg, rp, title, playoffs, low, xw } = this, P = M.playoffTeams, perm = Array.from({ length: T }, (_, t) => t).sort((a, b) => this.u(10, a, y, 0) - this.u(10, b, y, 0)), w1 = new Float64Array(T), f1 = new Float64Array(T), o = new Int16Array(T), so = new Int16Array(T); title.fill(0); playoffs.fill(0); low.fill(0); xw.fill(0);
    for (let r = 0; r < KR; r++) {
      const O = (y * KR + r) * T * WEEKS; for (let j = 0; j < T * WEEKS; j++) rp[j] = j % WEEKS < from ? this.pts[j] : mu[j] + sg[j] * luck[O + j]; w1.fill(0); f1.fill(0);
      for (let w = 0; w < REG; w++) { const c = w % (T - 1); for (let t = 0; t < T; t++) f1[t] += rp[t * WEEKS + w]; for (let k = 0; k < T / 2; k++) { const a = perm[k === 0 ? T - 1 : (c + k) % (T - 1)], b = perm[k === 0 ? c : (c - k + T - 1) % (T - 1)]; w1[rp[a * WEEKS + w] > rp[b * WEEKS + w] ? a : b]++; } }
      for (let t = 0; t < T; t++) { let k = t; const v = w1[t] * 1e5 + f1[t]; while (k > 0 && w1[o[k - 1]] * 1e5 + f1[o[k - 1]] < v) { o[k] = o[k - 1]; k--; } o[k] = t; xw[t] += w1[t] / KR; } for (let k = 0; k < T; k++) { so[o[k]] = k; if (k < P) playoffs[o[k]] += 1 / KR; if (k >= T - 4) low[o[k]] += 1 / KR; }
      let field = Array.from(o.subarray(0, P)); const byes = P === 6 ? 2 : 0; for (let w = REG; field.length > 1 && w < WEEKS; w++) { const rest = w === REG ? byes : 0, up = field.slice(0, rest), n = field.length - rest; for (let k = 0; k < n / 2; k++) { const a = field[rest + k], b = field[field.length - 1 - k]; up.push(rp[a * WEEKS + w] >= rp[b * WEEKS + w] ? a : b); } field = up.sort((a, b) => so[a] - so[b]); } title[field[0]] += 1 / KR;
    }
  }
  /** Luck table for replay(): one per world, shared by all strategies. */
  static luck(M, W, seed) { const n = W.years * KR * M.nTeams * WEEKS, a = new Float32Array(n); let h = fmix(seed ^ 0x5bd1e995) || 1; for (let i = 0; i < n; i++) { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; a[i] = M.GT[(h >>> 0) & 16383]; } return a; }
}
