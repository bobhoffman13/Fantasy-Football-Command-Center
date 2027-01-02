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

import { adviceContext, leagueAdvice, rosterRoom, clockCheck, weeklyIsCurrent, primaryPos, lateKey } from './advice.js';
import { swapTitle, swapSteps, whyIdle, holeText, pickupText, clockWarning, roomText, costText, ifOutTitle, ifOutLines } from './advicetext.js';
import { formatKickoff } from './gameclock.js';
import { lineupsOn, seasonOver } from './lineup.js';
import { MIN_GAP } from './rosterrank.js';
import { starterTargets } from './draftstrategy.js';
import { computeArbitrage } from './tradevalue.js';

export { PICKUP_MIN_GAIN, MIN_FILE_TEAMS, hasByeEvidence } from './advice.js';

const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const CORE_POSITIONS = ['QB', 'RB', 'WR', 'TE'];

// Age at which a position's dynasty value typically starts falling off a cliff.
const AGE_CLIFF = { RB: 27, WR: 29, TE: 30, QB: 34 };

// At most this many actions from any one category, so the plan can't become five
// variations of "make a trade" while an empty lineup slot goes unmentioned.
const MAX_PER_CATEGORY = 2;
// A free player ranked below this on the season list is no reason to change a roster, whatever the gap.
const LIST_ADD_RANK = 250;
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
    myPlayers = [], opponentPlayers = [], nflState = null,
    isSnoozed = () => false, planSize = PLAN_SIZE, oldRankings = false,
  } = input || {};

  const inSeason = lineupsOn(league, nflState);
  const week = nflState?.display_week != null ? Number(nflState.display_week) : null;
  const playoffSpots = Number(league?.settings?.playoff_teams) || 6;

  const posture = leaguePosture({ isDynasty, standings, myOwnerId, playoffSpots, week, inSeason,
    playoffWeekStart: Number(league?.settings?.playoff_week_start) || 15,
    gamesPerWeek: Number(league?.settings?.league_average_match) === 1 ? 2 : 1 });

  // A redraft league that is over: nobody plays with these rosters again. In a dynasty league they are next year's.
  if (!isDynasty && seasonOver(league, nflState)) {
    return { posture: { ...posture, label: 'Season over', detail: 'This league has played its final. Nothing to do before the next draft.' }, actions: [], candidates: 0, moreLineup: 0, over: true };
  }
  if (!myRoster || !myPlayers.length) return { posture, actions: [], candidates: 0, moreLineup: 0 };

  // Arbitrage is only meaningful across the whole league pool, and only when both a
  // Lifetime Value and a public value exist. Mutates arbDelta onto the players.
  const arbThreshold = computeArbitrage([...myPlayers, ...opponentPlayers]);

  const ctx = { ...adviceContext(input), posture, arbThreshold };
  ctx.advice = leagueAdvice(ctx); // who starts, who is picked up, what if: decided there, worded here

  // Sleeper sends 99 (or 0) when a league has no trade deadline.
  const deadline = Number(league?.settings?.trade_deadline) || 0;
  const tradesOpen = nflState?.season_type !== 'regular' || !(deadline > 0 && deadline < 99 && week != null && week > deadline);
  // Buying and selling compare your list's values with the market's: an old list invents the difference.
  const needs = tradesOpen && !oldRankings ? genPositionalWeakness(ctx) : [];
  const weak = new Set(needs.map((c) => c.key));
  const candidates = [
    ...genUnfilledSlots(ctx),
    ...genLineupSwaps(ctx),
    ...genIfOut(ctx),
    ...genFreeAgents(ctx),
    ...needs,
    // Never sell at a position the same plan calls too thin.
    ...(tradesOpen && !oldRankings ? [...genSellHigh(ctx), ...genAgingAssets(ctx)].filter((c) => !weak.has(`need:${c.pos}`)) : []),
    ...(tradesOpen && !oldRankings ? genBuyLow(ctx) : []),
    ...genRosterHygiene(ctx),
    ...genLockNotice(ctx),
  ].filter(Boolean);

  for (const c of candidates) {
    c.score = posture.wNow * clamp(c.nowImpact ?? 0) + posture.wFuture * clamp(c.futureImpact ?? 0)
      + (c.must || c.rankAsMust ? 1 : 0); // points for this week come before every idea for later
    c.guardrail = c.guardrail || guardrailFor(c, posture);
  }

  const live = candidates.filter((c) => !isSnoozed(c.key));
  live.sort((a, b) => b.score - a.score);

  // Cap per category so the plan stays varied.
  const pick = (from) => {
    const perCategory = new Map(), out = [];
    const named = new Set(); // one line per player
    for (const c of from) {
      if (c.playerId && named.has(c.playerId)) continue;
      const n = perCategory.get(c.category) || 0;
      if (n >= MAX_PER_CATEGORY && !c.must && !c.rankAsMust) continue;
      if (c.playerId) named.add(c.playerId);
      perCategory.set(c.category, n + 1);
      out.push(c);
      if (out.length >= planSize) break;
    }
    return out;
  };
  let pool = live, picked = pick(pool);
  // A free player who is cover for a questionable starter as well: that line says everything, a second one would only repeat it.
  // Not once the news is in: then the cover is worth it only if he is out, the add for its own sake in any case.
  const isTwice = (c) => c.category === 'freeagent' && picked.some((x) => x.category === 'ifout' && x.adds && x.adds === c.adds);
  while (picked.some(isTwice)) { const twice = picked.filter(isTwice); pool = pool.filter((c) => !twice.includes(c)); picked = pick(pool); }

  // In a dynasty league the whole point is that the long term isn't ignored, so if the
  // top 5 came out entirely win-now, swap the weakest one for the best future action.
  if (isDynasty && picked.length === planSize && !picked.some((c) => c.horizon !== 'now')) {
    const bestFuture = pool.find((c) => c.horizon !== 'now' && !picked.includes(c) && !isTwice(c));
    if (bestFuture) picked.splice(planSize - 1, 1, bestFuture);
  }

  picked.forEach((c, i) => { c.rank = i + 1; });
  // Lineup changes the plan has no room for: the Lineup tab has them all, and Home says how many.
  const moreLineup = live.filter((c) => c.category === 'lineup' && /^(lineup|slot):/.test(c.key) && !picked.includes(c)).length;
  return { posture, actions: picked, candidates: live.length, moreLineup };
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
  const { late } = ctx.advice;
  if (!ctx.inSeason || !late.size) return [];
  const names = [...late.values()];
  return [{
    key: lateKey(ctx.lineupWeek, late), category: 'lineup', horizon: 'now', must: false,
    title: `Too late to change: ${names.join(', ')}`,
    detail: `${names.length > 1 ? `The games of ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} have` : `${names[0]}'s game has`} started: locked in Sleeper, so no move involving ${names.length > 1 ? 'them' : 'him'} can be made this week.`,
    why: ['A locked player cannot leave a starting slot, and cannot be moved into one.'],
    nowImpact: 0.3, futureImpact: 0, cta: { label: 'Open lineup', view: 'lineup' },
  }];
}

