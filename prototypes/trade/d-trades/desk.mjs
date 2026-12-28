// Trade desk: finds, checks, explains and negotiates trades on top of the valuation engine (b-valuation/engine.mjs).
// Rules it never breaks
//   1. One owner per asset, legal rosters for everybody, and a trade is checked again at the moment it is shown.
//   2. The four quantities (market, production, utility, longTerm) are reported side by side and never summed.
//   3. No probability that somebody accepts. Only an ordinal plausibility with its reasons.
//   4. Every opinion that differs from the market is shrunk towards it BEFORE searching (see REPORT.md, winner's curse).
//   5. A price gap between the two sides counts only as far as it lasts (47 of 100 after a year), and so does what we know about age and picks.
// Plain ES module, no dependencies, no file access. Node helper with the shared JSON parameters: node.mjs.
import { createEngine, picksFromParams, MARKET } from '../b-valuation/engine.mjs';
import { startingSlots, activeRosterLimit, SLOT_ELIGIBILITY, leaguePpg, isSuperflex, leagueKind, gamesPerWeek, winsOf, nextDraftOf } from '../../../test/shared/js/league.mjs';
import { optimalLineup } from '../../../test/shared/js/lineup.mjs';

// ---------------------------------------------------------------- parameters: every number a decision hangs on, with its source
export const PARAMS = {
  fairRatio: { value: 1.24, label: 'REAL', source: 'price ratio that still counts as even: one in four accepted dynasty trades is at least this close (32,000 trades, 2019 to 2021, consensus of the day)' },
  maxRatio: { value: 1.58, label: 'REAL', source: 'largest ratio against the partner that is proposed: half of all accepted trades are closer than this. Real managers accept much more (one in four above 2.5); a proposal should not count on it' },
  starPremium: { value: { superflex: { 2: 0.78, 3: 0.83 }, oneQb: { 2: 0.85, 3: 0.85 }, redraft: { 2: 1, 3: 1 } }, label: 'REAL', source: 'what the smaller pieces add up to when they buy the best asset, on the consensus scale: 0.78 [0.71, 0.85] for two, 0.83 [0.67, 1.03] for three in Superflex, 0.85 [0.72, 0.95] for two in 1QB (r-real-leagues/markets/results/premium.json). Three pieces in 1QB and all of redraft: ASSUMED. The factor belongs to the DynastyProcess value scale; for any other price list pass `list`, which needs no factor' },
  trust: { value: { points: 0.24, within: 0.15, value: 0, ...MARKET.trust }, label: 'REAL', source: 'share of a private deviation from the consensus that comes true, measured on workstream E\'s model, not on the owner\'s ranking. points: 0.24 [0.13, 0.34] for how high a whole position is seen. within: 0.15 [0.04, 0.27] for one player against others at his position (review/1, a9_curse.json). value: own rankings as a forecast of next year\'s price, about 0 (curse_real_resale.json). age, picks: see REPORT.md' },
  arrives: { value: 0.87, label: 'REAL', source: 'share of a corrected weekly line-up gain that arrived on real players, best of 1,000 and more trades (curse_real_points.json)' },
  lasting: { value: MARKET.lasting?.[0] ?? 0.47, label: 'REAL', interval: [0.29, 0.61], source: 'share of a price gap between two sides that is left 12 months later, the drift of the whole market included: 15,698 accepted trades (r-real-leagues/markets/results/shrinkage.json; one source with b-valuation MARKET.lasting). 0.34 [0.11, 0.52] after 24 months, 0.36 to 0.46 when only players change hands. Checked with the age and pick part in place: results/lasting_check.json' },
  direction: { value: { cuts: [-0.2, 0.2, 1], often: [0.6, 0.85, 1.35, 1.8] }, label: 'REAL', source: 'line-up points flowing to the team with the better record: how often real trades fall into each band compared with value-matched fakes (real_accept_auc.json)' },
  minPoints: { value: 2, label: 'REAL', source: 'smallest promised weekly line-up gain that is shown. On real players 44 to 50% of the trades that promised less made the line-up worse, 35 to 39% of those that promised 2 to 4, 14 to 22% above 4 (review/2-football.md, finding 5)' },
  partnerPoints: { value: 0.5, label: 'ASSUMED', source: 'weekly line-up gain that counts as a reason for the partner to say yes' },
  quarterbacks: { value: { never: 2, warn: 3, starting: 26 }, label: 'REAL', source: 'Superflex: no proposal leaves you or a partner with fewer starting quarterbacks (the 26 best) than `never`, and one that leaves you fewer than `warn` says so. 40 proposals on real players that left fewer than two promised 4.3 points a week, 1.4 arrived and 42% went wrong (review/2-football.md, finding 6). never: 0 switches the rule off' },
  minLater: { value: 0.1, label: 'ASSUMED', source: 'smallest gain in next-year value worth a message, as a share of the bigger side. In 80% of accepted real trades one side gains that much' },
  leastLater: { value: 150, label: 'JUDGEMENT', source: 'smallest gain in next-year value worth a message, in value (best player about 10,400). Below it a proposal is noise: 22 of 3,021 on real players, among them a first for a backup and a late second (review/2-football.md, second look)' },
  openAt: { value: 0.87, label: 'JUDGEMENT', source: 'a win-now proposal below this share of the market price carries the sentence "open at the full price" (67 of 1,441 on real players; review/2-football.md, second look)' },
  spend: { value: { contend: 0.06, middle: 0.02, build: 0 }, label: 'ASSUMED', source: 'owner decision: share of the roster\'s next-year value one trade may cost to win now, counted in value that is really gone a year later' },
  perPoint: { value: { contend: 560, middle: 320, build: 170 }, label: 'ASSUMED', source: 'owner decision: what a weekly point is worth in next-year value (best player about 10,400), counted in value that is really gone a year later. It is the most a team pays for a point and the least it takes for one, for you and for the partner. The numbers are the quartiles of what buyers of points gave up in accepted trades, REAL: 167, 316, 556 (lasting_check.json): a contender pays no more than three of four buyers did, a rebuilder takes no less than three of four sellers got. Until December 22: 1500, 750, 250 in paper value' },
  giveUp: { value: { contend: 0.25, middle: 0.75, build: 99 }, label: 'ASSUMED', source: 'owner decision: weekly points one trade may cost to gain long-term value' },
};
export const mergeParams = (over = {}) => Object.fromEntries(Object.entries({ ...PARAMS, ...over }).map(([k, v]) => {
  const p = v && typeof v === 'object' && 'value' in v ? v : { value: v, label: 'CALLER', source: 'passed by the caller' }, base = PARAMS[k]?.value;
  return [k, { ...p, value: base && typeof base === 'object' ? { ...base, ...p.value } : p.value }];
}));

