// Draft-pick valuation: competing approaches side by side, never one silently chosen. Pure functions, browser and Node, no file or network access.
// Research behind every rule: PICK-VALUATION.md (same folder). Labels: MEASURED (our simulation), MARKET (provider rows on one date),
// ASSUMPTION / JUDGEMENT (a choice, not measured).
//
//   const m = readMarket(rows, { n: 12 });                       // FantasyCalc pick rows -> { [season]: { [round]: { generic, early, mid, late, slots } } }
//   const proj = projectLeague(teams, { r, n });                  // order-independent slot chances per original team
//   const v = valuePick({ market: m, pick, n, projection: proj, mode: 'contend', nextDraft: 2027 });
//   v.methods  -> { A, B, C, D }   A generic, B projected, C blend, D market-consistent (see `METHODS`)
//   v.market / v.future / v.utility / v.ceiling / v.floor            the five outputs, each with its rule in words
import { slotDistribution, normalCdf, third } from './picks.mjs';

const sum = (a) => a.reduce((s, x) => s + x, 0), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const normalInv = (p) => { let a = -8, b = 8; for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (normalCdf(m) < p) a = m; else b = m; } return (a + b) / 2; };

export const METHODS = {
  A: 'Generic market: the provider\'s plain row for that season and round ("2027 1st"). Ignores whose pick it is.',
  B: 'Projected: chance of each slot (from the original team\'s strength) times the provider\'s Early / Mid / Late (or slot) price. No discount for the uncertainty that is left.',
  C: 'Blend: generic + confidence x (projected - generic). Confidence = share of the slot uncertainty already resolved (1 - variance of the slot / variance of a random slot).',
  D: 'Market-consistent: the lowest price the pick can still become, plus the upside above it, of which the market\'s own share q is paid for an unknown slot and the rest as the slot becomes known: low + (projected - low) x (q + (1 - q) x confidence). q is solved so that a pick with no information is worth exactly the generic row; a known slot is worth exactly its price. Never below the worst slot it can become; the discount is applied once only.',
  Dmult: 'Rejected variant of D: projected x k^(1 - confidence), k = generic / equal mix. Also exact at both ends, but it can price a strong team\'s pick below the Late price, below every slot it can become (MEASURED: 2,666 against Late 2,772 at r 0.44), so it is shown for comparison only.',
};

// Personal value of a pick by the desk's three modes (desk.mjs profile / direction.mjs). JUDGEMENT: a pick gives no line-up points this season; a contender
// turns it into points by trading it, a rebuilder holds it to the draft. The sizes are chosen to be small next to the market's own spread between tiers
// (Early is about 1.9 times Late), so the mode tilts a decision and never outweighs the slot. Not measured; the owner may set them.
export const UTILITY = { label: 'JUDGEMENT', value: { contend: 0.85, middle: 1, build: 1.15 } };

// One-year market ratios by round when the provider has no row for a season (MARKET, FantasyCalc 2026-12-26: 1st 0.82 to 0.84, 2nd 0.88 to 0.90,
// 3rd 0.91 to 0.95, 4th about 1.0). Used only past the provider's last season, once per missing year, never on a row the provider already gave.
export const ROUND_RATIO = { label: 'MARKET', asOf: '2026-12-26', value: { 1: 0.83, 2: 0.89, 3: 0.93, 4: 1 }, later: 1 };

const NAME = /^\s*(20\d\d)\s+(?:(?:pick\s+)?(\d)\.(\d\d)|(?:(early|mid|late)\s+)?(\d)(?:st|nd|rd|th)(?:\s*\(?(early|mid|late)\)?)?)\s*$/i;
/** Provider rows -> { [season]: { [round]: { generic, early, mid, late, slots: { [inRound]: value } } } }. Same names and the same rules as
 *  picks.mjs pricesFromNames (first row of a pick counts; bad names, values and slots the league lacks are skipped). */
export function readMarket(rows, { n = 12 } = {}) {
  const out = {};
  for (const { name, value } of rows ?? []) {
    const m = NAME.exec(typeof name === 'string' ? name : ''); if (!m || !(Number.isFinite(value) && value > 0)) continue;
    const round = +(m[2] ?? m[5]); if (!(round >= 1)) continue;
    if (m[2] && !(+m[3] >= 1 && +m[3] <= n)) continue;
    const r = ((out[m[1]] ??= {})[round] ??= { generic: null, early: null, mid: null, late: null, slots: {} });
    if (m[2]) { if (r.slots[+m[3]] === undefined) r.slots[+m[3]] = value; continue; }
    const k = (m[4] ?? m[6] ?? 'generic').toLowerCase().replace('any', 'generic');
    if (r[k] === null) r[k] = value;
  }
  return out;
}

