// One synthetic NFL: development, price, injuries and weekly points of every player, generated BEFORE any team acts.
// Nothing in here depends on who owns a player, so every strategy can be replayed in exactly the same world.
// Plain ES module, no dependencies outside shared/js, runs in the browser. Parameters come from model.mjs.
import { rng, hashSeed } from '../shared/js/prng.mjs';

export const WEEKS = 17, SEG = [0, 3, 7, 11, 14, 17]; // waiver runs before weeks 4, 8, 12, 15; the trade deadline is after week 11
const MAXN = 4096, KEY = new Float64Array(MAXN);
/** Writes the n entries of idx to out, best value first. */
export function orderDesc(idx, n, val, out) {
  for (let j = 0; j < n; j++) KEY[j] = Math.floor((1e5 - val[idx[j]]) * 1e4) * MAXN + idx[j];
  KEY.subarray(0, n).sort(); for (let j = 0; j < n; j++) out[j] = KEY[j] % MAXN;
}

export class World {
  /** years = seasons that leagues play. One more off-season is generated so that the final assets have a price. */
  constructor(M, years) {
    this.M = M; this.years = years; const N = this.N = M.pool.reduce((a, b) => a + b, 0) + M.classSize * (years + 3), Y = years + 1, f = (n) => new Float32Array(n);
    this.pos = new Uint8Array(N); this.born = new Int16Array(N); this.first = new Int16Array(N); // age = year - born, NFL year = year - first
    this.m1 = f(N * Y); this.m2 = f(N * Y); this.m3 = f(N * Y);          // expected points a game this season, seen in May, in August, at the deadline
    this.p1 = f(N * Y); this.p2 = f(N * Y); this.p3 = f(N * Y);          // market price at the same three moments
    this.r1 = f(N * Y); this.r2 = f(N * Y);                              // consensus rank in May and August
    this.av = f(N * Y);                                                  // expected share of games played
    this.proj = f(N * Y * WEEKS); this.pts = f(N * Y * WEEKS); this.mean = f(N * Y * WEEKS); this.look = f(N * Y * WEEKS); this.seg = f(N * Y * 5); // look = projection as a manager sees it, seg = level now, for waivers; weekly projection (0 = out), points, true mean
    this.alive = new Int16Array(N * Y); this.nAlive = new Int16Array(Y); this.classOf = new Int16Array(Y * M.classSize); this.obs = f(N * Y); this.games = new Uint8Array(N * Y);
    this.t = new Float64Array(N); this.pj = new Float64Array(N); this.v = new Float64Array(N); this.post = new Float64Array(N); this.s = new Float64Array(N); this.pr = new Float64Array(N);
    this.idx = new Int16Array(N); this.ord = new Int16Array(N); this.tmp = new Int16Array(N); this.gw = f(N * WEEKS); this.hit = new Uint8Array(N); this.linked = new Uint8Array(N);
  }

  /** branch >= 0: the same league history up to May of year `at`, another future from there on. */
  generate(seed, branch = -1, at = 2) {
    const { M, N } = this, GT = M.GT; let R = rng(hashSeed('world', seed)); const r = this.r = () => R(); this.g = () => GT[(r() * 16384) | 0]; this.seed = seed; this.n = 0; this.free = []; this.top = 0;
    for (const a of [this.seg, this.look, this.proj, this.pts, this.mean, this.p1, this.p2, this.p3, this.m1, this.m2, this.m3]) a.fill(0);
    for (let q = 0; q < 4; q++) for (let k = 0; k < M.pool[q]; k++) {
      const i = this.top++, a = Math.round(Math.max(21, Math.min(M.ageLast[q], M.ageMean[q] + M.ageSd[q] * this.g()))); this.pos[i] = q; this.born[i] = -M.popBurn - a; this.first[i] = -M.popBurn - Math.max(1, a - 22);
      this.t[i] = M.curve[q][k]; this.idx[this.n++] = i;
    }
    for (let y = -M.popBurn; y <= this.years; y++) {
      if (y > -M.popBurn) this.carryOver(y);
      this.addClass(y); this.project(y, this.t); this.price(y, 0); // May: before the summer's news
      if (y >= 0) { this.store(y, this.m1, this.p1); for (let j = 0; j < this.n; j++) { const i = this.idx[j]; this.r1[y * N + i] = this.pr[i]; } if (branch >= 0 && y === at) R = rng(hashSeed('branch', seed, branch)); }
      for (let j = 0; j < this.n; j++) { const i = this.idx[j], q = this.pos[i], x = this.pj[i], sd = M.news[q] * M.youngVol[Math.min(3, y - this.first[i])] * Math.sqrt(Math.max(x, 3) / M.ref[q]) / x, l = Math.sqrt(Math.log1p(sd * sd)); this.t[i] *= Math.exp(l * this.g() - l * l / 2); }
      this.project(y, this.t); this.price(y, 0);
      if (y >= 0) { this.store(y, this.m2, this.p2); this.nAlive[y] = this.n; for (let j = 0; j < this.n; j++) { const i = this.idx[j]; this.alive[y * N + j] = i; this.r2[y * N + i] = this.pr[i]; } }
      if (y === this.years) break;
      if (y < 0) this.quickSeason(y); else this.season(y);
    }
    return this;
  }
  store(y, m, p) { const o = y * this.N; for (let j = 0; j < this.n; j++) { const i = this.idx[j]; m[o + i] = this.pj[i]; p[o + i] = this.M.priceOfRank(this.pr[i]); } }