// The lineup and pickup advice itself comes from lib/advice.js. Here it gets its words, its weight and its place in the plan.

// 1. Starting slots that nothing can fill (bye/injury holes) — free points lost.
function genUnfilledSlots(ctx) {
  if (!ctx.inSeason) return [];
  return ctx.advice.holes.map(({ key, slot, player: p, reason, clock }) => {
    if (reason === 'unknown') {
      return {
        key, must: false, category: 'lineup', horizon: 'now',
        title: `Check ${p.name}: no projection this week`,
        detail: holeText({ slot, player: p, reason }),
        why: ['He may well play; the file just does not say how much.'],
        nowImpact: 0.6, futureImpact: 0, cta: { label: 'Open lineup', view: 'lineup' },
      };
    }
    const fill = {
      key, must: reason !== 'byChoice', category: 'lineup', horizon: 'now',
      title: p ? `Replace ${p.name} at ${slot}` : `Fill your empty ${slot} slot`,
      detail: holeText({ slot, player: p, reason }),
      why: ['An unfilled starting slot is the single most expensive thing on a roster.'],
      nowImpact: 1, futureImpact: 0, cta: { label: 'Find a free agent', view: 'freeagents' },
    };
    const warn = clockWarning(clock); // keep the "must": he cannot score either way
    return warn ? { ...fill, detail: `${fill.detail} ${warn}`, why: [...fill.why, warn], clockUnknown: true } : fill;
  });
}