// ---------------------------------------------------------------- assets, trades, ownership
export const isPick = (a) => typeof a === 'object' && a !== null && a.round !== undefined;
export const keyOf = (a) => (isPick(a) ? `${a.season}.${a.round}.${a.origRosterId}` : String(typeof a === 'object' ? a.id : a));
export const twoTeam = (a, b, aGives, bGives) => ({ legs: [{ from: a, to: b, assets: aGives }, { from: b, to: a, assets: bGives }] });
const sum = (l, f = (x) => x) => l.reduce((s, x) => s + f(x), 0);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export function ownersOf(teams) {
  const o = new Map();
  for (const t of teams) for (const a of [...t.players, ...(t.picks ?? [])]) { const k = keyOf(a); if (o.has(k)) throw new Error(`asset ${k} is owned by ${o.get(k)} and ${t.rosterId}`); o.set(k, t.rosterId); }
  return o;
}
export function sidesOf(trade) { // rosterId -> { gives, gets }
  const s = new Map(), at = (id) => { if (!s.has(id)) s.set(id, { gives: [], gets: [] }); return s.get(id); };
  for (const l of trade.legs) { at(l.from).gives.push(...l.assets); at(l.to).gets.push(...l.assets); }
  return s;
}
export const tradeKey = (trade) => trade.legs.map((l) => `${l.from}>${l.to}:${l.assets.map(keyOf).sort().join('+')}`).sort().join('|');

// Rules of the platform that need no valuation. Sleeper closes trading after the last game of the deadline week; 0 or 99 means no deadline.
export function ruleProblems(trade, L, { week = 1, inSeason = true, draftDone = nextDraftOf(L) > Number(L.season) } = {}) {
  const out = [], add = (code, text, team) => out.push({ code, text, team }), set = L.league.settings ?? {}, owner = ownersOf(L.teams), ids = new Set(L.teams.map((t) => t.rosterId)), seen = new Set(), sides = sidesOf(trade);
  const last = Number(set.trade_deadline) || 99;
  if (set.disable_trades) add('trades-off', 'Trading is switched off in this league.');
  if (inSeason && last < 99 && week > last) add('deadline', `The trade deadline was week ${last}.`);
  if (sides.size < 2) add('shape', 'A trade needs at least two teams.');
  for (const [id, s] of sides) {
    if (!ids.has(id)) add('no-team', `Roster ${id} does not exist.`, id);
    if (!s.gives.length || !s.gets.length) add('shape', 'Every team must give and get something.', id);
  }
  for (const l of trade.legs) for (const a of l.assets) {
    const k = keyOf(a), o = owner.get(k);
    if (l.from === l.to) add('shape', 'A team cannot trade with itself.', l.from);
    if (seen.has(k)) add('twice', `${k} is in the trade twice.`, l.from); seen.add(k);
    if (isPick(a)) {
      if (leagueKind(L.league) !== 'dynasty' || set.pick_trading === 0) add('no-picks', 'Draft picks cannot be traded in this league.', l.from);
      if (Number(a.season) < Number(L.season) || (Number(a.season) === Number(L.season) && draftDone)) add('pick-used', `The ${a.season} draft is over.`, l.from);
      if (o === undefined) add('pick-unknown', `Pick ${k} does not exist in this league.`, l.from);
      else if (o !== l.from) add('pick-gone', `Pick ${k} now belongs to roster ${o}.`, l.from);
    } else if (!L.universe.byId.has(k)) add('no-player', `Unknown player ${k}.`, l.from);
    else if (o !== l.from) add('not-owner', o === undefined ? `Player ${k} is a free agent.` : `Player ${k} now belongs to roster ${o}.`, l.from);
  }
  return out;
}

