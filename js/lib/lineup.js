// Lineup optimizer + startability logic.

import { FLEX_ELIGIBILITY, FLEX_SLOTS, NON_STARTING_SLOTS, HARD_OUT_STATUSES } from '../data/constants.js';

const UNRANKED = 100000; // sentinel so unranked players sort last but remain usable

// Weekly rankings cover QB/RB/WR/TE but usually not kickers or defenses, and never
// the deep end of a roster. A player absent from the week's file sorts after every
// ranked player, but still in season-ranking order among the others — so a lone
// kicker still fills the K slot, and two unranked bench receivers keep a sensible
// order rather than falling back to roster order.
const UNRANKED_WEEKLY = 1000000;

// Determine whether a player can be started this week given injury + bye + risk.
// Returns { startable, questionable, reason }.
export function evaluateStartability(player, riskMode) {
  if (player.onBye) return { startable: false, questionable: false, reason: 'On bye' };
  const status = player.injuryStatus;
  if (status && HARD_OUT_STATUSES.has(status)) {
    return { startable: false, questionable: false, reason: status };
  }
  if (status === 'Questionable') {
    if (riskMode === 'sit') return { startable: false, questionable: true, reason: 'Questionable (sat)' };
    return { startable: true, questionable: true, reason: 'Questionable' };
  }
  return { startable: true, questionable: false, reason: '' };
}

export function slotEligible(slot, positions) {
  if (FLEX_SLOTS.has(slot)) {
    const allowed = FLEX_ELIGIBILITY[slot] || [];
    return positions.some((p) => allowed.includes(p));
  }
  // Exact position slot.
  return positions.includes(slot);
}

function seasonRankOf(p) {
  return p.rank == null ? UNRANKED : p.rank;
}

// Sort key when a weekly ranking set is driving the lineup.
export function weeklyRankOf(p) {
  if (p.weekly?.proj != null) return -p.weekly.proj; // equal projections stay equal: whoever already starts keeps his spot
  if (p.weekly?.rank != null) return p.weekly.rank;
  return UNRANKED_WEEKLY + seasonRankOf(p);
}

// The week the next lineup is for. Sleeper's `week` moves on Tuesday, `display_week` a day later.
export const lineupWeek = (nfl) => Math.max(Number(nfl?.week) || 0, Number(nfl?.display_week) || 0) || null;

// Has this league played its own final? Most leagues do so a week before the NFL's regular season ends. Sleeper says "complete" at some point;
// before that only the usual settings prove it (playoff_round_type 0: one week a round), with a week that Sleeper gave. The games of the
// teams outside the playoffs may take a round more than the final. Whatever is not proved, the season goes on.
export function seasonOver(league, nfl) {
  if (league?.status === 'complete') return true;
  const { playoff_week_start: start, playoff_teams: teams, playoff_round_type: type } = league?.settings || {};
  const rounds = (n) => (n > 1 ? Math.ceil(Math.log2(n)) : 0);
  return start > 0 && teams > 1 && type === 0 && !nfl?._fallback && lineupWeek(nfl) > start - 1 + Math.max(rounds(teams), rounds(league.total_rosters - teams));
}
// Is there still a lineup to set in this league? Not in the NFL's own playoffs ('post'), and not after the league's final.
export const lineupsOn = (league, nfl) => nfl?.season_type === 'regular' && !seasonOver(league, nfl);

// Positions this week's files cover at all. At any other position a missing projection says nothing about the player.
export function coveredPositions(weekly, players = []) {
  const covered = new Set();
  for (const row of weekly?.byPlayerId?.values() || []) if (row?.pos) covered.add(row.pos);
  // A row without a position: the player's first position, not every position he may also play.
  for (const p of players) if (p.weekly?.proj != null && !p.weekly.pos && p.positions?.length) covered.add(p.positions[0]);
  return covered;
}

// Sort key for a weekly lineup. Where the files say nothing about a position, whoever starts there keeps his spot:
// one missing file must not bench a star for the backup of another position.
export function weeklyOrder(weekly, players, starters) {
  const covered = coveredPositions(weekly, players), now = new Set(starters || []);
  const stays = (p) => now.has(p.playerId) && p.weekly?.proj == null && p.positions?.length && !p.positions.some((pos) => covered.has(pos));
  return (p) => (stays(p) ? seasonRankOf(p) - UNRANKED_WEEKLY : weeklyRankOf(p));
}

