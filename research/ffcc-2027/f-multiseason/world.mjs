// SYNTHETIC player world with REAL calibration (world_params.json, aging.json, base.json, weekly_dist.json, picks.json).
// A world is everything that does not depend on fantasy managers: who the players are, how they age, what they score each
// week, when they are hurt, what the market says about them, and which rookies arrive. It is generated once per seed and
// then replayed unchanged for every strategy, so strategies are compared on the same luck (common random numbers).
// Plain ES module, no dependencies, no file access. Browser and Node.
export const POS = ['QB', 'RB', 'WR', 'TE'];
export const WEEKS = 17;
export const ROOKIES = 60; // entrants per class; a 12-team, 4-round draft takes 48
const POOL = [64, 130, 185, 86], POOL_N = 465, STREET = [8, 20, 30, 12], PER_YEAR = ROOKIES + 70; // fixed index blocks keep random numbers aligned
const RUNOFF = [11.0, 3.6, 3.8, 2.8]; // points per game of players nobody ranks (workstream B, panel.py)
export const valueOfRank = (r) => 10376 * Math.exp(-0.02343 * r);
export const rankOfValue = (v) => Math.log(10376 / Math.max(v, 1e-6)) / 0.02343;

// ------------------------------------------------------------ random numbers addressed by name, not by order
export const mix = (h) => { h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); return (h ^ (h >>> 16)) >>> 0; };
export const key = (a, b = 0, c = 0, d = 0) => mix(Math.imul(mix(Math.imul(mix(Math.imul(mix(a + 0x9e3779b9), 0x9e3779b1) + b), 0x85ebca6b) + c), 0xc2b2ae35) + d);
const at = (k, n) => mix((k + Math.imul(n + 1, 0x9e3779b1)) | 0);
export const unif = (k, n) => at(k, n) / 4294967296;
const NORMAL = (() => { // inverse normal at 65,536 midpoints (Acklam)
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239], b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783], d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const t = new Float64Array(65536);
  for (let i = 0; i < 65536; i++) {
    const p = (i + 0.5) / 65536, q = p - 0.5;
    if (Math.abs(q) <= 0.47575) { const r = q * q; t[i] = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); } else {
      const r = Math.sqrt(-2 * Math.log(q < 0 ? p : 1 - p)); t[i] = Math.sign(-q) * (((((c[0] * r + c[1]) * r + c[2]) * r + c[3]) * r + c[4]) * r + c[5]) / ((((d[0] * r + d[1]) * r + d[2]) * r + d[3]) * r + 1);
    }
  }
  return t;
})();
export const gauss = (k, n) => NORMAL[at(k, n) >>> 16];
export const shuffled = (n, k) => { const a = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(unif(k, i) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ------------------------------------------------------------ parameters, compiled once per league format
// tweak: knobs for sensitivity runs, all neutral at their defaults.
//   ageing      1 = measured decline, 1.5 = half as much again, 0.5 = half (prices do not know)
//   rookieHit   added to a rookie's level after his first year, in points per game (prices at the draft do not know)
//   surprise    multiplies the season-level surprise;  news: multiplies offseason noise;  weekly: multiplies weekly noise
//   injuries    multiplies the weekly chance of getting hurt;  waiver: multiplies the level of free agents
//   classSd     spread of class strength (log value);  noise0: true switches every random process off
export const NEUTRAL = { ageing: 1, rookieHit: 0, surprise: 1, news: 1, weekly: 1, injuries: 1, waiver: 1, classSd: null, noise0: false };
const Z0 = 4.3, ZN = 128, ZT = Math.round(2 * Z0 * ZN) + 1; // shape tables indexed by a normal score

export function compileParams({ base, world, aging, weekly, picks }, league, tweak = {}) {
  const tw = { ...NEUTRAL, ...tweak }, sf = league.roster_positions.includes('SUPER_FLEX') || league.roster_positions.filter((s) => s === 'QB').length > 1;
  const f = world.format[sf ? 'superflex' : 'oneQb'], ppr = Number(league.scoring_settings?.rec ?? 0), tep = Number(league.scoring_settings?.bonus_rec_te ?? 0), off = tw.noise0 ? 0 : 1;
  const pos = POS.map((q, p) => {
    const b = base.pos[q], w = f.pos[q], av = world.availability[q], rec = b.recPerPoint, meta = world._meta, age = aging.pos[q], ages = Object.keys(age.production).map(Number), lo = ages[0], hi = ages[ages.length - 1];
    const factor = new Float64Array(60).map((_, a) => { const x = age.production[Math.max(lo, Math.min(hi, a))]; return x < 1 ? Math.max(0.3, 1 - (1 - x) * tw.ageing) : x; });
    const quit = new Float64Array(60).map((_, a) => 1 - age.plays[Math.max(lo, Math.min(hi, a))]); // did not play at all the next season
    // weekly shape: standardised quantiles -> table over a normal score, rescaled to mean 0 and sd 1
    const lv = weekly.pos[q].shape.zLevels, zq = weekly.pos[q].shape.zQuantiles, n = lv.length, beta = (zq[n - 1] - zq[n - 2]) / Math.log((1 - lv[n - 2]) / (1 - lv[n - 1])), shape = new Float64Array(ZT);
    const quant = (u) => { if (u >= lv[n - 1]) return zq[n - 1] + beta * Math.log((1 - lv[n - 1]) / Math.max(1 - u, 1e-5)); if (u <= lv[0]) return zq[0] - (q === 'QB' ? 0.35 : 0.06) * Math.log(lv[0] / Math.max(u, 1e-5)); let i = 1; while (lv[i] < u) i++; return zq[i - 1] + (zq[i] - zq[i - 1]) * (u - lv[i - 1]) / (lv[i] - lv[i - 1]); };
    let s0 = 0, s1 = 0, s2 = 0; const mass = new Float64Array(ZT);
    for (let i = 0; i < 65536; i++) { const j = Math.round((NORMAL[i] + Z0) * ZN), v = quant((i + 0.5) / 65536); shape[j] += v; mass[j]++; s0++; s1 += v; s2 += v * v; }
    const m = s1 / s0, sd = Math.sqrt(s2 / s0 - m * m); for (let j = 0, last = 0; j < ZT; j++) { last = mass[j] ? (shape[j] / mass[j] - m) / sd : last; shape[j] = last; }
    for (let j = ZT - 2; j >= 0; j--) if (shape[j] === 0 && !mass[j]) shape[j] = shape[j + 1];
    // points cannot be negative here, so the centre is lowered a little to keep the season mean where it should be
    const sdW = (x) => (b.weeklySd.intercept + b.weeklySd.slope * x) * tw.weekly * off, centre = new Float64Array(161);
    for (let i = 0; i <= 160; i++) { const want = i / 4; let c = want; for (let it = 0; it < 25; it++) { let e = 0; for (let j = 0; j < ZT; j++) e += mass[j] * Math.max(0, c + sdW(want) * shape[j]); c += want - e / 65536; } centre[i] = c; }
    const curve = b.ppgByPreseasonRank, last = curve[curve.length - 1], level = new Float64Array(400).map((_, r) => (r < curve.length ? curve[r] : Math.max(RUNOFF[p], last * Math.exp(-0.03 * (r + 1 - curve.length)))));
    return { q, w, factor, quit, shape, centre, sdW, level, rec, av, knots: meta.knots[q], ageKnot: meta.ageKnot[q], kk: meta.surpriseGames[q], keep: meta.keepSurprise, prior: world.priorGames[q], mult: 1 + rec * ((ppr - 0.5) + (q === 'TE' ? tep : 0)), tepBump: q === 'TE' ? rec * tep : 0,
      skew: q === 'RB' ? [0.8, 0.05] : q === 'QB' ? [0.3, 0.3] : [0.35, 0.35] };
  });
  // price rank of the k-th rookie two weeks after the NFL Draft (picks.json, consensusAtDraft), extended past slot 48
  const table = picks[sf ? 'superflex' : 'oneQb'], slotRank = Float64Array.from({ length: ROOKIES }, (_, k) => (k < 48 ? rankOfValue(table[k].consensusAtDraft) : rankOfValue(table[47].consensusAtDraft) + 4 * (k - 47)));
  const classSd = tw.classSd ?? picks.classStrength?.[sf ? 'superflex' : 'oneQb']?.sdOfClassTotal ?? 0.16, c = weekly.correlations.use.sameTeam;
  return { pos, sf, tw, off, slotRank, classSd, rookies: f.rookies, stack: [c['QB-WR1'], c['QB-WR2'], c['QB-WR3'], c['QB-TE1'], c['QB-RB1']], mult: Float64Array.from(pos, (x) => x.mult) };
}

// ------------------------------------------------------------ the yearly process
function priceScore(d, M, age, exp) { // ln(rank + 12) the market gives to this projection, age and experience, before its private opinion u
  const c = d.w.price.coef, m = d.tepBump ? M + d.tepBump * (M - 5.5) : M; // TE premium: the league's market prices the extra points above replacement (ASSUMED)
  return c[0] + c[1] * m / 10 + c[2] * Math.max(0, m - d.knots[0]) / 10 + c[3] * Math.max(0, m - d.knots[1]) / 10 + c[4] * (age - 26) + c[5] * Math.max(0, age - d.ageKnot) + (exp <= 0 ? c[6] + c[8] * m / 10 : exp === 1 ? c[7] : 0);
}
const tierOf = (cut, rank) => { let t = 0; while (t < cut.length - 1 && rank > cut[t]) t++; return t; };

// Season outcome of one player: available weeks and points. store = null: season totals only (used to warm the pool up).
function playSeason(P, d, k, M, rank, exp, bye, z, store) {
  const { tw, off } = P, t = tierOf(d.av.cut, rank), z1 = gauss(k, 1), g3 = d.skew[M < 8 ? 0 : 1] / 6, sd = (exp <= 0 && d.w.season.sdRookie ? d.w.season.sdRookie : d.w.season.sd) * tw.surprise * off;
  const q = Math.max(0.5, M + sd * (z1 + g3 * (z1 * z1 - 1))), hurt = (1 - d.av.stay[t]) * tw.injuries * off, back = d.av.back[t];
  const j = Math.min(159, Math.floor(q * 4)), centre = d.centre[j] + (d.centre[j + 1] - d.centre[j]) * (q * 4 - j), sdw = d.sdW(q);
  let on = unif(k, 99) >= (1 - d.av.share[t]) * tw.injuries * off, g = 0, sum = 0;
  for (let w = 0; w < WEEKS; w++) {
    if (w === bye) { if (store) store(w, -1); continue; }
    if (w > 0) on = on ? unif(k, 100 + w) >= hurt : unif(k, 100 + w) < back;
    if (!on) { if (store) store(w, -1); continue; }
    const x = Math.max(0, centre + sdw * d.shape[Math.max(0, Math.min(ZT - 1, Math.round(((z ? z(w) : gauss(k, 200 + w)) + Z0) * ZN)))]);
    g++; sum += x; if (store) store(w, x);
  }
  return [g, sum];
}

// What everybody believes about a player a year later, given the season he just had. Returns [gone?, raw level, u, news-free part].
function nextLevel(P, d, k, M, u, age, exp, g, sum) {
  const { tw, off } = P, w = d.w, sur = g ? (sum / g - M) * g / (g + d.kk) : 0, miss = 1 - g / 16, c = w.M.coef, A = d.factor[Math.min(59, Math.floor(age))], sd = Math.max(w.M.sd[0] + w.M.sd[1] * M, w.M.sd[2] / 3) * tw.news * off;
  const raw = A * (c[0] + c[1] * M + c[2] * sur + c[3] * miss + c[4] * miss * M + c[5] * u + (exp <= 0 ? c[6] : exp === 1 ? c[7] : 0) + sd * gauss(k, 2)) + (exp <= 0 ? tw.rookieHit : 0);
  return [raw, sur, miss, A];
}
function nextOpinion(P, d, k, u, sur, news, miss, age, exp) {
  const c = d.w.u.coef; return c[0] + c[1] * u + c[2] * sur + c[3] * news + c[4] * miss + (exp <= 0 ? c[5] : exp === 1 ? c[6] : 0) + c[7] * Math.max(0, age - 28) + d.w.u.sd * P.tw.news * P.off * gauss(k, 3);
}
function leaves(d, k, L, age, g, off) { // retirement, or nobody lists him any more
  const c = d.w.gone, a = Math.min(59, Math.floor(age)), p = c ? 1 / (1 + Math.exp(-(c[0] + c[1] * (L - 5) + c[2] * Math.max(0, age - 29) + (g === 0 ? c[3] : 0)))) : 0;
  return unif(k, 4) < Math.max(p, 0.5 * d.quit[a]) * off;
}

const byDesc = (v) => (a, b) => v[b] - v[a];

// A steady-state pool of players: start anywhere, live through `years` seasons, keep the result.
function warmPool(P, seed, years) {
  const N = POOL_N, X = { pos: new Uint8Array(N), age: new Float64Array(N), exp: new Int16Array(N), M: new Float64Array(N), L: new Float64Array(N), u: new Float64Array(N) }, raw = new Float64Array(N), rank = new Int16Array(N); let i = 0;
  POOL.forEach((n, p) => { for (let r = 0; r < n; r++, i++) { X.pos[i] = p; X.age[i] = 22 + 8 * unif(key(seed, 1, i), 0) + (p === 0 ? 3 : 0); X.exp[i] = Math.max(0, Math.floor(X.age[i] - 22)); X.M[i] = P.pos[p].level[r]; rank[i] = r + 1; X.L[i] = priceScore(P.pos[p], X.M[i], X.age[i], X.exp[i]); } });
  for (let y = 0; y < years; y++) {
    const free = [[], [], [], []];
    for (i = 0; i < N; i++) {
      const p = X.pos[i], d = P.pos[p], k = key(seed, 2, y, i), [g, sum] = playSeason(P, d, k, X.M[i], rank[i], X.exp[i], 7, null, null);
      if (leaves(d, k, X.L[i], X.age[i], g, 1)) { free[p].push(i); raw[i] = -1; continue; }
      const [m, sur, miss, A] = nextLevel(P, d, k, X.M[i], X.u[i], X.age[i], X.exp[i], g, sum); raw[i] = Math.max(0, m); X.u[i] = nextOpinion(P, d, k, X.u[i], sur, m - A * (X.M[i] + d.keep * sur), miss, X.age[i], X.exp[i]); X.age[i]++; X.exp[i]++;
    }
    const cls = rookieClass(P, key(seed, 3, y)); // rookies replace those who left, then the weakest
    for (const r of cls) { const slots = free[r.pos]; let j = slots.pop(); if (j === undefined) { let worst = Infinity; for (let q = 0; q < N; q++) if (X.pos[q] === r.pos && raw[q] >= 0 && X.exp[q] > 0 && raw[q] < worst) { worst = raw[q]; j = q; } } raw[j] = r.M; X.age[j] = r.age; X.exp[j] = 0; X.u[j] = r.L; }
    for (let p = 0; p < 4; p++) for (const j of free[p]) { raw[j] = P.pos[p].level[90] * 0.8 + unif(key(seed, 4, y, j), 1); X.age[j] = 23 + 3 * unif(key(seed, 4, y, j), 2); X.exp[j] = 2; X.u[j] = 0.1; }
    settle(P, X, raw, rank, N);
  }
  return { ...X, rank };
}

// Levels are ranks turned into points with the measured curve; the market score follows. Rookies carry their price in u until now.
function settle(P, X, raw, rank, N) {
  for (let p = 0; p < 4; p++) { const ids = []; for (let i = 0; i < N; i++) if (X.pos[i] === p && raw[i] >= 0) ids.push(i); ids.sort(byDesc(raw)); ids.forEach((i, r) => { rank[i] = r + 1; X.M[i] = P.pos[p].level[Math.min(399, r)] * (r >= [32, 60, 80, 36][p] ? P.tw.waiver : 1); }); }
  for (let i = 0; i < N; i++) { if (raw[i] < 0) continue; const base = priceScore(P.pos[X.pos[i]], X.M[i], X.age[i], X.exp[i]); if (X.exp[i] === 0) { X.L[i] = X.u[i]; X.u[i] = X.L[i] - base; } else X.L[i] = base + X.u[i]; }
}

function rookieClass(P, k) {
  const strength = -P.classSd * P.off * gauss(k, 0) / 0.02343, out = []; // stronger class = earlier price ranks
  for (let j = 0; j < ROOKIES; j++) {
    const kj = key(k, 5, j), mixp = P.rookies.mix[j]; let p = 0, u = unif(kj, 0) - mixp[0]; while (u > 0 && p < 3) u -= mixp[++p];
    const L = Math.log(Math.max(1, P.slotRank[j] + strength * Math.min(1, P.slotRank[j] / 60)) + 12), [a, b, sd] = P.rookies.M[POS[p]], [ma, sa] = P.rookies.age[POS[p]];
    out.push({ pos: p, L, M: Math.max(0.5, a + b * L + sd * P.off * gauss(kj, 1)), age: Math.max(20.5, ma + sa * gauss(kj, 2)) });
  }
  return out;
}

// ------------------------------------------------------------ world
// init (optional): real or fixture players [{ pos, age, exp, ppg, value, rookie? }] replace the synthetic pool for season 0.
export function makeWorld(P, { seed = 1, seasons = 5, warm = 12, init = null } = {}) {
  const N0 = init ? Math.max(POOL_N, init.length) : POOL_N, N = N0 + (seasons + 1) * PER_YEAR, S = seasons, pos = new Uint8Array(N), birth = new Float64Array(N), entry = new Int16Array(N).fill(99);
  const M = new Float32Array((S + 1) * N), V = new Float32Array((S + 1) * N), pts = new Float32Array(S * WEEKS * N), fc = new Float32Array(S * WEEKS * N), bye = new Int8Array(S * N).fill(-1), games = new Uint8Array(S * N), rookie = new Uint8Array(N), rookieOrder = [], active = [];
  const X = { pos, age: new Float64Array(N), exp: new Int16Array(N), M: new Float64Array(N), L: new Float64Array(N), u: new Float64Array(N) }, raw = new Float64Array(N).fill(-1), rank = new Int16Array(N);
  let used = 0;
  if (init) {
    init.forEach((x, i) => { X.pos[i] = POS.indexOf(x.pos); X.age[i] = x.age ?? 26; X.exp[i] = x.exp ?? 3; raw[i] = Math.max(0.01, x.ppg); X.L[i] = Math.log(rankOfValue(Math.max(1, x.value ?? 1)) + 12); }); used = init.length;
    const have = [0, 0, 0, 0]; for (let i = 0; i < used; i++) have[X.pos[i]]++;
    for (let p = 0; p < 4; p++) for (; have[p] < POOL[p] && used < N0; have[p]++, used++) { X.pos[used] = p; X.age[used] = 25; X.exp[used] = 3; raw[used] = P.pos[p].level[Math.min(399, have[p])] * 0.9; X.L[used] = Math.log(300 + 12); }
    const keep = Float64Array.from(raw), L0 = Float64Array.from(X.L);
    for (let p = 0; p < 4; p++) { const ids = []; for (let i = 0; i < used; i++) if (X.pos[i] === p) ids.push(i); ids.sort(byDesc(raw)); ids.forEach((i, r) => { rank[i] = r + 1; }); }
    for (let i = 0; i < used; i++) { X.M[i] = keep[i]; X.L[i] = L0[i]; X.u[i] = L0[i] - priceScore(P.pos[X.pos[i]], X.M[i], X.age[i], X.exp[i]); entry[i] = X.exp[i] <= 0 && init[i]?.rookie ? 0 : -1; }
  } else {
    const W = warmPool(P, seed, warm), order = Array.from({ length: POOL_N }, (_, i) => i).sort((a, b) => W.L[a] - W.L[b]); used = POOL_N; // stored best first; last year's class counts as veterans
    order.forEach((j, i) => { pos[i] = W.pos[j]; X.age[i] = W.age[j]; X.exp[i] = Math.max(1, W.exp[j]); X.M[i] = W.M[j]; X.L[i] = W.L[j]; X.u[i] = W.u[j]; rank[i] = W.rank[j]; raw[i] = W.M[j]; entry[i] = -1; });
  }
  const enter = (s) => { // class s takes a fixed block of indices
    const b = N0 + s * PER_YEAR, cls = rookieClass(P, key(seed, 6, s)); cls.forEach((r, j) => { const i = b + j; pos[i] = r.pos; X.age[i] = r.age; X.exp[i] = 0; raw[i] = r.M; X.u[i] = r.L; entry[i] = s; });
    const n = [0, 0, 0, 0]; for (let i = 0; i < N; i++) if (raw[i] >= 0) n[pos[i]]++;
    for (let p = 0, j = b + ROOKIES; p < 4; j += STREET[p], p++) for (let q = 0; q < STREET[p] && n[p] < POOL[p]; q++, n[p]++) { const i = j + q; pos[i] = p; X.age[i] = 23 + 3 * unif(key(seed, 7, s, i), 0); X.exp[i] = 2; raw[i] = P.pos[p].level[90] * 0.8 + unif(key(seed, 7, s, i), 1); X.u[i] = 0.1; entry[i] = s; }
    for (let p = 0; p < 4; p++) if (n[p] > POOL[p]) { const ids = []; for (let i = 0; i < N; i++) if (raw[i] >= 0 && pos[i] === p && X.exp[i] > 0) ids.push(i); ids.sort(byDesc(raw)); for (const i of ids.slice(ids.length - (n[p] - POOL[p]))) raw[i] = -1; }
  };
  const record = (s) => { // ranks -> market value; list of players in this season
    const ids = []; for (let i = 0; i < N; i++) if (raw[i] >= 0) ids.push(i); ids.sort((a, b) => X.L[a] - X.L[b]);
    ids.forEach((i, r) => { V[s * N + i] = valueOfRank(r + 1); M[s * N + i] = X.M[i]; birth[i] = X.age[i] - s; }); active.push(Int16Array.from(ids)); rookieOrder.push(Int16Array.from(ids.filter((i) => entry[i] === s && X.exp[i] === 0))); for (const i of rookieOrder[s]) rookie[i] = 1;
  };
  if (!init) { enter(0); settle(P, X, raw, rank, N); } else if (!init.some((x) => x.rookie)) { const m0 = Float64Array.from(X.M), l0 = Float64Array.from(X.L); enter(0); settle(P, X, raw, rank, N); for (let i = 0; i < init.length; i++) { X.M[i] = m0[i]; X.L[i] = l0[i]; X.u[i] = l0[i] - priceScore(P.pos[pos[i]], m0[i], X.age[i], X.exp[i]); } }
  record(0);
  const zq = new Float64Array(5), other = Math.sqrt(1 - P.stack.reduce((a, b) => a + b * b, 0));
  for (let s = 0; s < S; s++) {
    // depth charts: the best 32 at a position start for different teams, the next 32 are their second man, and so on
    const mate = new Int16Array(32 * 5).fill(-1), byeOf = shuffled(32, key(seed, 8, s)).map((t) => 4 + (t % 10)), team = new Int8Array(N).fill(-1), ks = (i) => key(seed, 9, s, i);
    for (let p = 0; p < 4; p++) for (let b = 0; b < 4; b++) { const perm = shuffled(32, key(seed, 10, s * 8 + b, p)); for (const i of active[s]) if (pos[i] === p && rank[i] > b * 32 && rank[i] <= (b + 1) * 32) team[i] = perm[rank[i] - b * 32 - 1]; }
    for (const i of active[s]) { if (team[i] < 0) team[i] = Math.floor(32 * unif(ks(i), 98)); const p = pos[i], r = Math.ceil(rank[i] / 32), c = p === 2 && r <= 3 ? r - 1 : p === 3 && r === 1 ? 3 : p === 1 && r === 1 ? 4 : -1; if (c >= 0) mate[team[i] * 5 + c] = i; }
    const lv = active[s], g = new Float64Array(N), sum = new Float64Array(N);
    for (const i of lv) {
      const p = pos[i], d = P.pos[p], k = ks(i), base = s * WEEKS * N + i, mult = d.mult, K = d.prior, m = X.M[i]; let n = 0, acc = 0;
      const z = p === 0 && rank[i] <= 32 ? (w) => { let v = other * gauss(k, 200 + w); for (let c = 0; c < 5; c++) { const j = mate[team[i] * 5 + c]; v += P.stack[c] * (j >= 0 ? gauss(ks(j), 200 + w) : gauss(k, 300 + 20 * c + w)); } return v; } : null;
      // fc: what a manager expects before the week, updated with every game played; negative = not available that week
      const [a, b] = playSeason(P, d, k, m, rank[i], X.exp[i], byeOf[team[i]], z, (w, x) => { const j = base + w * N, e = (K * m + acc) / (K + n) * mult; if (x < 0) { fc[j] = -e; return; } pts[j] = x * mult; fc[j] = e; acc += x; n++; });
      g[i] = a; sum[i] = b; games[s * N + i] = a; bye[s * N + i] = byeOf[team[i]];
    }
    for (const i of lv) {
      const d = P.pos[pos[i]], k = key(seed, 11, s, i); if (leaves(d, k, X.L[i], X.age[i], g[i], P.off)) { raw[i] = -1; continue; }
      const [m, sur, miss, A] = nextLevel(P, d, k, X.M[i], X.u[i], X.age[i], X.exp[i], g[i], sum[i]); raw[i] = Math.max(0, m); X.u[i] = nextOpinion(P, d, k, X.u[i], sur, m - A * (X.M[i] + d.keep * sur), miss, X.age[i], X.exp[i]); X.age[i]++; X.exp[i]++;
    }
    enter(s + 1); settle(P, X, raw, rank, N); record(s + 1);
  }
  return { N, S, pos, birth, entry, rookie, M, V, pts, fc, bye, games, active, rookieOrder, mult: P.mult, ageOf: (i, s) => birth[i] + s, seed };
}
