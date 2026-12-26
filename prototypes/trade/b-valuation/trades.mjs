// Random synthetic trades for the scalar and consolidation studies.
import { makeLeague } from '../../../test/shared/js/fixtures.mjs';
import { engineFor } from './params.mjs';
import { activeRosterLimit, leagueKind } from '../../../test/shared/js/league.mjs';
import { rng, hashSeed } from '../../../test/shared/js/prng.mjs';
export const SHAPES = [[1, 1], [2, 1], [3, 1], [2, 2]];
// Redraft managers price this season only, so the price there is points above replacement, not the dynasty consensus.
export function setup(key, seed, opts = {}) {
  const L = makeLeague(key, { seed }), dynasty = leagueKind(L.league) === 'dynasty', probe = dynasty ? null : engineFor(L, { sims: 20 });
  const market = dynasty ? {} : { market: { label: 'points above replacement (redraft)', curve: (v, p) => 100 * Math.max(0, probe.evaluate(p.id, L.teams.find((t) => !t.players.includes(p.id)).rosterId, { method: 'linear' }).production.aboveReplacement / 14), rule: { kind: 'sum' }, medianGap: 1.58 } };
  const price0 = new Map(), base = engineFor(L, { ...market, ...opts }), price = (id) => { if (!price0.has(id)) price0.set(id, base.evaluate(id, L.teams.find((t) => !t.players.includes(id)).rosterId, { method: 'linear' }).market.value); return price0.get(id); };
  const active = (t) => t.players.filter((id) => !t.taxi.includes(id) && !t.reserve.includes(id)); return { L, e: base, price, active, limit: activeRosterLimit(L.league), r: rng(hashSeed('trades', key, seed)) };
}
export const pickK = (r, a, k) => { const b = a.slice(); for (let i = 0; i < k; i++) { const j = i + Math.floor(r() * (b.length - i)); [b[i], b[j]] = [b[j], b[i]]; } return b.slice(0, k); };
