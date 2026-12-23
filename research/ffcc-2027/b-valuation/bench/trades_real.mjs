// Feeds real-player leagues (exported by py/trades_real.py to /tmp, never committed) through the engine and writes its predictions back.
import { readFileSync, writeFileSync } from 'node:fs';
import { createEngine } from '../engine.mjs';
import { aging } from '../params.mjs';
import { PRESETS } from '../../shared/js/league.mjs';

const [, , input, output] = process.argv, out = [];
for (const C of JSON.parse(readFileSync(input))) {
  const league = structuredClone(PRESETS.dynastySfTep); league.roster_positions = league.roster_positions.filter((s) => s !== 'BN').concat(Array(19).fill('BN')); league.settings.taxi_slots = 0; // 29 roster spots
  const byId = new Map(C.players.map((p) => [p.id, { ...p, positions: [p.pos] }])), universe = { players: [...byId.values()], byId };
  C.leagues.forEach((L, li) => {
    const e = createEngine({ league, universe, aging, sims: 1500, seed: li + 1, freeAgents: L.free, teams: L.teams.map((players, i) => ({ rosterId: i + 1, players, taxi: [], reserve: [], picks: [] })) });
    for (const t of L.trades) {
      const lin = e.trade(t, { method: 'linear' }), sea = e.trade(t), after = [e.rosterAfter(t.a, { add: t.bGives, drop: t.aGives }), e.rosterAfter(t.b, { add: t.aGives, drop: t.bGives })];
      [t.a, t.b].forEach((id, k) => out.push({ cohort: C.name, league: li, team: id, shape: `${(k ? t.aGives : t.bGives).length}for${(k ? t.bGives : t.aGives).length}`, ids: after[k].ids, price: lin[id].market.value, vor: lin[id].production.aboveReplacement, lineup: lin[id].utility.lineupPerWeek, titleLinear: lin[id].utility.title, title: sea[id].utility.title }));
    }
  });
}
writeFileSync(output, JSON.stringify(out)); console.log('sides', out.length);
