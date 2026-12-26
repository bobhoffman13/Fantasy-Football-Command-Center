// The prototype's brain: opens a synthetic league with the REAL trade engine (prototypes/trade) and turns its numbers into what a manager reads.
// Pure functions, browser and Node, no network. Nothing here invents a valuation: every number comes from the engine (adapter, desk, answer, targets, pick valuation);
// this file only arranges it, ranks teams against each other, and writes it down in words. Anything that is a choice of this prototype is marked JUDGEMENT.
import { buildTradeLab, comparePicks, marketPickValue, weeksPlayedOf, judgeOffer } from '../../js/lib/tradelab.js';
import * as desk from '../trade/d-trades/desk.mjs';
import * as picksMod from '../trade/c-picks/picks.mjs';
import * as valuation from '../trade/c-picks/valuation.mjs';
import * as leagueMod from '../../test/shared/js/league.mjs';
import { optimalLineup } from '../../test/shared/js/lineup.mjs';
import { teamDirection, effectsOf, LABELS } from '../trade/d-trades/direction.mjs';
import { buySell } from '../trade/d-trades/targets.mjs';
import { findTrades, label as assetLabel } from '../trade/d-trades/trades.mjs';
import { rosterNotes } from '../trade/d-trades/context.mjs';
import { buildLeague, pickRows, TEAM_TYPES } from './leagues.mjs';

export { LABELS, TEAM_TYPES };
export const SIMS = 300; // season simulations behind every title chance (the research lab uses 1,500)
const MODE_WORDS = { contend: 'win now', middle: 'in between', build: 'build for later' };
export const modeWords = (m) => MODE_WORDS[m] ?? m;
const round = (x) => Math.round(x), whole = (x) => Math.round(x).toLocaleString('en-US'), signed = (x, d = 1) => `${x >= 0 ? '+' : '-'}${Math.abs(x).toFixed(d)}`, sum = (l, f = (x) => x) => l.reduce((s, x) => s + f(x), 0);
const pct = (x) => `${Math.round(100 * x)}%`;
const ord = (k) => `${k}${k % 10 === 1 && k % 100 !== 11 ? 'st' : k % 10 === 2 && k % 100 !== 12 ? 'nd' : k % 10 === 3 && k % 100 !== 13 ? 'rd' : 'th'}`;

// ---------------------------------------------------------------- opening a league
const builtCache = new Map(), deskCache = new Map();
export function clearCaches() { builtCache.clear(); deskCache.clear(); }

// key: 'sf-tep' | 'oneqb'. me: roster id. direction: a LABELS key chosen by the owner, or null. scenario: 'contend' | 'build' | null (a what-if for the mode, label untouched).
export function openLeague(key, { me = 1, params, direction = null, scenario = null, sims = SIMS } = {}) {
  const bk = `${key}|${me}`; let lg = builtCache.get(bk);
  if (!lg) { const made = buildLeague(key, { me, curves: params.ppg }), built = buildTradeLab(made.input); if (!built.ok) throw new Error(built.reason); lg = { made, built }; builtCache.set(bk, lg); }
  const { made, built } = lg, rows = pickRows(key), market = marketPickValue(built, rows, params.picks, { desk, picksMod, leagueMod });
  const make = (modes) => { const k = `${bk}|${JSON.stringify(modes)}|${sims}`; let D = deskCache.get(k); if (!D) { D = desk.createTradeDesk(built.L, { me: built.me, week: built.week, inSeason: built.inSeason, aging: params.aging, picks: params.picks, sims, list: built.list, views: built.views, modes, ...(market ? { pickValue: market.pickValue } : {}) }); deskCache.set(k, D); } return D; };
  let D = make({}); const read = teamDirection(D, built.me, { override: direction });
  const mode = scenario ?? read.mode;
  if (mode !== D.profile(built.me).mode) D = make({ [built.me]: mode });
  if (market) for (const t of built.L.teams) for (const p of D.team.get(t.rosterId)?.picks ?? []) D.worth(p); // every pick priced once, so the pick counts are complete
  const dir = { ...read, mode, effects: effectsOf(D, mode), scenario };
  return { key, me: built.me, built, D, dir, mode, market, rows, params, teamTypes: made.teamTypes, spec: made.spec, names: new Map(built.L.teams.map((t) => [t.rosterId, t.name])), mods: { picksMod, leagueMod, valuation }, direction, sims };
}
export const nameOf = (ctx, id) => ctx.names.get(id) ?? `Team ${id}`;
export const playerName = (ctx, id) => ctx.D.who(String(id))?.name ?? String(id);
const playerOf = (ctx, id) => ctx.D.who(String(id));

// ---------------------------------------------------------------- team-wide measures used to rank every team against the others
function lineupOf(ctx, rosterId, ids = null, viewer = null) {
  const { D } = ctx, t = D.team.get(rosterId), use = (ids ?? D.active(t)).map((id) => D.who(String(id))).filter(Boolean);
  const l = optimalLineup(use, D.slots, (p) => D.pointsOf(p.id, viewer));
  return { total: l.total, starters: l.starters.map((s) => ({ slot: s.slot, id: s.player?.id ?? null, name: s.player?.name ?? '(empty)', pos: s.player?.pos ?? null, age: s.player?.age ?? null, ppg: s.player ? D.pointsOf(s.player.id, viewer) : 0 })), bench: l.bench.map((p) => ({ id: p.id, name: p.name, pos: p.pos, age: p.age, ppg: D.pointsOf(p.id, viewer) })).sort((a, b) => b.ppg - a.ppg), unfilled: l.unfilled };
}
export { lineupOf };