// ---------------------------------------------------------------- how far single experts sit from the consensus price
// REAL: standard deviation between experts on FantasyPros' Superflex page, 2021 to 2026, as a share of the price (price_noise.py).
const SPREAD = [[3, 0.027], [9, 0.078], [18, 0.128], [30, 0.178], [48, 0.224], [80, 0.28], [125, 0.372], [175, 0.509], [250, 0.611]], TOP = 10376, STEP = 0.02343; // consensus value = 10376 * exp(-0.02343 * rank)
const relSpread = (rank) => { const r = clamp(rank, 3, 250); let i = 1; while (i < SPREAD.length - 1 && SPREAD[i][0] < r) i++; const [a, x] = SPREAD[i - 1], [b, y] = SPREAD[i]; return x + (y - x) * (r - a) / (b - a); };
export const priceSpread = (v) => (v > 0 ? v * relSpread(Math.log(TOP / v) / STEP) : 0);

// ---------------------------------------------------------------- any price list: only its order is used
// REAL: what a rank costs in accepted trades (r-real-leagues/markets/results/market_params.json, priceCurve): 10000 * ((rank + 12) / 13) ^ -a. On this curve the pieces of a
// package add up: two players for a star come to 0.94 [0.87, 1.06] of him in Superflex, 0.90 [0.76, 1.10] in 1QB (review/1, a6_market.json), so no star factor is needed.
// The bands are the closest quarter and half of the accepted trades with picks on the same curve (lasting_check.json). Measured with expert ranks; no other list was tested.
export const CURVE = { c: 12, a: { superflex: 1.333, oneQb: 1.498 }, unlisted: 250, band: { superflex: [1.13, 1.32], oneQb: [1.13, 1.31] } };
export const rankToValue = (r) => TOP * Math.exp(-STEP * r), valueToRank = (v) => (v > 0 ? clamp(Math.log(TOP / v) / STEP, 1, 400) : 400);
// list: keys in order, best first, or { key: value } / Map on any scale. A pick may be listed as season.round.origRosterId or as season.round. Equal values share a rank.
export function ranksOf(list) {
  const rows = (Array.isArray(list) ? list.map((k, i) => [keyOf(k), list.length - i]) : [...(list instanceof Map ? list : Object.entries(list))]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]), out = new Map();
  for (let i = 0, j; i < rows.length; i = j) { j = i; while (j < rows.length && rows[j][1] === rows[i][1]) j++; for (let q = i; q < j; q++) out.set(String(rows[q][0]), (i + j + 1) / 2); }
  return out;
}

// ---------------------------------------------------------------- quick line-up
// A fast stand-in for the engine's expected line-up, used only to rank candidates before the engine sees them. Every player offers the
// share of weeks he is available. From best to worst, each takes as much of his share as the slots still allow (Hall's condition for
// every group of positions), so any mix of flex slots works. About half a microsecond per roster.
export function quickLineup(slots, kinds) {
  const mask = kinds.map((k) => slots.reduce((m, s, i) => (k.some((p) => (SLOT_ELIGIBILITY[s] || [s]).includes(p)) ? m | (1 << i) : m), 0)), G = 1 << kinds.length;
  const room0 = Float64Array.from({ length: G }, (_, g) => { let u = 0, n = 0; mask.forEach((m, i) => { if (g >> i & 1) u |= m; }); for (; u; u &= u - 1) n++; return n; });
  const groups = kinds.map((_, k) => Int32Array.from([...Array(G).keys()].filter((g) => g >> k & 1))), room = new Float64Array(G), all = G - 1;
  // base: { n, v, s, k } sorted by v, best first; skip: marks for players who leave; add: [{ v, s, k }] sorted by v
  return (base, skip, add) => {
    room.set(room0); let i = 0, j = 0, total = 0; const n = base.n, m = add ? add.length : 0, V = base.v, S = base.s, K = base.k;
    while (i < n || j < m) {
      let v, s, k;
      if (j >= m || (i < n && V[i] >= add[j].v)) { if (skip && skip[i]) { i++; continue; } v = V[i]; s = S[i]; k = K[i]; i++; } else { const e = add[j++]; v = e.v; s = e.s; k = e.k; }
      const g = groups[k]; let x = s; for (let q = 0; q < g.length; q++) if (room[g[q]] < x) x = room[g[q]];
      if (x > 0) { for (let q = 0; q < g.length; q++) room[g[q]] -= x; total += x * v; if (room[all] < 1e-9) break; }
    }
    return total;
  };
}

