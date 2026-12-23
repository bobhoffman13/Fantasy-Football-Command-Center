// What to bid on waivers out of one budget for the season. All money in percent of the season budget. No dependencies, runs in the browser.
import { normCdf } from './winprob.mjs';

/** What such a player costs elsewhere: fit on 20,579 REAL winning bids of 2020 (results/bid_prices.json). His rank explains only 16% of the price. */
export const PRICE = { base: -0.0295, ros: 0.2732, weeksLeft: 0.0521, QB: -1.2562, RB: 0, TE: -0.1279, WR: -0.1091, spread: 1.24 };
/** level = how much this league pays compared with others (1 = usual, from its own past bids). It improves the forecast; habits of single rivals make it worse (h-opponents). */
export const typicalPrice = ({ pos, ros, weeksLeft, level = 1 }) => Math.max(0, level * (Math.exp(PRICE.base + PRICE.ros * ros + PRICE.weeksLeft * weeksLeft + (PRICE[pos] ?? 0)) - 1));
/** Spread around the typical price if that price is known for this very player in this week (R1: r-real-leagues/markets). */
export const knownSpread = (typical) => Math.max(0.5, 1.22 - 0.165 * Math.log(1 + typical));
/** Share of real leagues in which this bid beats the winning bid. At least your chance in such a league: the winning bid is the highest of all
 *  twelve teams, yours has to beat only the other eleven. How much higher the true chance is, the 2020 data cannot say: it has no losing bids.
 *  Sleeper shows most failed claims with their amount (h-opponents), so the owner's own leagues can answer it once they are saved every week. */
export const chance = (bid, typical, spread = PRICE.spread) => (bid < 0 ? 0 : normCdf((Math.log(1 + bid) - Math.log(1 + typical)) / spread));

/** The rule that no clever plan could beat (exp/bids.mjs): every week a third of the money that is left on the best player, less on the next two in
 *  proportion to what they are worth to this roster. options: [{id, worth, typical}], one roster spot, at most three. low to high: a quarter to a
 *  half of what is left did equally well. The order follows from the bids: Sleeper runs the highest bid first. */
export function weeklyBids(options, { budget, share = 1 / 3, least = 1, most = 3 }) {
  const t = options.filter((o) => o.worth > 0).sort((a, b) => b.worth - a.worth).slice(0, most), B = Math.floor(budget);
  const bid = (o, s) => Math.min(B, Math.max(Math.min(least, B), Math.round(budget * s * o.worth / t[0].worth)));
  return t.map((o) => ({ id: o.id, bid: bid(o, share), low: bid(o, 1 / 4), high: bid(o, 1 / 2), atLeast: o.typical == null ? null : chance(bid(o, share), o.typical) }));
}

/** Sleeper: claims run from the highest bid down, equal bids in the order you gave them. A claim fails if the player or the dropped player is gone
 *  or the money is short. claims: [{id, drop, bid}] in your order; others: highest bid of the rest by player (a tie goes to them). */
export function processClaims(claims, others, budget) {
  const gone = new Set(), won = [];
  let left = budget;
  for (const c of claims.map((c, i) => ({ ...c, i })).sort((a, b) => b.bid - a.bid || a.i - b.i)) {
    if (c.bid > left || (c.drop != null && gone.has(c.drop)) || won.some((w) => w.id === c.id) || !(c.bid > (others[c.id] ?? -1))) continue;
    won.push({ id: c.id, drop: c.drop, bid: c.bid }); left -= c.bid; if (c.drop != null) gone.add(c.drop);
  }
  return { won, left };
}