const slotCount = (D, s) => D.slots.filter((x) => x === s).length;
export function startersNeeded(D) { // JUDGEMENT: flex slots are shared out evenly between RB and WR, the superflex slot goes to quarterbacks
  const flex = slotCount(D, 'FLEX');
  return { QB: slotCount(D, 'QB') + slotCount(D, 'SUPER_FLEX'), RB: slotCount(D, 'RB') + Math.ceil(flex / 2), WR: slotCount(D, 'WR') + Math.floor(flex / 2), TE: slotCount(D, 'TE') };
}
function positionStats(ctx) {
  const { D } = ctx, need = startersNeeded(D), out = new Map();
  for (const t of D.L.teams) {
    const act = D.active(D.team.get(t.rosterId)).map((id) => D.who(String(id))).filter(Boolean), row = {};
    for (const pos of Object.keys(need)) {
      const l = act.filter((p) => p.pos === pos).sort((a, b) => D.pointsOf(b.id, null) - D.pointsOf(a.id, null)), starters = l.slice(0, need[pos]), pts = starters.map((p) => D.pointsOf(p.id, null));
      row[pos] = { need: need[pos], total: sum(pts), count: l.length, age: starters.length ? sum(starters, (p) => p.age ?? 27) / starters.length : null, backup: l[need[pos]] ? D.pointsOf(l[need[pos]].id, null) : 0, weakest: pts.length ? Math.min(...pts) : 0, best: l[0] ? D.pointsOf(l[0].id, null) : 0, ids: starters.map((p) => p.id), players: l };
    }
    out.set(t.rosterId, row);
  }
  return { need, byTeam: out };
}
const rankDesc = (values, v) => 1 + values.filter((x) => x > v + 1e-9).length;

// Surplus: players beyond the starters who would still start for an average team (ppg at least the league's replacement level plus a margin).
function surplusOf(ctx, rosterId, stats = positionStats(ctx)) {
  const { D } = ctx, row = stats.byTeam.get(rosterId), out = [];
  for (const pos of Object.keys(stats.need)) {
    const extra = row[pos].players.slice(stats.need[pos]).filter((p) => D.pointsOf(p.id, null) >= (D.engine.replacement[pos] ?? 0) + 2.5);
    if (extra.length) out.push({ pos, players: extra.map((p) => p.id), count: extra.length });
  }
  return out;
}

// Everything the type tests and the team view need to know about one team, from the engine's own numbers.
export function typeSignals(ctx, rosterId = ctx.me) {
  const { D } = ctx, dir = teamDirection(D, rosterId), P = D.profile(rosterId), t = D.team.get(rosterId), ps = positionStats(ctx), n = D.L.teams.length;
  const capital = pickCapital(ctx), cap = capital.find((c) => c.rosterId === rosterId), own = (t.picks ?? []).filter((p) => p.origRosterId === rosterId).length;
  const qbRows = [...ps.byTeam.values()].map((r) => r.QB.total), te = [...ps.byTeam.values()].map((r) => r.TE.total);
  const qbs = ps.byTeam.get(rosterId).QB.players.filter((p) => (p.posRank ?? 99) <= n * 2); // quarterbacks good enough to start in a superflex league
  return { label: dir.label, mode: dir.mode, titleTimes: dir.signals.titleTimes, playoffs: P.playoffs, nowRank: dir.signals.nowRank, laterRank: dir.signals.laterRank, age: dir.signals.age, pickShare: dir.signals.pickShare, picks: cap.count, firsts: cap.firsts, ownPicks: own, capitalRank: cap.rank, teams: n,
    startableQbs: qbs.length, qbRank: rankDesc(qbRows, ps.byTeam.get(rosterId).QB.total), teRank: rankDesc(te, ps.byTeam.get(rosterId).TE.total), topTes: ps.byTeam.get(rosterId).TE.players.filter((p) => p.posRank <= 3).length, avgAge: dir.signals.age };
}