// ---------------------------------------------------------------- the desk
export function createTradeDesk(L, opts = {}) {
  const { me = L.teams[0].rosterId, week = 1, inSeason = true, draftDone = nextDraftOf(L) > Number(L.season), aging = null, picks = null, sims = 1500, seed = 1, views = null, modes = {}, priceOf = null } = opts;
  const { league, teams, freeAgents = [] } = L, dynasty = leagueKind(league) === 'dynasty', slots = startingSlots(league), limit = activeRosterLimit(league), fmt = isSuperflex(league) ? 'superflex' : 'oneQb';
  // opts.list: a price list of any source. Its ranks go through the price curve of real trades (dynasty only); the engine sees the consensus value of the same rank, so cuts and ageing follow the list too.
  const LIST = opts.list && dynasty ? ranksOf(opts.list) : null, unlisted = LIST ? Math.max(LIST.size + 1, CURVE.unlisted) : 0, atRank = (r) => 10000 * ((r + CURVE.c) / (1 + CURVE.c)) ** -CURVE.a[fmt], real = (value, source) => ({ value, label: 'REAL', source });
  const P = mergeParams({ ...(LIST ? { starPremium: real({ superflex: { 2: 1, 3: 1 }, oneQb: { 2: 1, 3: 1 } }, 'pieces add up on the rank curve'), fairRatio: real(CURVE.band[fmt][0], 'closest quarter of accepted trades on the rank curve'), maxRatio: real(CURVE.band[fmt][1], 'closest half of accepted trades on the rank curve') } : {}), ...opts.params }), V = (k) => P[k].value;
  if (opts.market?.lasting && opts.params?.lasting === undefined) P.lasting = { ...P.lasting, value: opts.market.lasting[0] };
  // Prices on another scale: the limit per point keeps its share of all the value in the league.
  if (dynasty && (LIST || opts.realPrice)) { let a = 0, b = 0; if (LIST) for (const r of LIST.values()) { if (r <= 400) { a += atRank(r); b += rankToValue(r); } } else for (const p of L.universe.players) { const v = p.market?.[fmt]; if (v > 0) { a += opts.realPrice(v, p); b += v; } } if (b > 0) { const times = `; times ${(a / b).toFixed(2)} for the scale of these prices`; P.perPoint = { ...P.perPoint, value: Object.fromEntries(Object.entries(P.perPoint.value).map(([k, x]) => [k, x * a / b])), source: P.perPoint.source + times }; P.leastLater = { ...P.leastLater, value: P.leastLater.value * a / b, source: P.leastLater.source + times }; } }
  const swap = (u, f) => { const players = u.players.map(f); return { ...u, players, byId: new Map(players.map((p) => [p.id, p])) }; }, own = views?.points, left = Math.max(1, (Number(league.settings?.playoff_week_start) || 15) + 2 - week);
  const listed = LIST ? swap(L.universe, (p) => ({ ...p, market: { ...p.market, [fmt]: rankToValue(LIST.get(p.id) ?? unlisted) } })) : L.universe;
  // Everybody knows who is injured: he misses the weeks he is out. Private projections change only the owner's view, and only by the trusted share:
  // one share for how high he sees a whole position, a smaller one for how he orders the players inside it.
  const base = listed.players.some((p) => p.outWeeks > 0) ? swap(listed, (p) => (p.outWeeks > 0 ? { ...p, pActive: (p.pActive ?? 1) * Math.max(0, left - p.outWeeks) / left } : p)) : listed;
  const level = own ? Object.fromEntries(Object.entries({ QB: 32, RB: 60, WR: 72, TE: 24 }).map(([pos, n]) => { const l = base.players.filter((p) => p.pos === pos && own[p.id] !== undefined).sort((x, y) => y.ppg - x.ppg).slice(0, n); return [pos, l.length >= 8 ? sum(l, (p) => own[p.id] - p.ppg) / l.length : 0]; })) : {}; // the same players the shares were measured on
  const adapted = own ? swap(base, (p) => { if (own[p.id] === undefined) return p; const g = level[p.pos] ?? 0, T = V('trust'); return { ...p, ppg: p.ppg + T.points * g + T.within * (own[p.id] - p.ppg - g) }; }) : base, changed = adapted !== base;
  const team = new Map(teams.map((t) => [t.rosterId, t])), owner = ownersOf(teams), who = (id) => base.byId.get(id);
  // opts.pickValue: prices from another source, for example createPicks({ prices: pricesFromTrades(...) }).pickValue of c-picks. A board gives today's price only; what the
  // pick is worth in one and two years then comes from the pick table, or a first would look as if it never grew.
  const table = picks && dynasty ? picksFromParams(picks, { league, teams, season: Number(L.season), nextDraft: Number(L.season) + (draftDone ? 1 : 0) }) : null, pickValue = opts.pickValue && table ? (a) => { const v = opts.pickValue(a); if (!v || v.price12 !== undefined) return v; const t = table(a); return { ...v, price12: t.price12, price24: t.price24 }; } : opts.pickValue ?? table;
  const extra = opts.market && !opts.realPrice && !LIST ? { market: opts.market } : {}, make = (universe) => createEngine({ league, universe, teams, freeAgents, aging, pickValue, week, sims, seed, offseason: !inSeason, schedule: L.schedule ?? null, ...extra });
  const engine = make(base), mine = changed ? make(adapted) : engine; // engine: consensus, how partners see it. mine: with the owner's trusted projections.
  const pointsOf = (id, id2) => leaguePpg((id2 === me ? adapted : base).byId.get(id), league);

  // ---- one asset: price today, value in a year, points. Team-independent, straight from the engine.
  // Redraft has no future: unless the caller supplies prices, a player is worth his remaining points above a free replacement.
  const above = (p) => (p.pActive ?? 1) * Math.max(0, leaguePpg(p, league) - (engine.replacement[p.pos] ?? 0)); let top = 0, keep = opts.keep ?? 0;
  const priceNow = (a, p, e) => (priceOf ? priceOf(a, e) : dynasty ? (opts.realPrice ? opts.realPrice(e.market.value, p) : e.market.value) : p ? 10000 * above(p) / (top ||= Math.max(1, ...base.players.map(above))) : 0);
  const store = new Map(), assetsOf = (t) => [...t.players, ...(t.picks ?? [])];
  function raw(a) {
    const k = keyOf(a); let w = store.get(k); if (w) return w;
    const asset = isPick(a) ? a : k, e = engine.evaluate(asset, me, { method: 'linear' }), p = isPick(a) ? null : who(k), price = priceNow(asset, p, e);
    if (LIST) { const r = LIST.get(k) ?? (p ? undefined : LIST.get(`${a.season}.${a.round}`)) ?? valueToRank(e.market.value), listPrice = atRank(r); store.set(k, w = { asset, key: k, pick: isPick(a), player: p, price: listPrice, spread: listPrice * relSpread(r) * CURVE.a[fmt] / (r + CURVE.c) / STEP, engine: e }); return w; }
    const rp = opts.realPrice ?? opts.market?.curve, v = opts.realPrice ? e.market.value : p ? p.market?.[fmt] : pickValue?.(asset)?.price, bend = rp && v > 0 ? Math.log(rp(v * 1.05, p) / rp(v, p)) / Math.log(1.05) : 1; // a flatter price curve also makes experts' differences smaller
    store.set(k, w = { asset, key: k, pick: isPick(a), player: p, price, spread: rp && v > 0 ? price * bend * priceSpread(v) / v : priceSpread(price), engine: e }); return w;
  }
  // The growth of a pick is measured on the scale its price is on. The curve of real trades is far flatter at the end than the consensus scale: there a fourth that moves up
  // some places gains a little, not five times its price (review/2-football.md, finding 1).
  const onScale = LIST ? (v) => atRank(valueToRank(v)) : opts.realPrice ? (v) => opts.realPrice(v) : (v) => v;
  function worth(a) {
    const w = raw(a); if (w.later !== undefined) return w;
    if (dynasty && !keep) { const q = teams.flatMap((t) => t.players).map(raw); keep = sum(q, (x) => x.engine.longTerm.price12) / Math.max(1, sum(q, (x) => x.engine.market.value)) || 1; }
    // Next-year value of what a team OWNS: the average drift of the whole market, tilted by the engine's opinion (age curve, pick history) only as far as it is trusted.
    const T = V('trust'), own = views?.value?.[w.key], m = w.engine.market.value, tilt = m > 0 && dynasty ? Math.max(-1, w.pick ? T.picks * (onScale(w.engine.longTerm.price12) / onScale(m) / keep - 1) : T.age * (w.engine.longTerm.price12 / m / keep - 1)) : 0, mineToo = own > 0 && w.price > 0 ? (own / w.price) ** T.value - 1 : 0;
    w.later = dynasty ? w.price * keep * (1 + tilt) : 0; w.laterMine = w.later * (1 + mineToo);
    // gap: what an asset adds to the DIFFERENCE between two sides of a trade. The price part shrinks to `lasting` (measured with the drift in it), the opinions stay whole.
    w.gap = dynasty ? w.price * (V('lasting') + keep * tilt) : 0; w.gapMine = w.gap + w.later * mineToo; return w;
  }

  // ---- teams: what they are playing for, and where they are thin or deep
  const n = teams.length, odds = engine.baseline(), profiles = new Map();
  function profile(id) {
    if (profiles.has(id)) return profiles.get(id);
    const t = team.get(id), o = odds[id], rel = o.title * n, mode = modes[id] ?? (rel >= 1.4 ? 'contend' : rel <= 0.5 && dynasty ? 'build' : dynasty ? 'middle' : 'contend'), later = sum(assetsOf(t), (a) => worth(a).later);
    const pl = t.players.map(who), v = sum(pl, (p) => worth(p.id).price), age = v ? sum(pl, (p) => worth(p.id).price * (p.age ?? 27)) / v : null, out = { rosterId: id, name: t.name, mode, title: o.title, playoffs: o.playoffs, titleNoise: o.titleNoise ?? null, playoffsNoise: o.playoffsNoise ?? null, lineup: o.lineup, later, age, value: sum(assetsOf(t), (a) => worth(a).price) };
    profiles.set(id, out); return out;
  }

  // How a team's season looks to its manager, 0 (last) to 1 (first): the record once four weeks are played, the projected line-up before. Real managers follow the record.
  const byLineup = teams.map((t) => odds[t.rosterId].lineup).sort((a, b) => a - b), pace = (id) => { const played = inSeason ? week - 1 : 0, t = team.get(id); return played >= 4 && t.record ? clamp(winsOf(t) / (played * gamesPerWeek(league)), 0, 1) : byLineup.indexOf(odds[id].lineup) / Math.max(1, n - 1); };
  // Points flow to the better team in most real trades. Not a chance of a yes: only how often accepted trades look like this compared with other deals of the same value.
  function direction(sides) { const d = V('direction'), flow = sum(Object.values(sides), (e) => (pace(e.rosterId) - 0.5) * clamp(e.utility.lineupPerWeek, -5, 5)), i = d.cuts.filter((c) => flow > c).length; return { flow, often: d.often[i], words: ['against the usual direction', 'neutral direction', 'usual direction', 'clearly the usual direction'][i] }; }

  // ---- hard constraints
  // Sleeper sends null for an empty list. The lists come from the engine so that desk and engine never disagree on who plays and who counts for the limit (see engine.mjs, rosterAfter).
  const taxi = (t) => t.taxi ?? [], reserve = (t) => t.reserve ?? [], playable = (t) => mine.playable(t), active = (t) => mine.activeOf(t);
  const holes = (ids) => optimalLineup(ids.map(who).filter(Boolean), slots, (p) => leaguePpg(p, league)).unfilled;
  const onlyPlayers = (l) => l.filter((a) => !isPick(a)).map(keyOf);
  function problems(trade) {
    const out = ruleProblems(trade, L, { week, inSeason, draftDone }); if (out.length) return out;
    for (const [id, s] of sidesOf(trade)) {
      const t = team.get(id), add = onlyPlayers(s.gets), drop = onlyPlayers(s.gives), set = league.settings ?? {}, a = mine.rosterAfter(id, { add, drop }), before = holes(active(t)), after = holes(a.active);
      if (a.active.length > limit) out.push({ code: 'roster', team: id, text: `${t.name} would be over the limit of ${limit} active players.` });
      if (after.length > before.length) out.push({ code: 'no-lineup', team: id, text: `${t.name} could not fill ${after.join(', ')} after this trade.` });
      if (a.cuts.some((c) => add.includes(c) && worth(c).price > 0)) out.push({ code: 'pointless', team: id, text: `${t.name} would have to cut ${who(a.cuts.find((c) => add.includes(c))).name}, whom they just received.` });
      if (reserve(t).length > (set.reserve_slots ?? 0) || taxi(t).length > (set.taxi_slots ?? 0)) out.push({ code: 'illegal-now', team: id, text: `${t.name} already breaks the injured reserve or taxi limit and must fix that first.` });
    }
    return out;
  }

  // ---- full evaluation from every participant's side
  // Next-year value: a gap between the sides counts as far as it lasts; whom you cut is gone completely, whom you pick up is there completely.
  // A team above the roster limit has to cut with or without the trade: x.cuts are only the additional ones, x.saved stay because of the trade, x.spare are given but were lost anyway.
  const NET = { price: (w) => w.price };
  function evaluate(trade, { method = 'season' } = {}) {
    const sides = sidesOf(trade), moves = Object.fromEntries([...sides].map(([id, s]) => [id, { add: onlyPlayers(s.gets), drop: onlyPlayers(s.gives) }])), u = mine.utility(moves, { method }), uc = changed ? engine.utility(moves, { method }) : u, out = {};
    for (const [id, s] of sides) {
      const x = id === me ? u[id] : uc[id], c = x.cuts.map(worth), f = [...x.pickups, ...x.saved].map(worth), g = s.gets.map(worth), l = s.gives.map(worth), lost = l.filter((w) => !x.spare.includes(w.key)), net = (h) => sum(g, h) - sum(lost, h) - sum(c, h) + sum(f, h), get = sum(g, NET.price) || 1e-9, give = sum(l, NET.price) || 1e-9, best = [...g, ...l].reduce((p, q) => (q.price > p.price ? q : p));
      out[id] = {
        rosterId: id, name: team.get(id).name, gives: s.gives, gets: s.gets, mode: profile(id).mode,
        market: { net: net(NET.price), get, give, ratio: get / give, spread: Math.sqrt(sum([...g, ...l], (w) => w.spread ** 2)) },
        production: { points: net((w) => w.engine.production.points), aboveReplacement: net((w) => w.engine.production.aboveReplacement) },
        utility: { lineupPerWeek: x.lineupPerWeek, wins: x.wins, playoffs: x.playoffs, title: x.title, titleNoise: x.titleNoise ?? null, titleBefore: x.titleNow, cuts: x.cuts, pickups: x.pickups, saved: x.saved, spare: x.spare, taxi: x.taxi ?? [], reserve: x.reserve ?? [] },
        longTerm: { price12: sum(g, (w) => (id === me ? w.gapMine : w.gap)) - sum(lost, (w) => (id === me ? w.gapMine : w.gap)) - sum(c, (w) => (id === me ? w.laterMine : w.later)) + sum(f, (w) => (id === me ? w.laterMine : w.later)), engine12: net((w) => w.engine.longTerm.price12), futureAboveReplacement: net((w) => w.engine.longTerm.futureAboveReplacement ?? 0) },
        opinion: changed && id === me ? x.lineupPerWeek - uc[id].lineupPerWeek : 0, // part of the weekly gain that rests on the owner's own (already shrunk) projections
        givesBest: l.includes(best), getsBest: g.includes(best), pieces: { gives: l.length, gets: g.length },
      };
    }
    return out;
  }
  // What the trade does to everybody's title chance, and how much of the owner's change comes from the partner getting better or worse.
  function rivals(trade) {
    const sides = sidesOf(trade), moves = Object.fromEntries([...sides].map(([id, s]) => [id, { add: onlyPlayers(s.gets), drop: onlyPlayers(s.gives) }])), all = { ...Object.fromEntries(teams.map((t) => [t.rosterId, { add: [], drop: [] }])), ...moves }, full = mine.utility(all), alone = moves[me] ? mine.utility({ [me]: moves[me] })[me].title : 0;
    return { fromPartners: full[me].title - alone, changes: teams.filter((t) => t.rosterId !== me).map((t) => ({ rosterId: t.rosterId, name: t.name, before: full[t.rosterId].titleNow, change: full[t.rosterId].title })).sort((a, b) => b.before - a.before) };
  }

  // ---- does a team gain what it is playing for? Used for the owner, for partners and for the exhaustive reference search.
  const SP = V('starPremium')[dynasty ? fmt : 'redraft'] ?? V('starPremium'), premium = (e) => { const p = SP, k = e.givesBest && e.pieces.gets > 1 ? e.pieces.gets : e.getsBest && e.pieces.gives > 1 ? e.pieces.gives : 0; return k ? Math.log(p[Math.min(3, k)] ?? 1) * (e.givesBest ? -1 : 1) : 0; };
  const priceEdge = (e) => Math.log(clamp(e.market.ratio, 0.01, 100)) + premium(e); // > 0: this side gets more than it gives, after the package premium
  function ownerGain(e, goal) { // null = not a trade this goal wants
    const size = Math.max(e.market.get, e.market.give), pr = profile(e.rosterId), now = e.utility.lineupPerWeek, later = e.longTerm.price12;
    if (goal === 'now') return now >= V('minPoints') && later >= -Math.min(V('spend')[e.mode] * pr.later, V('perPoint')[e.mode] * now) ? now : null;
    return dynasty && later >= Math.max(V('minLater') * size, V('leastLater'), -V('perPoint')[e.mode] * now) && now >= -V('giveUp')[e.mode] ? later : null;
  }
  // Ordinal plausibility for one partner: 3 good reason to say yes, 2 could go either way, 1 long shot, 0 they should refuse.
  // levelOf is the arithmetic (bits: which reasons apply), used for every quick candidate; plausibility adds the words. A partner has to pass the same
  // test as the owner: more points now without spending too much of his future, or more future without losing more points than his season allows.
  // star: 1 = he gets the best piece for several of his, -1 = he gives the best piece for several others. cut: price of whom he has to drop.
  const LIM = { fair: Math.log(V('fairRatio')), max: Math.log(V('maxRatio')), need: V('partnerPoints'), later: V('minLater') / 2, spend: V('spend'), give: V('giveUp'), rate: V('perPoint') }, count = (m) => { let c = 0; for (; m; m &= m - 1) c++; return c; };
  function levelOf(edge, now, later, size, mode, star, cut, total) {
    let p = 0, m = 0;
    if (edge >= 0.02) p |= 1; else if (edge >= -LIM.fair) p |= 2; else m |= 1;
    if (now >= LIM.need && later >= -Math.min(LIM.spend[mode] * total, LIM.rate[mode] * now)) p |= mode === 'contend' ? 16 : 4; else if (now < -LIM.give[mode]) m |= 2;
    if (dynasty && later >= Math.max(LIM.later * size, -LIM.rate[mode] * now) && now >= -LIM.give[mode]) p |= 8;
    if (star < 0) m |= 4; else if (star > 0) p |= 32; if (cut > 0.05 * size) m |= 8;
    const a = count(p), b = count(m), level = edge < -LIM.max || !(p & 29) ? 0 : !(p & 28) ? 1 : b === 0 && a >= 2 ? 3 : a > b ? 2 : 1; return level | p << 2 | m << 8;
  }
  const starOf = (e) => (e.givesBest && e.pieces.gets > 1 ? -1 : e.getsBest && e.pieces.gives > 1 ? 1 : 0), WORDS = ['they should refuse', 'long shot', 'could go either way', 'good reason to say yes'];
  function plausibility(e) {
    const edge = priceEdge(e), now = e.utility.lineupPerWeek, bits = levelOf(edge, now, e.longTerm.price12, Math.max(e.market.get, e.market.give), e.mode, starOf(e), sum(e.utility.cuts, (c) => worth(c).price), profile(e.rosterId).later), times = Math.exp(Math.abs(edge)).toFixed(2), pack = Math.abs(premium(e)) > 0.01 ? ' after the usual package discount' : '', pick = (list, m) => list.filter((_, i) => m >> i & 1).map(([code, text]) => ({ code, text }));
    const plus = pick([['price', `get ${times} times what they give at market price${pack}`], ['even', `about even at market price${pack}`], ['need', `their line-up gains ${now.toFixed(1)} points a week`], ['timeline', 'they gain value for next year without hurting this season more than they can afford'], ['window', `they are a title contender and gain ${now.toFixed(1)} points a week`], ['star', 'they get the best player in the deal']], bits >> 2 & 63);
    const minus = pick([['price', `give ${times} times what they get at market price${pack}`], ['need', `their line-up loses ${(-now).toFixed(1)} points a week`], ['star', 'they give up the best player in the deal for several smaller pieces'], ['cut', 'they have to cut somebody useful']], bits >> 8);
    return { level: bits & 3, words: WORDS[bits & 3], plus, minus };
  }
  // Superflex: how many of the starting quarterbacks each side has left. The limit holds for the partner too: 92 of 3,021 proposals on real players left him fewer than two, 13 none.
  const QB = V('quarterbacks'), passers = new Set(slots.filter((s) => (SLOT_ELIGIBILITY[s] || [s]).includes('QB')).length < 2 ? [] : base.players.filter((p) => p.pos === 'QB').sort((x, y) => (y.pActive ?? 1) * y.ppg - (x.pActive ?? 1) * x.ppg).slice(0, QB.starting).map((p) => p.id));
  const passing = new Map(), passersOf = (id) => passing.get(id) ?? passing.set(id, playable(team.get(id)).filter((x) => passers.has(x)).length).get(id);
  const passersLeft = (id, s) => { const now = passers.size ? (id === me ? mine : engine).rosterAfter(id, { add: onlyPlayers(s.gets), drop: onlyPlayers(s.gives) }).ids.filter((x) => passers.has(x)).length : 0; return passers.size && now < passersOf(id) ? now : null; }; // null: not fewer than before
  const missed = (p) => p.outWeeks || p.weeksOut || 0, namesOf = (l) => l.map((p) => p.name ?? p.id).join(' and ');
  function warn(trade, goal, e, qb) { // what the numbers of a proposal do not say
    const out = [], say = (code, text) => out.push({ code, text }), away = inSeason ? trade.legs.flatMap((l) => onlyPlayers(l.assets)).map(who).filter((p) => missed(p) >= left) : [];
    if (qb !== null && qb < QB.warn) say('quarterbacks', `You would have only ${qb} starting quarterback${qb === 1 ? '' : 's'} left.${qb === 2 ? ' A third is worth about 2 points a week, and most of that is not in these numbers.' : ''}`);
    if (goal === 'now' && priceEdge(e) < Math.log(V('openAt'))) say('price', `This is the last step of a negotiation, not the first offer: you give ${Math.exp(-priceEdge(e)).toFixed(2)} times what you get. Open at the full price.`);
    if (away.length) say('away', `${namesOf(away)} count${away.length === 1 ? 's' : ''} as out until the end. About four in ten such players were back for the last weeks.`);
    if (goal === 'now' && e.mode === 'build' && sidesOf(trade).get(me).gives.some((a) => isPick(a) && a.round === 1 && a.origRosterId === me)) say('window', 'You hardly play for this title and pay with your own first, which lands early. Is winning now what you want?');
    return out;
  }
  function judge(trade, goal, opt = { method: 'linear' }) { // exact evaluation plus verdict; null when it is not worth showing
    const left = new Map([...sidesOf(trade)].map(([id, s]) => [id, passersLeft(id, s)])); for (const n of left.values()) if (n !== null && n < QB.never) return null;
    const e = evaluate(trade, opt), gain = ownerGain(e[me], goal); if (gain === null || priceEdge(e[me]) < -Math.log(V('maxRatio'))) return null;
    const others = Object.values(e).filter((x) => x.rosterId !== me).map((x) => ({ rosterId: x.rosterId, ...plausibility(x) })), level = Math.min(...others.map((x) => x.level));
    return level > 0 ? { goal, gain, level, sides: e, others, direction: direction(e), warnings: warn(trade, goal, e[me], left.get(me)) } : null;
  }

  // opts.untouchable: players and picks nobody should be asked for or offered, the owner's own and those of partners who never sell.
  const fixed = new Set((opts.untouchable ?? []).map(keyOf)), offerable = (t) => (fixed.size ? assetsOf(t).filter((a) => !fixed.has(keyOf(a))) : assetsOf(t));
  return { L, me, offerable, passers, passersOf, passersLeft, params: P, engine: mine, consensus: engine, worth, profile, problems, evaluate, rivals, plausibility, warn, priceEdge, starCost: (pieces) => (pieces > 1 ? -Math.log(SP[Math.min(3, pieces)] ?? 1) : 0), starShare: SP, pace, direction, ownerGain, judge, levelOf, pointsOf, WORDS, assetsOf, playable, active, team, who, owner, slots, limit, dynasty, week, inSeason, draftDone, opts, holes, ranks: LIST, view: (id) => adapted.byId.get(id) }; // view: a player as the owner sees him after shrinking
}

