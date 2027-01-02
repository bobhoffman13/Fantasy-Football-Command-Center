// Roster stack rank + cut list: order your whole roster by the league's rankings and
// pair the best available free agents with the players they should replace.
//
// Pure functions over enriched players (see players.js) so the logic is testable
// without the DOM or the Sleeper API.

// Exact-position starting slots that must stay fillable after a drop. Flex slots are
// left out on purpose: a cut that only thins out flex depth is a judgment call the
// rankings already make, but cutting your only TE in a TE league is never right.
const EXACT_POSITIONS = new Set(['QB', 'RB', 'WR', 'TE', 'K', 'DEF', 'DL', 'LB', 'DB']);

// Positions that dynasty rankings normally leave out. An unranked kicker or defense
// isn't worthless — it's just not in the file — so it's never suggested as a cut.
const UNRANKED_OK = new Set(['K', 'DEF']);

export const rankKey = (p) => (p?.rank != null ? p.rank : Infinity);
export const primaryPos = (p) => p?.positions?.[0] || '?';

export function requiredByPosition(rosterPositions) {
  const req = {};
  for (const slot of rosterPositions || []) {
    if (EXACT_POSITIONS.has(slot)) req[slot] = (req[slot] || 0) + 1;
    else if (slot === 'SUPER_FLEX') req.QB = (req.QB || 0) + 1; // the second quarterback starts there
  }
  return req;
}

// Why a player can't be cut for a pickup, or null if he can.
// keepIds: IR / taxi players — they don't hold an active roster spot, so cutting
// them doesn't make room for anyone.
function protectedReason(p, keepIds, startIds, lockedIds = new Set()) {
  if (keepIds.has(p.playerId)) return 'Not in an active roster spot';
  if (p.rank == null && p.positions?.some((pos) => UNRANKED_OK.has(pos))) return 'K/DEF are usually absent from dynasty rankings';
  if (p.rank == null) return 'Not in your rankings: check his name before you cut him';
  if (startIds.has(p.playerId)) return 'Starts for you this week';
  if (lockedIds.has(p.playerId)) return 'His game has started: locked in Sleeper';
  return null;
}

// A smaller difference in rank is noise, not a reason to cut anyone.
export const MIN_GAP = 5;

// The one order for who has to go when somebody comes in, for every screen: the lowest on the owner's list first, never somebody who
// starts, whose game has started (Sleeper refuses it), who takes no place on the bench, or whom the list does not know.
export function dropPool(players, { keepIds = new Set(), startIds = new Set(), lockedIds = new Set() } = {}) {
  return players.filter((p) => !protectedReason(p, keepIds, startIds, lockedIds)).sort((a, b) => rankKey(b) - rankKey(a) || b.name.localeCompare(a.name));
}
// How many players per position, and the first in the pool who can go for `add` without leaving a starting position short.
export function depthOf(players) {
  const depth = {};
  for (const p of players) depth[primaryPos(p)] = (depth[primaryPos(p)] || 0) + 1;
  return depth;
}
export function pickDrop(pool, add, { depth, required, minGap = -Infinity }) {
  return pool.find((d) => {
    if (rankKey(d) - rankKey(add) < minGap) return false;
    const pos = primaryPos(d);
    return (depth[pos] || 0) - 1 + (pos === primaryPos(add) ? 1 : 0) >= (required[pos] || 0);
  }) || null;
}

