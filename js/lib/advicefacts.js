// The facts lib/advice.js works on, put together in one way for every screen: a screen that left somebody out of the pool, or read
// another file, would give other advice than the next one.

import { rosteredPlayerIds, rookiesLocked } from './league.js';
import { enrichPlayer, enrichRoster } from './players.js';
import { gamesExpected } from './gameclock.js';

export const FA_RANK_CAP = 250; // ranked lower than this on the season list: no reason to change a roster, unless this week's file has him
const FA_POOL_MAX = 150;

// Unrostered players worth a look: high enough on the season list, or with a line in this week's file wherever the list has them.
// The rookies of a dynasty league wait for its rookie draft.
export function freeAgentPool(ctx, isDynasty) {
  const rostered = rosteredPlayerIds(ctx.rosters), noRookies = rookiesLocked(ctx.league, isDynasty), weekly = ctx.weekly?.byPlayerId || null;
  const thisWeek = (id) => weekly?.get(id)?.proj != null;
  const pool = [];
  for (const id of new Set([...ctx.rankingLookup.keys(), ...(weekly ? weekly.keys() : [])])) {
    const raw = ctx.players[id], rank = ctx.rankingLookup.get(id)?.rank;
    if (rostered.has(id) || !raw || raw.active === false || (noRookies && raw.years_exp === 0)) continue;
    if (!thisWeek(id) && (rank == null || rank > FA_RANK_CAP)) continue;
    pool.push(enrichPlayer(id, ctx.players, ctx.rankingLookup, ctx.nflState, ctx.riskMode, weekly));
  }
  return pool.sort((a, b) => (a.rank ?? 1e5) - (b.rank ?? 1e5)).filter((p, i) => i < FA_POOL_MAX || thisWeek(p.playerId));
}

// This week's games as the advice wants them. undefined: between the seasons, no clock. null: games are due but cannot be had (also
// when Sleeper's week is only an estimate), and the advice says so.
export const clockFacts = (nflState, req, games) => ({
  scores: req ? (games?.games ?? null) : gamesExpected(nflState) ? null : undefined,
  scoresAt: games?.fetchedAt ?? null,
});

// ctx: loadLeagueContext(). Everything but the clock (clockFacts) and `now`. myPlayers: a screen that needs more about its players
// (market values) passes them itself.
export function adviceFacts(ctx, { isDynasty, oldRankings, myPlayers = null }) {
  return {
    league: ctx.league, isDynasty, oldRankings,
    myRoster: ctx.myRoster,
    myPlayers: myPlayers || enrichRoster(ctx.myRoster?.players, ctx.players, ctx.rankingLookup, ctx.nflState, ctx.riskMode, ctx.weekly?.byPlayerId || null),
    freeAgents: ctx.ranking || ctx.weekly ? freeAgentPool(ctx, isDynasty) : [],
    weekly: ctx.weekly || null, nflState: ctx.nflState,
    rostersAt: ctx.rostersAt, injuriesAt: ctx.injuriesAt, marks: ctx.marks ?? null,
  };
}