// ---------------------------------------------------------------- future draft capital
export function pickCapital(ctx) {
  const { D } = ctx, rows = D.L.teams.map((t) => { const ps = t.picks ?? []; return { rosterId: t.rosterId, name: t.name, count: ps.length, firsts: ps.filter((p) => p.round === 1).length, price: sum(ps, (p) => D.worth(p).price) }; });
  for (const r of rows) r.rank = rankDesc(rows.map((x) => x.price), r.price);
  return rows;
}
export function picksView(ctx) {
  const { built, D } = ctx, cmp = comparePicks(built, ctx.rows, ctx.params.picks, ctx.mods, { mode: D.profile(ctx.me).mode }), cap = pickCapital(ctx), mine = cap.find((c) => c.rosterId === ctx.me), team = D.team.get(ctx.me);
  const avg = sum(cap, (c) => c.count) / cap.length, rows = (cmp?.rows ?? []).map((r) => {
    const v = r.v; if (v.status !== 'open') return { key: r.key, label: r.label, from: r.from, text: r.text, status: v.status };
    const sure = [[0.9, 'high'], [0.6, 'fairly high'], [0.25, 'medium'], [0, 'low']].find(([c]) => v.confidence >= c)[1];
    return { key: r.key, label: r.label, from: r.from, fromName: nameOf(ctx, r.from), status: 'open', season: +r.key.split('.')[0], round: +r.key.split('.')[1], market: v.methods.A, price: v.methods.D, expected: v.methods.B, ceiling: v.ceiling.value, floor: v.floor.value, confidence: v.confidence, sure, expectedSlot: v.expectedSlot, notes: v.reasons, text: r.text };
  });
  const state = mine.count >= avg * 1.4 || mine.rank <= 2 ? 'substantial' : mine.count <= avg * 0.5 ? 'lacking' : 'typical';
  return { rows, notes: cmp?.notes ?? [], mine, capital: cap, average: avg, state, own: (team.picks ?? []).filter((p) => p.origRosterId === ctx.me).length, held: (team.picks ?? []).length, ranked: cap.length };
}

// ---------------------------------------------------------------- the team view
export function windowOf(sig) { // JUDGEMENT: when is this team's title window open? From the engine's title chance, age and the rank of its future value.
  const old = sig.age !== null && sig.age >= 28.5, young = sig.age !== null && sig.age <= 25.5;
  if (sig.titleTimes >= 1.4) return old ? { state: 'open, closing', text: `Open now and probably closing: the core averages ${sig.age.toFixed(1)} years old and its value is expected to fall, so the next two seasons are the real window.` } : { state: 'open', text: 'Open now and likely to stay open for a few seasons: a title chance well above average and a core that is not old.' };
  if (sig.titleTimes >= 0.8) return { state: 'ajar', text: `Half open: a playoff team with a real but modest title chance (${sig.titleTimes.toFixed(1)} times an average team). One or two good moves could open it, but so could standing still close it.` };
  if (young && sig.laterRank <= Math.ceil(sig.teams / 3)) return { state: 'opening', text: 'Opening: young core and next-year value in the top third of the league. The window should open in one to two seasons.' };
  return { state: 'closed', text: 'Closed for now: little title chance this season. Wins would come from the future, so protect and collect value that lasts.' };
}

export function teamView(ctx) {
  const { D, me, built } = ctx, sig = typeSignals(ctx, me), ps = positionStats(ctx), n = D.L.teams.length, mine = D.team.get(me), allP = D.L.teams.map((t) => D.profile(t.rosterId));
  const mineP = D.profile(me), lineup = lineupOf(ctx, me), others = D.L.teams.map((t) => ({ id: t.rosterId, l: lineupOf(ctx, t.rosterId) }));
  const benchSum = (l) => sum(l.bench.slice(0, 4), (p) => p.ppg), benchRank = rankDesc(others.map((o) => benchSum(o.l)), benchSum(lineup)), lineupRank = sig.nowRank;
  // positions: strengths and vulnerabilities against the league
  const positions = Object.keys(ps.need).map((pos) => {
    const r = ps.byTeam.get(me)[pos], all = [...ps.byTeam.values()].map((x) => x[pos].total), rk = rankDesc(all, r.total), bad = [];
    const third = Math.ceil(n / 3), tag = rk <= third ? 'strength' : rk > n - third ? 'weakness' : 'average';
    if (tag === 'weakness') bad.push(`${ord(rk)} of ${n}: your ${pos} starters score ${r.total.toFixed(1)} points a week, the league's best ${Math.max(...all).toFixed(1)}`);
    if (r.backup < 0.62 * r.weakest && r.need > 0) bad.push(`thin: if one of your ${pos} starters is out, the next player scores only ${r.backup.toFixed(1)}`);
    const old = r.age !== null && r.age >= (pos === 'QB' ? 33 : pos === 'RB' ? 27.5 : 29); if (old) bad.push(`old: starters average ${r.age.toFixed(1)} years`);
    const hurt = D.team.get(me).reserve.filter((id) => D.who(id)?.pos === pos); if (hurt.length) bad.push(`${playerName(ctx, hurt[0])} is on injured reserve`);
    if (pos === 'QB' && ps.need.QB >= 2 && r.count < 2) bad.push('only one quarterback: a superflex league needs two');
    return { pos, rank: rk, of: n, tag, points: r.total, leader: Math.max(...all), need: r.need, count: r.count, age: r.age, backup: r.backup, notes: bad, starters: r.ids.map((id) => ({ id, name: playerName(ctx, id), age: playerOf(ctx, id)?.age ?? null, ppg: D.pointsOf(id, null) })) };
  });
  // aging: who loses value soon (market price today A against expected value in a year B, read against the league's average drift)
  const all = D.L.teams.flatMap((t) => t.players), priced = all.map((id) => D.worth(id)).filter((w) => w.price > 0), avg = sum(priced, (w) => w.later) / Math.max(1, sum(priced, (w) => w.price)) || 1;
  const aging = mine.players.map((id) => { const w = D.worth(id), p = D.who(id); return w.price > 0 && p ? { id, name: p.name, pos: p.pos, age: p.age, now: w.price, later: w.later, keeps: w.later / w.price / avg, loss: w.price - w.later / avg } : null; })
    .filter(Boolean).filter((r) => r.keeps < 0.92 && r.now >= 900).sort((a, b) => b.loss - a.loss).slice(0, 6);
  const picks = picksView(ctx), direction = ctx.dir;
  return { me, name: mine.name, record: mine.record, type: ctx.teamTypes[me], sig, direction, window: windowOf(sig), positions, aging, avgDrift: avg, mode: ctx.mode,
    lineup: { ...lineup, rank: lineupRank, of: n, points: mineP.lineup, benchRank, benchPoints: benchSum(lineup), bench: lineup.bench.slice(0, 5), playoffs: mineP.playoffs, title: mineP.title, rosterLimit: D.limit, active: D.active(mine).length, taxi: mine.taxi.length, ir: mine.reserve.length },
    picks, leagueTitle: allP.map((p) => ({ id: p.rosterId, title: p.title })), ranks: { now: sig.nowRank, later: sig.laterRank, n }, notes: built.notes };
}