/** Per-round one-year ratio from the provider's own consecutive generic rows (geometric mean), else ROUND_RATIO. */
export function roundRatio(market, round) {
  const seasons = Object.keys(market ?? {}).map(Number).sort((a, b) => a - b), rs = [];
  for (let i = 1; i < seasons.length; i++) { const a = market[seasons[i - 1]]?.[round]?.generic, b = market[seasons[i]]?.[round]?.generic; if (a > 0 && b > 0 && seasons[i] - seasons[i - 1] === 1) rs.push(b / a); }
  if (rs.length) return { value: Math.exp(sum(rs.map(Math.log)) / rs.length), source: 'provider rows' };
  return { value: ROUND_RATIO.value[round] ?? ROUND_RATIO.later, source: 'ROUND_RATIO (MARKET, 2026-12-26)' };
}

/** The price rows for one season and round. A season the provider lists is used as it is (its row already holds the market's wait);
 *  a later season is the last listed one times the round's ratio per missing year: the only place a discount is applied. */
export function rowsFor(market, season, round) {
  const own = market?.[season]?.[round], notes = [];
  let generic = own?.generic ?? null, years = 0, from = season;
  if (!(generic > 0)) {
    const earlier = Object.keys(market ?? {}).map(Number).filter((s) => s < season && market[s]?.[round]?.generic > 0).sort((a, b) => b - a)[0];
    if (earlier === undefined) { // tier rows without any generic row: only the projection can be priced
      return own && [own.early, own.mid, own.late].every((x) => x > 0) ? { generic: null, tiers: { early: own.early, mid: own.mid, late: own.late }, slots: own.slots ?? {}, borrowed: null, years: 0, from: season, notes: [`${season} round ${round} has Early / Mid / Late rows but no generic row, so only the projected value can be given.`] } : null;
    }
    const q = roundRatio(market, round); years = season - earlier; from = earlier; generic = market[earlier][round].generic * q.value ** years;
    notes.push(`${season} has no provider row: the ${earlier} row times ${q.value.toFixed(2)} per year (${q.source}).`);
  }
  // tier prices: the season's own, else the shape of the nearest season that has them, scaled to keep that season's unknown-slot discount
  let tiers = own && [own.early, own.mid, own.late].every((x) => x > 0) ? { early: own.early, mid: own.mid, late: own.late } : null, borrowed = null;
  if (!tiers) {
    const s = Object.keys(market ?? {}).map(Number).filter((y) => { const r = market[y]?.[round]; return r && [r.early, r.mid, r.late, r.generic].every((x) => x > 0); }).sort((a, b) => Math.abs(a - season) - Math.abs(b - season))[0];
    if (s !== undefined) { const r = market[s][round], f = generic / r.generic; tiers = { early: r.early * f, mid: r.mid * f, late: r.late * f }; borrowed = s; notes.push(`${season} has no Early / Mid / Late rows: the ${s} shape is used, scaled to the ${season} generic price (ASSUMPTION: the shape does not change with time).`); }
  }
  return { generic, tiers, slots: own?.slots ?? {}, borrowed, years, from, notes };
}

/** Moments of a slot distribution [p for slot 1..n]: mean slot, variance, and the share of a random slot's variance already resolved. */
export function slotInfo(p) {
  const n = p.length, mean = sum(p.map((x, i) => x * (i + 1))), variance = sum(p.map((x, i) => x * (i + 1 - mean) ** 2)), random = (n * n - 1) / 12;
  const c = n > 1 ? clamp(1 - variance / random, 0, 1) : 1;
  return { mean, variance, confidence: c < 1e-9 ? 0 : c > 1 - 1e-9 ? 1 : c };
}

/** Slot chances for every team in one league, independent of id and array order: teams of equal strength share their ranks (mid-ranks), so they get
 *  identical distributions. teams: [{ rosterId, strength }]; r: correlation of strength with the final order (picks.json slotOutlook). Returns Map(rosterId -> [p]). */
export function projectLeague(teams, { r, n = teams.length } = {}) {
  const list = teams.filter((t) => Number.isFinite(t?.strength)), out = new Map();
  if (list.length !== n || !(r > 0)) { for (const t of teams) out.set(t.rosterId, new Array(n).fill(1 / n)); return out; }
  const sorted = [...list].sort((a, b) => a.strength - b.strength), zAt = sorted.map((_, i) => normalInv((i + 0.5) / n)), z = new Array(n);
  for (let i = 0; i < n;) { let j = i; while (j + 1 < n && sorted[j + 1].strength === sorted[i].strength) j++; const m = sum(zAt.slice(i, j + 1)) / (j - i + 1); for (let k = i; k <= j; k++) z[k] = m; i = j + 1; }
  const cache = new Map();
  sorted.forEach((t, i) => { const key = z[i]; if (!cache.has(key)) cache.set(key, slotDistribution(z, i, clamp(r, 0, 0.995))); out.set(t.rosterId, cache.get(key)); });
  return out;
}

