// SYNTHETIC demonstration: made-up league, made-up managers, made-up trade prices. Nothing here is evidence.
// Run: node research/ffcc-2027/c-picks/demo.mjs
import { readFileSync } from 'node:fs';
import { createPicks, pricesFromTable } from './picks.mjs';
import { PRESETS } from '../shared/js/league.mjs';
import { makeLeague, marketValue } from '../shared/js/fixtures.mjs';

const params = JSON.parse(readFileSync(new URL('../shared/params/picks.json', import.meta.url))), L = makeLeague(Object.keys(PRESETS)[0], { seed: 27 });
const prices = pricesFromTable({ source: 'MADE-UP price table', evidence: 'SYNTHETIC', superflex: { byRound: { 1: { early: 5200, mid: 3000, late: 1500 }, 2: { early: 900, mid: 650, late: 420 } }, perYear: 0.8 }, oneQb: { byRound: { 1: { early: 5600, mid: 2900, late: 1400 }, 2: { early: 850, mid: 600, late: 380 } }, perYear: 0.8 } });
const b = createPicks({ params, league: L.league, teams: L.teams, nextDraft: L.season, prices }), worst = [...L.teams].sort((x, y) => x.strength - y.strength)[0], best = [...L.teams].sort((x, y) => y.strength - x.strength)[0], pct = (x) => `${Math.round(100 * x)}%`;
console.log(`SYNTHETIC league: ${L.league.name ?? 'demo'}, ${L.teams.length} teams, ${b.format}\n`);
for (const [who, pick] of [['worst team, next draft', { season: L.season, round: 1, origRosterId: worst.rosterId }], ['best team, next draft', { season: L.season, round: 1, origRosterId: best.rosterId }], ['worst team, a year later', { season: L.season + 1, round: 1, origRosterId: worst.rosterId }], ['known slot', { season: L.season, round: 1, slot: 5, origRosterId: 3 }]]) {
  const e = b.evaluate(pick), q = b.equivalents(pick, L.universe.players.filter((p) => p.market), { priceOf: (p) => marketValue(p, L.league) });
  console.log(`${who}\n  ${e.text}\n  slot: early ${pct(e.outlook.early)}, middle ${pct(e.outlook.mid)}, late ${pct(e.outlook.late)}; worth on draft day ${Math.round(e.band.draftDay.p10)} to ${Math.round(e.band.draftDay.p90)}; bust ${pct(e.outcomes.bust)}, starter or better ${pct(e.outcomes.starter + e.outcomes.elite)}`);
  console.log(`  players of the same worth: ${q.players.map((x) => `${x.player.name} ${x.player.pos} (${Math.round(x.value)})`).join(', ')}${e.assumed.length ? `\n  assumed: ${e.assumed.join('; ')}` : ''}\n`);
}
const m = b.moveUp({ from: 8, to: 4, targetRank: 4 }); console.log(`move up 1.08 -> 1.04 for the 4th-ranked rookie\n  ${m.text}`);