// How the label changes the recommendations: the same buy and sell search under win-now and under build mode, side by side.
export function compareModes(key, me, params, opts = {}) {
  const out = {};
  for (const mode of ['contend', 'build']) { const ctx = openLeague(key, { me, params, direction: opts.direction ?? null, scenario: mode }), bs = buySell(ctx.D, { top: 3 }); out[mode] = { mode, effects: ctx.dir.effects, sell: bs.sell.map((r) => ({ name: r.name, pos: r.pos, age: r.age })), buy: bs.buy.map((r) => ({ name: r.name, pos: r.pos, age: r.age, team: r.team })), note: bs.note }; }
  return out;
}

// ---------------------------------------------------------------- confidence, from the engine's own uncertainty (never manufactured)
// Three sources, each from a number the engine reports with its own measurement; the lowest one wins:
//  1 points: weekly line-up points promised. REAL (desk PARAMS.minPoints, review/2-football.md finding 5): of trades that promised less than 2 points 44 to 50% made the
//    line-up worse, of those that promised 2 to 4 35 to 39%, above 4 14 to 22%. A trade whose case is not points (or when no points are promised) says nothing here.
//  2 price: how far the market gap is from the experts' own disagreement (desk market.spread, REAL, FantasyPros expert spread). A gap inside the spread is noise.
//  3 slot of a pick: the pick valuation's own confidence (share of the slot uncertainty already resolved), only when a pick is in the deal.
// The cut-offs that turn those numbers into the words low / medium / fairly high are JUDGEMENT.
export function confidenceOf({ points = null, marketNet = null, spread = null, pickConfidence = null, close = false, decidedByPoints = false, qbRule = false }) {
  const parts = [], rank = { low: 0, medium: 1, 'fairly high': 2 };
  const add = (level, text) => parts.push({ level, text });
  if (points !== null) { const a = Math.abs(points); if (a < 2) add('low', `The weekly points promised (${signed(points)}) are below the engine's own 2-point floor: on real trades that promised this little, about half made the line-up worse.`); else if (a < 4) add('medium', `A promise of ${signed(points)} points a week: on real trades that promised 2 to 4 points, about 35 to 39% still made the line-up worse.`); else add('fairly high', `A promise of ${signed(points)} points a week: on real trades that promised more than 4, 14 to 22% still made the line-up worse.`); }
  if (marketNet !== null && spread > 0 && !decidedByPoints) { const z = Math.abs(marketNet) / spread; if (z < 0.5) add('low', `The price difference (${whole(Math.abs(marketNet))}) is much smaller than the experts' own disagreement about these players (${whole(spread)}).`); else if (z < 1) add('medium', `The price difference (${whole(Math.abs(marketNet))}) is about as big as the experts' disagreement (${whole(spread)}).`); else add('fairly high', `The price difference (${whole(Math.abs(marketNet))}) is larger than the experts' disagreement (${whole(spread)}).`); }
  if (qbRule) add('medium', 'The no rests on the engine\'s quarterback rule: on real trades that left fewer than two starting quarterbacks, 42% went wrong and only a third of the promised points arrived.');
  if (pickConfidence !== null) { if (pickConfidence < 0.25) add('low', 'A pick in the deal has an unknown draft slot (the pick model is only 0 to 25% sure where it will land).'); else if (pickConfidence < 0.6) add('medium', 'A pick in the deal has a partly known draft slot.'); else add('fairly high', 'The draft slot of the pick in the deal is fairly well known.'); }
  if (close) add('medium', 'It is a close call: the engine only finds a better version, not a clear yes.');
  const level = parts.length ? Object.keys(rank).find((k) => rank[k] === Math.min(...parts.map((p) => rank[p.level]))) : 'low';
  return { level, parts, text: parts.length ? `${level[0].toUpperCase()}${level.slice(1)}. ${parts.filter((p) => p.level === level).map((p) => p.text).join(' ')}` : 'Low. The engine has no uncertainty figure for this one.' };
}