// 2. Better player sitting on your bench than the one you have starting.
function genLineupSwaps(ctx) {
  if (!ctx.inSeason) return [];
  const { changes, gaps, held, stale, byPoints } = ctx.advice;
  const out = [];
  const wk = ctx.weekly?.week != null ? `week ${ctx.weekly.week}` : 'this week';
  // An old weekly file: point-based advice waits for the new one, but a starter who cannot play is named anyway.
  if (stale && (changes.length || held.oldWeek)) {
    out.push({
      key: `week:${ctx.lineupWeek}`, category: 'lineup', horizon: 'now', must: true,
      title: `Load your week ${ctx.lineupWeek} rankings`,
      detail: `Your weekly rankings are for week ${ctx.weekly.week}. Start and sit advice by projected points waits for the new file.`,
      why: ['Last week’s projections know nothing about this week’s byes, injuries and opponents.'],
      nowImpact: 1, futureImpact: 0, cta: { label: 'Open setup', view: 'setup' },
    });
  }
  if (gaps.length) {
    out.push({
      key: `file:${gaps.join('')}:${ctx.lineupWeek ?? ''}`, category: 'lineup', horizon: 'now', must: true,
      title: `Your weekly rankings have no ${gaps.join(', ')}`,
      detail: `A file is missing. Your starters at ${gaps.join(', ')} who can play are left alone until you add it.`,
      why: ['Without a projection nobody can tell whether a better player sits on your bench.'],
      nowImpact: 1, futureImpact: 0, cta: { label: 'Open setup', view: 'setup' },
    });
  }
  for (const job of changes) {
    const { in: inP, out: outP, reason, compare, gain, clock } = job;
    if (reason === 'empty') {
      out.push(applyClock({
        key: job.key, category: 'lineup', horizon: 'now', must: true, title: swapTitle(job),
        detail: [`A starting slot is empty in Sleeper and ${inP.name} can fill it.`, swapSteps(job)].filter(Boolean).join(' '),
        why: ['An empty slot scores zero.'],
        nowImpact: 1, futureImpact: 0, cta: { label: 'Open lineup', view: 'lineup' },
      }, clock, inP, null));
      continue;
    }
    let detail, why;
    if (compare === 'points') {
      const a = inP.weekly.proj;
      detail = reason === 'better' ? `${inP.name} projects ${gain.toFixed(1)} more points in ${wk} and is currently on your bench.`
        : reason === 'unknown' ? `${outP.name} is not in your ${wk} file (ranked past its end, or the name did not match). ${inP.name} projects ${a.toFixed(1)} points and is on your bench.`
        : `${outP.name} ${whyIdle(outP)}. ${inP.name} projects ${a.toFixed(1)} points and is on your bench.`;
      why = reason === 'unknown' ? [`Without a projection for ${outP.name} nobody can compare the two: check him before kick-off.`]
        : reason === 'better' ? [`Your ${wk} projections have ${inP.name} at ${a.toFixed(1)} and ${outP.name} at ${outP.weekly.proj.toFixed(1)}.`]
        : [`If ${outP.name} does not play, his slot scores zero.`];
      if (inP.weekly?.opponent) why.push(`${inP.name} draws ${inP.weekly.opponent}.`);
    } else {
      detail = reason === 'better' ? `${inP.name} is ${gain} spots higher in the rankings assigned to this league and is currently on your bench.`
        : `${outP.name} ${whyIdle(outP)}. ${inP.name} can play, and is on your bench${compare === null ? ', but has no projection in your file' : ''}.`;
      why = [`Your rankings have ${inP.name} at #${inP.rank ?? '—'} and ${outP.name} at #${outP.rank ?? '—'}.`];
    }
    const steps = swapSteps(job);
    if (steps) { detail = `${detail} ${steps}`; why.unshift(`${outP.name}'s ${job.slot} slot does not take ${inP.name}, so somebody moves over first.`); }
    const rw = realWorldNote(outP);
    if (rw) why.push(`${outP.name} is ${rw}.`);
    out.push(applyClock({
      key: job.key, category: 'lineup', horizon: 'now', title: swapTitle(job), detail, why,
      // Insist only when he is ruled out; sat by the Cautious setting or missing from the file is advice, not a must.
      must: job.insist,
      nowImpact: reason === 'unknown' ? 0.7 : reason !== 'better' ? 1 : clamp(byPoints ? 0.55 + gain / 12 : 0.55 + gain / 120, 0, 1),
      futureImpact: 0,
      cta: { label: 'Open lineup', view: 'lineup' },
    }, clock, inP, outP));
  }
  return out;
}