// roster:       enriched players on your roster (taxi + IR included)
// freeAgents:   enriched unrostered players (unranked ones are ignored)
// rosterPositions: league.roster_positions (starting slots + BN)
// keepIds:      Set of taxi / IR player ids
// Returns {
//   ranked:  roster best-first, each { ...player, stackRank, posRank, protected }
//   swaps:   [{ add, drop, gain, standsFor }] best pickup first; drop null = open roster spot
//   cutIds:  ids suggested for a drop        bubbleIds: the next few weakest players
//   openSpots, freeAgents (ranked, best-first, each with wouldBe = roster stack slot)
// }
// standBy:      Map id -> the questionable starter he would replace this week (lib/advice.js): he goes only when nobody else can, and then it is said
export function buildCutBoard({ roster, freeAgents, rosterPositions, keepIds = new Set(), startIds = new Set(), lockedIds = new Set(), standBy = new Map(), bubbleSize = 3, maxSwaps = 10 }) {
  const ranked = [...roster]
    .sort((a, b) => rankKey(a) - rankKey(b) || a.name.localeCompare(b.name))
    .map((p, i) => ({ ...p, stackRank: i + 1, protected: protectedReason(p, keepIds, startIds, lockedIds) }));

  // Position rank within your own roster ("your WR3").
  const posCount = {};
  for (const p of ranked) {
    const pos = primaryPos(p);
    posCount[pos] = (posCount[pos] || 0) + 1;
    p.posRank = posCount[pos];
  }

  const fas = freeAgents
    .filter((p) => p.rank != null)
    .sort((a, b) => a.rank - b.rank)
    .map((p) => ({ ...p, wouldBe: ranked.filter((r) => rankKey(r) <= p.rank).length + 1 }));

  const active = ranked.filter((p) => !keepIds.has(p.playerId));
  const openSpots = Math.max(0, (rosterPositions || []).length - active.length);

  // Active depth per position, kept current as swaps are planned.
  const depth = depthOf(active);
  const required = requiredByPosition(rosterPositions);

  const swaps = [];
  const cutIds = new Set();
  let faIdx = 0;

  // Open spots: the best available players are free adds.
  for (; faIdx < fas.length && swaps.length < Math.min(openSpots, maxSwaps); faIdx++) {
    const add = fas[faIdx];
    swaps.push({ add, drop: null, gain: null });
    depth[primaryPos(add)] = (depth[primaryPos(add)] || 0) + 1;
  }

  // Then the best remaining free agent replaces your weakest cuttable player, as long
  // as he's actually ranked higher and the cut doesn't leave a starting slot unfillable.
  const pool = dropPool(active, { keepIds, startIds, lockedIds }); // worst first
  for (; faIdx < fas.length && swaps.length < maxSwaps; faIdx++) {
    const add = fas[faIdx];
    const addPos = primaryPos(add);
    const rule = { depth, required, minGap: MIN_GAP }, drop = pickDrop(pool.filter((p) => !standBy.has(p.playerId)), add, rule) || pickDrop(pool, add, rule);
    if (!drop) {
      // The pool is worst-first, so if nobody is ranked below this free agent,
      // nobody is ranked below any later (worse) one either.
      if (!pool.some((d) => rankKey(d) - add.rank >= MIN_GAP)) break;
      continue;
    }
    pool.splice(pool.indexOf(drop), 1);
    depth[primaryPos(drop)]--;
    depth[addPos] = (depth[addPos] || 0) + 1;
    cutIds.add(drop.playerId);
    swaps.push({ add, drop, gain: drop.rank != null ? drop.rank - add.rank : null, standsFor: standBy.get(drop.playerId) || null });
  }

  // The bubble: your weakest cuttable players that didn't make the cut list. With no
  // upgrades available these are still the first names to drop for a waiver claim.
  const bubbleIds = new Set(pool.filter((p) => !cutIds.has(p.playerId) && !standBy.has(p.playerId)).slice(0, bubbleSize).map((p) => p.playerId));

  return { ranked, swaps, cutIds, bubbleIds, openSpots, freeAgents: fas, standBy };
}

// Side-by-side comparison: your N weakest cuttable players (worst first) next to the
// N best free agents (best first). Row i pairs your i-th weakest with the i-th best
// available, which is exactly the order the swaps above are planned in, so a row where
// the free agent outranks your player is an upgrade at a glance.
export function sideBySide(board, n = 10) {
  const worstFirst = board.ranked.filter((p) => !p.protected).reverse(), waits = (p) => board.standBy.has(p.playerId);
  const weakest = [...worstFirst.filter((p) => !waits(p)), ...worstFirst.filter(waits)].slice(0, n);
  const best = board.freeAgents.slice(0, n);
  const rows = [];
  for (let i = 0; i < Math.max(weakest.length, best.length); i++) {
    const mine = weakest[i] || null;
    const fa = best[i] || null;
    rows.push({ mine, fa, upgrade: !!(mine && fa && fa.rank < rankKey(mine)) });
  }
  return rows;
}