// Prices as managers of real dynasty leagues paid them (workstream R1, REAL: m = r-real-leagues/markets/results/market_params.json). On this curve packages add up,
// so there is no star premium, and the bands of accepted trades are narrower. Next-year value is then counted on the same scale, and the limit per point is rescaled with it.
// They were measured on expert ranks with position and age factors. For another price list use opts.list, which needs the order only.
// Pass the result into createTradeDesk: { ...opts, realPrice, params: { ...params, ...opts.params } }. opts.market is then ignored for prices, so nothing is converted twice. Not for redraft: no real redraft trades exist.
export function realPrices(m, league) {
  const sf = isSuperflex(league), key = sf ? 'superflex' : 'oneQb', { c, a } = m.priceCurve, f = m.labelFactors, F = (k) => f[k]?.factor ?? 1, te = (league.scoring_settings?.bonus_rec_te ?? 0) > 0;
  const pos = { QB: F(sf ? 'QB, Superflex' : 'QB, 1QB'), RB: F('RB'), TE: F(te ? 'TE, TE premium' : 'TE, no premium') }, year = Math.log(F('per year of age above 26')), avg = f.averageTradedPlayer?.[key] ?? 1, band = m.acceptedInequality.marketPrice['players and picks'];
  const realPrice = (v, p) => { if (!(v > 0)) return 0; const rank = Math.max(1, Math.log(10376 / v) / 0.02343), base = 10000 * ((rank + c) / (1 + c)) ** -a[key]; return p ? base * (pos[p.pos] ?? 1) * Math.exp(year * Math.max(0, (p.age ?? 26) - 26)) : base * avg; }; // a pick costs what an average traded player of the same consensus value costs
  return { realPrice, params: { starPremium: { superflex: { 2: 1, 3: 1 }, oneQb: { 2: 1, 3: 1 }, redraft: { 2: 1, 3: 1 } }, fairRatio: band.q25, maxRatio: band.q50 } };
}