  /** Ageing, what last season taught us, exits. */
  carryOver(y) {
    const { M } = this; let n = 0;
    for (let j = 0; j < this.n; j++) {
      const i = this.idx[j], q = this.pos[i], a = Math.min(49, y - 1 - this.born[i]), e = y - 1 - this.first[i], u = this.r();
      if (this.out[i] || u > M.plays[q][a]) { if (y <= 0) this.free.push(i); continue; }
      this.t[i] *= (1 + M.carry * (this.post[i] / this.pj[i] - 1)) * M.growth[q][a] * (e === 0 ? M.rookieGrowth : 1); this.idx[n++] = i;
    }
    this.n = n;
  }

  /** Rookies enter at the price real managers paid for that draft slot, times the strength of the class. */
  addClass(y) {
    const { M } = this, n0 = this.n, z = this.g(), z2 = 0.6 * z + 0.8 * this.g(); this.project(y, this.t); this.price(y, 0, false);
    for (let k = 0; k < M.classSize; k++) {
      const sd = k < 12 ? M.classSd[0] : M.classSd[1], shift = sd * (k < 12 ? z : z2) - sd * sd / 2, u = this.r(), ua = this.r(), sh = M.rookiePos[k < 12 ? 0 : k < 24 ? 1 : 2], q = u < sh[0] ? 0 : u < sh[1] ? 1 : u < sh[2] ? 2 : 3;
      const rank = M.rankOfPrice(M.priceOfRank(M.rookieRank[k]) * Math.exp(shift)), a = ua < 0.2 ? 21 : ua < 0.65 ? 22 : ua < 0.9 ? 23 : 24, above = Math.max(0, Math.min(n0 - 1.001, rank - k - 1)), lo = Math.floor(above), w = above - lo;
      const v = this.v[this.ord[lo]] * (1 - w) + this.v[this.ord[lo + 1]] * w, i = this.free.length ? this.free.pop() : this.top++;
      this.pos[i] = q; this.born[i] = y - a; this.first[i] = y; this.t[i] = M.talentFor(v, q, a); this.idx[this.n++] = i; if (y >= 0) this.classOf[y * M.classSize + k] = i;
    }
  }

  /** Projection = the points a player with that preseason rank at his position really scored (base.json), so scarcity never drifts. */
  project(y, t) {
    const { M } = this, n = [0, 0, 0, 0]; if (!this.out) this.out = new Uint8Array(this.N); if (!this.rk) this.rk = new Int16Array(this.N);
    for (let q = 0; q < 4; q++) {
      let c = 0; for (let j = 0; j < this.n; j++) { const i = this.idx[j]; if (this.pos[i] === q) { this.s[i] = t[i] * (y === this.first[i] ? M.rookieRole[q] : 1); this.tmp[c++] = i; } }
      orderDesc(this.tmp, c, this.s, this.tmp); for (let k = 0; k < c; k++) { const i = this.tmp[k]; this.pj[i] = M.curve[q][k]; this.rk[i] = k + 1; this.out[i] = k >= M.pool[q] ? 1 : 0; t[i] = this.pj[i] / (y === this.first[i] ? M.rookieRole[q] : 1); } n[q] = c;
    }
  }
  /** Consensus rank from the discounted points above replacement. phase 0 = whole season ahead, 1 = trade deadline. */
  price(y, phase, setRank = true) {
    const { M } = this; for (let j = 0; j < this.n; j++) { const i = this.idx[j]; this.v[i] = M.worth(this.pos[i], y - this.born[i], y - this.first[i], phase ? this.post[i] : this.t[i], phase); }
    orderDesc(this.idx, this.n, this.v, this.ord); if (setRank) for (let k = 0; k < this.n; k++) this.pr[this.ord[k]] = k + 1;
  }

