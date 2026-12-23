// The ONLY file in d-trades that knows the siblings' interfaces (b-valuation/engine.mjs, shared/params/picks.json).
// If a field changes there, change it here. It turns a league into a "book": one numbered list of tradable assets with
// today's price, next year's price and line-up inputs, plus what a line-up point is worth to each team.
import { createEngine, picksFromParams } from '../b-valuation/engine.mjs';
import { startingSlots, activeRosterLimit } from '../shared/js/league.mjs';
import { lineupKernel } from './kernel.mjs';

// REAL (results/real_noise.json): over a year the market price of a top-60 player falls by 10.4 price points per point above
// replacement he scored in started weeks (95% 7.8 to 12.9, seasons 2021 to 2025). That is the market's own exchange rate
// between this season and next year's price.
export const PRICE_PER_POINT = 10;
export const pickKey = (k) => `${k.season}-R${k.round}-from${k.origRosterId}`;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

// L: { league, universe, teams, freeAgents, season } as made by shared/js/fixtures.mjs makeLeague().
// opinion: { me: rosterId, price: Map(id -> own price), ppg: Map(id -> own projection), trust: 0..1 } (optional).
// windows: { rosterId: factor } overrides how much a team cares about this season (1 = average, 0.3 = rebuild, 2 = all in).
export function createBook(L, { aging = null, picks = null, pickValue = null, week = 1, sims = 600, seed = 1, opinion = null, windows = {}, engine = null } = {}) {
  const { league, universe, teams, freeAgents, season } = L, dynasty = league.type === 'dynasty', slots = startingSlots(league), limit = activeRosterLimit(league);
  const byId = universe.byId ?? new Map(universe.players.map((p) => [p.id, p])), setOf = (p) => p.positions ?? [p.pos];
  engine ??= createEngine({ league, universe, teams, freeAgents, aging, week, sims, seed, pickValue: pickValue ?? (picks ? picksFromParams(picks, { league, teams, season }) : null) });
  const kinds = [...new Set(universe.players.map((p) => setOf(p).join()))].map((s) => s.split(',')), kernel = lineupKernel(slots, kinds);

  // ---- numbered assets
  const assets = [], index = new Map();
  const add = (a) => { a.i = assets.length; assets.push(a); index.set(a.key, a.i); return a.i; };
  const asPlayer = (id, owner, spot) => {
    const p = byId.get(id), q = engine.parts(id), e = engine.entry(id);
    return add({ key: id, kind: 'player', name: p.name, pos: p.pos, age: p.age, owner, spot, price: q.market, later: q.longTerm.price12, k: kernel.kindOf(setOf(p)), v: e.v, avail: e.avail, streamed: p.pos === 'K' || p.pos === 'DEF' });
  };
  const squads = new Map(teams.map((t) => {
    const spot = (id) => (t.taxi.includes(id) ? 'taxi' : t.reserve.includes(id) ? 'reserve' : 'active'), players = t.players.map((id) => asPlayer(id, t.rosterId, spot(id)));
    const owned = dynasty ? t.picks.map((k) => { const q = engine.parts(k); return add({ key: pickKey(k), kind: 'pick', name: pickName(k, t, teams, season), pos: 'PICK', owner: t.rosterId, spot: 'pick', price: q.market, later: q.longTerm.price12, sd: q.longTerm.sd, k: -1, v: 0, avail: 0, pick: k }); }) : [];
    return [t.rosterId, { id: t.rosterId, name: t.name, players, picks: owned, active: players.filter((i) => assets[i].spot === 'active') }];
  }));
  const free = freeAgents.map((id) => byId.get(id)).filter((p) => p && kernel.kindOf(setOf(p)) >= 0).sort((a, b) => engine.entry(b.id).v - engine.entry(a.id).v);
  const best = []; for (const p of free) if (best.filter((x) => x.pos === p.pos).length < 2) best.push(p);
  const waiver = best.map((p) => asPlayer(p.id, null, 'free'));
  const wire = engine.wire.map((e) => ({ k: kinds.findIndex((s) => s.length === 1 && s[0] === e.id.replace('wire-', '')), v: e.v, avail: e.avail }));

  // ---- what one line-up point per week, for the rest of the season, is worth to a team in price points
  const weeks = engine.sim.weeks, odds = engine.baseline(), heat = teams.map((t) => (odds[t.rosterId].title * (1 - odds[t.rosterId].title)) ** 0.75), mean = heat.reduce((a, b) => a + b, 0) / heat.length || 1;
  // (p(1-p))^0.75 tracks the engine's title odds per line-up point at almost no cost (see REPORT.md).
  const window = new Map(teams.map((t, i) => [t.rosterId, windows[t.rosterId] ?? clamp(heat[i] / mean, 0.15, 2.5)]));
  const rate = new Map(teams.map((t) => [t.rosterId, PRICE_PER_POINT * weeks * window.get(t.rosterId)]));

  // ---- views: how one manager sees the numbers. Everyone uses the consensus unless the owner supplies his own list.
  const view = (price = (a) => a.price, later = (a) => a.later, v = (a) => a.v) => ({
    price: Float64Array.from(assets, price), later: Float64Array.from(assets, later), entries: assets.map((a) => ({ i: a.i, k: a.k, v: a.kind === 'player' ? v(a) : 0, avail: a.avail })),
  });
  const consensus = view();
  let mine = null;
  if (opinion) { // shrink the owner's list towards the consensus: only `trust` of every disagreement counts
    const t = opinion.trust ?? 0.25, ratio = (a) => { const own = opinion.price?.get(a.key); return own > 0 && a.price > 0 ? (own / a.price) ** t : 1; };
    mine = view((a) => a.price * ratio(a), (a) => a.later * ratio(a), (a) => a.v + t * ((opinion.ppg?.get(a.key) ?? byId.get(a.key)?.ppg ?? 0) - (byId.get(a.key)?.ppg ?? 0)));
  }

  return {
    league, dynasty, season, week, limit, weeks, assets, index, squads, waiver, wire, kernel, engine, window, rate, odds, consensus, view,
    ids: teams.map((t) => t.rosterId), viewOf: (id) => (mine && id === opinion.me ? mine : consensus), opinion,
    // Exact numbers for a proposal, from the valuation engine: { rosterId: { gives: [i], gets: [i] } } for two or more teams.
    settle(sides, { method = 'season' } = {}) {
      const ids = (list) => list.map((i) => assets[i]).filter((a) => a.kind === 'player').map((a) => a.key);
      const u = engine.utility(Object.fromEntries(Object.entries(sides).map(([t, s]) => [t, { add: ids(s.gets), drop: ids(s.gives) }])), { method });
      const sum = (list, f) => list.reduce((s, x) => s + f(engine.parts(x)), 0), ref = (i) => assets[i].pick ?? assets[i].key;
      return Object.fromEntries(Object.entries(sides).map(([t, s]) => {
        const net = (f) => sum(s.gets.map(ref), f) - sum(s.gives.map(ref), f) - sum(u[t].cuts, f) + sum(u[t].pickups, f);
        return [t, { market: net((q) => q.market), given: sum(s.gives.map(ref), (q) => q.market), got: sum(s.gets.map(ref), (q) => q.market), production: net((q) => q.production.aboveReplacement), later: net((q) => q.longTerm.price12), lineup: u[t].lineupPerWeek, wins: u[t].wins, playoffs: u[t].playoffs, title: u[t].title, titleNow: u[t].titleNow, cuts: u[t].cuts, pickups: u[t].pickups, cutPrice: sum(u[t].cuts, (q) => q.market) }];
      }));
    },
    nameOf: (id) => byId.get(id)?.name ?? id,
  };
}

function pickName(k, holder, teams, season) {
  const from = teams.find((t) => t.rosterId === k.origRosterId), nth = ['', '1st', '2nd', '3rd', '4th', '5th', '6th'][k.round] ?? `round ${k.round}`;
  return `${k.season} ${nth}${k.origRosterId === holder.rosterId ? '' : ` (from ${from?.name ?? k.origRosterId})`}${k.slot ? ` pick ${k.slot}` : k.season > season ? ', slot unknown' : ''}`;
}