/** Who decides the slot of this pick: its ORIGINAL team, never the holder. Returns { id, reason }; id null = value it as a generic pick.
 *  pick.origins (optional): original teams reported by different sources; if they disagree the pick is treated as unknown. */
export function originOf(pick, teamIds) {
  const ids = new Set((teamIds ?? []).map(Number)), reported = [...new Set([pick?.origRosterId, ...(pick?.origins ?? [])].filter((x) => x !== undefined && x !== null).map(Number))];
  if (!reported.length) return { id: null, reason: 'The original team of this pick is unknown, so it is valued as a generic pick.' };
  if (reported.length > 1) return { id: null, reason: `Sources disagree about the original team (${reported.join(', ')}), so it is valued as a generic pick.` };
  if (!ids.has(reported[0])) return { id: null, reason: `The original team ${reported[0]} is not in this league, so it is valued as a generic pick.` };
  return { id: reported[0], reason: null };
}

/** The four methods for one pick. p: slot chances (length n) or null; slot: a confirmed slot in the round, or null. */
export function methods(rows, { p = null, slot = null, n }) {
  if (!rows) return null;
  const G = rows.generic, T = (s) => (rows.slots[s] > 0 ? rows.slots[s] : rows.tiers ? rows.tiers[third(s, n)] : null);
  const dist = slot ? Array.from({ length: n }, (_, i) => (i + 1 === slot ? 1 : 0)) : p ?? new Array(n).fill(1 / n), info = slotInfo(dist);
  if (!rows.tiers && !(slot && rows.slots[slot] > 0)) return { A: G, B: G, C: G, D: G, Dmult: G, k: 1, q: 1, confidence: info.confidence, expectedSlot: info.mean, tiered: false };
  if (!(G > 0)) { const B = sum(dist.map((x, i) => x * T(i + 1))); return { A: null, B, C: null, D: null, Dmult: null, k: null, q: null, confidence: info.confidence, expectedSlot: info.mean, tiered: true }; }
  const all = Array.from({ length: n }, (_, i) => T(i + 1)), uniform = sum(all) / n, floorAll = Math.min(...all), k = Math.min(1, G / uniform), B = sum(dist.map((x, i) => x * T(i + 1))), c = info.confidence;
  const low = Math.min(...dist.map((x, i) => (x > 1e-9 ? T(i + 1) : Infinity))), q = uniform > floorAll ? clamp((G - floorAll) / (uniform - floorAll), 0, 1) : 1;
  const D = G < floorAll ? G + c * (B - G) : low + (B - low) * (q + (1 - q) * c); // generic below every slot: no floor to keep, fall back to the blend
  return { A: G, B, C: G + c * (B - G), D, Dmult: B * k ** (1 - c), k, q, confidence: c, expectedSlot: info.mean, tiered: true, uniform };
}

/**
 * Five separate outputs for one pick, on the provider's scale.
 *   market    current observable price: generic row, and the tier / slot row when the slot is known (or the most likely tier, for information)
 *   future    estimated future asset value: what the pick is expected to cost once its slot is known (method B), on today's tier prices
 *   utility   personal value: market-consistent value (D) times UTILITY[mode] (JUDGEMENT)
 *   range     market range: from min(A, D) (the lowest reading of today's market) to max(A, B) (what the pick is expected to be worth)
 *   ceiling   rough most to pay = min(utility, H); floor: rough least to accept = max(utility, H). H = B (expected worth) when anything is known about
 *             the slot, else A (the plain market price: with nothing known, the market's price is the only reference). JUDGEMENT:
 *             - buying: never above what the pick is worth to you, nor above what it is expected to be worth;
 *             - selling: never below what it is worth to you, nor below what a buyer who projects the slot as we do should pay.
 *             So ceiling <= floor always. They are equal only where nothing separates the views: utility = H, e.g. a known slot or a round the
 *             provider prices with one row for a team in the middle mode, or a pick with nothing known about its slot in the middle mode.
 * opts: market (readMarket), pick { season, round, origRosterId, slot?, origins? }, n, nextDraft, projection (projectLeague Map) or p, mode, teamIds.
 */