// 2b. A questionable starter: what happens if he is ruled out, and whether somebody has to be added before the news.
function genIfOut(ctx) {
  // Only where there is something to do: now, or when the news comes.
  return ctx.advice.ifOut.filter((job) => job.in || job.acquire || job.better).map((job) => {
    const t = ifOutLines(job, ctx.now), { player: q, in: a, acquire, clock } = job;
    const covered = !!a && !(job.alsoFor && !job.both && !job.helped);
    const size = ctx.advice.byPoints ? (q.weekly?.proj ?? 0) : 8;
    return {
      key: job.key, category: 'ifout', horizon: 'now', must: false, playerId: `ifout:${q.playerId}`, adds: job.newsRead ? undefined : acquire?.player.playerId, ask: { playerId: q.playerId, name: q.name }, // the owner may know before Sleeper does
      title: ifOutTitle(job),
      detail: [t.news, t.now && `Now: ${t.now}`, `If ${q.name} plays: ${t.active}`, `If not: ${t.out}`, clock.unknown.length || clock.postponed.length ? clockWarning(clock) : null].filter(Boolean).join(' '),
      why: [t.wait, acquire ? 'Free in this league. Sleeper may ask for a waiver claim instead of an instant add, and a claim is not decided at once.' : null].filter(Boolean),
      deadline: acquire?.clock.deadline?.getTime() ?? job.prepare?.by ?? job.actBy ?? undefined,
      nowImpact: clamp((job.newsRead ? 0.2 : covered && !job.prepare ? 0.35 : 0.6) + size / 60), futureImpact: 0,
      cta: { label: 'Open lineup', view: 'lineup' },
    };
  });
}

// 3a. With this week's file: the free player who lifts this week's lineup most, one a week. In replayed redraft seasons it was the
// most useful weekly job. In a dynasty league only when it is worth a claim: there the season list decides who belongs on the roster.
function genWeeklyPickup(ctx) {
  const { adds, byPoints } = ctx.advice, best = !byPoints ? null : ctx.isDynasty ? adds.find((u) => u.insist) || adds[0] : adds[0];
  if (!best) return [];
  const { player, out: displaced, gain, clock } = best;
  const why = ['Free in this league. Sleeper may ask for a waiver claim instead of an instant add.'];
  const rw = realWorldNote(player);
  if (rw) why.push(`${player.name} is ${rw}.`);
  // In a dynasty league the price belongs on the face of the card; in a redraft league the next weeks are all there is.
  const cost = costText(best, player);
  if (cost && !ctx.isDynasty) why.push(cost);
  const keeps = ctx.isDynasty && best.drop && player.rank != null && best.drop.rank - player.rank >= MIN_GAP; // worth more than this week
  if (keeps) why.push(`Your season list has ${player.name} ${best.drop.rank - player.rank} spots above ${best.drop.name} as well.`);
  return [applyClock({
    key: best.key, adds: player.playerId, category: 'freeagent', horizon: keeps ? 'both' : 'now',
    title: `Add ${player.name} (${primaryPos(player)})`,
    detail: [pickupText(best), cost && ctx.isDynasty ? cost : null, best.steps.length > 1 ? swapSteps(best) : null].filter(Boolean).join(' '),
    why, must: best.insist, nowImpact: clamp(0.55 + gain / 12), futureImpact: !keeps ? 0 : player.age != null && player.age <= 25 ? 0.55 : 0.1,
    cta: { label: 'Open lineup', view: 'lineup' },
  }, clock, player, displaced)];
}

