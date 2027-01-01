// The GM brain, shared by the invented-league page (invented.mjs opens its leagues) and the app's Trade lab (js/lib/gm.js opens the real one): opens a league with the REAL trade engine (prototypes/trade) and turns its numbers into what a manager reads.
// Pure functions, browser and Node, no network. Nothing here invents a valuation: every number comes from the engine (adapter, desk, answer, targets, pick valuation);
// this file only arranges it, ranks teams against each other, and writes it down in words. Anything that is a choice of this prototype is marked JUDGEMENT.
import { comparePicks, marketPickValue, weeksPlayedOf, judgeOffer } from '../../js/lib/tradelab.js';
import * as desk from '../trade/d-trades/desk.mjs';
import * as picksMod from '../trade/c-picks/picks.mjs';
import * as valuation from '../trade/c-picks/valuation.mjs';
import * as leagueMod from '../../test/shared/js/league.mjs';
import { optimalLineup } from '../../test/shared/js/lineup.mjs';
import { teamDirection, effectsOf, LABELS, CUTS } from '../trade/d-trades/direction.mjs';
import { buySell } from '../trade/d-trades/targets.mjs';
import { answer, describeAnswer } from '../trade/d-trades/answer.mjs';
import { findTrades, label as assetLabel } from '../trade/d-trades/trades.mjs';
import { rosterNotes } from '../trade/d-trades/context.mjs';

export { LABELS };
export const SIMS = 300; // season simulations behind every title chance (the research lab uses 1,500)
const MODE_WORDS = { contend: 'win now', middle: 'in between', build: 'build for later' };
export const modeWords = (m) => MODE_WORDS[m] ?? m;
const round = (x) => Math.round(x), whole = (x) => Math.round(x).toLocaleString('en-US'), signed = (x, d = 1) => `${x >= 0 ? '+' : '-'}${Math.abs(x).toFixed(d)}`, sum = (l, f = (x) => x) => l.reduce((s, x) => s + f(x), 0);
const pct = (x) => `${Math.round(100 * x)}%`;
const ord = (k) => `${k}${k % 10 === 1 && k % 100 !== 11 ? 'st' : k % 10 === 2 && k % 100 !== 12 ? 'nd' : k % 10 === 3 && k % 100 !== 13 ? 'rd' : 'th'}`;

// ---------------------------------------------------------------- opening a league
// source: where a league comes from. { key, params, rows (pick rows of the price list), forTeam(rosterId) -> the built league with that team as owner, desks: Map,
// words: { priceList }, scrub(text) -> the engine's text in this source's words, teamTypes, spec }. The invented page and the app each make their own.
// me: roster id. direction: a LABELS key chosen by the owner, or null. scenario: 'contend' | 'build' | null (a what-if for the mode, label untouched).
export function openContext(source, { me, direction = null, scenario = null, sims = SIMS } = {}) {
  const { params, rows } = source, built = source.forTeam(me), market = marketPickValue(built, rows, params.picks, { desk, picksMod, leagueMod });
  const make = (modes) => { const k = `${me}|${JSON.stringify(modes)}|${sims}`; let D = source.desks.get(k); if (!D) { D = desk.createTradeDesk(built.L, { me: built.me, week: built.week, inSeason: built.inSeason, aging: params.aging, picks: params.picks, sims, list: built.list, views: built.views, modes, ...(market ? { pickValue: market.pickValue } : {}) }); source.desks.set(k, D); } return D; };
  let D = make({}); const read = teamDirection(D, built.me, { override: direction });
  const mode = scenario ?? read.mode;
  if (mode !== D.profile(built.me).mode) D = make({ [built.me]: mode });
  if (market) for (const t of built.L.teams) for (const p of D.team.get(t.rosterId)?.picks ?? []) D.worth(p); // every pick priced once, so the pick counts are complete
  const dir = { ...read, mode, effects: effectsOf(D, mode), scenario, border: borderOf(D, built.me, { chosen: !!scenario || read.overridden }) };
  const reopen = (o = {}) => openContext(source, { me, direction: null, scenario: null, sims, ...o });
  return { key: source.key, me: built.me, built, D, dir, mode, market, rows, params, teamTypes: source.teamTypes ?? {}, spec: source.spec ?? null, names: new Map(built.L.teams.map((t) => [t.rosterId, t.name])), mods: { picksMod, leagueMod, valuation }, direction, sims, words: source.words, scrub: source.scrub, reopen };
}
export const nameOf = (ctx, id) => ctx.names.get(id) ?? `Team ${id}`;
export const playerName = (ctx, id) => ctx.D.who(String(id))?.name ?? String(id);
const playerOf = (ctx, id) => ctx.D.who(String(id));