export function valuePick({ market, pick, n = 12, nextDraft, projection = null, p = null, mode = 'middle', teamIds = null }) {
  if (pick.used || (nextDraft !== undefined && Number(pick.season) < Number(nextDraft))) return { status: 'used', reasons: ['This draft has already taken place; value the drafted player instead.'] };
  const rows = rowsFor(market, pick.season, pick.round), reasons = [...(rows?.notes ?? [])];
  if (!rows) return { status: 'unpriced', reasons: [`The provider has no price for round ${pick.round} of ${pick.season} or earlier.`] };
  let dist = null;
  if (pick.slot) { if (!(pick.slot >= 1 && pick.slot <= n)) throw new Error(`Slot ${pick.slot} does not exist with ${n} teams`); }
  else {
    const o = originOf(pick, teamIds ?? (projection ? [...projection.keys()] : []));
    if (o.id === null) reasons.push(o.reason); else dist = p ?? projection?.get(o.id) ?? null;
    if (o.id !== null && !dist) reasons.push('No projection for the original team, so it is valued as a generic pick.');
  }
  const M = methods(rows, { p: dist, slot: pick.slot ?? null, n });
  if (!M.tiered) reasons.push('The provider prices this round only with a generic row, so whose pick it is changes nothing.');
  if (pick.slot && !(rows.slots[pick.slot] > 0) && M.tiered) reasons.push(`Slot ${pick.round}.${String(pick.slot).padStart(2, '0')} is known, but the provider prices only broad tiers (${third(pick.slot, n)}), not single slots.`);
  const likely = M.tiered && dist ? ['early', 'mid', 'late'].map((t) => [t, sum(dist.filter((_, i) => third(i + 1, n) === t))]).sort((a, b) => b[1] - a[1])[0] : null;
  const f = UTILITY.value[mode] ?? 1, base = M.D ?? M.B, U = base * f, A = M.A ?? M.B, D = M.D ?? M.B, known = M.confidence > 0, H = known ? M.B : A;
  const tierRow = pick.slot && M.tiered ? { tier: third(pick.slot, n), value: rows.tiers[third(pick.slot, n)] } : likely ? { tier: likely[0], chance: likely[1], value: rows.tiers[likely[0]] } : null;
  return {
    status: 'open', methods: { A: M.A, B: M.B, C: M.C, D: M.D }, Dmult: M.Dmult, confidence: M.confidence, k: M.k, q: M.q, expectedSlot: M.expectedSlot, reasons,
    market: { generic: M.A, tier: tierRow, slot: pick.slot && rows.slots[pick.slot] > 0 ? rows.slots[pick.slot] : null, fromRow: rows.years ? rows.from : pick.season },
    future: { value: M.B, rule: 'expected price once the slot is known, on today\'s tier prices (method B)' },
    utility: { value: U, mode, factor: f, rule: `${M.D === null ? 'projected' : 'market-consistent'} value x ${f} for ${mode} (UTILITY, JUDGEMENT)` },
    range: { low: known ? Math.min(A, D) : A, high: known ? Math.max(A, M.B) : A, rule: 'from the lowest reading of today\'s market to what the pick is expected to be worth' },
    ceiling: { value: Math.min(U, H), rule: `min(your value, ${known ? 'expected worth' : 'plain market price'}) (JUDGEMENT)` },
    floor: { value: Math.max(U, H), rule: `max(your value, ${known ? 'expected worth' : 'plain market price'}) (JUDGEMENT)` },
  };
}

const SURE = [[0.9, 'high'], [0.6, 'fairly high'], [0.25, 'medium'], [0, 'low']];
/** Plain words for the trade lab: the numbers a manager knows, every reason and assumption printed, the buy / sell figures as a rough guide. */
export function describe(v, label) {
  if (v.status !== 'open') return `${label}: ${v.reasons[0]}`;
  const r = (x) => Math.round(x).toLocaleString('en-US'), m = v.methods, why = v.reasons.length ? ` ${v.reasons.join(' ')}` : '';
  const guide = ` Rough guide, not advice: buying above ${r(v.ceiling.value)} or selling below ${r(v.floor.value)} looks poor for you.`;
  if (m.A === null) return `${label}: expected worth once the draft order is known ${r(m.B)}; FantasyCalc lists no plain price for it.${why}${guide}`;
  if (!(v.confidence > 0)) return `${label}: plain market price ${r(m.A)}.${why || ' Nothing is known yet about where it will land, so it is valued like any team\'s pick.'}${guide}`;
  const sure = SURE.find(([c]) => v.confidence >= c)[1];
  return `${label}: plain market price ${r(m.A)}; price for this pick ${r(m.D)}; expected worth once the draft order is known ${r(m.B)}; how sure we are of the slot: ${sure} (${Math.round(100 * v.confidence)}%).${why}${guide}`;
}
