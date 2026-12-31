// League Action Plan: the top 5 things to do in a league right now.
//
// The core idea is that "dynasty vs redraft" is too coarse to drive advice. What
// actually matters is whether THIS season is still live for you. So every candidate
// action is scored on two independent axes — how much it helps you win now, and how
// much it helps you win later — and the league type plus your standing decides the
// blend (see leaguePosture). A dynasty team in first and a dynasty team in tenth get
// genuinely opposite advice out of the same roster.
//
// Recommendations are grounded in three data sources, in this order:
//   1. YOUR rankings profile assigned to this league (rank + Lifetime Value + LV change)
//   2. Public consensus (FantasyCalc: overall rank + 30-day market trend)
//   3. Real-world NFL data from Sleeper (injury status, depth chart, age, bye)
// Sources 2 and 3 are optional; the plan degrades to fewer actions, never breaks.
//
// Pure + deterministic so it can be unit-tested. home.js gathers the live inputs.

import { optimizeLineup, weeklyOrder, coveredPositions, lineupWeek, pairLineupChanges, slotEligible, findPickupUpgrades, dropCandidate } from './lineup.js';
import { gameStatus, formatKickoff } from './gameclock.js';
import { NON_STARTING_SLOTS } from '../data/constants.js';
import { starterTargets } from './draftstrategy.js';
import { computeArbitrage } from './tradevalue.js';
import { normalizeTeam } from './teams.js';

const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const CORE_POSITIONS = ['QB', 'RB', 'WR', 'TE'];

// Age at which a position's dynasty value typically starts falling off a cliff.
const AGE_CLIFF = { RB: 27, WR: 29, TE: 30, QB: 34 };

// At most this many actions from any one category, so the plan can't become five
// variations of "make a trade" while an empty lineup slot goes unmentioned.
const MAX_PER_CATEGORY = 2;
export const PLAN_SIZE = 5;

// --- posture -----------------------------------------------------------------

// Decide how much this league's advice should weight now vs later.
export function leaguePosture({ isDynasty, standings = [], myOwnerId, playoffSpots = 6, week = null, inSeason = false, playoffWeekStart = 15, gamesPerWeek = 1 }) {
  if (!isDynasty) {
    return { key: 'redraft', label: 'Win now', detail: 'Redraft league — every move is judged on this season only.', wNow: 1, wFuture: 0 };
  }
  const idx = standings.findIndex((s) => s.ownerId === myOwnerId);
  const me = idx >= 0 ? standings[idx] : null;
  const seed = idx >= 0 ? idx + 1 : null;

  // Before the season starts nobody has a record to judge, and after it the record is history, so sit on the fence.
  const played = me ? me.wins + me.losses + me.ties : 0;
  if (!inSeason || !played) {
    return { key: 'bubble', label: 'Balanced', detail: `Dynasty — ${played ? 'between two seasons' : 'no results yet'}, so this weighs winning now and building for later about evenly.`, wNow: 0.55, wFuture: 0.45 };
  }

  // Distance to the LAST playoff spot, judged against the games that are left.
  const cut = standings[Math.min(playoffSpots, standings.length) - 1];
  const gamesBack = cut ? (cut.wins - me.wins) : 0;
  const gamesLeft = Math.max(1, playoffWeekStart - (week ?? 1)) * gamesPerWeek; // two a week in a median league
  const lateSeason = week != null && week >= 8 && gamesBack >= Math.ceil(gamesLeft / 2);

  if (seed <= Math.max(3, Math.ceil(playoffSpots / 2))) {
    return { key: 'contending', label: 'Contending', detail: `Dynasty — you're the ${ordinal(seed)} seed. Push for it, but don't mortgage the future.`, wNow: 0.7, wFuture: 0.3 };
  }
  if (lateSeason && (seed > playoffSpots) && gamesBack >= 2) {
    return { key: 'rebuilding', label: 'Rebuilding', detail: `Dynasty — ${ordinal(seed)} of ${standings.length} and ${gamesBack} games behind the last playoff spot this late. This year is gone; play for next year.`, wNow: 0.2, wFuture: 0.8 };
  }
  return { key: 'bubble', label: 'On the bubble', detail: `Dynasty — ${ordinal(seed)} of ${standings.length}. Still alive, so keep both eyes open.`, wNow: 0.55, wFuture: 0.45 };
}

