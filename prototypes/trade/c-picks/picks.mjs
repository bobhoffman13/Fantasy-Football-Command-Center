// Rookie picks: what is a pick WORTH, what does it COST, and how big is the gap? Runs in the browser and in Node, no file access.
//
//   const board = createPicks({ params, league, teams, nextDraft: 2027, prices });
//   board.evaluate({ season: 2028, round: 1, origRosterId: 7 })  -> { worth, price, market, gap, slots, outcomes, band, assumed, text }
//
// params     shared/params/picks.json (written by 10_params.py)
// teams      [{ rosterId, strength }]; strength in any unit, higher = better team = later pick
// nextDraft  year of the next rookie draft. Its order is decided by the season being played now (or just finished)
// orderBy    'standings' (reverse order of wins) or 'potentialPoints'; weeksPlayed: strength should then be the results so far, not the roster
// prices     optional, what picks really cost: pricesFromTable() or pricesFromNames(). Without it `market` and `gap` stay null: the
//            engine never turns its own estimate, or a formula, into a "price"
// Slots are overall rookie picks (12-team 2.03 = 15, 10-team 2.03 = 13), so every league size reads the same table.
import { isSuperflex, teamsIn } from '../../../test/shared/js/league.mjs';

const sum = (a) => a.reduce((s, x) => s + x, 0), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export function normalCdf(x) { // Abramowitz and Stegun 7.1.26, error below 2e-7
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2), e = 1 - t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x / 2);
  return x >= 0 ? (1 + e) / 2 : (1 - e) / 2;
}
const normalInv = (p) => { let a = -8, b = 8; for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (normalCdf(m) < p) a = m; else b = m; } return (a + b) / 2; };
const t4Cdf = (t) => { const s = t * t / (1 + t * t / 4); return 0.5 + 0.375 * t / Math.sqrt(1 + t * t / 4) * (1 - s / 12); }; // Student t, 4 degrees of freedom

/** Chance of each draft slot for every team. z: standardised strengths; r: correlation of today's strength with the final order.
 *  r = 1 gives the exact reverse order, r = 0 gives every slot the same chance. Returns one array of n probabilities for team `me`. */
export function slotDistribution(z, me, r) {
  const n = z.length, out = new Array(n).fill(0), s = Math.sqrt(Math.max(1e-6, 1 - r * r)); let W = 0;
  for (let i = -40; i <= 40; i++) {
    const e = i / 10, w = Math.exp(-e * e / 2), x = r * z[me] + s * e; let c = [1]; W += w;
    for (let j = 0; j < n; j++) { // number of teams that finish below me: one coin per team, each with its own chance
      if (j === me) continue;
      const p = normalCdf((x - r * z[j]) / s), d = new Array(c.length + 1).fill(0); c.forEach((v, k) => { d[k] += v * (1 - p); d[k + 1] += v * p; }); c = d;
    }
    for (let k = 0; k < n; k++) out[k] += w * c[k];
  }
  return out.map((v) => v / W);
}

function weightedQuantile(items, q) { // items: [value, weight]
  const a = [...items].sort((x, y) => x[0] - y[0]), W = sum(a.map((x) => x[1])); let c = 0;
  for (const [v, w] of a) { c += w; if (c >= q * W) return v; }
  return a.at(-1)[0];
}

// ------------------------------------------------------------------ prices: what picks cost, from a source outside this engine
/** Normalised table: { source, asOf, evidence, superflex: F, oneQb: F } with F = { bySlot: { 1: 5200, ... } } (overall pick number) and/or
 *  { byRound: { 1: { any, early, mid, late } } }, optional perYear (factor per year of waiting) and byMonth { 1..12: factor }. Values in player-value points. */