// ---------------------------------------------------------------- the simulation's own noise, in words
// Every title and playoff chance comes from one season simulation (SIMS runs, common random numbers for before and after). The engine reports one standard error of each
// (engine.mjs baseline: titleNoise, playoffsNoise; utility: titleNoise of a change). A figure is shown with the range of two standard errors, in whole points.
export const NOISE_K = 2; // JUDGEMENT: within two standard errors of a cut counts as "borderline" (measured: one error matches the spread over 20 seeds)
export const MODE_CUTS = { contend: 1.4, build: 0.5 }; // the desk's own mode rule (desk.mjs profile): title chance as a multiple of an average team
const clamp01 = (x) => Math.min(1, Math.max(0, x)), pts = (x) => (Math.abs(x) >= 2 ? Math.round(x).toString() : x.toFixed(1)), spts = (x) => `${x >= 0 ? '+' : '-'}${pts(Math.abs(x))}`;
/** A chance with its range, without false precision: "18% (17 to 20%)", "under 1%", or one figure when the range rounds to it. */
export function chanceWords(p, se = 0) {
  const lo = clamp01(p - NOISE_K * (se ?? 0)), hi = clamp01(p + NOISE_K * (se ?? 0)), r = (x) => Math.round(100 * x);
  if (r(hi) < 1) return 'under 1%';
  return r(lo) === r(hi) ? `${r(p)}%` : `${r(p)}% (${r(lo)} to ${r(hi)}%)`;
}
/** One trade's title chance for one team, from the season simulation only (never the linear slope). e: D.evaluate(trade) with the default season method. */
export function titleOf(D, e, id = D.me) {
  const u = e[id].utility, before = clamp01(u.titleBefore), after = clamp01(u.titleBefore + u.title), change = after - before, noise = u.titleNoise ?? 0, beforeNoise = D.profile(id).titleNoise ?? 0;
  const lo = 100 * (change - NOISE_K * noise), hi = 100 * (change + NOISE_K * noise), clear = Math.abs(change) > NOISE_K * noise;
  const short = `${pct(before)} to ${pct(after)}`, delta = clear ? `${spts(100 * change)} points (${pts(lo)} to ${pts(hi)})` : 'no change the simulation can tell from zero';
  return { before, after, change, noise, beforeNoise, clear, short, delta, text: `${chanceWords(before, beforeNoise)} now, ${pct(after)} after: ${delta}` };
}
/** Is a team's label or mode within the simulation's noise of a cut? Then it is borderline between the two, with the reason. chosen: the owner chose the mode (no mode border). */
export function borderOf(D, id = D.me, { chosen = false } = {}) {
  const n = D.L.teams.length, p = D.profile(id), se = p.titleNoise ?? 0, lo = clamp01(p.title - NOISE_K * se), hi = clamp01(p.title + NOISE_K * se);
  const at = (title) => teamDirection({ ...D, profile: (x) => (x === id ? { ...D.profile(x), title } : D.profile(x)) }, id).auto, shown = teamDirection(D, id).auto;
  const labels = [...new Set([shown, at(lo), at(hi)])], modeAt = (t) => (t * n >= MODE_CUTS.contend ? 'contend' : t * n <= MODE_CUTS.build && D.dynasty ? 'build' : D.dynasty ? 'middle' : 'contend');
  const modes = chosen ? [p.mode] : [...new Set([p.mode, modeAt(lo), modeAt(hi)])], times = p.title * n, range = `${(lo * n).toFixed(1)} to ${(hi * n).toFixed(1)}`;
  const cutsIn = (list) => list.filter((c) => lo * n <= c && c <= hi * n), chance = chanceWords(p.title, se);
  const label = labels.length > 1 ? { borderline: true, between: labels, text: `On the border between "${labels.join('" and "')}": the title chance, ${chance}, is ${times.toFixed(2)} times an average team (${range} within the simulation's noise), and the line is at ${cutsIn([CUTS.strong, CUTS.contend, CUTS.vulnerable, CUTS.rebuild]).map((c) => `${c} times`).join(' and ') || 'a cut of the label rule'}.` } : { borderline: false, between: [shown], text: null };
  const mode = modes.length > 1 ? { borderline: true, between: modes, other: modes.find((m) => m !== p.mode), text: `The desk's mode is on the border between "${modes.map(modeWords).join('" and "')}": the title chance is ${times.toFixed(2)} times an average team (${range} within the simulation's noise), and the line is at ${cutsIn([MODE_CUTS.contend, MODE_CUTS.build]).join(' and ')} times. Advice that depends on the mode says so.` } : { borderline: false, between: modes, other: null, text: null };
  return { title: p.title, titleNoise: se, playoffs: p.playoffs, playoffsNoise: p.playoffsNoise ?? 0, times, label, mode, any: label.borderline || mode.borderline };
}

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
export function picksView(ctx, factors = active) {
  const { built, D } = ctx, cmp = comparePicks(built, ctx.rows, ctx.params.picks, ctx.mods, { mode: D.profile(ctx.me).mode }), cap = pickCapital(ctx), mine = cap.find((c) => c.rosterId === ctx.me), team = D.team.get(ctx.me);
  const avg = sum(cap, (c) => c.count) / cap.length, rows = (cmp?.rows ?? []).map((r) => {
    const v = reprice(r.v, checkFactors(factors)); if (v.status !== 'open') return { key: r.key, label: r.label, from: r.from, text: r.text, status: v.status };
    const sure = [[0.9, 'high'], [0.6, 'fairly high'], [0.25, 'medium'], [0, 'low']].find(([c]) => v.confidence >= c)[1];
    return { key: r.key, label: r.label, from: r.from, fromName: nameOf(ctx, r.from), status: 'open', season: +r.key.split('.')[0], round: +r.key.split('.')[1], market: v.methods.A, price: v.methods.D, expected: v.methods.B, experimental: v.methods.C, utility: v.utility.value, factor: v.utility.factor, ceiling: v.ceiling.value, floor: v.floor.value, confidence: v.confidence, sure, expectedSlot: v.expectedSlot, notes: v.reasons, text: r.text };
  });
  const state = mine.count >= avg * 1.4 || mine.rank <= 2 ? 'substantial' : mine.count <= avg * 0.5 || (mine.rank >= cap.length - 1 && cap.length > 4 && mine.count < avg) ? 'lacking' : 'typical';
  return { rows: rows.map((r) => ({ ...r, notes: (r.notes ?? []).map(ctx.scrub) })), notes: (cmp?.notes ?? []).map(ctx.scrub), mine, capital: cap, average: avg, state, own: (team.picks ?? []).filter((p) => p.origRosterId === ctx.me).length, held: (team.picks ?? []).length, ranked: cap.length };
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
    lineup: { ...lineup, rank: lineupRank, of: n, points: mineP.lineup, benchRank, benchPoints: benchSum(lineup), bench: lineup.bench.slice(0, 5), playoffs: mineP.playoffs, title: mineP.title, rosterLimit: D.limit, active: mine.players.length - mine.taxi.length - mine.reserve.length, taxi: mine.taxi.length, ir: mine.reserve.length },
    picks, leagueTitle: allP.map((p) => ({ id: p.rosterId, title: p.title })), ranks: { now: sig.nowRank, later: sig.laterRank, n }, notes: built.notes };
}

