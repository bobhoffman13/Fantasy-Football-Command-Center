// This week's advice for one league: who starts, what happens if a questionable starter is ruled out, whom to pick up and whom to
// drop for it. The ONE place where that is decided. Home's plan, "This week" on Home, the Lineup tab, Free Agents and Roster Rank
// word it differently, but none of them decides anything of its own.
//
// The answers are data (players, slots, points, times), never sentences: lib/advicetext.js says them. Pure: callers pass the facts
// and `now`, so the same call a minute later can give another answer, and the open screens ask again at every boundary.
//
// What is never advised: a move Sleeper would refuse (a player whose game has started, who sits on IR or the taxi squad, or whose
// position does not fit the slot) and a drop that leaves a starting position without a player.
// What is never invented: odds that somebody plays, points a player would get in another role, a bid.

import { optimizeLineup, weeklyOrder, coveredPositions, lineupWeek, pairLineupChanges, slotEligible, findPickupUpgrades } from './lineup.js';
import { gameStatus } from './gameclock.js';
import { INACTIVES_BEFORE_MS, readAt } from './asof.js';
import { NON_STARTING_SLOTS } from '../data/constants.js';
import { normalizeTeam } from './teams.js';
import { dropPool, pickDrop, depthOf, requiredByPosition, MIN_GAP } from './rosterrank.js';

const CORE_POSITIONS = ['QB', 'RB', 'WR', 'TE'];
export const PICKUP_MIN_GAIN = 1; // points a week: less than that only costs a move
export const CLAIM_GAIN = 3;      // points a week that are worth a claim, or a start/sit change to insist on
const POOL_PER_POSITION = 6;      // the best few at each position decide; the 200th receiver never does

export const primaryPos = (p) => (p.positions || []).find((x) => CORE_POSITIONS.includes(x)) || (p.positions || [])[0] || '';
const projOf = (p) => p?.weekly?.proj ?? null;
const idsOf = (list) => new Set(list.filter(Boolean).map((p) => p.playerId));
const filled = (starters) => starters.filter((s) => s.player).map((s) => s.player);

// --- the facts ---------------------------------------------------------------------------
// input: { league, isDynasty, myRoster, myPlayers, opponentPlayers, freeAgents, weekly, nflState, now, oldRankings,
//   scores, scoresAt   this week's games and when they were fetched. undefined: no clock (between the seasons). null: they could not
//                      be had, so every kick-off is unknown.
//   injuriesAt,        when Sleeper's list of players was read
//   marks }            Map id -> { out, at }: what the owner knows and the list does not say yet
export function adviceContext(input) {
  const { league, isDynasty = false, myRoster = null, myPlayers = [], opponentPlayers = [], freeAgents = [], weekly = null, nflState = null,
    scores, scoresAt = null, now = Date.now(), oldRankings = false, injuriesAt = 0, marks = null } = input;
  return {
    league, isDynasty, myRoster, opponentPlayers, weekly, nflState, scores, scoresAt, now, oldRankings, injuriesAt,
    myPlayers: parkedOut(asMarked(myPlayers, marks, now), myRoster),
    freeAgents: asMarked(freeAgents, marks, now).map((p) => (weekly && !p.weekly ? { ...p, weekly: weekly.byPlayerId?.get(p.playerId) ?? null } : p)),
    inSeason: nflState?.season_type === 'regular', // 'post' is the NFL's playoffs: fantasy seasons are over
    week: nflState?.display_week != null ? Number(nflState.display_week) : null,
    lineupWeek: lineupWeek(nflState), // a day ahead of `week` on Tuesdays
  };
}

// Sleeper starts nobody from an IR or taxi slot, and dropping one of them frees no place on the bench.
export const parkedIds = (roster) => new Set([...(roster?.taxi || []), ...(roster?.reserve || [])]);
function parkedOut(players, roster) {
  const taxi = new Set(roster?.taxi || []), parked = parkedIds(roster);
  return !parked.size ? players : players.map((p) => (!parked.has(p.playerId) ? p
    : { ...p, startable: false, questionable: false, reason: taxi.has(p.playerId) ? 'Taxi squad' : 'IR slot' }));
}

// "Ruled out" or "playing", said by the owner: it counts until the week is over or the owner takes it back. A bye or an injury stays.
function asMarked(players, marks, now) {
  return !marks?.size ? players : players.map((p) => {
    const m = marks.get(p.playerId);
    if (!m || (!p.startable && !p.questionable)) return p;
    return m.out ? { ...p, startable: false, questionable: false, reason: `Out, you said so ${readAt(m.at, now)}` } : { ...p, startable: true, questionable: false, reason: '' };
  });
}

// --- the kick-off clock --------------------------------------------------------------------
// Sleeper locks a player when his own game kicks off: a locked starter cannot be taken out of a slot and a locked bench player
// cannot be put in. clockOn is false when the caller passed no scores at all (between the seasons).
export const clockOn = (ctx) => ctx.scores !== undefined;
const statusOf = (ctx, p) => gameStatus(ctx.scores, p.team, ctx.now, ctx.scoresAt);
const kickoffOf = (ctx, p) => { const s = clockOn(ctx) ? statusOf(ctx, p) : null; return s?.state === 'upcoming' ? s.kickoff.getTime() : null; };
export const startingSlotsOf = (ctx) => (ctx.league?.roster_positions || []).filter((s) => !NON_STARTING_SLOTS.has(s));

