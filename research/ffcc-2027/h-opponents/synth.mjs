// SYNTHETIC managers with known habits, in the shape of Sleeper's transaction list. For tests and the demo only.
import { rng, hashSeed, normal } from '../shared/js/prng.mjs';
export const DAY = 864e5, NOW = Date.UTC(2027, 10, 10), START = Date.UTC(2027, 8, 7);
export const gamma = (r, shape) => { // Marsaglia-Tsang, mean = shape
  if (shape < 1) return gamma(r, shape + 1) * (r() || 1e-12) ** (1 / shape);
  const d = shape - 1 / 3, c = 1 / Math.sqrt(9 * d); for (;;) { const x = normal(r), v = (1 + c * x) ** 3; if (v > 0 && Math.log(r() || 1e-300) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v; }
};
const poisson = (r, m) => { let n = 0, p = Math.exp(-m), u = r(), s = p; while (u > s && n < 200) { n++; p *= m / n; s += p; } return n; };

/** trade[], pick[]: true multiples of the average for each manager. bid[]: shift of log bid. careless[]: chance per week. Returns Sleeper-shaped input and the truth. */
export function fake({ seed = 1, n = 12, months = 12, tradesPerMonth = 0.24, picksPerWeek = 0.75, clump = 1.3, trade = null, pick = null, bid = null, careless = null, weeks = 9 } = {}) {
  const r = rng(hashSeed('h', seed)), list = (x, f) => x || Array.from({ length: n }, f), T = list(trade, () => gamma(r, 2) / 2), A = list(pick, () => gamma(r, 1.5) / 1.5), B = list(bid, () => 0.45 * normal(r)), C = list(careless, () => 0.11 * gamma(r, 1.4) / 1.4);
  const tx = []; let id = 1; const add = (o) => tx.push({ transaction_id: String(id++), status: 'complete', status_updated: o.created, metadata: null, drops: null, draft_picks: [], waiver_budget: [], settings: null, ...o });
  const S = T.reduce((a, b) => a + b, 0), p = T.map((x) => x / S), meanT = S / n, share = p.map((x, i) => x + p.reduce((s, y, j) => s + (j === i ? 0 : y * x / (1 - y)), 0));
  const truth = { trades: share.map((x, i) => x / ((2 - x) / (n - 1))), pickups: A.map((x, i) => x / ((A.reduce((a, b) => a + b, 0) - x) / (n - 1))) };
  const draw = (ban = -1) => { for (;;) { let u = r(); for (let i = 0; i < n; i++) if ((u -= p[i]) < 0) { if (i !== ban) return i; break; } } };
  for (let m = months - 1; m >= 0; m--) for (let k = poisson(r, n * tradesPerMonth * meanT / 2); k > 0; k--) { const a = draw(), b = draw(a), created = NOW - (m + r()) * 28 * DAY; add({ type: 'trade', created, leg: 1, creator: `u${a + 1}`, roster_ids: [a + 1, b + 1], consenter_ids: [a + 1, b + 1], adds: { x1: a + 1, x2: b + 1 } }); }
  for (let w = 1; w <= weeks; w++) for (let i = 0; i < n; i++) for (let k = poisson(r, picksPerWeek * A[i] / clump); k > 0; k--) for (let c = r() < clump - 1 ? 2 : 1; c > 0; c--) {
    const won = r() < 0.6, created = START + ((w - 1) * 7 + 1 + r()) * DAY; add({ type: won ? 'waiver' : 'free_agent', created, leg: w, creator: `u${i + 1}`, roster_ids: [i + 1], consenter_ids: [i + 1], adds: { [`f${id}`]: i + 1 }, settings: won ? { waiver_bid: Math.round(Math.min(100, Math.max(0, Math.expm1(1.58 + B[i] + 1.2 * normal(r))))) } : null });
  }
  const rosters = Array.from({ length: n }, (_, i) => ({ roster_id: i + 1, owner_id: `u${i + 1}`, co_owners: null, players: [], settings: { wins: 4, losses: 4, ties: 0, fpts: 1000 + i, fpts_decimal: 0, waiver_budget_used: 40 } }));
  const matchups = Array.from({ length: weeks - 1 }, (_, w) => ({ week: w + 1, rows: rosters.map((x, i) => ({ roster_id: i + 1, starters: [r() < C[i] ? '0' : `s${i}`] })) }));
  return { truth, input: { league: { settings: { waiver_budget: 100, type: 2 }, roster_positions: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX', 'BN'] }, rosters, transactions: tx, matchups, didNotPlay: () => false, now: NOW, seasonStart: START, myRosterId: 1 } };
}