// ---------------------------------------------------------------- confidence, from the engine's own uncertainty (never manufactured)
// Sources, each from a number the engine reports with its own measurement; only the sources the verdict DEPENDS on are counted and the lowest one wins:
//  points: weekly line-up points. REAL (desk PARAMS.minPoints, review/2-football.md finding 5): of trades that promised less than 2 points 44 to 50% made the line-up worse,
//    of those that promised 2 to 4 35 to 39%, above 4 14 to 22%. Those rates were measured on promised GAINS; for a loss only its size is stated, no rate.
//  price: how far the market gap is from the experts' own disagreement (desk market.spread, REAL, FantasyPros expert spread). A gap inside the spread is noise.
//  later: next-year value, which exists only as far as a price gap lasts (47%, measured range 29% to 61%): the answer either survives that range or it does not.
//  pick: the slot of a pick in the deal (the pick valuation's own confidence), only when the answer could turn on it.
//  qb: the quarterback rule (42% went wrong on real trades that left fewer than two).
// The cut-offs that turn those numbers into the words low / medium / fairly high are JUDGEMENT.
const ALL = { points: true, price: true, pick: true, later: null, qb: false };
export function confidenceOf({ points = null, marketNet = null, spread = null, pickConfidence = null, close = false, use = ALL, later = null, qbRule = false }) {
  const parts = [], rank = { low: 0, medium: 1, 'fairly high': 2 }, add = (level, text, source) => parts.push({ level, text, source });
  if (points !== null && use.points) {
    const a = Math.abs(points), gain = points >= 0;
    if (a < 2) add('low', gain ? `The weekly points promised (${signed(points)}) are below the engine's own 2-point floor: on real trades that promised this little, about half made the line-up worse.` : `The line-up changes by only ${signed(points)} points a week, under the engine's 2-point floor: too small to tell from noise.`, 'points');
    else if (a < 4) add('medium', gain ? `A promise of ${signed(points)} points a week: on real trades that promised 2 to 4 points, about 35 to 39% still made the line-up worse.` : `The line-up loses ${a.toFixed(1)} points a week. The engine measured its error rates on promised gains, so none is quoted for a loss; a loss of 2 to 4 points is above the noise floor but not far above it.`, 'points');
    else add('fairly high', gain ? `A promise of ${signed(points)} points a week: on real trades that promised more than 4, 14 to 22% still made the line-up worse.` : `The line-up loses ${a.toFixed(1)} points a week. The engine measured its error rates on promised gains, so none is quoted for a loss; a loss over 4 points is far above the 2-point noise floor.`, 'points');
  }
  if (marketNet !== null && spread > 0 && use.price) {
    const z = Math.abs(marketNet) / spread, side = marketNet >= 0 ? `You get ${whole(Math.abs(marketNet))} more than you give at trade-engine prices` : `You give ${whole(Math.abs(marketNet))} more than you get at trade-engine prices`;
    if (z < 0.5) add('low', `${side}, much less than the experts' own disagreement about these players (${whole(spread)}).`, 'price'); else if (z < 1) add('medium', `${side}, about as much as the experts' disagreement (${whole(spread)}).`, 'price'); else add('fairly high', `${side}, more than the experts' disagreement (${whole(spread)}).`, 'price');
  }
  if (later) add(later.flips || !later.clear ? 'medium' : 'fairly high', later.flips ? `The answer rests on next-year value, and only about ${later.share}% of a price gap lasts a year (measured range ${later.lo}% to ${later.hi}%): across that range the answer changes.` : later.clear ? `Next-year value decides it, and the answer is the same across the measured range of what lasts a year (${later.lo}% to ${later.hi}%); it ${later.side} ${whole(later.short)}, more than the experts' own disagreement (${whole(later.spread)}).` : `Next-year value decides it and the answer is the same across the measured range of what lasts a year (${later.lo}% to ${later.hi}%), but the gap (${whole(later.short)}) is not larger than the experts' own disagreement (${whole(later.spread)}).`, 'later');
  if (qbRule) add('medium', 'The no rests on the engine\'s quarterback rule: on real trades that left fewer than two starting quarterbacks, 42% went wrong and only a third of the promised points arrived.', 'qb');
  if (pickConfidence !== null && use.pick) { if (pickConfidence < 0.25) add('low', 'A pick in the deal has an unknown draft slot (the pick model is only 0 to 25% sure where it will land).', 'pick'); else if (pickConfidence < 0.6) add('medium', 'A pick in the deal has a partly known draft slot.', 'pick'); else add('fairly high', 'The draft slot of the pick in the deal is fairly well known.', 'pick'); }
  if (close) add('medium', 'It is a close call: the engine only finds a better version, not a clear yes.', 'close');
  const level = parts.length ? Object.keys(rank).find((k) => rank[k] === Math.min(...parts.map((p) => rank[p.level]))) : 'low';
  return { level, parts, sources: parts.map((p) => p.source), text: parts.length ? `${level[0].toUpperCase()}${level.slice(1)}. ${parts.filter((p) => p.level === level).map((p) => p.text).join(' ')}` : 'Low. The engine has no uncertainty figure for this one.' };
}

// ---------------------------------------------------------------- partner motivation: why THAT team would do a trade
export function partnerView(ctx, rosterId, { give = [], get = [] } = {}) {
  const { D } = ctx, dir = teamDirection(D, rosterId), ps = positionStats(ctx), team = D.team.get(rosterId), row = ps.byTeam.get(rosterId), n = D.L.teams.length, third = Math.ceil(n / 3), surplus = surplusOf(ctx, rosterId, ps);
  const needs = Object.keys(ps.need).filter((pos) => rankDesc([...ps.byTeam.values()].map((x) => x[pos].total), row[pos].total) > n - third).map((pos) => ({ pos, rank: rankDesc([...ps.byTeam.values()].map((x) => x[pos].total), row[pos].total) }));
  const reasons = [`${team.name} is ${dir.label} (${modeWords(dir.mode)}): ${dir.text}.`];
  if (needs.length) reasons.push(`Needs: ${needs.map((x) => `${x.pos} (${ord(x.rank)} of ${n})`).join(', ')}.`);
  const border = borderOf(D, rosterId); if (border.label.borderline) reasons.push(border.label.text);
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
  return (ctx._pv = (pick, factors) => reprice(valuation.valuePick({ market, pick, n, nextDraft, projection: projection(Math.max(0, pick.season - nextDraft)), mode: ctx.D.profile(ctx.me).mode, teamIds }), factors === undefined ? active : checkFactors(factors)));
}

// ---------------------------------------------------------------- your side, one rule (opportunities.mjs, rule 1)
/** YOUR verdict on a trade: the desk's answer to it as an offer (answer.mjs: a next-year gain counts at 60%). */
export const ownVerdict = (ctx, trade) => answer(ctx.D, trade);
const worksForYou = (ctx, trade) => ['take', 'ask'].includes(ownVerdict(ctx, trade).say); // "ask": good for you as it stands, with a better version worth asking for

// ---------------------------------------------------------------- an offer someone sent you: hold / accept / counter side by side
const idsOf = (list) => list.filter((a) => !desk.isPick(a)).map(desk.keyOf);
const idKeys = (list) => list.map((a) => String(desk.keyOf(a)));
function sideSummary(ctx, e, extra = {}, season = null) { // one column of the hold / accept / counter table. season: the same side from D.evaluate (season simulation): the only title chance shown
  const { D } = ctx, u = e.utility, t = season ? titleOf(D, { [e.rosterId]: season }, e.rosterId) : null, cutNames = u.cuts.map((c) => playerName(ctx, c)), taxi = (u.taxi ?? []).map((c) => playerName(ctx, c)), ir = (u.reserve ?? []).map((c) => playerName(ctx, c));
  return { points: u.lineupPerWeek, title: t ? t.after : null, titleBefore: t ? t.before : null, titleChange: t, wins: u.wins, nextYear: e.longTerm.price12, marketGive: e.market.give, marketGet: e.market.get, cuts: cutNames, cutPrice: sum(u.cuts, (c) => D.worth(c).price), taxi, ir, ...extra };
}
export function rosterChange(ctx, trade, utility = null) { // the legal line-up before and after, and the forced roster moves, by name
  const { D, me } = ctx, sides = desk.sidesOf(trade), s = sides.get(me), add = idsOf(s.gets), drop = idsOf(s.gives), after = D.engine.rosterAfter(me, { add, drop }), u = (utility ?? D.evaluate(trade)[me].utility), ownCuts = u.cuts; // the engine's own cuts: only those the trade causes
  const before = lineupOf(ctx, me), now = lineupOf(ctx, me, after.active), was = new Set(before.starters.map((x) => x.id)), is = new Set(now.starters.map((x) => x.id)), change = before.starters.map((b, i) => ({ slot: b.slot, before: b, after: now.starters[i], changed: b.id !== now.starters[i].id && (!is.has(b.id) || !was.has(now.starters[i].id)) }));
  return { before, after: now, rows: change, cuts: ownCuts.map((id) => ({ id, name: playerName(ctx, id), price: D.worth(id).price })), taxi: after.taxi.map((id) => playerName(ctx, id)), reserve: after.reserve.map((id) => playerName(ctx, id)), pickups: after.pickups.map((id) => playerName(ctx, id)), legal: !before.unfilled.length ? now.unfilled.length === 0 : now.unfilled.length <= before.unfilled.length, activeAfter: after.active.length, limit: D.limit, problems: D.problems(trade).map((p) => p.text) };
}