// Each spot in turn takes the best man left who may play there.
function fillInOrder(spots, pool) {
  const placed = new Map(), used = new Set();
  for (const { slot, i } of spots) {
    const pick = pool.find((p) => !used.has(p) && slotEligible(slot, p.positions));
    if (pick) { placed.set(i, pick); used.add(pick); }
  }
  return placed;
}

// The best set of starters: from the best man down, everybody for whom a spot can still be made by moving the others.
function bestStarters(spots, pool) {
  const placed = new Map();
  const place = (p, seen) => spots.some(({ slot, i }) => {
    if (seen.has(i) || !slotEligible(slot, p.positions)) return false;
    seen.add(i);
    if (placed.has(i) && !place(placed.get(i), seen)) return false;
    placed.set(i, p);
    return true;
  });
  for (const p of pool) {
    if (placed.size === spots.length) break;
    place(p, new Set());
  }
  return placed;
}

// Of every two wide spots one allows all the other does, or they share nothing.
function nested(spots) {
  const wide = [...new Set(spots.map((s) => s.slot))].filter((s) => FLEX_SLOTS.has(s)).map((s) => FLEX_ELIGIBILITY[s]);
  return wide.every((a) => wide.every((b) => {
    const both = a.filter((pos) => b.includes(pos)).length;
    return !both || both === Math.min(a.length, b.length);
  }));
}

// players: [{ playerId, name, positions:[], rank, injuryStatus, byeWeek, onBye, startable, questionable }]
// rosterPositions: array from league (e.g. ["QB","RB","RB","WR","FLEX","K","DEF","BN","BN"])
// rankOf: sort key, lower is better. Defaults to the season ranking; the Lineup tab
//   passes weeklyOrder(...) when a weekly set applies to the league.
// locked: { ids: Set of playerIds whose game has started, current: the lineup now set in Sleeper, in slot order }.
//   A locked starter stays in his slot (startable or not); a locked bench player cannot come in. Sleeper allows nothing else.
export function optimizeLineup(players, rosterPositions, { rankOf = seasonRankOf, locked = null } = {}) {
  const startingSlots = (rosterPositions || []).filter((s) => !NON_STARTING_SLOTS.has(s));
  const fixed = new Map(); // slotIndex -> locked player who stays
  if (locked?.ids?.size) {
    startingSlots.forEach((slot, i) => {
      const p = players.find((x) => x.playerId === locked.current?.[i] && locked.ids.has(x.playerId));
      if (p && !fixed.has(i)) fixed.set(i, p);
    });
  }
  const pool = players.filter((p) => p.startable && !(locked?.ids?.has(p.playerId))).slice();
  // Best rank first.
  pool.sort((a, b) => rankOf(a) - rankOf(b));

  // Exact-position slots first, then flex slots.
  const ordered = [
    ...startingSlots.map((slot, i) => ({ slot, i })).filter((s) => !FLEX_SLOTS.has(s.slot)),
    ...startingSlots.map((slot, i) => ({ slot, i })).filter((s) => FLEX_SLOTS.has(s.slot))
      .sort((a, b) => FLEX_ELIGIBILITY[a.slot].length - FLEX_ELIGIBILITY[b.slot].length), // narrowest first
  ];

  const open = ordered.filter((s) => !fixed.has(s.i));
  let placed = fillInOrder(open, pool);
  // Slot by slot is the best there is as long as everybody plays one position and the wider spots contain the narrower
  // ones. Otherwise it can use up the man another spot needed: then the best set of starters is worked out as well.
  if (pool.some((p) => p.positions?.length > 1) || !nested(open)) {
    const best = bestStarters(open, pool);
    const ranks = (m) => [...m.values()].map(rankOf).sort((a, b) => a - b).join();
    if (ranks(best) !== ranks(placed)) {
      const inOrder = fillInOrder(open, pool.filter((p) => [...best.values()].includes(p)));
      placed = inOrder.size === best.size ? inOrder : best;
    }
  }
  const assigned = new Map([...fixed, ...placed]); // slotIndex -> player
  const used = new Set([...assigned.values()].map((p) => p.playerId));

  // Rebuild in roster_positions order for display.
  const starters = startingSlots.map((slot, i) => ({ slot, player: assigned.get(i) || null }));
  const bench = players
    .filter((p) => !used.has(p.playerId))
    .sort((a, b) => rankOf(a) - rankOf(b));
  const unfilled = starters.filter((s) => !s.player).map((s) => s.slot);

  return { starters, bench, unfilled };
}

