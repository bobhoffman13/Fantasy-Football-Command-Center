// TRADE UP OR DOWN: what a move between slots costs, how often the player lasts anyway, and what moving up is worth at most.
// Values: picks.json (REAL history, edge forecast for 2027). Chances: real rookie drafts 2019-2021. Prices from trades: r-real-leagues/markets/.
// Run: node research/ffcc-2027/c-picks/11_trade_slots.mjs   -> results/trade_slots.json, results/future_picks.json
import { readFileSync, writeFileSync } from 'node:fs';
import { createPicks } from './picks.mjs';
const here = (p) => new URL(p, import.meta.url), params = JSON.parse(readFileSync(here('../shared/params/picks.json'))), out = { _meta: { evidence: 'REAL inputs, derived table', note: 'maxPay assumes you want exactly the player ranked at the earlier slot and value him at his consensus rank; love = you value him 50% higher' } };
for (const sf of [true, false]) {
  const b = createPicks({ params, league: { total_rosters: 12, roster_positions: ['QB', ...(sf ? ['SUPER_FLEX'] : [])], scoring_settings: {} }, nextDraft: 2027 }), rows = [];
  for (const [from, to] of [[3, 1], [6, 3], [8, 4], [12, 6], [12, 8], [16, 11], [18, 12], [24, 18], [24, 13]]) {
    const m = b.moveUp({ from, to }), v = b.atSlot(to).expectedValue, love = b.moveUp({ from, to, targetValue: 1.5 * v }), same = Array.from({ length: 48 }, (_, i) => i + 1).reduce((p, s) => (Math.abs(b.atSlot(s).expectedValue - m.cost) < Math.abs(b.atSlot(p).expectedValue - m.cost) ? s : p), 1);
    rows.push({ from, to, cost: Math.round(m.cost), costEqualsSlot: same, chanceHeLasts: +m.chanceHeLasts.toFixed(2), maxPay: Math.round(m.maxPay), maxPayIfYouValueHim50PercentHigher: Math.round(love.maxPay), worthIt: m.worthIt, worthItIfYouValueHim50PercentHigher: love.worthIt });
  }
  out[b.format] = rows;
}
// FUTURE PICKS: what an unknown first is worth, by the original owner's strength today (12 teams)
const teams = Array.from({ length: 12 }, (_, i) => ({ rosterId: i + 1, strength: i })), fut = { _meta: { evidence: params.slotOutlook.evidence, discount: `${params.discount.perYear} per year, ${params.discount.evidence}`, note: 'worth BEFORE the discount for waiting; owner 1 = weakest, 12 = strongest today' }, slotOutlook: params.slotOutlook };
for (const sf of [true, false]) for (const orderBy of ['standings', 'potentialPoints']) for (const [when, o, season] of [['next draft, before week 1', { weeksPlayed: 0 }, 2027], ['next draft, after week 3', { weeksPlayed: 3 }, 2027], ['next draft, after week 9', { weeksPlayed: 9 }, 2027], ['the draft after that', {}, 2028], ['two drafts later', {}, 2029]]) {
  const b = createPicks({ params, league: { total_rosters: 12, roster_positions: ['QB', ...(sf ? ['SUPER_FLEX'] : [])], scoring_settings: {} }, teams, nextDraft: 2027, orderBy, discount: 1, ...o });
  ((fut[b.format] ??= {})[orderBy] ??= {})[when] = Object.fromEntries([1, 6, 12].map((id) => { const e = b.evaluate({ season, round: 1, origRosterId: id }); return [id, { worth: Math.round(e.worth), slot: +e.expectedSlot.toFixed(1), early: +e.outlook.early.toFixed(2), mid: +e.outlook.mid.toFixed(2), late: +e.outlook.late.toFixed(2), draftDayP10: Math.round(e.band.draftDay.p10), draftDayP90: Math.round(e.band.draftDay.p90) }]; }));
}
writeFileSync(here('./results/future_picks.json'), JSON.stringify(fut, null, 1) + '\n');
for (const f of ['superflex', 'oneQb']) for (const [w, v] of Object.entries(fut[f].standings)) console.log(f, w, Object.entries(v).map(([k, x]) => `team ${k}: ${x.worth} slot ${x.slot} e/m/l ${x.early}/${x.mid}/${x.late} [${x.draftDayP10}-${x.draftDayP90}]`).join(' | '));
writeFileSync(here('./results/trade_slots.json'), JSON.stringify(out, null, 1) + '\n'); console.log(out.superflex.map((r) => Object.values(r).join(' ')).join('\n') + '\n--\n' + out.oneQb.map((r) => Object.values(r).join(' ')).join('\n'));
