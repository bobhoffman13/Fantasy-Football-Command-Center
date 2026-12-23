// Middle step of py/engine_real.py: the engine's prediction for every trade. Reads and writes only /tmp/b-valuation (real player data stays outside the repository).
import { readFileSync, writeFileSync } from 'node:fs';
import { createEngine } from './engine.mjs';
import { PRESETS, activeRosterLimit } from '../shared/js/league.mjs';
const D = '/tmp/b-valuation/', league = structuredClone(PRESETS.dynastySfTep); while (activeRosterLimit(league) < 29) league.roster_positions.push('BN'); while (activeRosterLimit(league) > 29) league.roster_positions.splice(league.roster_positions.lastIndexOf('BN'), 1);
const out = JSON.parse(readFileSync(D + 'real_leagues.json')).map((o) => {
  const players = o.players.map((p, i) => ({ id: `r${i}`, positions: [p.pos], recPerGame: 0, bye: null, ...p, market: { oneQb: p.price, superflex: p.price } })), id = (i) => `r${i}`;
  return { season: o.season, leagues: o.leagues.map((l, n) => {
    const teams = l.teams.map((t, i) => ({ rosterId: i + 1, players: t.map(id), taxi: [], reserve: [], picks: [] })), args = { league, universe: { players }, teams, freeAgents: l.fa.map(id), sims: 50 }, E = createEngine(args), G = createEngine({ ...args, learning: 12 }), num = (x) => +x.slice(1);
    return { id: n, teams: l.teams, trades: l.trades.map((t) => {
      const m = { a: t.a + 1, b: t.b + 1, aGives: t.g.map(id), bGives: t.t.map(id) }, r = E.trade(m, { method: 'linear' }), g = G.trade(m, { method: 'linear' }), pts = (l2) => l2.reduce((s, i) => s + o.players[i].ppg, 0);
      return { sides: [[m.a, t.a, t.t, t.g, 0], [m.b, t.b, t.g, t.t, 1]].map(([k, team, get, give, side]) => ({ side, team, shape: `${give.length}-${get.length}`, engine: r[k].utility.lineupPerWeek, learn: g[k].utility.lineupPerWeek, vor: r[k].production.aboveReplacement, ppg: pts(get) - pts(give), market: r[k].market.value,
        ids: teams[team].players.map(num).filter((i) => !give.includes(i)).concat(get).filter((i) => !r[k].utility.cuts.includes(id(i))).concat(r[k].utility.pickups.map(num)) })) };
    }) };
  }) };
});
writeFileSync(D + 'real_predictions.json', JSON.stringify(out)); console.log('predicted', out.length, 'seasons');