const SAYS = { take: 'accept it', ask: 'ask for more first', change: 'send a counteroffer', no: 'say no', impossible: 'impossible' };
const SAY = { take: 'Accept', ask: 'Counter first, accept only as a fallback', change: 'Counter, do not accept as it stands', no: 'Hold: say no', impossible: 'Cannot be done' };

// give / get: keys of your assets and of the partner's (player id, or "season.round.originalTeam" for a pick). Returns everything the screen shows for the offer.
export async function evaluateOffer(ctx, { partner, give, get, alt = null }, { deep = true, search = true } = {}) { // search: false skips the one-change search (a quicker deep look)
  const { D, me, built } = ctx, out = { desk: D, direction: ctx.dir }, j = await judgeOffer(out, built, { partner, give, get });
  if (j.say === 'impossible') return { say: 'impossible', do: SAY.impossible, lines: j.lines, partner, answers: null, give, get };
  const r = j.raw, e = r.sides[me], offer = r.offer, change = rosterChange(ctx, offer, e.utility), partnerSide = r.sides[partner], season = deep ? D.evaluate(offer) : null, title = season ? titleOf(D, season) : null; // a shallow look (classification) needs no title chance
  const plaus = D.plausibility(partnerSide);
  // a counter of the engine is shown only if your own desk would take it when offered: its first such version, else none
  const held = (x) => !!x && worksForYou(ctx, x.trade);
  let counter = null;
  for (const c of r.counters ?? []) { const v = [c.ask, c.settle].find(held); if (v) { counter = { ask: v, settle: c.settle !== v && c.settle?.key !== v.key && held(c.settle) ? c.settle : null }; break; } }
  const what = (l) => l.map((a) => assetLabel(D, a));
  const columns = { hold: { points: 0, title: D.profile(me).title, titleBefore: D.profile(me).title, nextYear: 0, later: 0, text: 'Nothing changes. You keep your roster and your picks.' }, accept: sideSummary(ctx, e, { later: r.later }, season?.[me] ?? null) };
  if (counter) { const cs = counter.ask.sides[me]; const cside = desk.sidesOf(counter.ask.trade).get(me);
    columns.counter = { ...sideSummary(ctx, cs, { later: cs.longTerm.price12 }, deep ? D.evaluate(counter.ask.trade)[me] : null), trade: counter.ask.trade, give: what(cside.gives), get: what(cside.gets), giveKeys: idKeys(cside.gives), getKeys: idKeys(cside.gets), settle: counter.settle, level: counter.ask.level, change: rosterChange(ctx, counter.ask.trade, cs.utility) }; }
  const pv = pickValuer(ctx), pickConf = [...desk.sidesOf(offer).get(me).gives, ...desk.sidesOf(offer).get(me).gets].filter(desk.isPick).map((p) => pv(p)).filter((v) => v.status === 'open').map((v) => v.confidence);
  const sender = senderCheck(ctx, { partner, give, get, plaus });
  j.values.market.text = `A. Market today: you send ${whole(j.values.market.give)}, you get ${whole(j.values.market.get)} at trade-engine prices (${ctx.words.priceList} put on the engine's paid-price curve).`; j.lines = j.lines.map(ctx.scrub); j.notes = j.notes.map(ctx.scrub);
  const adv = await advise(ctx, { j, r, e, change, plaus, partner, counter, pickConf, offerKeys: { partner, give, get }, deep, search, title });
  // no counter from the engine, and the one-piece search found a change that works for both sides: that change is the counter column
  const w = adv.found;
  if (w) { const cs = D.evaluate(w.trade, { method: 'linear' })[me], cside = desk.sidesOf(w.trade).get(me); columns.counter = { ...sideSummary(ctx, cs, { later: cs.longTerm.price12 }, D.evaluate(w.trade)[me]), trade: w.trade, give: what(cside.gives), get: what(cside.gets), giveKeys: idKeys(cside.gives), getKeys: idKeys(cside.gets), settle: null, level: w.level, change: rosterChange(ctx, w.trade, cs.utility), fromSearch: true }; }
  // one answer, not two: a change that works for both sides is a counteroffer everywhere (opportunities.mjs verdictOf)
  if (w) adv.do = `Do not accept it as it is. Send a counteroffer: give ${columns.counter.give.join(' + ')}, get ${columns.counter.get.join(' + ')}. If they refuse, keep what you have.`;
  // the engine's words, told for the answer that is shown: they may name a counter your desk would not take, or none at all
  const say = adv.say;
  if (w || say !== r.say || (counter && (counter.ask !== r.counters[0].ask || (!!r.counters[0].settle && r.counters[0].settle.key !== r.counters[0].ask.key && !counter.settle)))) {
    let words = describeAnswer(D, { ...r, say: w ? 'no' : say, counters: counter ? [{ ...r.counters[0], ask: counter.ask, settle: counter.settle ?? counter.ask }] : [] });
    if (w) words = words.filter((l) => l !== 'No version one or two pieces away works for both of you.').map((l) => l.replace(/^Say no\. /, 'Not like this. '));
    j.lines = words.map(ctx.scrub);
  }
  const full = e.longTerm.price12, sg = (x) => `${x >= 0 ? '+' : '-'}${whole(Math.abs(x))}`;
  if (Math.abs(full - r.later) > 0.5) j.lines = j.lines.map((l) => l.replace(`next-year value ${sg(r.later)}`, `next-year value ${sg(r.later)} (the 60% your desk counts of ${sg(full)} in full)`));
  return { say: r.say, shown: say, do: w ? SAY.change : SAY[say], partner, partnerName: nameOf(ctx, partner), give: what(desk.sidesOf(offer).get(me).gives), get: what(desk.sidesOf(offer).get(me).gets), offer, columns, change, values: j.values, notes: j.notes, lines: j.lines, raw: r, plausibility: plaus, answers: adv, title, nextYear: { full, counted: r.later }, sender, partnerView: partnerView(ctx, partner, { give, get }), alt };
}