export function pricesFromTable(table, { month = null } = {}) {
  return {
    source: table.source ?? 'unnamed price table', asOf: table.asOf ?? null, evidence: table.evidence ?? 'unknown',
    price({ format, season, round, slots, n, years }) {
      const f = table[format]; if (!f) return null;
      const own = f.bySeason?.[season], r = own?.byRound?.[round] ?? f.byRound?.[round], S = own?.bySlot ?? f.bySlot, k = (own ? 1 : (f.perYear ?? table.perYear ?? 1) ** years) * (month ? (f.byMonth?.[month] ?? 1) : 1);
      const covered = S ? sum(slots.map((s) => (Number.isFinite(S[s.overall]) ? s.p : 0))) : 0;
      if (covered > 0.999) return k * sum(slots.map((s) => s.p * (S[s.overall] ?? 0)));
      if (!r) return null;
      if ([r.early, r.mid, r.late].every(Number.isFinite)) return k * sum(slots.map((s) => s.p * r[third(s.inRound, n)]));
      return Number.isFinite(r.any) ? k * r.any : null;
    },
  };
}
export const third = (inRound, n) => (inRound <= n / 3 ? 'early' : inRound <= 2 * n / 3 ? 'mid' : 'late');

/** Reads the pick rows of a live value list such as FantasyCalc's: "2027 1st", "2027 Early 1st", "2027 Pick 1.05", "2028 Mid 2nd". Unknown names, values that are not
 *  positive numbers, slots the league does not have and repeats of a pick already read are skipped; `used` counts the rows that were read. */
export function pricesFromNames(rows, { source, asOf = null, format, n = 12 }) {
  const bySeason = {}; let used = 0;
  for (const { name, value } of rows) {
    const m = /^\s*(20\d\d)\s+(?:(?:pick\s+)?(\d)\.(\d\d)|(?:(early|mid|late)\s+)?(\d)(?:st|nd|rd|th)(?:\s*\(?(early|mid|late)\)?)?)\s*$/i.exec(typeof name === 'string' ? name : ''); if (!m || !(Number.isFinite(value) && value > 0)) continue;
    if (m[2] && !(+m[3] >= 1 && +m[3] <= n && +m[2] >= 1)) continue; // a slot this league does not have (1.13 with 12 teams, 1.00)
    if (!m[2] && !(+m[5] >= 1)) continue;
    const s = (bySeason[m[1]] ??= { bySlot: {}, byRound: {} }), at = m[2] ? [s.bySlot, (+m[2] - 1) * n + +m[3]] : [(s.byRound[+m[5]] ??= {}), (m[4] ?? m[6] ?? 'any').toLowerCase()];
    if (at[0][at[1]] !== undefined) continue; // the same pick twice: the first row counts, the rest are not used
    at[0][at[1]] = value; used++;
  }
  return { ...pricesFromTable({ source, asOf, evidence: 'LIVE', [format]: { bySeason } }), used };
}

/** What managers really paid (r-real-leagues/markets/results/pick_prices.json: accepted trades 2019 to 2021, one operator's leagues, REAL). The price depends
 *  on the time of year; strength (1 = best team, 0 = worst) adds how little the original owner changes it. Same points as the players here.
 *  Nothing is known about picks more than 14 months ahead, so they get no price. */
export function pricesFromTrades(m, { now, nflDraft = (y) => new Date(`${y}-04-29`), ownerStrength = null }) {
  const at = +new Date(now), month = 30.44 * 864e5;
  return {
    source: 'real trades 2019 to 2021', asOf: '2021-05', evidence: 'REAL',
    price({ format, season, round, slots, origRosterId }) {
      const f = m[format], ahead = (+nflDraft(season) - at) / month; if (!f || ahead > 14.5) return null;
      const known = (s) => f.knownSlot.find((x) => x.slot === s)?.[ahead > 1 ? 'janToMar' : ahead > 0 ? 'last4WeeksBeforeNflDraft' : 'afterNflDraft']?.consensusValue;
      if (slots.length === 1 || ahead <= 0) { const v = slots.map((s) => [s.p, known(s.overall)]); return v.every(([, x]) => x > 0) ? sum(v.map(([p, x]) => p * x)) : null; }
      const rows = f.nextYear[round]; if (!rows) return null;
      const near = rows.reduce((a, b) => (Math.abs(b.monthsToNflDraft - ahead) < Math.abs(a.monthsToNflDraft - ahead) ? b : a)), who = ownerStrength?.(origRosterId);
      const o = m.originalOwner, factor = round === 1 && who >= 0 ? (ahead > 8 ? o.marchToAugust : ahead > 4 ? o.duringTheSeason : o.seasonFinished).factor : 1; // best team's first against the worst team's
      return near.consensusValue * factor ** (factor === 1 ? 0 : who - 0.5);
    },
  };
}