// Pair the players entering a lineup with the ones they displace.
//
// Naively pairing "best player coming in" with "worst player going out" produces
// nonsense across positions: it will tell you to start a tight end over a running
// back and quote a points gap between two players who never compete for the same
// slot. Pair on shared position eligibility first, so each suggestion names the
// player actually being replaced.
//
// bringIn / sitDown are already sorted best-first and worst-first respectively.
// With the slots known, follow them instead: whoever held the new starter's slot either sits or moved to another
// slot, whose old holder either sits or moved, and so on. In an optimal lineup such a pair never loses points.
export function pairLineupChanges(bringIn, sitDown, { starters, current } = {}) {
  if (starters && current) {
    const slotNow = new Map(starters.flatMap((s, i) => (s.player ? [[s.player.playerId, i]] : [])));
    return bringIn.map((inP) => {
      let id = current[slotNow.get(inP.playerId)];
      while (slotNow.has(id)) id = current[slotNow.get(id)];
      return { inP, outP: sitDown.find((p) => p.playerId === id) || null };
    });
  }
  const remaining = sitDown.slice();
  const pairs = [];
  for (const inP of bringIn) {
    let idx = remaining.findIndex((o) => o.positions?.some((pos) => inP.positions?.includes(pos)));
    if (idx === -1) idx = remaining.length ? 0 : -1; // else the worst player still starting
    pairs.push({ inP, outP: idx >= 0 ? remaining.splice(idx, 1)[0] : null });
  }
  return pairs;
}

// --- pickup upgrades -----------------------------------------------------------------
//
// "Should I pick someone up and play them?" For each available player, re-run the
// optimizer as if he were on the roster. If he'd start, he's an upgrade — and comparing
// the two lineups names the starter who actually drops out, which isn't always the one
// he directly replaces (a free-agent RB can push your RB2 into FLEX and bump the FLEX WR).
//
// roster / freeAgents: enriched players (see players.js). gainOf(fa, displaced) returns
// how much better the pickup is (higher = better); `displaced` is null when he'd fill an
// empty slot. Returns best-first: [{ player, slot, displaced, gain }].
export function findPickupUpgrades(roster, freeAgents, rosterPositions, {
  rankOf = seasonRankOf,
  gainOf = (fa, out) => (out ? rankOf(out) - rankOf(fa) : Infinity),
  limit = 8,
  locked = null, // as for optimizeLineup: locked starters stay, locked players neither come in nor get bumped
} = {}) {
  const base = optimizeLineup(roster, rosterPositions, { rankOf, locked });
  const baseStarters = base.starters.filter((s) => s.player).map((s) => s.player);
  const results = [];
  for (const fa of freeAgents) {
    if (!fa.startable) continue;
    // Cheap pre-check: he has to beat (or fill) at least one slot he's eligible for.
    const couldStart = base.starters.some((s) => slotEligible(s.slot, fa.positions)
      && (!s.player || rankOf(fa) < rankOf(s.player)));
    if (!couldStart) continue;
    const next = optimizeLineup([...roster, fa], rosterPositions, { rankOf, locked });
    const slotted = next.starters.find((s) => s.player?.playerId === fa.playerId);
    if (!slotted) continue;
    const nextIds = new Set(next.starters.filter((s) => s.player).map((s) => s.player.playerId));
    const displaced = baseStarters.find((p) => !nextIds.has(p.playerId)) || null;
    results.push({ player: fa, slot: slotted.slot, displaced, gain: gainOf(fa, displaced), lineup: next });
  }
  results.sort((a, b) => b.gain - a.gain || rankOf(a.player) - rankOf(b.player));
  return results.slice(0, limit);
}

// Who to cut to make room: the lowest-ranked player left on the bench after the add.
// `keepIds` (e.g. IR / taxi players, who don't use a bench spot) are never suggested.
// Uses the SEASON ranking on purpose — in a dynasty league that's long-term value, which
// is what should decide who gets cut, not one week's projection.
export function dropCandidate(lineupAfterAdd, keepIds = new Set()) {
  const pool = lineupAfterAdd.bench.filter((p) => !keepIds.has(p.playerId));
  if (!pool.length) return null;
  // A player without a rank is missing from your file, not worthless.
  const ranked = pool.filter((p) => p.rank != null);
  if (!ranked.length) return null;
  return ranked.reduce((worst, p) => (seasonRankOf(p) > seasonRankOf(worst) ? p : worst));
}