// ---------------------------------------------------------------- partner motivation: why THAT team would do a trade
export function partnerView(ctx, rosterId, { give = [], get = [] } = {}) {
  const { D } = ctx, dir = teamDirection(D, rosterId), ps = positionStats(ctx), team = D.team.get(rosterId), row = ps.byTeam.get(rosterId), n = D.L.teams.length, third = Math.ceil(n / 3), surplus = surplusOf(ctx, rosterId, ps);
  const needs = Object.keys(ps.need).filter((pos) => rankDesc([...ps.byTeam.values()].map((x) => x[pos].total), row[pos].total) > n - third).map((pos) => ({ pos, rank: rankDesc([...ps.byTeam.values()].map((x) => x[pos].total), row[pos].total) }));
  const reasons = [`${team.name} is ${dir.label} (${modeWords(dir.mode)}): ${dir.text}.`];
  if (needs.length) reasons.push(`Needs: ${needs.map((x) => `${x.pos} (${ord(x.rank)} of ${n})`).join(', ')}.`);
  if (surplus.length) reasons.push(`Surplus: ${surplus.map((s) => `${s.count} spare ${s.pos}${s.count > 1 ? 's' : ''} (${s.players.slice(0, 2).map((id) => playerName(ctx, id)).join(', ')})`).join('; ')}.`);
  const getsBack = give.map((a) => (typeof a === 'string' ? playerOf(ctx, a) : null)).filter(Boolean), sends = get.map((a) => (typeof a === 'string' ? playerOf(ctx, a) : null)).filter(Boolean);
  if (dir.mode === 'build' && sends.some((p) => (p.age ?? 0) >= 27.5)) reasons.push('A rebuilding team has little use for its older players: they lose value each year.');
  if (dir.mode === 'contend' && getsBack.length) reasons.push('A contender pays for players who start for them now.');
  return { rosterId, name: team.name, label: dir.label, mode: dir.mode, text: dir.text, needs, surplus, reasons };
}

// One pick valued the way the picks view does (pick valuation, PICK-VALUATION.md): its ORIGINAL team's strength decides the slot. Used for the pick's confidence.
export function pickValuer(ctx) {
  if (ctx._pv) return ctx._pv;
  const { built } = ctx, L = built.L, n = L.teams.length, market = valuation.readMarket(ctx.rows, { n }), nextDraft = leagueMod.nextDraftOf(L), teamIds = L.teams.map((t) => t.rosterId);
  const board = picksMod.createPicks({ params: ctx.params.picks, league: L.league, teams: L.teams, nextDraft, weeksPlayed: weeksPlayedOf(built, leagueMod) }), strengths = L.teams.map((t) => ({ rosterId: t.rosterId, strength: t.strength })), by = new Map();
  const projection = (ahead) => { if (!by.has(ahead)) by.set(ahead, valuation.projectLeague(strengths, { r: board.correlationAt(ahead), n })); return by.get(ahead); };
  return (ctx._pv = (pick) => valuation.valuePick({ market, pick, n, nextDraft, projection: projection(Math.max(0, pick.season - nextDraft)), mode: ctx.D.profile(ctx.me).mode, teamIds }));
}

// ---------------------------------------------------------------- an offer someone sent you: hold / accept / counter side by side
const idsOf = (list) => list.filter((a) => !desk.isPick(a)).map(desk.keyOf);
function sideSummary(ctx, e, extra = {}) { // one column of the hold / accept / counter table
  const { D } = ctx, u = e.utility, cutNames = u.cuts.map((c) => playerName(ctx, c)), taxi = (u.taxi ?? []).map((c) => playerName(ctx, c)), ir = (u.reserve ?? []).map((c) => playerName(ctx, c));
  return { points: u.lineupPerWeek, title: u.titleBefore + u.title, titleBefore: u.titleBefore, wins: u.wins, nextYear: e.longTerm.price12, marketGive: e.market.give, marketGet: e.market.get, cuts: cutNames, cutPrice: sum(u.cuts, (c) => D.worth(c).price), taxi, ir, ...extra };
}
export function rosterChange(ctx, trade) { // the legal line-up before and after, and the forced roster moves, by name
  const { D, me } = ctx, sides = desk.sidesOf(trade), s = sides.get(me), add = idsOf(s.gets), drop = idsOf(s.gives), after = D.engine.rosterAfter(me, { add, drop });
  const before = lineupOf(ctx, me), now = lineupOf(ctx, me, after.active), change = before.starters.map((b, i) => ({ slot: b.slot, before: b, after: now.starters[i], changed: b.id !== now.starters[i].id }));
  return { before, after: now, rows: change, cuts: after.cuts.map((id) => ({ id, name: playerName(ctx, id), price: D.worth(id).price })), taxi: after.taxi.map((id) => playerName(ctx, id)), reserve: after.reserve.map((id) => playerName(ctx, id)), pickups: after.pickups.map((id) => playerName(ctx, id)), legal: !before.unfilled.length ? now.unfilled.length === 0 : now.unfilled.length <= before.unfilled.length, activeAfter: after.active.length, limit: D.limit, problems: D.problems(trade).map((p) => p.text) };
}