// ------------------------------------------------------------------ the board
export function createPicks({ params, league, teams = [], nextDraft, prices = null, discount = params.discount.perYear, orderBy = 'standings', weeksPlayed = 0, correlation = null }) {
  const format = isSuperflex(league) ? 'superflex' : 'oneQb', table = params[format], n = teams.length || teamsIn(league) || 12, last = table.length;
  const sorted = [...teams].sort((a, b) => (a.strength ?? 0) - (b.strength ?? 0)), order = sorted.map((t) => t.rosterId), z = Array.from({ length: n }, (_, i) => normalInv((i + 0.5) / n));
  for (let i = 0; i < sorted.length;) { // equal strength, equal ranks: a tie is never broken by roster id or by the order of the list
    let j = i; while (j + 1 < sorted.length && (sorted[j + 1].strength ?? 0) === (sorted[i].strength ?? 0)) j++;
    const m = sum(z.slice(i, j + 1)) / (j - i + 1); for (let k = i; k <= j; k++) z[k] = m; i = j + 1;
  }
  const sOf = (o, m) => params.classStrength[format][o <= 3 ? '1-3' : o <= 12 ? '4-12' : '13-24'] * m, edgeSd = Math.log(params.edge.range95[1] / params.edge.range95[0]) / 3.92;
  const assumedOf = (x) => x?.evidence === 'ASSUMED', look = params.slotOutlook, base = correlation ?? look[orderBy];
  if (!base) throw new Error(`Unknown draft order rule: ${orderBy}`);
  /** Correlation of today's strength with the draft order `ahead` seasons from now. Within the season it grows with the weeks played. */
  function correlationAt(ahead) {
    if (ahead > 0 || correlation || !weeksPlayed) return clamp(base[Math.min(ahead, base.length - 1)] ?? 0, 0, 1);
    const k = [[0, base[0]], ...Object.entries(look.afterWeek).map(([w, r]) => [+w, r]).sort((a, b) => a[0] - b[0]), [14, 0.99]], i = k.findIndex(([w]) => w >= weeksPlayed); if (i < 0) return 0.99;
    const [w0, r0] = k[Math.max(0, i - 1)], [w1, r1] = k[i]; return w1 === w0 ? r1 : r0 + (r1 - r0) * (weeksPlayed - w0) / (w1 - w0);
  }

  /** Everything about one overall slot. Past the table the last twelve slots are continued on a log scale and flagged. */
  function atSlot(overall) {
    if (overall <= last) return { ...table[overall - 1], extrapolated: false };
    const a = table[last - 13], b = table[last - 1], f = (k) => b[k] * (b[k] / a[k]) ** ((overall - last) / 12), o = { ...b, slot: overall, label: null, extrapolated: true };
    for (const k of ['expectedValue', 'consensusAtDraft', 'sd', 'pElite', 'pStarter', 'pUseful', 'lo95', 'hi95', 'value1y', 'value2y']) o[k] = a[k] > 0 ? f(k) : 0;
    o.pBust = 1 - o.pElite - o.pStarter - o.pUseful; return o;
  }
  /** Chances of each slot. A known slot is certain; an unknown original owner gives every slot the same chance. */
  function slotsOf(pick) {
    const base = (pick.round - 1) * n;
    if (pick.slot) return [{ inRound: pick.slot, overall: base + pick.slot, p: 1 }];
    const ahead = Math.max(0, pick.season - nextDraft), me = order.indexOf(pick.origRosterId), r = me < 0 ? 0 : correlationAt(ahead);
    return (r === 0 ? new Array(n).fill(1 / n) : slotDistribution(z, me, r)).map((p, i) => ({ inRound: i + 1, overall: base + i + 1, p }));
  }
  const label = (pick) => `${pick.season} ${pick.slot ? `${pick.round}.${String(pick.slot).padStart(2, '0')}` : `round ${pick.round}`}`;

  function evaluate(pick) {
    if (!(pick.round >= 1)) throw new Error('A pick needs a round of 1 or more');
    if (pick.slot && pick.slot > n) throw new Error(`Slot ${pick.slot} does not exist in a league with ${n} teams`);
    if (pick.used || Number(pick.season) < Number(nextDraft)) return { status: 'used', label: label(pick), worth: 0, price: 0, market: null, gap: null, clear: false, slots: [], assumed: [], text: `${label(pick)} has already been used. It has no value of its own; value the player who was drafted.` };
    const years = pick.season - nextDraft, d = discount ** years, slots = slotsOf(pick), rows = slots.map((s) => ({ ...s, v: atSlot(s.overall) })), E = (k) => sum(rows.map((r) => r.p * r.v[k]));
    const charged = discount === params.discount.perYear ? params.discount.charged?.[format]?.[pick.round] : null; // what waiting costs is not what it is worth
    const ev = E('expectedValue'), worth = ev * d, price = E('consensusAtDraft') * (years > 0 ? (charged ?? discount) * discount ** (years - 1) : 1), market = prices?.price({ format, season: pick.season, round: pick.round, slots, n, years, origRosterId: pick.origRosterId }) ?? null;
    // draft-day band: which slot it becomes and how good the class is. One-year band: that, times what single picks did
    const gh = [[-1.7321, 1 / 6], [0, 2 / 3], [1.7321, 1 / 6]], day = rows.flatMap((r) => gh.map(([e, w]) => { const s = Math.hypot(sOf(r.overall, 1), edgeSd); return [Math.min(params.scaleTop ?? Infinity, r.v.expectedValue * Math.exp(e * s - s * s / 2)), r.p * w, r.overall]; }));
    const mult = (o) => { const q = params.outcome[format].find((g) => o >= g.slots[0] && o <= g.slots[1]) ?? params.outcome[format].at(-1); return [[q.q10, .175], [q.q25, .2], [q.q50, .25], [q.q75, .2], [q.q90, .175]]; };
    const year1 = day.flatMap(([v, w, o]) => mult(o).map(([m, u]) => [v * m, w * u])), Q = (a) => ({ p10: weightedQuantile(a, .1), p50: weightedQuantile(a, .5), p90: weightedQuantile(a, .9) });
    const outlook = { early: 0, mid: 0, late: 0 }; for (const s of slots) outlook[third(s.inRound, n)] += s.p;
    const assumed = [...(years && assumedOf(params.discount) ? ['price of waiting'] : []), ...(!pick.slot && years >= look.assumedFrom ? ['how well strength today predicts the slot'] : []), ...(rows.some((r) => r.v.extrapolated) ? [`slots past ${last} are continued, not measured`] : [])];
    const gap = market > 0 ? worth / market - 1 : null, clear = gap !== null && Math.abs(Math.log(worth / market)) > 1.28 * edgeSd;
    const mean = sum(slots.map((s) => s.p * s.inRound));
    return { status: 'open', label: label(pick), years, slots, expectedSlot: mean, outlook, worth, price, market, marketSource: prices?.source ?? null, gap, clear,
      sd: Math.sqrt(sum(rows.map((r) => r.p * (r.v.sd ** 2 + (r.v.expectedValue - ev) ** 2)))) * d, band: { draftDay: Q(day), afterOneYear: Q(year1) },
      outcomes: { elite: E('pElite'), starter: E('pStarter'), useful: E('pUseful'), bust: E('pBust') }, assumed,
      text: `${label(pick)}${pick.slot ? '' : `, most likely around ${pick.round}.${String(Math.round(mean)).padStart(2, '0')}`}: worth about ${Math.round(worth)}. ` + (market === null ? 'No trade price available, so no statement about cheap or expensive.'
        : `Costs about ${Math.round(market)} (${prices.source}). ` + (clear ? `${gap > 0 ? 'Cheap' : 'Expensive'}: the gap of ${Math.round(100 * gap)}% is larger than our own error.` : 'The gap is smaller than our own error: treat it as fairly priced.')) };
  }

  /** Players of about the same value. by: 'worth' (what we think) or 'market' (what it costs). `near` is false when nobody is inside the band. */
  function equivalents(pick, players, { by = 'worth', count = 3, band = 0.15, priceOf = (p) => p.market?.[format] } = {}) { // not "valueOf": every object inherits one, so the default would never apply
    const e = evaluate(pick), v = by === 'market' ? e.market : e.worth; if (!(v > 0)) return { value: v, near: false, players: [] };
    const a = players.map((p) => ({ player: p, value: priceOf(p) })).filter((x) => x.value > 0).map((x) => ({ ...x, difference: x.value / v - 1 })).sort((x, y) => Math.abs(x.difference) - Math.abs(y.difference)), inside = a.filter((x) => Math.abs(x.difference) <= band);
    return { value: v, near: inside.length > 0, players: (inside.length ? inside : a).slice(0, count) };
  }

  /** Chance that the N-th rookie is still there when overall slot s is on the clock (real rookie drafts). reference: 'experts' = N is his
   *  consensus rank; 'room' = N is his usual draft position. */
  function stillThere(rank, overall, { reference = 'experts' } = {}) {
    if (overall <= 1) return 1;
    const c = params.availability[reference][format], l = Math.log(rank), sd = Math.exp(c[0] + c[1] * l + c[2] * l * l);
    return 1 - t4Cdf((Math.log((overall - 0.5) / rank) - c[3]) / sd);
  }

  /** Moving from your slot to an earlier one, in the same draft, for one player.
   *  cost = what the two slots differ by; maxPay = what moving up really wins you: he may last to your slot anyway, and if he does not
   *  you still get somebody. targetValue: your own value for him (default: what his consensus rank is worth). */
  function moveUp({ from, to, targetRank = to, targetValue = null, reference = 'experts', assets = [] }) {
    const mine = atSlot(from), theirs = atSlot(to), v = targetValue ?? atSlot(targetRank).expectedValue, there = stillThere(targetRank, from, { reference }), getsHim = stillThere(targetRank, to, { reference });
    const cost = theirs.expectedValue - mine.expectedValue, maxPay = Math.max(0, (getsHim - there) * (v - mine.expectedValue)), fair = assets.map((a) => ({ ...a, off: a.value - cost })).sort((a, b) => Math.abs(a.off) - Math.abs(b.off)).slice(0, 3);
    return { cost, costAtConsensus: theirs.consensusAtDraft - mine.consensusAtDraft, chanceHeLasts: there, chanceYouGetHim: getsHim, maxPay, worthIt: maxPay >= cost, closestAssets: fair,
      text: `Slot ${to} costs about ${Math.round(cost)} more than slot ${from}. He is still there at ${from} in about ${Math.round(100 * there)}% of real drafts, so moving up is worth at most ${Math.round(maxPay)} to you.` };
  }

  /** Draft-day check: whose NFL draft position is better or worse than his rookie rank says, compared with rookies of the same position?
   *  rookies: [{ id, pos, rank, nflPick }] of ONE class (nflPick null = undrafted). Ranks 4 to 36 only; at the very top both agree. */
  function capitalCheck(rookies) {
    const a = rookies.filter((r) => r.rank >= 4 && r.rank <= 36).map((r) => ({ ...r, gap: Math.log(r.rank) - Math.log((r.nflPick ?? 270) / 4) })), mean = {};
    for (const r of a) (mean[r.pos] ??= []).push(r.gap);
    for (const r of a) r.gap -= sum(mean[r.pos]) / mean[r.pos].length;
    const s = [...a].sort((x, y) => y.gap - x.gap), k = Math.floor(s.length / 3); return s.map((r, i) => ({ ...r, signal: i < k ? 'NFL likes him more' : i >= s.length - k ? 'NFL likes him less' : 'in line' }));
  }

  /** Same shape as picksFromParams() in b-valuation/engine.mjs, so createEngine({ pickValue: board.pickValue }) works. price12, price24: what the pick
   *  costs one and two years later, on the scale of the pick table. Without them a first would look as if it never grew. */
  const pickValue = (pick) => {
    const e = evaluate(pick); if (e.status === 'used') return { price: 0, expected: 0, sd: 0, years: 0, price12: 0, price24: 0 };
    const mean = (f) => sum(e.slots.map((s) => s.p * f(atSlot(s.overall)))), charged = params.discount.charged?.[format]?.[pick.round] ?? discount, cost = (y) => (y > 0 ? charged * discount ** (y - 1) : 1);
    const later = (h) => (e.years >= h ? mean((v) => v.consensusAtDraft) * cost(e.years - h) : mean((v) => v[`value${h - e.years}y`] ?? v.expectedValue));
    return { price: e.market ?? e.price, expected: e.worth, sd: e.sd, years: e.years, price12: later(1), price24: later(2) };
  };
  return { format, teams: n, evaluate, equivalents, stillThere, moveUp, capitalCheck, atSlot, slotsOf, pickValue, correlationAt };
}