// What the clock says about a move that involves these players.
//   locked: players whose game has started (the move is impossible)
//   unknown: players whose game we cannot place (a warning, never a certainty)
//   deadline: Date of the first kick-off among the others, or null
export function clockCheck(ctx, players) {
  const out = { locked: [], unknown: [], noGame: [], postponed: [], tentative: [], deadline: null, kickoffs: new Map() };
  if (!clockOn(ctx)) return out;
  for (const p of players) {
    const s = statusOf(ctx, p);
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
export const clockUnsure = (chk) => !!(chk.postponed.length || chk.unknown.length || chk.noGame.length);

// Another source says he is on bye: Sleeper's bye week, or his team has no row in a current weekly file that covers the league
// (a small top-N file leaves most teams out, so it proves nothing). No game in the scores list agrees with it then, and the
// advice treats him as it did before the clock existed.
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
export const byeEvidence = (ctx, p) => hasByeEvidence({ weekly: ctx.weekly, lineupWeek: ctx.lineupWeek }, p);

// Players whose game has started: Sleeper will not move them in or out of a slot.
export function lockedIdsOf(ctx) {
  const ids = new Set();
  if (clockOn(ctx)) for (const p of ctx.myPlayers) if (statusOf(ctx, p).locked === true) ids.add(p.playerId);
  return ids;
}

// --- who can score ---------------------------------------------------------------------------
// Is the weekly file for the lineup that is due next?
export const weeklyIsCurrent = (ctx) => ctx.weekly.week == null || ctx.lineupWeek == null || Number(ctx.weekly.week) === ctx.lineupWeek;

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

// Three answers about a player who would hold a starting slot.
//   idle: out, on bye, or without a line in this week's projections although they cover his position: he scores nothing.
//   unknown: healthy and missing from the file although his team is in it: ranked past the file's end, or the name did not match.
//     He most likely plays. Say so and do not insist. (A file without teams cannot tell a bye apart: then he counts as idle.)
//   byChoice: sat by the owner's own Cautious setting (Questionable), not ruled out.
function judgeOf(ctx) {
  const current = !!ctx.weekly && weeklyIsCurrent(ctx);
  const covered = ctx.weekly ? coveredPositions(ctx.weekly, [...ctx.myPlayers, ...ctx.opponentPlayers]) : new Set();
  const missing = (p) => current && p.startable && projOf(p) == null && covered.has(primaryPos(p));
  return {
    covered, current,
    stale: !!ctx.weekly && !current,
    byPoints: current,
    idle: (p) => !p.startable || missing(p),
    unknown: (p) => missing(p) && !!p.team && fileTeams(ctx.weekly).has(team(p.team)),
  };
}
export const satByChoice = (p) => !p.startable && !!p.questionable;

// --- the best lineup ---------------------------------------------------------------------------
const orderOf = (ctx, extra = []) => (ctx.weekly ? { rankOf: weeklyOrder(ctx.weekly, [...ctx.myPlayers, ...extra], ctx.myRoster?.starters) } : {});

// The best lineup Sleeper still allows: locked starters stay where they are and locked bench players stay out, so a suggestion
// never needs a locked player to move. { free: true } ignores locks (what we would do on Tuesday).
export function lineupOf(ctx, { free = false } = {}) {
  const slots = ctx.league?.roster_positions || [];
  if (!slots.length) return null;
  const o = orderOf(ctx), ids = free ? new Set() : lockedIdsOf(ctx);
  if (ids.size) o.locked = { ids, current: ctx.myRoster?.starters || [] };
  return optimizeLineup(startersFirst(ctx), slots, o);
}
function startersFirst(ctx) { // on a tie the current starter stays
  const now = new Set(ctx.myRoster?.starters || []);
  return [...ctx.myPlayers].sort((a, b) => now.has(b.playerId) - now.has(a.playerId));
}

// The fewest moves in Sleeper that bring `p` in when one of the slots in `free` is open: [{ player, from, to, index }], from null = the
// bench, in an order in which every move fits. Usually one; when the open slot does not take him, somebody moves over first. Players
// in `frozen` (their game has started) do not move. null when it cannot be done.
function movesInto(slots, line, free, p, byId, frozen) {
  const parent = new Map(free.map((i) => [i, null])), queue = [...free];
  for (const at of queue) {
    if (slotEligible(slots[at], p.positions || [])) {
      const moves = [];
      for (let to = at, who = p, from = null; to !== null; from = to, to = parent.get(to)) {
        // `who` goes into `to`; the one who holds it goes on towards the open slot.
        moves.push({ player: who, from: from === null ? null : slots[from], to: slots[to], index: to });
        who = byId.get(line[to]);
      }
      // Each holder leaves the slot the next one in the list takes.
      return moves.map((m, i) => ({ ...m, from: i ? slots[moves[i - 1].index] : null })).reverse();
    }
    line.forEach((id, i) => {
      if (parent.has(i) || !byId.has(id) || frozen.has(id) || !slotEligible(slots[at], byId.get(id).positions || [])) return;
      parent.set(i, at); queue.push(i);
    });
  }
  return null;
}
const applied = (line, steps, out) => { // the slots once these moves are made
  const next = line.map((id) => (id === out?.playerId ? '0' : id));
  for (const s of steps) next[s.index] = s.player.playerId;
  return next;
};
const openSlots = (line) => line.flatMap((id, i) => (!id || id === '0' ? [i] : []));
// Holds a slot and scores nothing in it. (Without a projection, but his team is in the file: he most likely plays.)
const holdsIdly = (judge, p) => judge.idle(p) && !judge.unknown(p);
// The slots that are free for somebody new: empty ones, and those of starters who cannot score, as long as Sleeper lets them go. stay: who
// does not move over for him: the locked ones, and those who cannot score anywhere.
function slotsFor(judge, line, byId, lockedIds) {
  const idly = line.filter((id) => byId.has(id) && holdsIdly(judge, byId.get(id)));
  return { open: line.flatMap((id, i) => (!byId.has(id) || (idly.includes(id) && !lockedIds.has(id)) ? [i] : [])), stay: new Set([...lockedIds, ...idly]) };
}

// --- the whole answer -----------------------------------------------------------------------------
// -> {
//   opt                 { starters: [{slot, player}], bench, unfilled }: the best lineup Sleeper still allows
//   changes: [{ key, in, out, slot, steps, reason, compare, gain, insist, clock }]
//       reason  'empty' the slot is empty · 'idle' out cannot score · 'byChoice' sat by the Cautious setting · 'unknown' no projection,
//               compare them yourself · 'better' more projected points, or ranked higher
//       compare 'points' | 'rank', gain in that unit; null: who comes in has no projection, the other one cannot score
//   holes: [{ key, slot, at, player, reason: 'empty'|'idle'|'byChoice'|'unknown', clock }]   slots nobody on the roster can fill; player holds
//               it in Sleeper and cannot score: when his game starts, the slot is locked
//   pickups: [{ key, player, slot, out, sits, gain, gainKnown, compare, insist, room, drop, dropCost, unpriced, standsFor, steps, moved, clock }]   best first,
//               each on its own. out: the starter he beats, sits: who leaves the slot for him (out, or somebody who cannot play)
//   ifOut: [{ key, player, slot, kickoff, newsDue, newsRead, in, steps, gain, actBy, better, prepare, alsoFor, both, bothSteps, helped, acquire, clock }]
//   lineup, startIds    Sleeper's lineup with the changes made, and who scores in it (the best lineup when none is set)
//   standBy: Map id -> the questionable starter he would replace: he goes last when a place is needed
//   late: Map id -> name   players whose game has started and who would otherwise have moved
//   held: { oldWeek, oldList, noComparison }   how many pairs nobody can judge, and why
//   gaps: [positions]   core positions the weekly file has no row for
//   stale, byPoints, lockedIds
// }
// The same words for the same locked players in the plan and on the card with all leagues: put away once, put away in both.
export const lateKey = (week, late) => `locked:${week ?? ''}:${[...late.keys()].sort().join(',')}`;

export function leagueAdvice(input) {
  const ctx = input.inSeason === undefined ? adviceContext(input) : input;
  const judge = judgeOf(ctx), lockedIds = lockedIdsOf(ctx), opt = lineupOf(ctx), late = new Map();
  const base = { opt, lockedIds, late, stale: judge.stale, byPoints: judge.byPoints, changes: [], holes: [], pickups: [], adds: [], ifOut: [], gaps: [],
    held: { oldWeek: 0, oldList: 0, noComparison: 0 }, lineup: opt?.starters || [],
    startIds: idsOf(filled(opt?.starters || [])), standBy: new Map() };
  if (!opt || !ctx.myRoster) return base;
  if (lockedIds.size) { // what locks cost: a locked player the unconstrained lineup would move
    const now = new Set(ctx.myRoster.starters || []), free = idsOf(filled(lineupOf(ctx, { free: true }).starters));
    for (const p of ctx.myPlayers) if (lockedIds.has(p.playerId) && now.has(p.playerId) !== free.has(p.playerId)) late.set(p.playerId, p.name);
  }
  const { changes, held, gaps, line } = changesOf(ctx, judge, opt, late, lockedIds);
  const holes = holesOf(ctx, judge, opt, late, line, lockedIds);
  const ifOut = ifOutOf(ctx, judge, line, lockedIds);
  const byId = new Map(ctx.myPlayers.map((p) => [p.playerId, p])), isSet = (ctx.myRoster.starters || []).length > 0;
  const startIds = !isSet ? base.startIds : new Set(line.filter((id) => byId.has(id) && !holdsIdly(judge, byId.get(id)))); // an idle one holds a slot, but starts for nobody
  const standBy = new Map(ifOut.filter((j) => j.in).map((j) => [j.in.playerId, j.player]));
  const pickups = pickupsOf(ctx, judge, line, startIds, lockedIds, standBy);
  const adds = addsOf(ctx, judge, line, holes, pickups, startIds, standBy, lockedIds);
  acquireFor(ctx, judge, line, startIds, ifOut, adds);
  for (const u of pickups) { // the same free player as cover and as a pickup: one answer to who goes for him
    const cover = ifOut.find((j) => j.acquire?.player === u.player)?.acquire;
    if (!cover) continue;
    const asked = u.insist; // as a cover he may cost less: that is asked for there, and does not make this a second request
    Object.assign(u, placed(ctx, u, cover));
    u.insist &&= asked;
  }
  const lineup = isSet ? startingSlotsOf(ctx).map((slot, i) => ({ slot, player: byId.get(line[i]) || null })) : opt.starters;
  return { ...base, lineup, startIds, standBy, changes, held, gaps, holes, ifOut, pickups, adds };
}

// Better players on the bench than the ones who start.
function changesOf(ctx, judge, opt, late, lockedIds) {
  const slots = startingSlotsOf(ctx), line = slots.map((_, i) => (ctx.myRoster.starters || [])[i] || '0');
  const held = { oldWeek: 0, oldList: 0, noComparison: 0 };
  const current = new Set(line.filter((id) => id !== '0'));
  const gaps = !judge.byPoints || !judge.covered.size ? []
    : CORE_POSITIONS.filter((pos) => !judge.covered.has(pos) && ctx.myPlayers.some((p) => current.has(p.playerId) && primaryPos(p) === pos));
  if (!(ctx.myRoster.starters || []).length) return { changes: [], held, gaps, line }; // no lineup to compare with

  const optimal = idsOf(filled(opt.starters));
  const sortKey = (p) => (ctx.weekly ? (p.weekly?.rank ?? 99999) : (p.rank ?? 99999));
  const comeIn = filled(opt.starters).filter((p) => !current.has(p.playerId)).sort((a, b) => sortKey(a) - sortKey(b));
  const goOut = ctx.myPlayers.filter((p) => current.has(p.playerId) && !optimal.has(p.playerId)).sort((a, b) => sortKey(b) - sortKey(a));

  const jobs = pairLineupChanges(comeIn, goOut, { starters: opt.starters, current: line }).map(({ inP, outP }) => {
    const stuck = clockCheck(ctx, [inP, outP].filter(Boolean)).locked;
    if (stuck.length) { for (const p of stuck) late.set(p.playerId, p.name); return null; } // impossible: said once, in `late`
    if (!outP) return { key: `lineup:empty>${inP.playerId}:${ctx.week ?? ''}`, in: inP, out: null, reason: 'empty', compare: null, gain: projOf(inP), insist: true };
    const idle = judge.idle(outP), unknown = judge.unknown(outP), choice = satByChoice(outP);
    if (!idle) { // both can play: only a current list says who is better
      if (judge.stale) { held.oldWeek++; return null; }
      if (!judge.byPoints && ctx.oldRankings) { held.oldList++; return null; }
    }
    // His position is in no file: only the season ranks can name a replacement, and only for somebody who cannot play.
    const noFile = judge.byPoints && idle && projOf(inP) == null && !judge.covered.has(primaryPos(inP));
    const points = judge.byPoints && !noFile;
    if (points && !idle && projOf(outP) == null) { held.noComparison++; return null; }
    // Whoever cannot score goes out for somebody who most likely plays, though no file says for how many points.
    if (points && idle && !unknown && judge.unknown(inP)) return { key: `lineup:${outP.playerId}>${inP.playerId}`, in: inP, out: outP, compare: null, gain: null, reason: choice ? 'byChoice' : 'idle', insist: !choice };
    const gain = points ? (projOf(inP) ?? 0) - (idle ? 0 : projOf(outP)) : (outP.rank ?? 300) - (inP.rank ?? 300);
    if (gain <= 0 && (points || !idle)) { held.noComparison++; return null; }
    return { key: `lineup:${outP.playerId}>${inP.playerId}`, in: inP, out: outP, compare: points ? 'points' : 'rank', gain,
      reason: unknown ? 'unknown' : choice ? 'byChoice' : idle ? 'idle' : 'better',
      insist: (idle && !choice && !unknown) || (points && !idle && gain >= CLAIM_GAIN) };
  }).filter(Boolean).sort((a, b) => b.insist - a.insist || (b.reason !== 'better') - (a.reason !== 'better') || b.gain - a.gain);

  // The moves, one change after the other: whoever follows the list from the top can make every one of them.
  const byId = new Map(ctx.myPlayers.map((p) => [p.playerId, p]));
  let next = line;
  const changes = jobs.map((job) => {
    const at = job.out ? [next.indexOf(job.out.playerId)] : openSlots(next);
    const steps = movesInto(slots, next, at, job.in, byId, lockedIds) || (job.out && movesInto(slots, next, openSlots(next), job.in, byId, lockedIds)) || [];
    const slot = job.out ? slots[line.indexOf(job.out.playerId)] : steps[0]?.to ?? null;
    next = applied(next, steps, job.out);
    return { ...job, slot, steps, clock: clockCheck(ctx, [job.out, ...steps.map((s) => s.player)].filter(Boolean)) };
  });
  return { changes, held, gaps, line: next }; // line: the slots as they are once these changes are made
}

// Starting slots nobody on the roster can fill: free points lost. Each is a slot as Sleeper shows it once the changes are made, with the
// one who still holds it: the slot locks with his game, however late a free player plays.
function holesOf(ctx, judge, opt, late, line, lockedIds) {
  const starting = startingSlotsOf(ctx), byId = new Map(ctx.myPlayers.map((p) => [p.playerId, p]));
  const { open: free, stay } = slotsFor(judge, line, byId, lockedIds), open = new Set(free), count = new Map();
  const mine = opt.starters.flatMap((s, i) => (!s.player ? [{ i }] : judge.idle(s.player) ? [{ i, p: s.player }] : []));
  for (const h of mine) if (h.p && line.includes(h.p.playerId)) { h.at = line.indexOf(h.p.playerId); open.delete(h.at); }
  const rest = mine.filter((h) => h.at === undefined);
  for (const same of [(h, at) => at === h.i, (h, at) => starting[at] === starting[h.i], () => true]) {
    for (const h of rest) {
      if (h.at !== undefined) continue;
      const at = [...open].find((x) => same(h, x));
      if (at !== undefined) { h.at = at; open.delete(at); }
    }
  }
  // More of them than slots that are free: somebody stands in every other one, and nobody says that he cannot play.
  return mine.filter((h) => h.at !== undefined).map(({ at, p = null }) => {
    const slot = starting[at], holder = byId.get(line[at]);
    if (p !== holder && holder && holdsIdly(judge, holder)) p = holder;
    if (p && lockedIds.has(p.playerId)) { late.set(p.playerId, p.name); return null; } // he cannot be taken out of the slot
    // Who could come in? When everybody who can has locked, there is nothing left to do.
    const could = ctx.freeAgents.filter((fa) => fa.startable && slotEligible(slot, fa.positions || []));
    if (could.length && ctx.freeAgents.every((fa) => !fa.startable || clockCheck(ctx, [fa]).locked.length || !movesInto(starting, line, [at], fa, byId, stay))) return null;
    const n = count.get(slot) || 0;
    if (!p) count.set(slot, n + 1);
    const key = `slot:${slot}${p ? `:${p.name}` : n ? `:${n}` : ''}`;
    const reason = !p ? 'empty' : judge.unknown(p) ? 'unknown' : satByChoice(p) ? 'byChoice' : 'idle';
    return { key, slot, at, player: p, reason, clock: clockCheck(ctx, p ? [p] : []) };
  }).filter(Boolean);
}

// --- pickups --------------------------------------------------------------------------------------
// Only the best few per position, whose game has not started. At one position the order never changes what the next one adds.
function candidates(ctx, rankOf, fits = () => true) {
  const taken = new Map();
  return ctx.freeAgents.filter((p) => p.startable && fits(p)).map((p) => [rankOf(p), p]).sort((a, b) => a[0] - b[0]).map(([, p]) => p).filter((p) => {
    const pos = (p.positions || []).join('/'), n = taken.get(pos) || 0;
    if (n >= POOL_PER_POSITION || (clockOn(ctx) && statusOf(ctx, p).locked === true)) return false;
    taken.set(pos, n + 1);
    return true;
  });
}

// Is there a place for him, and if not, who goes? One order everywhere (lib/rosterrank.js).
//   adds: free places already promised to others, gone: who already goes for somebody else
//   room: 'open' | 'drop' | 'locked' everybody who could go is locked until the week is over | 'oldList' nobody is named from an old list | 'nobody'
export function rosterRoom(ctx, add, { starts = [], out = null, standBy = new Map(), lockedIds = lockedIdsOf(ctx), minGap = undefined, adds = 0, gone = new Set() } = {}) {
  const slots = ctx.league?.roster_positions || [], parked = parkedIds(ctx.myRoster);
  const active = ctx.myPlayers.filter((p) => !parked.has(p.playerId) && !gone.has(p.playerId));
  if (active.length + gone.size + adds < slots.length) return { room: 'open', drop: null, dropCost: null };
  const startIds = new Set(starts);
  if (out) startIds.delete(out.playerId);
  if (out && gone.has(out.playerId)) out = null;
  const free = active.filter((p) => !startIds.has(p.playerId));
  if (free.length && free.every((p) => lockedIds.has(p.playerId))) return { room: 'locked', drop: null, dropCost: null };
  // A kicker or defense that no list ranks goes for the one that replaces it, not a running back from the bench.
  const swaps = (p) => p.rank == null && ['K', 'DEF'].includes(primaryPos(p)) && primaryPos(p) === primaryPos(add) && !lockedIds.has(p.playerId);
  const same = free.find((p) => p.playerId === out?.playerId && swaps(p)) || free.find(swaps);
  if (same) return { room: 'drop', drop: same, dropCost: null };
  if (ctx.oldRankings) return { room: 'oldList', drop: null, dropCost: null };
  // Whoever stands by for a questionable starter goes only when nobody else can, and then the answer says so.
  const pool = dropPool(active, { startIds, lockedIds }), rule = { depth: depthOf(active), required: requiredByPosition(slots), minGap };
  const drop = pickDrop(pool.filter((p) => !standBy.has(p.playerId)), add, rule) || pickDrop(pool, add, rule);
  // How far above the free player the owner's list has the one who goes: the price of a better week. unpriced: the list does not know the new one.
  return drop ? { room: 'drop', drop, standsFor: standBy.get(drop.playerId) || null, dropCost: add.rank == null ? null : Math.max(0, add.rank - drop.rank), unpriced: add.rank == null }
    : { room: 'nobody', drop: null, dropCost: null };
}

// Free players who would start: by this week's points, or without a weekly file by the season list.
function pickupsOf(ctx, judge, line, startIds, lockedIds, standBy) {
  const slots = ctx.league?.roster_positions || [];
  if (judge.stale || (!judge.byPoints && ctx.oldRankings)) return [];
  const points = judge.byPoints, { rankOf = (p) => p.rank ?? 1e5 } = orderOf(ctx, ctx.freeAgents);
  const free = candidates(ctx, rankOf, points ? (p) => (projOf(p) ?? 0) >= PICKUP_MIN_GAIN : (p) => p.rank != null);
  const locked = lockedIds.size ? { ids: lockedIds, current: ctx.myRoster.starters || [] } : null;
  const gainOf = points ? (fa, out) => projOf(fa) - (out ? projOf(out) ?? 0 : 0) : (fa, out) => (out ? (out.rank ?? 1e5) - fa.rank : Infinity);
  const starting = startingSlotsOf(ctx), byId = new Map(ctx.myPlayers.map((p) => [p.playerId, p]));
  const { open, stay } = slotsFor(judge, line, byId, lockedIds);
  return findPickupUpgrades(startersFirst(ctx), free, slots, { rankOf, gainOf, limit: Infinity, locked })
    .map(({ player, displaced, gain, lineup }) => {
      let into = intoLine(starting, line, displaced && line.includes(displaced.playerId) ? [line.indexOf(displaced.playerId)] : open, player, byId, stay);
      if (displaced && !line.includes(displaced.playerId)) { // the best lineup is not the one in Sleeper (nobody can compare the two): he replaces whoever holds the slot there
        const best = idsOf(filled(lineup.starters));
        if (!into) into = intoLine(starting, line, line.flatMap((id, i) => (byId.has(id) && !best.has(id) && !lockedIds.has(id) ? [i] : [])), player, byId, stay);
        displaced = into?.sits && !holdsIdly(judge, into.sits) ? into.sits : null;
        gain = gainOf(player, displaced);
      }
      if (!into || gain < (points ? PICKUP_MIN_GAIN : MIN_GAP)) return null; // Sleeper has no way to bring him in
      const starts = [...new Set([...startIds, ...filled(lineup.starters).map((p) => p.playerId)])]; // who starts once he is there
      const room = rosterRoom(ctx, player, { starts, out: displaced || into.sits, standBy, lockedIds });
      // A healthy starter without a projection most likely plays (a name the file did not match, a short file): the gain is unknown,
      // not the free player's whole projection. Only Sleeper's bye week or a full current file proves he scores nothing.
      const gainKnown = !points || !displaced || !displaced.startable || projOf(displaced) != null || byeEvidence(ctx, displaced);
      const u = { key: `fa:${player.playerId}`, player, out: displaced, gain, gainKnown, compare: points ? 'points' : 'rank', worthIt: points && gainKnown && gain >= CLAIM_GAIN, starts, ...into };
      return Object.assign(u, placed(ctx, u, room));
    }).filter(Boolean).sort((a, b) => b.gain - a.gain || rankOf(a.player) - rankOf(b.player));
}
// How he comes into the lineup: { steps, slot, moved, sits } or null. Who else has to move so that he fits (a receiver from FLEX to WR) and
// who leaves the slot for him: each of them locks at his own kick-off too.
function intoLine(starting, line, free, player, byId, lockedIds) {
  const steps = movesInto(starting, line, free, player, byId, lockedIds);
  return steps && { steps, slot: steps[steps.length - 1].to, moved: steps.map((s) => s.player).filter((p) => p !== player), sits: byId.get(line[steps[0].index]) || null };
}
// The deadline is the first kick-off among everybody the transaction touches: Sleeper neither moves nor drops a locked player.
// In a dynasty league nobody is urged to pay a price: the one who goes is ranked higher, or nobody can name him or the price.
function placed(ctx, { player, out, sits, moved, worthIt }, { room, drop, dropCost, unpriced = false, standsFor = null }) {
  return { room, drop, dropCost, unpriced, standsFor, insist: worthIt && !(ctx.isDynasty && (dropCost > 0 || unpriced || !['open', 'drop'].includes(room))),
    clock: clockCheck(ctx, [...new Set([player, out, sits, ...moved, drop])].filter(Boolean)) };
}

// The pickups asked for together: the best one, one for every other slot nobody can fill, and the best one worth a claim. Each of them
// gets a place, or somebody who goes, of its own. (The rest of `pickups` are choices: each of those counts alone. So is the best one in a
// dynasty league when it is not worth its price: there the season list decides who belongs on the roster.)
function addsOf(ctx, judge, line, holes, pickups, startIds, standBy, lockedIds) {
  const adds = [], gone = new Set(), starting = startingSlotsOf(ctx), byId = new Map(ctx.myPlayers.map((p) => [p.playerId, p]));
  const { stay } = slotsFor(judge, line, byId, lockedIds);
  let open = 0, next = line;
  const ask = (u, hole) => {
    if (!u) return;
    if (adds.length) {
      const at = hole ? hole.at : next.indexOf(u.out?.playerId);
      if (at >= 0) Object.assign(u, intoLine(starting, next, [at], u.player, byId, stay)); // the slots as the pickups before him leave them
      Object.assign(u, placed(ctx, u, rosterRoom(ctx, u.player, { starts: [...startIds, ...u.starts], out: u.out || u.sits, standBy, lockedIds, adds: open, gone })));
    }
    if (u.drop) gone.add(u.drop.playerId); else if (u.room === 'open') open++;
    next = applied(next, u.steps, u.sits);
    adds.push(Object.assign(u, { hole: hole?.key ?? null }));
  };
  const left = holes.slice(), best = pickups.find((u) => !ctx.isDynasty || u.insist || !u.out);
  const own = best && !best.out ? left.find((h) => h.at === best.steps[0]?.index) : null;
  if (own) left.splice(left.indexOf(own), 1);
  ask(best, own);
  for (const h of left) if (h.reason !== 'unknown') ask(pickups.find((u) => !u.out && !adds.includes(u) && movesInto(starting, next, [h.at], u.player, byId, stay)), h);
  if (!best?.insist || !best.out) ask(pickups.find((u) => u.insist && u.out && !adds.includes(u)), null);
  return adds;
}

// --- if a questionable starter is ruled out ---------------------------------------------------------
// The clubs name their inactive players 90 minutes before kick-off. Whoever plays before that cannot wait for the news: he is no
// answer to it, however many points he projects. So the lineup is worked out again as it will stand at that moment.
function ifOutOf(ctx, judge, line, lockedIds) {
  if (!ctx.inSeason) return [];
  const slots = ctx.league?.roster_positions || [], starting = startingSlotsOf(ctx);
  const byId = new Map(ctx.myPlayers.map((p) => [p.playerId, p]));
  const { rankOf } = orderOf(ctx), worth = (p) => (!p ? 0 : judge.byPoints ? projOf(p) ?? 0 : p.rank != null ? 1 : 0);
  const quest = line.map((id) => byId.get(id)).filter((p) => p?.questionable && p.startable && !lockedIds.has(p.playerId) && (!judge.idle(p) || judge.unknown(p)))
    .map((p) => ({ p, kickoff: kickoffOf(ctx, p) })).sort((a, b) => (a.kickoff ?? Infinity) - (b.kickoff ?? Infinity) || worth(b.p) - worth(a.p));

  // Who comes in for q when these are out and the players in `ids` can no longer be moved? -> { in, steps, line } or null
  const without = (q, gone, at, ids) => {
    const outs = new Set([q, ...gone].map((p) => p.playerId));
    const players = ctx.myPlayers.map((p) => (outs.has(p.playerId) ? { ...p, startable: false } : p));
    const { starters } = optimizeLineup(players, slots, { ...(rankOf ? { rankOf } : {}), locked: { ids, current: at } });
    const now = new Set(at), comeIn = filled(starters).filter((p) => !now.has(p.playerId));
    const pair = pairLineupChanges(comeIn, [q], { starters, current: at }).find((x) => x.outP === q);
    if (!pair || (judge.byPoints && judge.idle(pair.inP) && !judge.unknown(pair.inP))) return null;
    const steps = movesInto(starting, at, [at.indexOf(q.playerId)], pair.inP, byId, ids);
    return steps && { in: pair.inP, steps, line: applied(at, steps, q) };
  };
  const spoken = new Map(); // who already stands by for somebody else

  return quest.map(({ p: q, kickoff }) => {
    const newsDue = kickoff == null ? null : kickoff - INACTIVES_BEFORE_MS;
    const then = newsDue == null ? lockedIds : new Set(ctx.myPlayers.filter((p) => lockedIds.has(p.playerId) || (kickoffOf(ctx, p) ?? Infinity) <= Math.max(newsDue, ctx.now)).map((p) => p.playerId));
    const wait = without(q, [], line, then), early = then.size > lockedIds.size ? without(q, [], line, lockedIds) : null;
    // Somebody better plays before the news: possible only for an owner who decides without it.
    const better = early && early.in.playerId !== wait?.in.playerId && (!wait || (judge.byPoints && worth(early.in) - worth(wait.in) >= PICKUP_MIN_GAIN))
      ? { player: early.in, kickoff: kickoffOf(ctx, early.in) } : null;
    // Trading slots with a teammate who plays earlier can open the questionable man's place to more positions ("put him in the FLEX").
    const at = line.indexOf(q.playerId);
    let prepare = null;
    line.forEach((id, i) => {
      const other = byId.get(id);
      if (!other || i === at || !then.has(id) || lockedIds.has(id)) return;
      if (!slotEligible(starting[i], q.positions) || !slotEligible(starting[at], other.positions)) return;
      const swapped = line.slice(); swapped[i] = q.playerId; swapped[at] = id;
      const res = without(q, [], swapped, then);
      if (res && worth(res.in) - Math.max(worth(wait?.in), worth(prepare?.in)) >= PICKUP_MIN_GAIN) {
        prepare = { player: q, to: starting[i], with: other, other: starting[at], in: res.in, by: clockCheck(ctx, [q, other]).deadline?.getTime() ?? null };
      }
    });
    const clock = clockCheck(ctx, [q, ...(wait ? wait.steps.map((s) => s.player) : [])]);
    const job = { key: `ifout:${q.playerId}:${ctx.lineupWeek ?? ''}`, player: q, slot: starting[at], kickoff, newsDue,
      newsRead: newsDue != null && ctx.now >= newsDue && ctx.injuriesAt >= newsDue, // read after the lists were due, and he is still not listed as out
      in: wait?.in || null, steps: wait?.steps || [], gain: wait && judge.byPoints ? projOf(wait.in) : null,
      actBy: clock.deadline?.getTime() ?? null, better, prepare, alsoFor: null, both: null, bothSteps: [], helped: null, acquire: null, clock, then };
    const first = wait && spoken.get(wait.in.playerId);
    if (first) { // one man cannot replace two
      const rest = without(q, [first.player], first.line, then);
      Object.assign(job, { alsoFor: first.player, both: rest?.in || null, bothSteps: rest?.steps || [] });
    } else if (wait) spoken.set(wait.in.playerId, { player: q, line: wait.line });
    return job;
  });
}

// Is a free player needed before the news? Yes when nobody on the bench can wait for it, or when a free one is worth a claim over him.
function acquireFor(ctx, judge, line, startIds, ifOut, asked) {
  if (!ifOut.length || judge.stale || (!judge.byPoints && ctx.oldRankings)) return;
  const starting = startingSlotsOf(ctx), byId = new Map(ctx.myPlayers.map((p) => [p.playerId, p]));
  const { rankOf = (p) => p.rank ?? 1e5 } = orderOf(ctx, ctx.freeAgents);
  const named = new Set(asked.map((u) => u.player.playerId)), gone = new Set(asked.map((u) => u.drop?.playerId).filter(Boolean));
  const standBy = new Map(ifOut.flatMap((j) => [j.in, j.both, j.prepare?.in, j.better?.player].filter(Boolean).map((p) => [p.playerId, j.player])));
  // Slots that stay empty anyway are somebody else's problem (holes, pickups): only his own slot counts here.
  const at = starting.map((_, i) => i).filter((i) => startIds.has(line[i]));
  const slots = at.map((i) => starting[i]), current = at.map((i) => line[i]), idle = new Set(line.filter((id) => !current.includes(id)));
  let adds = asked.filter((u) => u.room === 'open').length; // one free place is not promised twice
  for (const job of ifOut) {
    const helper = ifOut.find((j) => j.acquire && j.player === job.alsoFor);
    // Somebody is added for the other one already: then the man on the bench is free for this one.
    if (helper && !job.both && job.steps.length === 1 && helper.acquire.steps.length === 1) { job.helped = helper.acquire.player; continue; }
    const needed = !job.in || (job.alsoFor && !job.both);
    const waits = (p) => { const k = kickoffOf(ctx, p); return job.newsDue == null || k == null || k > Math.max(job.newsDue, ctx.now); };
    const free = candidates(ctx, rankOf, (p) => !p.questionable && !named.has(p.playerId) && waits(p) && !(clockOn(ctx) && byeEvidence(ctx, p))
      && (judge.byPoints ? (projOf(p) ?? 0) >= PICKUP_MIN_GAIN : p.rank != null));
    const players = ctx.myPlayers.filter((p) => !idle.has(p.playerId)).map((p) => (p === job.player || (needed && p === job.in) ? { ...p, startable: false } : p));
    const best = findPickupUpgrades(players, free, slots, { rankOf, limit: Infinity, locked: { ids: job.then, current },
      gainOf: judge.byPoints ? (fa, out) => projOf(fa) - (out ? projOf(out) ?? 0 : 0) : (fa, out) => (out ? (out.rank ?? 1e5) - fa.rank : 1e6 - fa.rank) })
      .find((u) => (needed ? !u.displaced : judge.byPoints && u.displaced?.playerId === job.in.playerId && u.gain >= CLAIM_GAIN));
    if (!best) continue;
    const steps = movesInto(starting, line, [line.indexOf(job.player.playerId)], best.player, byId, job.then);
    const room = rosterRoom(ctx, best.player, { starts: startIds, standBy, adds, gone });
    // Nobody can go for him in time: no advice. And for a mere "better than your own man" nobody of value goes.
    if (!steps || room.room === 'locked' || (!needed && !(room.room === 'open' || (room.room === 'drop' && !(room.dropCost >= MIN_GAP) && !room.unpriced && !room.standsFor)))) continue;
    if (room.drop) gone.add(room.drop.playerId); else if (room.room === 'open') adds++;
    named.add(best.player.playerId);
    job.acquire = { player: best.player, steps, gain: judge.byPoints ? projOf(best.player) : null, ...room, // He is of use only until the questionable man's own kick-off: then the slot is locked.
      clock: clockCheck(ctx, [best.player, room.drop, job.player, ...steps.map((s) => s.player)].filter((p, i, all) => p && all.indexOf(p) === i)),
      startBy: clockCheck(ctx, [job.player, ...steps.map((s) => s.player)]).deadline?.getTime() ?? null };
  }
}
