// The shared advice (lib/advice.js) for a screen that shows something else and only marks it up: who would start, who starts, who is
// locked. Kick-off times that take long are not waited for: `paint` is called without them, then with them, and again when one passes.
import { getState, leagueTypeOf } from '../store.js';
import { getWeekGames } from '../api/sleeper.js';
import { adviceContext, leagueAdvice } from '../lib/advice.js';
import { lineupsOn } from '../lib/lineup.js';
import { adviceFacts, clockFacts } from '../lib/advicefacts.js';
import { gamesRequest, nextCheck, noteFetch, requestKey } from '../lib/gameclock.js';
import { watchClock } from '../lib/clockwatch.js';
import { isTooOld } from './components.js';

const PATIENCE_MS = 800;

// host: the element `paint` fills; the watching ends with it. paint(advice): null when there is no lineup to set, or without a roster.
export async function useAdvice(ctx, leagueId, host, paint) {
  const nfl = getState().session.nflState, req = gamesRequest(nfl);
  if (!lineupsOn(ctx.league, nfl) || !ctx.myRoster) { paint(null); return; }
  const facts = adviceFacts(ctx, { isDynasty: leagueTypeOf(leagueId) === 'dynasty', oldRankings: isTooOld(ctx.ranking) });
  const advise = (games) => leagueAdvice(adviceContext({ ...facts, ...clockFacts(nfl, req, games), now: Date.now() }));
  const asked = req ? getWeekGames(req).catch(() => null) : null;
  let games = await Promise.race([asked, new Promise((r) => { setTimeout(r, PATIENCE_MS); })]);
  paint(advise(games));
  if (!req) return;
  if (games === undefined) asked.then((g) => { if (g) { games = g; paint(advise(games)); } });
  watchClock({
    host,
    next: () => nextCheck(games?.games ?? null, Date.now(), games?.fetchedAt, requestKey(req)),
    onDue: async () => {
      const g = await getWeekGames(req).catch(() => null);
      noteFetch(requestKey(req), g);
      if (g && Array.isArray(g.games)) games = g;
      paint(advise(games));
    },
  });
}