// What is missing for the owner's rules to accept an offer, in the engine's own limits (desk.mjs ownerGain). For each goal the weekly points and the next-year value that
// are short; the goal that is closest is the one reported. `later`: the next-year figure to test (the offer's own counts at 60% when positive, a counter's in full).
export function gapsOf(D, e, later = e.longTerm.price12) {
  const P = (k) => D.params[k].value, M = (k) => P(k)[e.mode], size = Math.max(e.market.get, e.market.give), pr = D.profile(D.me).later, now = e.utility.lineupPerWeek, perPoint = M('perPoint');
  const needNow = { points: P('minPoints'), later: -Math.min(M('spend') * pr, perPoint * now) }, goals = [{ goal: 'now', need: needNow, points: Math.max(0, needNow.points - now), later: Math.max(0, needNow.later - later) }];
  if (D.dynasty) { const need = { points: -M('giveUp'), later: Math.max(P('minLater') * size, P('leastLater'), -perPoint * now) }; goals.push({ goal: 'later', need, points: Math.max(0, need.points - now), later: Math.max(0, need.later - later) }); }
  for (const g of goals) g.value = g.later + g.points * perPoint;
  return { goals, best: goals.reduce((x, y) => (y.value < x.value ? y : x)), perPoint };
}
const EPS = 0.5; // a shortfall under half a point of next-year value is rounding
const doubted = (D, x) => (x > 0 ? 0.6 * x : x); // OFFER.trust: an offer's next-year gain counts at 60%

// One-piece changes to an offer (add, remove or swap an asset on either side), each evaluated exactly. Returns the cheapest piece of theirs that closes the gap, the best one-piece
// change for you (if any works for both sides) and the smallest shortfall otherwise.
export function counterSearch(ctx, offer) {
  const { D, me } = ctx, sides = desk.sidesOf(offer), partner = [...sides.keys()].find((x) => x !== me), S0 = sides.get(me).gives, T0 = sides.get(me).gets, key = desk.keyOf, has = (l, a) => l.some((x) => key(x) === key(a));
  const mineAll = D.assetsOf(D.team.get(me)).filter((a) => D.worth(a).price > 0), theirAll = D.assetsOf(D.team.get(partner)).filter((a) => D.worth(a).price > 0), cheapFirst = (l) => [...l].sort((a, b) => D.worth(a).price - D.worth(b).price);
  const variants = [];
  for (const a of theirAll) if (!has(T0, a)) { variants.push({ kind: 'add', side: 'theirs', a, S: S0, T: [...T0, a] }); for (const x of T0) variants.push({ kind: 'swap', side: 'theirs', a, out: x, S: S0, T: T0.map((y) => (y === x ? a : y)) }); }
  if (T0.length > 1) for (const x of T0) variants.push({ kind: 'remove', side: 'theirs', out: x, S: S0, T: T0.filter((y) => y !== x) });
  if (S0.length > 1) for (const x of S0) variants.push({ kind: 'remove', side: 'mine', out: x, S: S0.filter((y) => y !== x), T: T0 });
  for (const a of mineAll) if (!has(S0, a)) variants.push({ kind: 'add', side: 'mine', a, S: [...S0, a], T: T0 });
  const rows = [];
  for (const v of variants) {
    if (v.T.length > 3 || v.S.length > 3 || !v.S.length || !v.T.length) continue;
    const trade = desk.twoTeam(me, partner, v.S, v.T); if (D.problems(trade).length) continue;
    const j = D.judge(trade, 'now') ?? D.judge(trade, 'later'), e = D.evaluate(trade), mine = e[me], gap = gapsOf(D, mine), level = D.plausibility(e[partner]).level;
    rows.push({ ...v, trade, gap: gap.best, theirs: !!j && j.level >= 2, level, points: mine.utility.lineupPerWeek, later: mine.longTerm.price12, price: v.a ? D.worth(v.a).price : 0 });
  }
  // your side is never taken from the gap alone: a change counts only if your own desk would take exactly that trade (rule 1; asked last, it is the slow question)
  const yours = (r) => (r.yours ??= worksForYou(ctx, r.trade)), works = [];
  for (const r of rows.filter((r) => r.theirs && r.gap.value <= EPS).sort((a, b) => b.level - a.level || a.price - b.price)) { if (yours(r)) works.push(r); if (works.length === 3) break; }
  const cover = rows.filter((r) => r.kind === 'add' && r.side === 'theirs' && r.gap.value <= EPS).sort((a, b) => a.price - b.price).find(yours) ?? null;
  const near = [...rows].filter((r) => r.gap.value > 0).sort((a, b) => a.gap.value - b.gap.value)[0] ?? null, refused = rows.filter((r) => r.gap.value === 0 && !r.theirs).sort((a, b) => b.level - a.level)[0] ?? null;
  return { works, cover, near, refused, checked: rows.length };
}
const sayChange = (D, v) => v.kind === 'add' ? (v.side === 'theirs' ? `ask for ${assetLabel(D, v.a)} as well` : `add ${assetLabel(D, v.a)} from your side`) : v.kind === 'remove' ? (v.side === 'theirs' ? `leave them ${assetLabel(D, v.out)}` : `keep ${assetLabel(D, v.out)}`) : `ask for ${assetLabel(D, v.a)} instead of ${assetLabel(D, v.out)}`;
export const pointsGap = (x) => `+${x < 0.1 ? x.toFixed(2) : x.toFixed(1)} points a week`; // a shortfall under a tenth of a point is still a shortfall: never shown as "nothing"
const gapText = (g, perPoint) => { const bits = []; if (g.later > 0.5) bits.push(`+${whole(g.later)} of next-year value`); if (g.points > 0.005) bits.push(pointsGap(g.points)); return bits.length ? bits.join(' and ') : 'nothing'; };

// Would the team that sends this offer plausibly send it? The engine's own plausibility from THEIR side must be 2 or more ("could go either way"), and they must keep a
// starting quarterback (in superflex as many as they had, up to the number the league starts).
export function senderCheck(ctx, { partner, give, get, plaus }) {
  const { D } = ctx, qbs = (ids) => ids.filter((id) => D.who(id)?.pos === 'QB').length, team = D.team.get(partner), before = qbs(D.active(team));
  const after = qbs(D.engine.rosterAfter(partner, { add: give.map(String).filter((k) => !k.includes('.')), drop: get.map(String).filter((k) => !k.includes('.')) }).active);
  const need = startersNeeded(D).QB, keepsQb = before === 0 || (after >= 1 && after >= Math.min(need, before));
  const level = plaus.level, ok = level >= 2 && keepsQb, why = [];
  if (level < 2) why.push(`${nameOf(ctx, partner)} would have little reason to send this (${plaus.words}).`);
  if (!keepsQb) why.push(`${nameOf(ctx, partner)} would send away its last starting quarterback.`);
  return { ok, level, keepsQb, why };
}