const SAY = { take: 'Accept', ask: 'Counter first, accept only as a fallback', change: 'Counter, do not accept as it stands', no: 'Hold: say no', impossible: 'Cannot be done' };

// give / get: keys of your assets and of the partner's (player id, or "season.round.originalTeam" for a pick). Returns everything the screen shows for the offer.
export async function evaluateOffer(ctx, { partner, give, get, alt = null }) {
  const { D, me, built } = ctx, out = { desk: D, direction: ctx.dir }, j = await judgeOffer(out, built, { partner, give, get });
  if (j.say === 'impossible') return { say: 'impossible', do: SAY.impossible, lines: j.lines, partner, answers: null, give, get };
  const r = j.raw, e = r.sides[me], offer = r.offer, change = rosterChange(ctx, offer), partnerSide = r.sides[partner];
  const plaus = D.plausibility(partnerSide), counter = r.counters?.[0] ?? null;
  const what = (l) => l.map((a) => assetLabel(D, a));
  const columns = { hold: { points: 0, title: D.profile(me).title, nextYear: 0, text: 'Nothing changes. You keep your roster and your picks.' }, accept: sideSummary(ctx, e, { later: r.later }) };
  if (counter) { const cs = counter.ask.sides[me]; const cside = desk.sidesOf(counter.ask.trade).get(me);
    columns.counter = { ...sideSummary(ctx, cs), trade: counter.ask.trade, give: what(cside.gives), get: what(cside.gets), settle: counter.settle?.key !== counter.ask.key ? counter.settle : null, level: counter.ask.level, change: rosterChange(ctx, counter.ask.trade) }; }
  const pv = pickValuer(ctx), pickConf = [...desk.sidesOf(offer).get(me).gives, ...desk.sidesOf(offer).get(me).gets].filter(desk.isPick).map((p) => pv(p)).filter((v) => v.status === 'open').map((v) => v.confidence);
  const adv = advise(ctx, { j, r, e, change, plaus, partner, counter, pickConf });
  return { say: r.say, do: SAY[r.say], partner, partnerName: nameOf(ctx, partner), give: what(desk.sidesOf(offer).get(me).gives), get: what(desk.sidesOf(offer).get(me).gets), offer, columns, change, values: j.values, notes: j.notes, lines: j.lines, raw: r, plausibility: plaus, answers: adv, partnerView: partnerView(ctx, partner, { give, get }), alt };
}

