// Random but plausible trades between two teams of a synthetic league: 1-1, 2-1, 1-2, 2-2, 3-1 and 1-3, optionally near-equal in price.
import { rng, hashSeed } from '../../shared/js/prng.mjs';
import { marketValue } from '../../shared/js/fixtures.mjs';

export const SHAPES = [[1, 1], [2, 1], [1, 2], [2, 2], [3, 1], [1, 3]];
export function randomTrades(L, n, { seed = 1, tol = 0.15, minPrice = 1500, picks = false } = {}) {
  const r = rng(hashSeed('trades', seed)), out = [], price = (id) => marketValue(L.universe.byId.get(id), L.league), any = (a) => a[Math.floor(r() * a.length)];
  const pool = L.teams.map((t) => t.players.filter((id) => !['K', 'DEF'].includes(L.universe.byId.get(id).pos) && price(id) > 150));
  for (let k = 0; out.length < n && k < n * 4000; k++) {
    const [ka, kb] = SHAPES[out.length % SHAPES.length], a = Math.floor(r() * L.teams.length), b = Math.floor(r() * L.teams.length); if (a === b) continue;
    const take = (p, m) => { const s = new Set(); for (let i = 0; i < 40 && s.size < m; i++) s.add(any(p)); return [...s]; }, ga = take(pool[a], ka), gb = take(pool[b], kb), va = ga.reduce((s, x) => s + price(x), 0), vb = gb.reduce((s, x) => s + price(x), 0);
    if (Math.max(va, vb) < minPrice || Math.abs(va - vb) > tol * Math.max(va, vb)) continue;
    out.push({ a: L.teams[a].rosterId, b: L.teams[b].rosterId, ai: a, bi: b, aGives: ga, bGives: gb, va, vb });
  }
  return out;
}