function ordinal(n) {
  if (n == null) return '?';
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

// --- main entry ---------------------------------------------------------------

// input: {
//   league, isDynasty, standings, myOwnerId, myRoster, rosters, usersById,
//   myPlayers,        // enriched + consensus-decorated (describeWithValue) roster
//   opponentPlayers,  // same, for every other team, each carrying .owner
//   freeAgents,       // enriched unrostered players worth rostering
//   nflState, consensus, isSnoozed(key) -> bool,
//   scores, scoresAt, now  // this week's games (api.sleeper.com scores list) and when they were fetched. scores: undefined = the
//                          // kick-off clock is off (old behaviour); null = the fetch failed: every game is unknown.
//   oldRankings,      // the season list is too old to act on: nothing that rests on its ranks or values (a starter who cannot play is named anyway)
// }
export function recommendActions(input) {
  const {
    league, isDynasty = false, standings = [], myOwnerId = null, myRoster = null,
    myPlayers = [], opponentPlayers = [], freeAgents = [], nflState = null,
    consensus = null, isSnoozed = () => false, planSize = PLAN_SIZE, weekly = null,
    scores, scoresAt = null, now = Date.now(), oldRankings = false,
  } = input || {};

  const seasonType = nflState?.season_type || '';
  const inSeason = seasonType === 'regular'; // 'post' is the NFL's playoffs: fantasy seasons are over
  const week = nflState?.display_week != null ? Number(nflState.display_week) : null;
  const playoffSpots = Number(league?.settings?.playoff_teams) || 6;

  const posture = leaguePosture({ isDynasty, standings, myOwnerId, playoffSpots, week, inSeason,
    playoffWeekStart: Number(league?.settings?.playoff_week_start) || 15,
    gamesPerWeek: Number(league?.settings?.league_average_match) === 1 ? 2 : 1 });

  if (!myRoster || !myPlayers.length) return { posture, actions: [], candidates: 0 };

  // Arbitrage is only meaningful across the whole league pool, and only when both a
  // Lifetime Value and a public value exist. Mutates arbDelta onto the players.
  const arbThreshold = computeArbitrage([...myPlayers, ...opponentPlayers]);

  const ctx = {
    league, isDynasty, posture, myRoster, myPlayers, opponentPlayers, freeAgents,
    standings, myOwnerId, consensus, arbThreshold, inSeason, week, nflState, weekly,
    lineupWeek: lineupWeek(nflState), // a day ahead of `week` on Tuesdays
    scores, scoresAt, now, oldRankings, lockedOut: new Map(), // playerId -> name of who is locked and was left out of a suggestion
  };

  // Sleeper sends 99 (or 0) when a league has no trade deadline.
  const deadline = Number(league?.settings?.trade_deadline) || 0;
  const tradesOpen = !inSeason || !(deadline > 0 && deadline < 99 && week != null && week > deadline);
  // Buying and selling compare your list's values with the market's: an old list invents the difference.
  const needs = tradesOpen && !oldRankings ? genPositionalWeakness(ctx) : [];
  const weak = new Set(needs.map((c) => c.key));
  const candidates = [
    ...genUnfilledSlots(ctx),
    ...genLineupSwaps(ctx),
    ...genFreeAgents(ctx),
    ...needs,
    // Never sell at a position the same plan calls too thin.
    ...(tradesOpen && !oldRankings ? [...genSellHigh(ctx), ...genAgingAssets(ctx)].filter((c) => !weak.has(`need:${c.pos}`)) : []),
    ...(tradesOpen && !oldRankings ? genBuyLow(ctx) : []),
    ...genRosterHygiene(ctx),
    ...genLockNotice(ctx), // after the generators above: they fill ctx.lockedOut
  ].filter(Boolean);

  for (const c of candidates) {
    c.score = posture.wNow * clamp(c.nowImpact ?? 0) + posture.wFuture * clamp(c.futureImpact ?? 0)
      + (c.must || c.rankAsMust ? 1 : 0); // points for this week come before every idea for later
    c.guardrail = c.guardrail || guardrailFor(c, posture);
  }

  const live = candidates.filter((c) => !isSnoozed(c.key));
  live.sort((a, b) => b.score - a.score);

  // Cap per category so the plan stays varied.
  const perCategory = new Map();
  const picked = [];
  const named = new Set(); // one line per player
  for (const c of live) {
    if (c.playerId && named.has(c.playerId)) continue;
    const n = perCategory.get(c.category) || 0;
    if (n >= MAX_PER_CATEGORY && !c.must && !c.rankAsMust) continue;
    if (c.playerId) named.add(c.playerId);
    perCategory.set(c.category, n + 1);
    picked.push(c);
    if (picked.length >= planSize) break;
  }

  // In a dynasty league the whole point is that the long term isn't ignored, so if the
  // top 5 came out entirely win-now, swap the weakest one for the best future action.
  if (isDynasty && picked.length === planSize && !picked.some((c) => c.horizon !== 'now')) {
    const bestFuture = live.find((c) => c.horizon !== 'now' && !picked.includes(c));
    if (bestFuture) picked.splice(planSize - 1, 1, bestFuture);
  }

  picked.forEach((c, i) => { c.rank = i + 1; });
  return { posture, actions: picked, candidates: live.length };
}

// Posture-aware caution attached to each action, so a win-now move in a dynasty league
// still carries its long-term cost on the face of the card.
function guardrailFor(c, posture) {
  if (posture.key === 'redraft') return null;
  if (posture.key === 'rebuilding' && c.horizon === 'now') {
    return 'This year is likely gone — do this only if it costs you nothing future-facing.';
  }
  if (posture.key === 'contending' && c.horizon === 'future') {
    return 'You’re contending — only move a producer if the return helps you this season too.';
  }
  if (c.category === 'buy' || c.category === 'need') {
    return posture.key === 'contending'
      ? 'Paying up is defensible here — you’re the one with a real shot.'
      : 'Cap the cost: no future 1sts for win-now pieces while you’re not a favorite.';
  }
  return null;
}

// --- generators ---------------------------------------------------------------

const primaryPos = (p) => (p.positions || []).find((x) => CORE_POSITIONS.includes(x)) || (p.positions || [])[0] || '';
const fmtLV = (v) => (v == null ? '—' : Math.round(v).toLocaleString());

// Public-market colour for a player, used to justify buy/sell timing with real data.
function marketNote(p) {
  const c = p.consensus;
  if (!c) return null;
  const bits = [];
  if (c.overallRank) bits.push(`public rank #${c.overallRank}`);
  if (c.trend) bits.push(`${c.trend > 0 ? 'up' : 'down'} ${Math.abs(Math.round(c.trend)).toLocaleString()} in public value over 30 days`);
  return bits.length ? bits.join(', ') : null;
}

// Real-world usage/availability signal straight from Sleeper's player data.
function realWorldNote(p) {
  const bits = [];
  if (p.injuryStatus) bits.push(`listed ${p.injuryStatus}`);
  if (p.depthChartOrder === 1 && p.depthChartPosition) bits.push(`${p.depthChartPosition}1 on the depth chart`);
  else if (p.depthChartOrder > 2 && p.depthChartPosition) bits.push(`buried at ${p.depthChartPosition}${p.depthChartOrder}`);
  if (p.onBye) bits.push(`on bye week ${p.byeWeek}`);
  return bits.length ? bits.join(', ') : null;
}

// Players whose game has started: Sleeper will not move them in or out of a slot.
function lockedIdsOf(ctx) {
  const ids = new Set();
  if (!clockOn(ctx)) return ids;
  for (const p of ctx.myPlayers) if (gameStatus(ctx.scores, p.team, ctx.now, ctx.scoresAt).locked === true) ids.add(p.playerId);
  return ids;
}

// The best lineup Sleeper still allows: locked starters stay where they are and locked bench players stay out, so a
// suggestion never needs a locked player to move. { free: true } ignores locks (what we would do on Tuesday).
function lineupOf(ctx, { free = false } = {}) {
  const slots = ctx.league?.roster_positions || [];
  if (!slots.length) return null;
  // Match the Lineup tab: when a weekly set applies, order by this week's projections.
  const o = ctx.weekly ? { rankOf: weeklyOrder(ctx.weekly, ctx.myPlayers, ctx.myRoster?.starters) } : {};
  const ids = free ? new Set() : lockedIdsOf(ctx);
  if (ids.size) o.locked = { ids, current: ctx.myRoster?.starters || [] };
  return optimizeLineup(ctx.myPlayers, slots, o);
}

// Is the weekly file for the lineup that is due next?
const weeklyIsCurrent = (ctx) => ctx.weekly.week == null || ctx.lineupWeek == null || Number(ctx.weekly.week) === ctx.lineupWeek;

// Out, on bye, or without a line in this week's projections although they cover his position: he scores nothing.
// Sleeper itself does not say who is on bye.
const cannotScore = (ctx, covered) => (p) => !p.startable || missingFromFile(ctx, covered)(p);
const missingFromFile = (ctx, covered) => (p) => p.startable && !!ctx.weekly && p.weekly?.proj == null && covered.has(primaryPos(p));
// The NFL teams the weekly file has rows for. A team with no row at all is most likely on bye.
const teamsSeen = new WeakMap();
function fileTeams(weekly) {
  if (!teamsSeen.has(weekly)) {
    const rows = weekly.rows || [...(weekly.byPlayerId?.values() || [])];
    teamsSeen.set(weekly, new Set(rows.map((r) => team(r?.team)).filter(Boolean)));
  }
  return teamsSeen.get(weekly);
}
const team = (t) => normalizeTeam(t) || String(t || '').toUpperCase(); // JAC = JAX, WSH = WAS, LA = LAR ...
// Healthy and missing from the file although his team is in it: ranked past the file's end, or the name did not match.
// He most likely plays. Say so and do not insist. (Missing with his team absent too: on bye, he scores nothing.)
// A file without teams cannot tell a bye apart: then he counts as unable to score, and the text says why (whyIdle).
const noProjection = (ctx, covered) => (p) => missingFromFile(ctx, covered)(p) && !!p.team && fileTeams(ctx.weekly).has(team(p.team));
// Sat by the owner's own Cautious setting (Questionable), not ruled out.
const satByChoice = (p) => !p.startable && !!p.questionable;
const whyIdle = (p) => (p.startable ? 'has no projection this week (his team is not in your file: probably on bye)'
  : satByChoice(p) ? 'is Questionable, and you set Cautious: Questionable players sit'
  : `cannot play this week${p.reason ? ` (${p.reason})` : ''}`);

// --- kick-off clock ---------------------------------------------------------------------
// Sleeper locks a player when his own game kicks off: a locked starter cannot be taken out of a slot and a locked
// bench player cannot be put in. clockOn is false when the caller passed no scores at all (the old behaviour).
const clockOn = (ctx) => ctx.scores !== undefined;
const startingSlotsOf = (ctx) => (ctx.league?.roster_positions || []).filter((s) => !NON_STARTING_SLOTS.has(s));

// What the clock says about a move that involves these players.
//   locked: players whose game has started (the move is impossible)
//   unknown: players whose game we cannot place (a warning, never a certainty)
//   deadline: Date of the first kick-off among the others, or null
function clockCheck(ctx, players) {
  const out = { locked: [], unknown: [], noGame: [], postponed: [], tentative: [], deadline: null, kickoffs: new Map() };
  if (!clockOn(ctx)) return out;
  for (const p of players) {
    const s = gameStatus(ctx.scores, p.team, ctx.now, ctx.scoresAt);
    if (s.locked === true) out.locked.push(p);
    else if (s.locked === null) {
      if (s.state === 'postponed') out.postponed.push(p);
      else if (s.noGame) { if (!byeEvidence(ctx, p)) out.noGame.push(p); } // the scores list never proves a bye: only the user's own file or Sleeper's bye week does
      else out.unknown.push(p);
    }
    if (s.state === 'upcoming' && s.tentative) out.tentative.push(p);
    if (s.state === 'upcoming') {
      out.kickoffs.set(p.playerId, s.kickoff);
      if (!out.deadline || s.kickoff < out.deadline) out.deadline = s.kickoff;
    }
  }
  return out;
}

// Another source says he is on bye: Sleeper's bye week, or his team has no row in a current weekly file that covers the league
// (a small top-N file leaves most teams out, so it proves nothing). No game in the scores list agrees with it then, and the
// plan treats him as it did before the clock existed. Shared with the Lineup tab so both screens say the same.
export const MIN_FILE_TEAMS = 26;
const coverageCache = new WeakMap();
function currentFileTeams(weekly) {
  if (!coverageCache.has(weekly)) {
    const rows = weekly.rows || [...(weekly.byPlayerId?.values() || [])];
    const stale = weekly.stalePositions || {};
    coverageCache.set(weekly, new Set(rows.filter((r) => !(r?.pos in stale)).map((r) => team(r?.team)).filter(Boolean)));
  }
  return coverageCache.get(weekly);
}
export function hasByeEvidence({ weekly = null, lineupWeek: lw = null } = {}, p) {
  if (p?.onBye) return true;
  if (!weekly || !p?.team) return false;
  if (!(weekly.week == null || lw == null || Number(weekly.week) === lw)) return false;
  const teams = currentFileTeams(weekly);
  return teams.size >= MIN_FILE_TEAMS && !teams.has(team(p.team));
}
const byeEvidence = (ctx, p) => hasByeEvidence({ weekly: ctx.weekly, lineupWeek: ctx.lineupWeek }, p);

const UNKNOWN_WARNING = 'Kick-off times unavailable: check Sleeper before changing.';
function clockWarning(chk) {
  if (chk.postponed.length) return `${chk.postponed.map((p) => p.name).join(' and ')}'s game looks postponed or delayed: check Sleeper before changing.`;
  if (chk.unknown.length) return UNKNOWN_WARNING;
  if (chk.noGame.length) return `No game found for ${chk.noGame.map((p) => p.name).join(' and ')} this week (bye?): check Sleeper before changing.`;
  return null;
}

// Fold a clock check into a finished suggestion: a deadline, or a warning that takes the "must" away.
function applyClock(action, chk, inP, outP) {
  const warn = clockWarning(chk);
  if (warn) {
    // No insisting without kick-off times (must: false), but the idea keeps its place in the plan: a failed fetch must not
    // push a real start/sit below every idea for later.
    action.rankAsMust = action.must;
    action.must = false;
    action.detail = `${action.detail} ${warn}`;
    action.why = [...(action.why || []), warn];
    action.clockUnknown = true;
    return action;
  }
  if (chk.deadline && chk.tentative.length) { // a placeholder time: no firm deadline, only a pointer
    action.detail = `${action.detail} Kick-off time is not final yet (around ${formatKickoff(chk.deadline)}): check Sleeper for the real time.`;
    return action;
  }
  if (chk.deadline) {
    action.deadline = chk.deadline.getTime();
    action.detail = `${action.detail} Make the change before ${formatKickoff(chk.deadline)}.`;
    const kIn = chk.kickoffs.get(inP?.playerId), kOut = chk.kickoffs.get(outP?.playerId);
    if (kIn && kOut && kIn > kOut) action.why = [...(action.why || []), `Late swap: ${inP.name} plays after ${outP.name}, but ${outP.name} locks first.`];
  }
  return action;
}

// One line, once, about who is locked and therefore left out of the suggestions.
function genLockNotice(ctx) {
  if (!ctx.lockedOut?.size) return [];
  const names = [...ctx.lockedOut.values()];
  const ids = [...ctx.lockedOut.keys()].sort().join(',');
  return [{
    key: `locked:${ctx.lineupWeek ?? ''}:${ids}`, category: 'lineup', horizon: 'now', must: false,
    title: `Too late to change: ${names.join(', ')}`,
    detail: `${names.join(' and ')}${names.length > 1 ? "'" : "'s"} game has started: locked in Sleeper, so no move involving ${names.length > 1 ? 'them' : 'him'} can be made this week.`,
    why: ['A locked player cannot leave a starting slot, and cannot be moved into one.'],
    nowImpact: 0.3, futureImpact: 0, cta: { label: 'Open lineup', view: 'lineup' },
  }];
}

// 1. Starting slots that nothing can fill (bye/injury holes) — free points lost.
function genUnfilledSlots(ctx) {
  if (!ctx.inSeason) return [];
  const opt = lineupOf(ctx);
  if (!opt) return [];
  const current = ctx.weekly && weeklyIsCurrent(ctx);
  const covered = current ? coveredPositions(ctx.weekly, [...ctx.myPlayers, ...ctx.opponentPlayers]) : new Set();
  const unknown = current ? noProjection(ctx, covered) : () => false;
  const idle = current ? cannotScore(ctx, covered) : (p) => !p.startable;
  // `at`: where the slot sits among the starters, to see who holds it in Sleeper right now.
  const holes = [...opt.starters.flatMap((s, at) => (s.player ? [] : [{ slot: s.slot, at }])), ...opt.starters.filter((s) => s.player && idle(s.player)).map((s) => ({ slot: s.slot, p: s.player }))];
  return holes.map(({ slot, p, at }, i) => {
    if (clockOn(ctx)) {
      if (p) {
        const chk = clockCheck(ctx, [p]);
        if (chk.locked.length) { ctx.lockedOut.set(p.playerId, p.name); return null; } // he cannot be taken out of the slot
      } else {
        // Whoever holds the slot in Sleeper now (an injured starter, say) cannot be taken out once his game has started.
        const holder = ctx.myPlayers.find((x) => x.playerId === (ctx.myRoster?.starters || [])[at]);
        if (holder && clockCheck(ctx, [holder]).locked.length) { ctx.lockedOut.set(holder.playerId, holder.name); return null; }
        // An empty slot: who could go in? Free agents who can fill it and have not locked.
        const cands = (ctx.freeAgents || []).filter((fa) => fa.startable && slotEligible(slot, fa.positions || []));
        if (cands.length && cands.every((fa) => clockCheck(ctx, [fa]).locked.length)) return null;
      }
    }
    const key = `slot:${slot}${p ? `:${p.name}` : holes.findIndex((h) => h.slot === slot && !h.p) < i ? `:${i}` : ''}`;
    if (p && unknown(p)) {
      return {
        key, must: false, category: 'lineup', horizon: 'now',
        title: `Check ${p.name}: no projection this week`,
        detail: `${p.name} is not in your weekly file (ranked past its end, or the name did not match), so nobody can compare him. Nobody else on your roster can start at ${slot}.`,
        why: ['He may well play; the file just does not say how much.'],
        nowImpact: 0.6, futureImpact: 0, cta: { label: 'Open lineup', view: 'lineup' },
      };
    }
    const fill = {
      key, must: !p || !satByChoice(p), category: 'lineup', horizon: 'now',
      title: `Fill your empty ${slot} slot`,
      detail: p
        ? `${p.name} ${whyIdle(p)}, and nobody else on your roster can start at ${slot}.`
        : `Nobody on your roster can start at ${slot} this week — that slot scores zero unless you add someone.`,
      why: ['An unfilled starting slot is the single most expensive thing on a roster.'],
      nowImpact: 1, futureImpact: 0, cta: { label: 'Find a free agent', view: 'freeagents' },
    };
    if (p && clockOn(ctx) && clockWarning(clockCheck(ctx, [p]))) { // keep the "must": he cannot score either way
      const chk = clockCheck(ctx, [p]);
      const warn = clockWarning(chk);
      return { ...fill, detail: `${fill.detail} ${warn}`, why: [...fill.why, warn], clockUnknown: true };
    }
    return fill;
  }).filter(Boolean);
}

// 2. Better player sitting on your bench than the one you have starting.
function genLineupSwaps(ctx) {
  if (!ctx.inSeason) return [];
  const opt = lineupOf(ctx);
  if (!opt) return [];
  const current = new Set(ctx.myRoster?.starters || []);
  if (!current.size) return [];

  if (clockOn(ctx)) { // what locks cost: a locked player the unconstrained lineup would move, named once
    const locked = lockedIdsOf(ctx);
    if (locked.size) {
      const free = lineupOf(ctx, { free: true });
      const freeIds = new Set(free.starters.filter((x) => x.player).map((x) => x.player.playerId));
      for (const p of ctx.myPlayers) {
        if (locked.has(p.playerId) && current.has(p.playerId) !== freeIds.has(p.playerId)) ctx.lockedOut.set(p.playerId, p.name);
      }
    }
  }

  const optimalIds = new Set(opt.starters.filter((s) => s.player).map((s) => s.player.playerId));
  const shouldStart = opt.starters.map((s) => s.player).filter((p) => p && !current.has(p.playerId));
  const shouldSit = ctx.myPlayers.filter((p) => current.has(p.playerId) && !optimalIds.has(p.playerId));
  const isWeekly = !!ctx.weekly;
  const covered = coveredPositions(ctx.weekly, [...ctx.myPlayers, ...ctx.opponentPlayers]);
  const gaps = !isWeekly || !weeklyIsCurrent(ctx) || !covered.size ? []
    : CORE_POSITIONS.filter((pos) => !covered.has(pos) && ctx.myPlayers.some((p) => current.has(p.playerId) && primaryPos(p) === pos));
  const missingFile = !gaps.length ? [] : [{
    key: `file:${gaps.join('')}:${ctx.lineupWeek ?? ''}`, category: 'lineup', horizon: 'now', must: true,
    title: `Your weekly rankings have no ${gaps.join(', ')}`,
    detail: `A file is missing. Your starters at ${gaps.join(', ')} who can play are left alone until you add it.`,
    why: ['Without a projection nobody can tell whether a better player sits on your bench.'],
    nowImpact: 1, futureImpact: 0, cta: { label: 'Open setup', view: 'setup' },
  }];
  if (!shouldStart.length) return missingFile;

  // An old weekly file: point-based advice waits for the new one, but a starter who cannot play is named anyway.
  const stale = isWeekly && !weeklyIsCurrent(ctx);
  const staleNote = !stale ? [] : [{
    key: `week:${ctx.lineupWeek}`, category: 'lineup', horizon: 'now', must: true,
    title: `Load your week ${ctx.lineupWeek} rankings`,
    detail: `Your weekly rankings are for week ${ctx.weekly.week}. Start and sit advice by projected points waits for the new file.`,
    why: ['Last week’s projections know nothing about this week’s byes, injuries and opponents.'],
    nowImpact: 1, futureImpact: 0, cta: { label: 'Open setup', view: 'setup' },
  }];
  const sortKey = (p) => (isWeekly ? (p.weekly?.rank ?? 99999) : (p.rank ?? 99999));
  shouldStart.sort((a, b) => sortKey(a) - sortKey(b));
  shouldSit.sort((a, b) => sortKey(b) - sortKey(a));

  const out = [...staleNote, ...missingFile];
  const idleNow = stale ? (p) => !p.startable : cannotScore(ctx, covered);
  const unknown = stale ? () => false : noProjection(ctx, covered);
  const byPoints = isWeekly && !stale;
  // The same pairs as the Lineup tab: whoever really gives up his spot.
  for (const { inP, outP } of pairLineupChanges(shouldStart, shouldSit, { starters: opt.starters, current: ctx.myRoster.starters }).slice(0, 4)) {
    if (!outP) {
      const chk = clockCheck(ctx, [inP]);
      if (chk.locked.length) { ctx.lockedOut.set(inP.playerId, inP.name); continue; }
      out.push(applyClock({
        key: `lineup:empty>${inP.playerId}:${ctx.week ?? ''}`, category: 'lineup', horizon: 'now', must: true,
        title: `Put ${inP.name} into your empty slot`,
        detail: `A starting slot is empty in Sleeper and ${inP.name} can fill it.`,
        why: ['An empty slot scores zero.'],
        nowImpact: 1, futureImpact: 0, cta: { label: 'Open lineup', view: 'lineup' },
      }, chk, inP, null));
      continue;
    }
    const idle = idleNow(outP);
    if (stale && !idle) continue;                                  // only who cannot play, until the new file is there
    if (byPoints && !idle && outP.weekly?.proj == null) continue; // his position is not in the weekly files: no comparison

    // Weekly sets are ranked by projected points, so the gap is stated in points —
    // which is what the recommendation actually rests on — rather than rank spots.
    let gap, detail, why;
    const noFile = byPoints && idle && inP.weekly?.proj == null && !covered.has(primaryPos(inP)); // only the season ranks can name a replacement
    if (byPoints && !noFile) {
      const a = inP.weekly?.proj, b = idle ? 0 : outP.weekly.proj;
      if (a == null || a <= b) continue;
      gap = a - b;
      const wk = ctx.weekly.week != null ? `week ${ctx.weekly.week}` : 'this week';
      detail = !idle ? `${inP.name} projects ${gap.toFixed(1)} more points in ${wk} and is currently on your bench.`
        : unknown(outP) ? `${outP.name} is not in your ${wk} file (ranked past its end, or the name did not match). ${inP.name} projects ${a.toFixed(1)} points and is on your bench.`
        : `${outP.name} ${whyIdle(outP)}. ${inP.name} projects ${a.toFixed(1)} points and is on your bench.`;
      why = unknown(outP) ? [`Without a projection for ${outP.name} nobody can compare the two: check him before kick-off.`]
        : idle ? [`If ${outP.name} does not play, his slot scores zero.`]
        : [`Your ${wk} projections have ${inP.name} at ${a.toFixed(1)} and ${outP.name} at ${b.toFixed(1)}.`];
      if (inP.weekly?.opponent) why.push(`${inP.name} draws ${inP.weekly.opponent}.`);
    } else {
      gap = (outP.rank ?? 300) - (inP.rank ?? 300);
      if (!idle && (gap <= 0 || ctx.oldRankings)) continue;
      detail = idle ? `${outP.name} ${whyIdle(outP)}. ${inP.name} can play, and is on your bench.`
        : `${inP.name} is ${gap} spots higher in the rankings assigned to this league and is currently on your bench.`;
      why = [`Your rankings have ${inP.name} at #${inP.rank ?? '—'} and ${outP.name} at #${outP.rank ?? '—'}.`];
    }
    const rw = realWorldNote(outP);
    if (rw) why.push(`${outP.name} is ${rw}.`);
    const chk = clockCheck(ctx, [inP, outP]);
    if (chk.locked.length) { for (const l of chk.locked) ctx.lockedOut.set(l.playerId, l.name); continue; } // impossible: say so once, below
    // The incoming player takes the outgoing one's slot; if that slot does not take his position this is a chain of moves.
    const slot = startingSlotsOf(ctx)[(ctx.myRoster?.starters || []).indexOf(outP.playerId)];
    const fits = !slot || slotEligible(slot, inP.positions || []);
    out.push(applyClock({
      key: `lineup:${outP.playerId}>${inP.playerId}`,
      category: 'lineup',
      horizon: 'now',
      title: unknown(outP) ? `Check ${outP.name}: no projection this week` : `Start ${inP.name} over ${outP.name}`,
      detail,
      why,
      // Insist only when he is ruled out; sat by the Cautious setting or missing from the file is advice, not a must.
      must: (idle && !satByChoice(outP) && !unknown(outP)) || (byPoints && !idle && gap >= 3),
      nowImpact: idle ? (unknown(outP) ? 0.7 : 1) : clamp(byPoints ? 0.55 + gap / 12 : 0.55 + gap / 120, 0, 1),
      futureImpact: 0,
      cta: { label: 'Open lineup', view: 'lineup' },
    }, chk, inP, outP));
    if (!fits && clockOn(ctx)) { // only with the clock on: a chain whose slots we cannot see is no sure thing
      const last = out[out.length - 1];
      const note = `${outP.name}'s ${slot} slot does not take ${inP.name}: this needs more than one move, so check the slots in Sleeper.`;
      last.must = false; last.detail = `${last.detail} ${note}`; last.why = [...last.why, note];
    }
  }
  return out;
}

// 3a. Redraft, with this week's file: the free player who lifts this week's lineup most. The rule of the
// Lineup tab, one player a week. In replayed seasons it was the most useful weekly job. Below one point it
// only costs moves. Kick-offs as on the Lineup tab: a free player whose game started cannot help, locked
// starters keep their slots, locked bench players stay out, and a locked player is never the one to drop.
export const PICKUP_MIN_GAIN = 1;
function genWeeklyPickup(ctx) {
  const proj = (p) => p?.weekly?.proj ?? 0;
  const free = ctx.freeAgents
    .map((p) => ({ ...p, weekly: ctx.weekly.byPlayerId?.get(p.playerId) ?? null }))
    .filter((p) => proj(p) >= PICKUP_MIN_GAIN && !clockCheck(ctx, [p]).locked.length);
  const slots = ctx.league?.roster_positions || [];
  if (!free.length || !slots.length) return [];
  const lockedIds = lockedIdsOf(ctx);
  const locked = lockedIds.size ? { ids: lockedIds, current: ctx.myRoster.starters || [] } : null;
  const rankOf = weeklyOrder(ctx.weekly, [...ctx.myPlayers, ...free], ctx.myRoster.starters);
  const [best] = findPickupUpgrades(ctx.myPlayers, free, slots, { rankOf, gainOf: (fa, out) => proj(fa) - proj(out), limit: 1, locked });
  if (!best || best.gain < PICKUP_MIN_GAIN) return [];
  const { player, displaced, gain, lineup } = best;
  // Everybody else the pickup has to move (a receiver pushed from FLEX to WR to make room): each locks at his own kick-off.
  // When the add can simply take the slot of the starter who goes out, nobody else needs to move, whatever slots the optimizer
  // happened to hand out (same starters, same points).
  const slotOf = (lu) => new Map(lu.starters.filter((s) => s.player).map((s) => [s.player.playerId, s.slot]));
  const before = slotOf(optimizeLineup(ctx.myPlayers, slots, { rankOf, locked })), after = slotOf(lineup);
  const direct = !!displaced && before.has(displaced.playerId) && slotEligible(before.get(displaced.playerId), player.positions);
  const moved = direct ? [] : ctx.myPlayers.filter((p) => p !== displaced
    && (before.has(p.playerId) || after.has(p.playerId)) && before.get(p.playerId) !== after.get(p.playerId));
  const parked = new Set([...(ctx.myRoster.taxi || []), ...(ctx.myRoster.reserve || [])]); // they use no bench spot
  const full = ctx.myPlayers.filter((p) => !parked.has(p.playerId)).length >= slots.length;
  const drop = full && !ctx.oldRankings ? dropCandidate(lineup, new Set([...parked, ...lockedIds])) : null;
  const droppable = lineup.bench.filter((p) => !parked.has(p.playerId)); // a locked one among them cannot go
  const points = Math.max(1, Math.round(gain));
  // A healthy starter without a projection most likely plays (a name the file did not match, a short file): the gain is
  // unknown, not the free player's whole projection. Only Sleeper's bye week or a full current file proves he scores nothing.
  const unsure = !!displaced && displaced.startable && displaced.weekly?.proj == null && !byeEvidence(ctx, displaced);
  const gainText = unsure ? `${displaced.name} has no projection in your file, so the gain is unknown: check him first.`
    : `about ${points} point${points === 1 ? '' : 's'} more.`;
  const dropText = drop ? ` Drop: ${drop.name}.`
    : full && droppable.length && droppable.every((p) => lockedIds.has(p.playerId)) ? ' Your roster is full and nobody on your bench can be dropped before their game: pick someone whose game has not started.'
    : full && ctx.oldRankings ? ' Your roster is full: decide yourself whom to drop, the season list is too old to name one.'
    : full ? ' Your roster is full: pick someone to drop.' : ' You have a free spot.';
  const why = ['Free in this league. Sleeper may ask for a waiver claim instead of an instant add.'];
  const rw = realWorldNote(player);
  if (rw) why.push(`${player.name} is ${rw}.`);
  const action = {
    key: `fa:${player.playerId}`,
    category: 'freeagent',
    horizon: 'now',
    title: `Add ${player.name} (${primaryPos(player)})`,
    detail: `Would start for you this week${displaced ? ` instead of ${displaced.name}` : ''}: ${gainText}${dropText}`,
    why,
    must: !unsure && gain >= 3,
    nowImpact: clamp(0.55 + gain / 12),
    futureImpact: 0,
    cta: { label: 'Open lineup', view: 'lineup' },
  };
  // The deadline is the first kick-off among everybody the transaction touches: Sleeper neither moves nor drops a locked player.
  return [applyClock(action, clockCheck(ctx, [player, displaced, ...moved, drop].filter(Boolean)), player, displaced)];
}

// 3. A free agent clearly better than someone you're currently starting.
function genFreeAgents(ctx) {
  if (!ctx.freeAgents.length) return [];
  if (ctx.inSeason && !ctx.isDynasty && ctx.weekly && weeklyIsCurrent(ctx)) return genWeeklyPickup(ctx);
  if (ctx.oldRankings) return []; // an add means a drop: not on a list too old to act on (Home says so)
  const starters = new Set(ctx.myRoster?.starters || []);
  const startingPlayers = ctx.myPlayers.filter((p) => starters.has(p.playerId));
  // A locked starter cannot be replaced this week: he is no incumbent for an add that is meant to help now.
  const open = startingPlayers.filter((p) => !clockCheck(ctx, [p]).locked.length);
  const pool = startingPlayers.length ? open : ctx.myPlayers;

  const worstByPos = new Map();
  for (const p of pool) {
    const pos = primaryPos(p);
    if (!CORE_POSITIONS.includes(pos) || p.rank == null) continue; // no rank: nothing to compare
    const cur = worstByPos.get(pos);
    if (!cur || (p.rank ?? 99999) > (cur.rank ?? 99999)) worstByPos.set(pos, p);
  }

  const out = [];
  const seenPos = new Set();
  for (const fa of ctx.freeAgents) {
    const pos = primaryPos(fa);
    if (!CORE_POSITIONS.includes(pos) || seenPos.has(pos)) continue;
    const incumbent = worstByPos.get(pos);
    if (!incumbent || fa.rank == null || !fa.startable) continue;
    const chk = clockCheck(ctx, [fa]);
    if (chk.locked.length) continue; // his game has started: he cannot be started this week, so adding him now helps nothing
    const gap = (incumbent.rank ?? 99999) - fa.rank;
    if (gap < 15) continue;
    // With this week's projections at hand, "win now" means more points this week.
    const proj = ctx.weekly?.byPlayerId?.get(fa.playerId)?.proj;
    const soon = !ctx.weekly || (proj != null && proj > (incumbent.weekly?.proj ?? 0));
    if (!soon && !ctx.isDynasty) continue;
    seenPos.add(pos);

    const why = [`Free agent at #${fa.rank} in your rankings vs ${incumbent.name} at #${incumbent.rank ?? '—'}.`];
    const rw = realWorldNote(fa);
    if (rw) why.push(`Real-world: ${rw}.`);
    const mk = marketNote(fa);
    if (mk) why.push(`Market: ${mk}.`);

    const young = fa.age != null && fa.age <= 25;
    const warn = clockWarning(chk);
    if (warn) why.push(warn);
    out.push({
      key: `fa:${fa.playerId}`,
      category: 'freeagent',
      horizon: !soon ? 'future' : ctx.isDynasty && young ? 'both' : 'now',
      title: `Add ${fa.name} (${pos})`,
      detail: `Available right now and ${gap} spots better than your weakest starting ${pos}.${warn ? ` ${warn}` : ''}`,
      must: false,
      why,
      nowImpact: soon ? clamp(0.5 + gap / 150, 0, 1) : 0,
      futureImpact: ctx.isDynasty && young ? 0.55 : 0.1,
      cta: { label: 'Open free agents', view: 'freeagents' },
    });
    if (out.length >= 2) break;
  }
  return out;
}

// 4. A starting position where your group is among the weakest in the league.
function genPositionalWeakness(ctx) {
  const targets = starterTargets(ctx.league?.roster_positions);
  const byRosterId = new Map();
  for (const p of ctx.opponentPlayers) {
    if (!byRosterId.has(p.rosterId)) byRosterId.set(p.rosterId, []);
    byRosterId.get(p.rosterId).push(p);
  }
  if (!byRosterId.size) return [];
  if (!ctx.myPlayers.some((p) => p.lifetimeValue != null)) return []; // no values, no verdict

  const groupValue = (players, pos, need) => players
    .filter((p) => primaryPos(p) === pos && p.lifetimeValue != null)
    .sort((a, b) => b.lifetimeValue - a.lifetimeValue)
    .slice(0, Math.max(1, Math.ceil(need)))
    .reduce((s, p) => s + p.lifetimeValue, 0);

  const out = [];
  for (const pos of CORE_POSITIONS) {
    const need = targets[pos] || 0;
    if (need <= 0) continue;
    const mine = groupValue(ctx.myPlayers, pos, need);
    const others = [...byRosterId.values()].map((list) => groupValue(list, pos, need));
    if (others.length < 3) continue;
    const worseThanMe = others.filter((v) => v <= mine).length;
    const place = others.length + 1 - worseThanMe; // 1 = best in league
    const total = others.length + 1;
    if (place <= Math.ceil(total * 0.65)) continue; // only flag genuine bottom-third holes

    const weakness = clamp((place - total * 0.65) / (total * 0.35), 0, 1);
    out.push({
      key: `need:${pos}`,
      category: 'need',
      horizon: 'both',
      title: `Upgrade at ${pos}`,
      detail: `Your ${pos} group ranks ${ordinal(place)} of ${total} in this league by Lifetime Value (${fmtLV(mine)}).`,
      why: [
        `This league starts about ${need % 1 ? need.toFixed(1) : need} ${pos}${need > 1 ? 's' : ''} every week, so this is a lineup hole, not a bench problem.`,
        'Structural holes cost you now and keep costing you until you fix them.',
      ],
      nowImpact: clamp(0.45 + weakness * 0.5, 0, 1),
      futureImpact: clamp(0.5 + weakness * 0.45, 0, 1),
      cta: { label: 'Open trade finder', view: 'tradefinder' },
    });
  }
  return out;
}

// 5. Your players the public rates higher than your rankings do — sell into strength.
function genSellHigh(ctx) {
  if (!Number.isFinite(ctx.arbThreshold)) return [];
  const chips = ctx.myPlayers
    .filter((p) => p.arbDelta != null && p.arbDelta <= -ctx.arbThreshold)
    .sort((a, b) => a.arbDelta - b.arbDelta)
    .slice(0, 2);

  return chips.map((p) => {
    const why = [`The public ranks ${p.name} about ${-p.arbDelta} spots higher than your own rankings do.`];
    const mk = marketNote(p);
    if (mk) why.push(`Market: ${mk}.`);
    if (p.lifetimeValueChange != null) {
      why.push(`Your model has him ${p.lifetimeValueChange >= 0 ? 'up' : 'down'} ${Math.abs(Math.round(p.lifetimeValueChange))} LV recently.`);
    }
    const rising = (p.consensus?.trend || 0) > 0;
    return {
      key: `sell:${p.playerId}`,
      playerId: p.playerId,
      pos: primaryPos(p),
      category: 'sell',
      horizon: ctx.isDynasty ? 'both' : 'now',
      title: `Sell ${p.name} while the market is high`,
      detail: `You value him at LV ${fmtLV(p.lifetimeValue)}; the public values him more. That gap is free profit in a trade.`,
      why,
      nowImpact: 0.4,
      futureImpact: clamp(0.7 + (rising ? 0.15 : 0), 0, 1),
      cta: { label: 'Open trade finder', view: 'tradefinder' },
    };
  });
}

// 6. Opponents' players your rankings like more than the public does — buy the dip.
function genBuyLow(ctx) {
  if (!Number.isFinite(ctx.arbThreshold)) return [];
  const myTop = Math.max(0, ...ctx.myPlayers.map((p) => p.lifetimeValue || 0));
  const targets = ctx.opponentPlayers
    .filter((p) => p.arbDelta != null && p.arbDelta >= ctx.arbThreshold && p.lifetimeValue != null)
    .filter((p) => p.lifetimeValue <= myTop * 1.5) // has to be somewhere near affordable
    .sort((a, b) => b.arbDelta - a.arbDelta)
    .slice(0, 2);

  return targets.map((p) => {
    const why = [`Your rankings have ${p.name} about ${p.arbDelta} spots higher than the public does.`];
    const mk = marketNote(p);
    if (mk) why.push(`Market: ${mk}.`);
    const rw = realWorldNote(p);
    if (rw) why.push(`Real-world: ${rw}.`);
    const young = p.age != null && p.age <= 25;
    const cooling = (p.consensus?.trend || 0) < 0;
    return {
      key: `buy:${p.playerId}`,
      playerId: p.playerId,
      pos: primaryPos(p),
      category: 'buy',
      horizon: ctx.isDynasty && young ? 'future' : 'both',
      title: `Buy low on ${p.name}${p.owner ? ` from ${p.owner}` : ''}`,
      detail: `LV ${fmtLV(p.lifetimeValue)} on your board${cooling ? ', and public value is falling' : ''} — you'd be paying the market's price, not yours.`,
      why,
      nowImpact: 0.5,
      futureImpact: clamp(0.65 + (young ? 0.2 : 0) + (cooling ? 0.1 : 0), 0, 1),
      cta: { label: 'Open trade finder', view: 'tradefinder' },
    };
  });
}

// 7. Dynasty only: valuable players past their positional age cliff, still holding value.
function genAgingAssets(ctx) {
  if (!ctx.isDynasty) return [];
  const aging = ctx.myPlayers
    .filter((p) => {
      const pos = primaryPos(p);
      const cliff = AGE_CLIFF[pos];
      return cliff != null && p.age != null && p.age >= cliff && (p.lifetimeValue || 0) > 0;
    })
    .filter((p) => (p.lifetimeValueChange || 0) > 0 || (p.consensus?.trend || 0) > 0)
    .sort((a, b) => (b.lifetimeValue || 0) - (a.lifetimeValue || 0))
    .slice(0, 2);

  return aging.map((p) => {
    const pos = primaryPos(p);
    const why = [
      `${pos}s typically fall off around ${AGE_CLIFF[pos]}; he's ${p.age}.`,
      'His value is still rising, which is exactly when a dynasty seller should move.',
    ];
    const mk = marketNote(p);
    if (mk) why.push(`Market: ${mk}.`);
    return {
      key: `age:${p.playerId}`,
      playerId: p.playerId,
      pos: primaryPos(p),
      category: 'age',
      horizon: 'future',
      title: `Move ${p.name} before the age cliff`,
      detail: `Age ${p.age} ${pos} carrying LV ${fmtLV(p.lifetimeValue)}. In dynasty you want to be a year early, not a year late.`,
      why,
      nowImpact: ctx.posture.key === 'contending' ? 0.05 : 0.2,
      futureImpact: 0.95,
      cta: { label: 'Open trade finder', view: 'tradefinder' },
    };
  });
}

// 8. Roster hygiene: a long-term injury eating a bench spot when IR is open.
function genRosterHygiene(ctx) {
  const set = ctx.league?.settings || {};
  // Sleeper keeps IR slots in the settings, not in roster_positions.
  const irSlots = Number(set.reserve_slots) || (ctx.league?.roster_positions || []).filter((s) => s === 'IR').length;
  const allowed = new Set(['IR', 'PUP', ...((set.reserve_allow_out ?? 1) ? ['Out'] : []), ...((set.reserve_allow_na ?? 1) ? ['NA'] : []), ...((set.reserve_allow_sus ?? 1) ? ['Sus'] : [])]);
  if (!irSlots) return [];
  const onIr = new Set(ctx.myRoster?.reserve || []);
  if (onIr.size >= irSlots) return [];

  const stashable = ctx.myPlayers
    .filter((p) => !onIr.has(p.playerId) && allowed.has(p.injuryStatus))
    .sort((a, b) => (a.rank ?? 99999) - (b.rank ?? 99999))
    .slice(0, 1);

  return stashable.map((p) => ({
    key: `ir:${p.playerId}`,
    category: 'hygiene',
    horizon: 'now',
    title: `Move ${p.name} to IR`,
    detail: `He's listed ${p.injuryStatus} and you have an open IR slot — parking him frees a bench spot for free.${
      clockCheck(ctx, [p]).locked.length ? ` His game has started, so Sleeper may refuse the move until it is over.` : ''}`,
    why: ['Costs you nothing and buys a roster spot you can use on a waiver add.'],
    nowImpact: 0.62,
    futureImpact: 0.15,
    cta: { label: 'Open free agents', view: 'freeagents' },
  }));
}