// The six answers, written for an ordinary fantasy manager. Every number is the engine's.
function advise(ctx, { j, r, e, change, plaus, partner, counter, pickConf }) {
  const { D, me } = ctx, mode = ctx.mode, now = r.now, later = r.later, nm = (l) => l.map((a) => assetLabel(D, a)).join(' and '), partnerName = nameOf(ctx, partner);
  const s = desk.sidesOf(r.offer).get(me), vals = j.values, market = vals.market;
  const doText = { take: `Accept this offer. It helps you (${signed(now)} points a week, next-year value ${later >= 0 ? '+' : '-'}${whole(Math.abs(later))}).`, ask: 'Do not accept yet. Ask for a better version first; if they refuse, the offer as it stands is still worth taking.', change: 'Do not accept it as it is. Send a counteroffer.', no: 'Say no (hold). Nothing the engine can find, one or two pieces away from this offer, works for both of you.', impossible: 'This cannot be done.' }[r.say];
  const why = [];
  why.push(`Points: ${signed(now)} a week in your best line-up (${vals.yours.text.replace(/^C\. /, '')}).`);
  why.push(`Next year: ${later >= 0 ? '+' : '-'}${whole(Math.abs(later))} of value expected to be left, which is not the same as today's price.`);
  why.push(`Price today: you send ${whole(market.give)} and get ${whole(market.get)} on the engine's scale (${market.net >= 0 ? 'in your favour' : 'against you'}).`);
  if (r.short) why.push(r.left === 1 ? 'You would be left with one starting quarterback in a superflex league.' : 'You would be left with no starting quarterback in a superflex league.');
  if (j.notes.length) why.push(...j.notes);
  const theyAgree = r.say === 'take' || r.say === 'ask' ? plaus.plus.map((p) => p.text) : counter ? counter.ask.others[0].plus.map((p) => p.text) : [];
  const agree = r.say === 'no' ? ['Not applicable: you would say no.'] : [`${partnerName} (${D.profile(partner).mode === 'contend' ? 'a contender' : D.profile(partner).mode === 'build' ? 'rebuilding' : 'in the middle'}): ${theyAgree.length ? theyAgree.join('; ') : 'the engine finds no strong reason, so expect resistance'}.`, ...(plaus.minus.length && (r.say === 'take' || r.say === 'ask') ? [`What bothers them: ${plaus.minus.map((p) => p.text).join('; ')}.`] : [])];
  const giving = [`You send ${nm(s.gives)}.`];
  const nowIds = new Set(change.after.starters.map((x) => x.id)), beforeIds = new Set(change.before.starters.map((x) => x.id)), lost = change.before.starters.filter((b) => b.id && !nowIds.has(b.id)).map((b) => b.name), came = change.after.starters.filter((b) => b.id && !beforeIds.has(b.id)).map((b) => b.name);
  if (lost.length) giving.push(`Starters who leave your line-up: ${lost.join(', ')}${came.length ? `; who takes their place: ${came.join(', ')}` : ''}.`);
  if (change.cuts.length) giving.push(`Forced cut${change.cuts.length > 1 ? 's' : ''} to stay at the roster limit of ${change.limit}: ${change.cuts.map((c) => `${c.name} (worth ${whole(c.price)})`).join(', ')}.`);
  if (change.taxi.length) giving.push(`Moves to your taxi squad instead of a cut: ${change.taxi.join(', ')}.`);
  if (change.reserve.length) giving.push(`Goes on injured reserve: ${change.reserve.join(', ')}.`);
  if (s.gives.some(desk.isPick)) giving.push('Draft picks leave with their original owner stated: whose pick it is decides what it is worth.');
  if (Math.abs(e.utility.title) >= 0.005) giving.push(`Title chance: ${pct(e.utility.titleBefore)} now, ${pct(e.utility.titleBefore + e.utility.title)} after.`);
  const flips = [];
  if (r.say !== 'impossible') { const alt = mode === 'contend' ? 'build' : 'contend', altName = alt === 'contend' ? 'contending' : 'rebuilding'; flips.push({ mode: alt, text: `If you were ${altName} instead of ${mode === 'contend' ? 'contending' : mode === 'build' ? 'rebuilding' : 'in the middle'}, the engine's answer could differ: switch the what-if on the team screen and look again.` }); }
  const change5 = [`The ${Math.round(100 * D.params.lasting.value)}% of a price gap that lasts a year is itself uncertain (measured range 29% to 61%); at the low end the next-year figure shrinks accordingly.`, 'News: an injury or role change to any player in the deal.', ...(pickConf.length ? ['The draft order: a pick is only worth its slot once the order is known.'] : []), ...(r.say === 'no' || r.say === 'change' ? ['A different package from the same team: the counteroffer shows what would work.'] : [])];
  const pickMatters = pickConf.length && !((r.say === 'no' || r.say === 'impossible') && (r.short || now <= -D.params.minPoints.value)); // a no that rests on lost points or a missing quarterback does not depend on where a pick lands
  const conf = confidenceOf({ points: now, marketNet: market.net, spread: e.market.spread, pickConfidence: pickMatters ? Math.min(...pickConf) : null, close: r.say === 'ask' || r.say === 'change', qbRule: !!r.short, decidedByPoints: (r.say === 'no' || r.say === 'impossible') && (r.short || now <= -D.params.minPoints.value) });
  return { do: doText, why, theyAgree: agree, givingUp: giving, couldChange: change5, flips, confidence: conf, three: { market, future: vals.nextYear, yours: vals.yours } };
}

// ---------------------------------------------------------------- buy and sell targets, with the partner's own reason
export function targetsView(ctx, { top = 3, deals = true } = {}) {
  const { D, me } = ctx, bs = buySell(D, { top: Math.max(top, 5) }), ps = positionStats(ctx), mySurplus = surplusOf(ctx, me, ps);
  const out = { mode: D.profile(me).mode, note: bs.note, buy: [], sell: [], mySurplus: mySurplus.map((s) => ({ pos: s.pos, names: s.players.slice(0, 3).map((id) => playerName(ctx, id)) })) };
  const deal = (must, partners, goal) => { if (!deals) return null; try { const found = findTrades(D, { partners, must, show: 2, keep: 4, tries: 12, improve: 8, goals: goal ? [goal] : undefined }); return found[0] ?? null; } catch { return null; } };
  const present = (row, kind) => {
    const partnerId = D.L.teams.find((t) => t.name === row.team)?.rosterId ?? null, p = deal([row.id], kind === 'buy' && partnerId ? [partnerId] : null);
    const base = { id: row.id, name: row.name, pos: row.pos, age: row.age, team: row.team, A: row.A, B: row.B, keeps: row.keeps, view: row.view, C: row.C, why: row.why };
    if (!p) return { ...base, deal: null, answers: noDealAnswers(ctx, kind, row), partner: partnerId ? partnerView(ctx, partnerId) : null, reason: kind === 'buy' ? `No realistic package found with ${row.team}: nothing I can send makes both sides better off at the same time.` : 'No team found that both gains from him and can pay enough.' };
    const o = p.sides[p.partner], m = p.sides[me], pv = partnerView(ctx, p.partner, { give: m.gives.map(desk.keyOf), get: m.gets.map(desk.keyOf) });
    const dealRow = { give: m.gives.map((a) => assetLabel(D, a)), get: m.gets.map((a) => assetLabel(D, a)), points: m.utility.lineupPerWeek, nextYear: m.longTerm.price12, goal: p.goal, level: p.others[0].words, theirPlus: p.others[0].plus.map((x) => x.text), theirMinus: p.others[0].minus.map((x) => x.text), marketGive: m.market.give, marketGet: m.market.get, spread: m.market.spread, trade: p.trade, warnings: (p.warnings ?? []).filter((w) => w.code !== 'price').map((w) => w.text), partnerName: o.name };
    return { ...base, partner: pv, deal: dealRow, answers: dealAnswers(ctx, kind, row, dealRow, pv, p) };
  };
  out.buy = bs.buy.slice(0, top).map((r) => present(r, 'buy')); out.sell = bs.sell.slice(0, top).map((r) => present(r, 'sell'));
  return out;
}