// The same offer asked again under the other mode (win now against build), with the engine's own answer and what separates the two.
async function flipOf(ctx, { partner, give, get }, now, words = SAYS) {
  const alt = ctx.mode === 'contend' ? 'build' : 'contend', ctx2 = ctx.reopen({ direction: ctx.direction, scenario: alt }), ev = await evaluateOffer(ctx2, { partner, give, get }, { deep: false });
  const altName = alt === 'contend' ? 'win now' : 'build for later', mineName = ctx.mode === 'contend' ? 'win now' : ctx.mode === 'build' ? 'build for later' : 'in between';
  if (ev.say === 'impossible') return { mode: alt, say: 'impossible', text: `As a ${altName} team the offer would still be impossible.` };
  const P = ctx2.D.params, a = ev.raw.sides[ctx2.me], m = a.mode;
  const g = gapsOf(ctx2.D, a, ev.raw.later), pp = P.perPoint.value, need = g.best.need, same = ev.say === now, needText = `${need.points <= -50 ? 'no floor on weekly points' : `at least ${signed(need.points)} points a week`} and next-year value of at least ${need.later >= 0 ? '+' : '-'}${whole(Math.abs(need.later))}`;
  const rule = alt === 'build' ? `a rebuilding team gives up weekly points freely and counts one weekly point as only ${whole(pp.build)} of next-year value` : `a contender needs at least ${P.minPoints.value} points a week and gives up at most ${whole(pp.contend)} of next-year value per point`;
  return { mode: alt, say: ev.say, same, points: a.utility.lineupPerWeek, later: ev.raw.later, text: same ? `Under "${altName}" (instead of "${mineName}") the engine gives the same answer (${words[ev.say]}): ${signed(a.utility.lineupPerWeek)} points a week and ${ev.raw.later >= 0 ? '+' : '-'}${whole(Math.abs(ev.raw.later))} next-year value (break-even there: ${needText}).` : `Under "${altName}" (instead of "${mineName}") the answer would change to: ${words[ev.say]}. It brings ${signed(a.utility.lineupPerWeek)} points a week and ${ev.raw.later >= 0 ? '+' : '-'}${whole(Math.abs(ev.raw.later))} next-year value; ${rule}. Break-even there: ${needText}${g.best.value > EPS ? `, so it is still short by ${gapText(g.best)}` : ', which this offer meets'}.` };
}

