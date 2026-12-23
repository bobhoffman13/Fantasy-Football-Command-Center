// What does next year's first cost over the year, and what is it worth, by original owner? Real prices (2019 to 2021) against the engine's worth.
// Run: node research/ffcc-2027/c-picks/calendar.mjs        writes results/calendar.json
import { readFileSync, writeFileSync } from 'node:fs';
import { createPicks, pricesFromTrades } from './picks.mjs';
const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url))), params = read('../shared/params/picks.json'), trades = read('../r-real-leagues/markets/results/pick_prices.json');
const teams = Array.from({ length: 12 }, (_, i) => ({ rosterId: i + 1, strength: i })), rows = []; // team 1 is the weakest by roster
for (const [when, now, nextDraft] of [['right after the NFL Draft 2027', '2027-05-20', 2027], ['June to 9 August', '2027-07-15', 2028], ['10 August to 9 October', '2027-09-15', 2028], ['10 October to November', '2027-11-05', 2028], ['January, February', '2028-01-25', 2028]])
  for (const [format, roster_positions] of [['superflex', ['QB', 'SUPER_FLEX']], ['oneQb', ['QB']]]) {
    const b = createPicks({ params, league: { total_rosters: 12, roster_positions, scoring_settings: {} }, teams, nextDraft, prices: pricesFromTrades(trades, { now, ownerStrength: (id) => (id - 1) / 11 }) });
    for (const [owner, id] of [['weakest', 1], ['average', 6], ['strongest', 12]]) { const e = b.evaluate({ season: 2028, round: 1, origRosterId: id }); rows.push({ when, format, owner, costs: Math.round(e.market), worth: Math.round(e.worth), gap: +e.gap.toFixed(2), clear: e.clear }); }
  }
writeFileSync(new URL('results/calendar.json', import.meta.url), JSON.stringify({ _meta: { label: 'REAL prices 2019 to 2021 against the engine\'s worth for 2028', script: 'calendar.mjs', caveat: 'January and February rest on 25 trades in two winters; worth contains the forecast rookie edge of 1.11' }, rows }, null, 1) + '\n');
for (const r of rows) if (r.format === 'superflex') console.log(`${r.when} | ${r.owner} | costs ${r.costs} | worth ${r.worth} | ${r.clear ? (r.gap > 0 ? 'cheap' : 'dear') : 'inside our error'}`);
