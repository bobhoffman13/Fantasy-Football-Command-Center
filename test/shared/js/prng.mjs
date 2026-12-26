// Seeded randomness. Every experiment must be reproducible from its seed.
export function rng(seed) {
  let a = seed >>> 0, b = (seed ^ 0x9e3779b9) >>> 0, c = (seed ^ 0x243f6a88) >>> 0, d = 1;
  const next = () => { // sfc32
    const t = (((a + b) >>> 0) + d) >>> 0;
    d = (d + 1) >>> 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) >>> 0;
    c = ((c << 21) | (c >>> 11)) >>> 0;
    c = (c + t) >>> 0;
    return t / 4294967296;
  };
  for (let i = 0; i < 12; i++) next();
  return next;
}

// Stable integer seed from any mix of strings/numbers: use it for matched scenarios
// (common random numbers), e.g. hashSeed('season', sim, playerId, week).
export function hashSeed(...parts) {
  let h = 2166136261;
  for (const ch of parts.join('|')) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
  return h >>> 0;
}

export function normal(r) {
  let u = 0;
  while (u === 0) u = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
}

// Marsaglia-Tsang gamma with mean/sd parameterisation. Fantasy points are non-negative and
// right-skewed, which a normal misses (matters for ceiling plays and win probability).
export function gammaMeanSd(r, mean, sd) {
  if (!(mean > 0)) return 0;
  const k = (mean / sd) ** 2, theta = (sd * sd) / mean;
  const boost = k < 1 ? Math.pow(r() || 1e-12, 1 / k) : 1;
  const d = (k < 1 ? k + 1 : k) - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) {
    const x = normal(r);
    let v = 1 + c * x;
    if (v <= 0) continue;
    v = v * v * v;
    const u = r();
    if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v * theta * boost;
  }
}

export const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
export function shuffle(r, arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