// The six answers for a buy or sell target that has a concrete package, and for one that has none. Same sources as advise(): the engine's numbers, in words.
function dealAnswers(ctx, kind, row, d, pv, p) {
  const { D, me } = ctx, mode = ctx.mode, change = rosterChange(ctx, d.trade), m = p.sides[me], verb = kind === 'buy' ? 'Try to buy' : 'Try to sell';
  const nowIds = new Set(change.after.starters.map((x) => x.id)), lost = change.before.starters.filter((b) => b.id && !nowIds.has(b.id)).map((b) => b.name);
  const pickConf = [...desk.sidesOf(d.trade).get(me).gives, ...desk.sidesOf(d.trade).get(me).gets].filter(desk.isPick).map((x) => pickValuer(ctx)(x)).filter((v) => v.status === 'open').map((v) => v.confidence);
  const conf = confidenceOf({ points: d.points, marketNet: d.marketGet - d.marketGive, spread: d.spread, pickConfidence: pickConf.length ? Math.min(...pickConf) : null, close: p.level < 3 });
  return {
    do: `${verb} ${row.name} (${row.pos}, ${row.age ? Math.floor(row.age) : '?'}): send ${d.give.join(' + ')}, get ${d.get.join(' + ')}.`,
    why: [...row.why, `The package: ${signed(d.points)} points a week for you, next-year value ${d.nextYear >= 0 ? '+' : '-'}${whole(Math.abs(d.nextYear))}.`, `Price today: you send ${whole(d.marketGive)}, you get ${whole(d.marketGet)} (the price alone is not the reason).`],
    theyAgree: [`${pv.name} is ${pv.label} (${modeWords(pv.mode)}).`, ...d.theirPlus.map((t) => `They: ${t}.`), ...pv.reasons.slice(1), ...(d.theirMinus.length ? [`What bothers them: ${d.theirMinus.join('; ')}.`] : [])],
    givingUp: [`You send ${d.give.join(' + ')}.`, ...(lost.length ? [`Starters who leave your line-up: ${lost.join(', ')}.`] : []), ...(change.cuts.length ? [`Forced cuts: ${change.cuts.map((c) => `${c.name} (worth ${whole(c.price)})`).join(', ')}.`] : []), ...(d.warnings ?? [])],
    couldChange: ['Injury or role news on anyone in the package.', `Your direction: as a ${mode === 'contend' ? 'contender' : mode === 'build' ? 'rebuilder' : 'middle-of-the-road team'} the engine weighs points and future differently; switch the what-if on the team screen to see.`, `How the other manager sees the price: the engine rates this package "${d.level}", an ordinal reading, not a chance of a yes.`],
    confidence: conf,
  };
}
function noDealAnswers(ctx, kind, row) {
  const conf = confidenceOf({ points: null, close: false });
  return { do: kind === 'buy' ? `Do not chase ${row.name} right now.` : `Do not shop ${row.name} yet.`, why: [...row.why, 'The engine searched one-to-three-piece packages and found none where you and the other manager both come out ahead.'], theyAgree: ['No package found, so there is no reason to give them.'], givingUp: ['Nothing, because nothing is proposed.'], couldChange: ['A change of roster on either side (an injury, a rookie, a trade elsewhere).', 'A change of your direction.'], confidence: { ...conf, level: 'low', text: 'Low. This is only a flag from the list, not a deal: the engine found no workable package.' } };
}

// ---------------------------------------------------------------- list helpers for the screens
export function rosterRows(ctx, rosterId) {
  const { D } = ctx, t = D.team.get(rosterId), taxi = new Set(t.taxi), ir = new Set(t.reserve);
  return t.players.map((id) => { const p = D.who(id), w = D.worth(id); return { id, name: p.name, pos: p.pos, age: p.age, ppg: D.pointsOf(id, null), price: w.price, later: w.later, where: taxi.has(id) ? 'taxi' : ir.has(id) ? 'IR' : 'active' }; }).sort((a, b) => b.price - a.price);
}
export function picksOf(ctx, rosterId) { return (ctx.D.team.get(rosterId).picks ?? []).map((p) => ({ key: desk.keyOf(p), label: `${p.season} round ${p.round}${p.origRosterId !== rosterId ? ` (from ${nameOf(ctx, p.origRosterId)})` : ' (own)'}`, season: p.season, round: p.round, orig: p.origRosterId, price: ctx.D.worth(p).price })).sort((a, b) => a.season - b.season || a.round - b.round); }
export const teamList = (ctx) => ctx.D.L.teams.map((t) => ({ id: t.rosterId, name: t.name, type: ctx.teamTypes[t.rosterId], record: t.record }));
export { weeksPlayedOf, rosterNotes };