// 3. A free agent clearly better than someone you're currently starting.
function genFreeAgents(ctx) {
  if (!ctx.freeAgents.length) return [];
  const weeklyPick = ctx.inSeason ? genWeeklyPickup(ctx) : [];
  if (ctx.inSeason && !ctx.isDynasty && ctx.weekly && weeklyIsCurrent(ctx)) return weeklyPick;
  if (ctx.oldRankings) return weeklyPick; // an add means a drop: not on a list too old to act on (Home says so)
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

  const out = [...weeklyPick];
  const seenPos = new Set();
  // Who goes for somebody else goes only once, and one free place is promised once: what the shared advice asks for comes first.
  const promised = new Map([...ctx.advice.adds, ...ctx.advice.ifOut.map((j) => j.acquire).filter(Boolean)].map((x) => [x.player.playerId, x]));
  const gone = new Set([...promised.values()].map((x) => x.drop?.playerId).filter(Boolean));
  let adds = [...promised.values()].filter((x) => x.room === 'open').length;
  for (const fa of ctx.freeAgents) {
    const pos = primaryPos(fa);
    if (!CORE_POSITIONS.includes(pos) || seenPos.has(pos)) continue;
    const incumbent = worstByPos.get(pos);
    if (!incumbent || fa.rank == null || fa.rank > LIST_ADD_RANK || !fa.startable) continue;
    const chk = clockCheck(ctx, [fa]);
    if (chk.locked.length) continue; // his game has started: he cannot be started this week, so adding him now helps nothing
    const gap = (incumbent.rank ?? 99999) - fa.rank;
    if (gap < 15) continue;
    // With this week's projections at hand, "win now" means more points this week.
    const proj = ctx.weekly?.byPlayerId?.get(fa.playerId)?.proj;
    const soon = !ctx.weekly || (proj != null && proj > (incumbent.weekly?.proj ?? 0));
    if (!soon && !ctx.isDynasty) continue;
    // Somebody has to go for him: when nobody who can go is ranked below him, he is no gain. Nobody who starts this week goes, unless
    // the free player starts in his place.
    const asked = promised.get(fa.playerId);
    const room = asked || rosterRoom(ctx, fa, { starts: ctx.advice.startIds, out: ctx.inSeason ? ctx.advice.pickups.find((u) => u.player.playerId === fa.playerId)?.out ?? null : incumbent, minGap: MIN_GAP, standBy: ctx.advice.standBy, adds, gone });
    if (room.room === 'nobody' || weeklyPick.some((a) => a.key === `fa:${fa.playerId}`)) continue;
    // Worth it beyond this week only when the one who goes is ranked below him.
    if (asked?.drop?.rank != null && asked.drop.rank - fa.rank < MIN_GAP) continue;
    if (!asked && room.room === 'open') adds++;
    if (room.drop) gone.add(room.drop.playerId);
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
      key: `fa:${fa.playerId}`, adds: fa.playerId,
      category: 'freeagent',
      horizon: !soon ? 'future' : ctx.isDynasty && young ? 'both' : 'now',
      title: `Add ${fa.name} (${pos})`,
      detail: `Available right now and ${gap} spots better than your weakest starting ${pos}. ${roomText(room)}${warn ? ` ${warn}` : ''}`,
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