  truth(i, y) { // the level a player really plays at this season: right on average, wrong for almost everybody
    const { M } = this, q = this.pos[i], x = this.pj[i], sd = M.sdTrue[q] * M.youngVol[Math.min(3, y - this.first[i])] * Math.sqrt(Math.max(x, 3) / M.ref[q]) / x, l = Math.sqrt(Math.log1p(sd * sd)); return x * Math.exp(l * this.g() - l * l / 2);
  }
  quickSeason(y) { // only for the years before the leagues exist
    const { M } = this; for (let j = 0; j < this.n; j++) { const i = this.idx[j], q = this.pos[i], mu = this.truth(i, y), g = Math.round(WEEKS * M.avail(q, this.rk[i])), o = Math.max(0, mu + (M.wkA[q] + M.wkB[q] * mu) / Math.sqrt(Math.max(1, g)) * this.g()); this.post[i] = (M.k[q] * this.pj[i] + g * o) / (M.k[q] + g); }
  }

  season(y) {
    const { M, r, g, N } = this, O = y * N, GT = M.GT, tw = new Int16Array(32 * 5).fill(-1), qb = new Int16Array(32).fill(-1), perm = Array.from({ length: 32 }, (_, i) => i), mu = this.s, late = this.v; this.linked.fill(0);
    for (let i = 31; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
    for (let q = 0; q < 4; q++) { // best players first, so the first receiver of a pro team is its first receiver
      let c = 0; for (let j = 0; j < this.n; j++) if (this.pos[this.idx[j]] === q) this.tmp[c++] = this.idx[j];
      orderDesc(this.tmp, c, this.pj, this.tmp);
      for (let k = 0; k < c; k++) {
        const i = this.tmp[k], tm = q === 0 && k < 32 ? perm[k] : Math.floor(r() * 32); let slot = -1;
        if (q === 0) { if (k < 32) qb[tm] = i; } else if (q === 2) { for (let z = 0; z < 3 && slot < 0; z++) if (tw[tm * 5 + z] < 0) slot = z; } else { const z = q === 3 ? 3 : 4; if (tw[tm * 5 + z] < 0) slot = z; }
        if (slot >= 0) { tw[tm * 5 + slot] = i; this.linked[i] = 1; } this.hit[i] = 4 + (tm % 10); // bye in weeks 5 to 14
      }
    }
    for (let pass = 0; pass < 2; pass++) for (let j = 0; j < this.n; j++) {
      const i = this.idx[j], q = this.pos[i]; if ((q === 0) !== (pass === 1)) continue;
      const m1 = this.truth(i, y), m2 = m1 * Math.exp(M.roleShift * g() - M.roleShift ** 2 / 2), A = M.avail(q, this.rk[i]), hz = 0.25 * (1 - A) / A; let out = r() < 0.6 * (1 - A), team = -1; this.av[O + i] = A;
      if (q === 0) for (let k = 0; k < 32; k++) if (qb[k] === i) team = k;
      for (let w = 0; w < WEEKS; w++) {
        out = out ? r() >= 0.25 : r() < hz; const d = M.matchup * Math.sqrt(Math.max(this.pj[i], 3) / M.ref[q]) * g(), x = Math.max(0.1, (w < 8 ? m1 : m2) + d); let c = (r() * 16384) | 0, z;
        if (team >= 0) { let e = M.qbOwn * GT[c]; for (let k = 0; k < 5; k++) { const p = tw[team * 5 + k]; e += M.qbLink[k] * (p >= 0 ? this.gw[p * WEEKS + w] : g()); } c = M.cdfIndex(e); } else this.gw[i * WEEKS + w] = GT[c];
        z = M.ZQ[q][c]; const k = (O + i) * WEEKS + w; if (out || w === this.hit[i]) { this.mean[k] = 0; this.pts[k] = 0; this.proj[k] = 0; continue; }
        this.mean[k] = x; this.pts[k] = Math.max(0, x + (M.wkA[q] + M.wkB[q] * x) * z); this.proj[k] = d + 100; // matchup only, completed below
      }
    }
    for (let j = 0; j < this.n; j++) {
      const i = this.idx[j], q = this.pos[i], K = M.k[q], o = (O + i) * WEEKS; let sum = 0, gp = 0;
      for (let s = 0; s < 5; s++) {
        const b = (K * this.pj[i] + sum) / (K + gp); if (s === 3) { this.m3[O + i] = b; this.post[i] = b; }
        this.seg[(y * 5 + s) * N + i] = this.proj[o + SEG[s]] > 0 ? b : 0.4 * b; // out or on bye now: back soon
        for (let w = SEG[s]; w < SEG[s + 1]; w++) if (this.proj[o + w] > 0) { this.proj[o + w] = Math.max(0.05, b + this.proj[o + w] - 100); this.look[o + w] = Math.max(0.05, this.proj[o + w] + M.lineupError * g()); sum += this.pts[o + w]; gp++; }
      }
      late[i] = (K * this.pj[i] + sum) / (K + gp); this.obs[O + i] = gp ? sum / gp : 0; this.games[O + i] = gp; mu[i] = late[i];
    }
    this.price(y, 1); for (let j = 0; j < this.n; j++) { const i = this.idx[j]; this.p3[O + i] = M.priceOfRank(this.pr[i]); this.post[i] = mu[i]; }
  }
}