// The six answers, written for an ordinary fantasy manager. Every number is the engine's.
async function advise(ctx, { j, r, e, change, plaus, partner, counter, pickConf, offerKeys, deep, search = true, title }) {
  const { D, me } = ctx, mode = ctx.mode, now = r.now, later = r.later, nm = (l) => l.map((a) => assetLabel(D, a)).join(' and '), partnerName = nameOf(ctx, partner);
  let modeBorder = null; const s = desk.sidesOf(r.offer).get(me), vals = j.values, market = vals.market, pv = partnerView(ctx, partner, offerKeys), pMode = D.profile(partner).mode;
  const plain = (m) => (m === 'contend' ? 'a contender' : m === 'build' ? 'rebuilding' : 'in the middle');
  const full = e.longTerm.price12, sg = (x) => `${x >= 0 ? '+' : '-'}${whole(Math.abs(x))}`, nextWords = Math.abs(full - later) > 0.5 ? `${sg(full)} in full, of which your desk counts ${sg(later)}` : sg(later);
  // The search for one change, and the answer that can be shown: "ask" without a counter your desk takes is a plain yes, "change" without any is a no.
  const cs = deep && search && r.say !== 'take' ? counterSearch(ctx, r.offer) : null, found = !counter && r.say !== 'ask' ? cs?.works[0] ?? null : null;
  const say = r.say === 'ask' && !counter ? 'take' : r.say === 'change' && !counter && cs && !found ? 'no' : r.say;
  const doText = { take: `Accept this offer. It helps you (${signed(now)} points a week, next-year value ${nextWords}).`, ask: 'Do not accept yet. Ask for a better version first; if they refuse, the offer as it stands is still worth taking.', change: 'Do not accept it as it is. Send a counteroffer.', no: 'Say no (hold).', impossible: 'This cannot be done.' }[say];
  const why = [];
  why.push(`Points: ${signed(now)} a week in your best line-up.`);
  why.push(`Next year: ${nextWords}. That is value expected to be left in a year, not today's price.${Math.abs(full - later) > 0.5 ? ' Your desk counts 60% of a gain, because offers from others deliver less next-year value than they promise.' : ''}`);
  const listRatio = market.get / Math.max(1, market.give), engineRatio = Math.exp(r.edge);
  why.push(`Price today: you send ${whole(market.give)} and get ${whole(market.get)} at trade-engine prices (${market.net >= 0 ? 'in your favour' : 'against you'}), ${listRatio.toFixed(2)} times what you send.${Math.abs(engineRatio / listRatio - 1) > 0.03 ? ` The engine then counts several small pieces for one star at a discount, so its own price ratio for this deal is ${engineRatio.toFixed(2)}; that is the number behind "times what they give" in the other manager's reasons.` : ''}`);
  if (r.short) why.push(r.left === 1 ? 'You would be left with one starting quarterback in a superflex league.' : 'You would be left with no starting quarterback in a superflex league.');
  if (j.notes.length) why.push(...j.notes);
  // 2. why would THEY agree: and, for a no, why they sent it at all
  const foundPlaus = found ? D.plausibility(D.evaluate(found.trade, { method: 'linear' })[partner]) : null, them = foundPlaus ?? plaus; // a searched counter: their reasons are about it, not about the offer
  const theirs = say !== 'take' && say !== 'ask' && counter && !found ? counter.ask.others[0].plus.map((p) => p.text) : them.plus.map((p) => p.text);
  const lead = say === 'no' && !found ? `Why ${partnerName} (${plain(pMode)}) sent it, even though you would say no` : `${partnerName} (${plain(pMode)})`;
  const about = found ? partnerView(ctx, partner, { give: idKeys(desk.sidesOf(found.trade).get(me).gives), get: idKeys(desk.sidesOf(found.trade).get(me).gets) }) : pv;
  const agree = [`${lead}: ${theirs.length ? theirs.join('; ') : found ? 'the engine finds no strong reason on their side' : 'the engine finds no strong reason on their side, so it may be a probing offer'}.`, ...about.reasons.slice(1, 3), ...(them.minus.length ? [`What bothers them: ${them.minus.map((p) => p.text).join('; ')}.`] : [])];
  // 3. what you give up
  const giving = [`You send ${nm(s.gives)}.`];
  const nowIds = new Set(change.after.starters.map((x) => x.id)), beforeIds = new Set(change.before.starters.map((x) => x.id)), lost = change.before.starters.filter((b) => b.id && !nowIds.has(b.id)).map((b) => b.name), came = change.after.starters.filter((b) => b.id && !beforeIds.has(b.id)).map((b) => b.name);
  if (lost.length) giving.push(`Starters who leave your line-up: ${lost.join(', ')}${came.length ? `; who takes their place: ${came.join(', ')}` : ''}.`);
  if (change.cuts.length) giving.push(`Forced cut${change.cuts.length > 1 ? 's' : ''} this trade causes, to stay at the roster limit of ${change.limit}: ${change.cuts.map((c) => `${c.name} (worth ${whole(c.price)})`).join(', ')}.`);
  if (change.taxi.length) giving.push(`Moves to your taxi squad instead of a cut: ${change.taxi.join(', ')}.`);
  if (change.reserve.length) giving.push(`Goes on injured reserve: ${change.reserve.join(', ')}.`);
  if (s.gives.some(desk.isPick)) giving.push('Draft picks leave with their original owner stated: whose pick it is decides what it is worth.');
  if (title && (title.clear || Math.abs(title.change) >= 0.005)) giving.push(`Title chance (season simulation): ${title.text}.`);
  if (ctx.dir.border?.mode.borderline && r.say !== 'impossible' && deep) { const other = ctx.dir.border.mode.other, c2 = ctx.reopen({ direction: ctx.direction, scenario: other }), alt = await evaluateOffer(c2, offerKeys, { deep: false }); modeBorder = { other, say: alt.say, same: alt.say === say }; }
  // 4. what could change it: the engine re-run under the other mode, the break-even numbers, and the sources that bear on THIS answer
  const gap = gapsOf(D, e, later), goalGap = gap.best, flips = [], change5 = [];
  if (deep && r.say !== 'impossible') {
    const f = await flipOf(ctx, offerKeys, say, found ? { ...SAYS, no: 'not accept it as it stands' } : SAYS); flips.push(f); change5.push(f.text);
    if (cs) {
      if (goalGap.value > EPS) change5.push(`What is missing for your rules (${modeWords(mode)}): ${gapText(goalGap, gap.perPoint)}${cs.cover ? `. Their cheapest single piece that covers it: ${assetLabel(D, cs.cover.a)} (priced ${whole(cs.cover.price)}); the engine reads their side of that as "${D.WORDS[cs.cover.level]}".` : '. No single piece of theirs closes that gap.'}`);
      if (cs.works.length) change5.push(`One change that works for both sides: ${cs.works.map((w) => `${sayChange(D, w)} (${signed(w.points)} points a week, ${w.later >= 0 ? '+' : '-'}${whole(Math.abs(w.later))} next year)`).join('; or ')}.`);
      else { if (cs.refused) change5.push(`One change meets your rules (${sayChange(D, cs.refused)}), but the engine reads their side as "${D.WORDS[cs.refused.level]}", so it is not a counteroffer.`); if (cs.near) change5.push(`The closest change that keeps their side workable (${sayChange(D, cs.near)}) is still short by ${gapText(cs.near.gap, gap.perPoint)}.`); } }
  }
  const L = D.params.lasting, rangeFlip = (x) => { const g1 = gapsOf(D, { ...e, longTerm: { ...e.longTerm, price12: x } }, doubted(D, x)).best.value === 0; return g1; };
  const base = gapsOf(D, e, later).best.value === 0, lo = L.interval[0] / L.value, hi = L.interval[1] / L.value, flipsRange = rangeFlip(e.longTerm.price12 * lo) !== base || rangeFlip(e.longTerm.price12 * hi) !== base;
  const byGap = goalGap.later > 0 && goalGap.points * gap.perPoint <= goalGap.later ? 'later' : 'points', decider = r.short ? 'qb' : r.dear ? 'price' : say === 'take' || say === 'ask' ? (r.goal === 'later' ? 'later' : 'points') : byGap; // what the answer rests on
  if (decider === 'later') change5.push(`The ${Math.round(100 * L.value)}% of a price gap that lasts a year is itself uncertain (measured range ${Math.round(100 * L.interval[0])}% to ${Math.round(100 * L.interval[1])}%): ${flipsRange ? 'across that range this answer changes' : 'across that range this answer stays the same'}.`);
  if (decider !== 'qb' && decider !== 'price' && pickConf.length && flipsRange) change5.push('The draft order: a pick is only worth its slot once the order is known.');
  if (say !== 'no' && say !== 'impossible') { const inc = desk.sidesOf(r.offer).get(me).gets.filter((a) => !desk.isPick(a)).map((a) => D.who(desk.keyOf(a))).filter(Boolean).sort((a, b) => D.worth(b.id).price - D.worth(a.id).price)[0]; if (inc) change5.push(`News: check the injury and role news on ${inc.name} before you reply, since the points rest on him.`); }
  if (!change5.length) change5.push('Nothing in the engine\'s own measurements would change this answer.');
  const short = goalGap.later > 0 ? goalGap.later : Math.abs(later); // what is missing when something is, else the size of the change itself
  const use = { points: decider === 'points', price: decider === 'price', pick: decider === 'later' && flipsRange, later: null, qb: false };
  const conf = confidenceOf({ points: now, marketNet: market.net, spread: e.market.spread, pickConfidence: pickConf.length ? Math.min(...pickConf) : null, close: say === 'ask' || say === 'change', qbRule: !!r.short, use, later: decider === 'later' ? { flips: flipsRange, side: goalGap.later > 0 ? 'is short by' : later >= 0 ? 'is ahead by' : 'costs', short, spread: e.market.spread, clear: short >= e.market.spread, share: Math.round(100 * L.value), lo: Math.round(100 * L.interval[0]), hi: Math.round(100 * L.interval[1]) } : null });
  if (modeBorder) change5.push(`${ctx.dir.border.mode.text} This answer uses "${modeWords(mode)}"; under "${modeWords(modeBorder.other)}" the engine would ${modeBorder.same ? 'give the same answer' : found && modeBorder.say === 'no' ? 'not accept it as it stands' : SAYS[modeBorder.say]}.`);
  return { say, found, do: doText, why, theyAgree: agree, givingUp: giving, couldChange: change5, flips, modeBorder, confidence: { ...conf, decider }, rangeFlips: flipsRange, counterSearch: cs, gap: goalGap, three: { market, future: vals.nextYear, yours: vals.yours } };
}

// ---------------------------------------------------------------- buy and sell targets, with the partner's own reason
export async function targetsView(ctx, { top = 3, deals = true } = {}) {
  const { D, me } = ctx, bs = buySell(D, { top: Math.max(top, 5) }), ps = positionStats(ctx), mySurplus = surplusOf(ctx, me, ps);
  const out = { mode: D.profile(me).mode, note: bs.note, buy: [], sell: [], mySurplus: mySurplus.map((s) => ({ pos: s.pos, names: s.players.slice(0, 3).map((id) => playerName(ctx, id)) })) };
  const deal = (must, partners, goal) => { if (!deals) return null; try { const found = findTrades(D, { partners, must, show: 2, keep: 4, tries: 12, improve: 8, goals: goal ? [goal] : undefined }); return found[0] ?? null; } catch { return null; } };
  const present = async (row, kind) => {
    const partnerId = D.L.teams.find((t) => t.name === row.team)?.rosterId ?? null, p = deal([row.id], kind === 'buy' && partnerId ? [partnerId] : null);
    const base = { id: row.id, name: row.name, pos: row.pos, age: row.age, team: row.team, A: row.A, B: row.B, keeps: row.keeps, view: row.view, C: row.C, why: row.why };
    if (!p) return { ...base, deal: null, answers: noDealAnswers(ctx, kind, row), partner: partnerId ? partnerView(ctx, partnerId) : null, reason: kind === 'buy' ? `No realistic package found with ${row.team}: nothing I can send makes both sides better off at the same time.` : 'No team found that both gains from him and can pay enough.' };
    const o = p.sides[p.partner], m = p.sides[me], pv = partnerView(ctx, p.partner, { give: m.gives.map(desk.keyOf), get: m.gets.map(desk.keyOf) });
    const dealRow = { give: m.gives.map((a) => assetLabel(D, a)), get: m.gets.map((a) => assetLabel(D, a)), points: m.utility.lineupPerWeek, nextYear: m.longTerm.price12, goal: p.goal, level: p.others[0].words, theirPlus: p.others[0].plus.map((x) => x.text), theirMinus: p.others[0].minus.map((x) => x.text), marketGive: m.market.give, marketGet: m.market.get, spread: m.market.spread, trade: p.trade, warnings: (p.warnings ?? []).filter((w) => w.code !== 'price').map((w) => w.text), partnerName: o.name };
    const flip = await flipOf(ctx, { partner: p.partner, give: m.gives.map(desk.keyOf), get: m.gets.map(desk.keyOf) }, 'take');
    return { ...base, partner: pv, deal: dealRow, answers: dealAnswers(ctx, kind, row, dealRow, pv, p, flip) };
  };
  for (const r of bs.buy.slice(0, top)) out.buy.push(await present(r, 'buy')); for (const r of bs.sell.slice(0, top)) out.sell.push(await present(r, 'sell'));
  return out;
}

// The six answers for a buy or sell target that has a concrete package, and for one that has none. Same sources as advise(): the engine's numbers, in words.
function dealAnswers(ctx, kind, row, d, pv, p, flip) {
  const { D, me } = ctx, mode = ctx.mode, m = p.sides[me], change = rosterChange(ctx, d.trade, m.utility), verb = kind === 'buy' ? 'Try to buy' : 'Try to sell';
  const nowIds = new Set(change.after.starters.map((x) => x.id)), lost = change.before.starters.filter((b) => b.id && !nowIds.has(b.id)).map((b) => b.name);
  const pickConf = [...desk.sidesOf(d.trade).get(me).gives, ...desk.sidesOf(d.trade).get(me).gets].filter(desk.isPick).map((x) => pickValuer(ctx)(x)).filter((v) => v.status === 'open').map((v) => v.confidence);
  const conf = confidenceOf({ points: d.points, marketNet: d.marketGet - d.marketGive, spread: d.spread, pickConfidence: pickConf.length ? Math.min(...pickConf) : null, close: p.level < 3 });
  return {
    do: `${verb} ${row.name} (${row.pos}, ${row.age ? Math.floor(row.age) : '?'}): send ${d.give.join(' + ')}, get ${d.get.join(' + ')}.`,
    why: [...row.why, `The package: ${signed(d.points)} points a week for you, next-year value ${d.nextYear >= 0 ? '+' : '-'}${whole(Math.abs(d.nextYear))}.`, `Price today: you send ${whole(d.marketGive)}, you get ${whole(d.marketGet)} (the price alone is not the reason).`],
    theyAgree: [`${pv.name} is ${pv.label} (${modeWords(pv.mode)}).`, ...d.theirPlus.map((t) => `They: ${t}.`), ...pv.reasons.slice(1), ...(d.theirMinus.length ? [`What bothers them: ${d.theirMinus.join('; ')}.`] : [])],
    givingUp: [`You send ${d.give.join(' + ')}.`, ...(lost.length ? [`Starters who leave your line-up: ${lost.join(', ')}.`] : []), ...(change.cuts.length ? [`Forced cuts: ${change.cuts.map((c) => `${c.name} (worth ${whole(c.price)})`).join(', ')}.`] : []), ...(d.warnings ?? [])],
    couldChange: [flip.text, 'News: an injury or role change to anyone in the package would change the points.', `How the other manager sees the price: the engine rates this package "${d.level}", an ordinal reading, not a chance of a yes.`],
    flips: [flip],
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
export { weeksPlayedOf, rosterNotes, positionStats, surplusOf };

// ---------------------------------------------------------------- the personal adjustment factors of the pick valuation (valuation.mjs UTILITY: 0.85 win now, 1.0 middle, 1.15 build)
// EXPERIMENTAL ASSUMPTIONS the owner approved as configurable, not measured. They move only the personalised value of a pick (and the ceiling and floor that are built on it);
// the market price (A), the projected worth (B), the negotiation price (D) and every engine verdict are untouched. The change lasts until the page is reloaded.
export const DEFAULT_FACTORS = Object.freeze({ contend: 0.85, build: 1.15 });
let active = { contend: DEFAULT_FACTORS.contend, middle: 1, build: DEFAULT_FACTORS.build }; // the page's setting; the shared valuation.UTILITY is never touched
export const pickFactors = () => ({ ...active });
const checkFactors = ({ contend = DEFAULT_FACTORS.contend, build = DEFAULT_FACTORS.build } = {}) => {
  for (const [k, v] of [['win now', contend], ['build', build]]) if (!(Number.isFinite(v) && v >= 0.5 && v <= 1.5)) throw new Error(`The ${k} factor must be a number from 0.5 to 1.5.`);
  return { contend, middle: 1, build };
};
/** The page-wide setting. Any function below also takes the factors as an argument, which wins for that one call and changes nothing else. */
export function setPickFactors(f = {}) { active = checkFactors(f); return pickFactors(); }
/** Recompute only the personal value of a priced pick (and the ceiling and floor built on it) for the given factors; A, B, C, D are not touched. Pure. */
export function reprice(v, factors = active) {
  if (v.status !== 'open') return v;
  const f = factors[v.utility.mode] ?? 1, M = v.methods, U = (M.D ?? M.B) * f, H = v.confidence > 0 ? M.B : (M.A ?? M.B);
  return { ...v, utility: { ...v.utility, value: U, factor: f }, ceiling: { ...v.ceiling, value: Math.min(U, H) }, floor: { ...v.floor, value: Math.max(U, H) } };
}
