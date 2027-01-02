# Where this week's advice comes from

Branch `lead/phase1-advice`, built on `lead/phase0-startup`. Not released: a push to `main` publishes, and that needs the owner's yes.

## One place decides, every screen only says it
| File | Does |
|---|---|
| `js/lib/advicefacts.js` | Puts the facts together the same way for every screen: rosters, free agents, this week's file, kick-offs, and when each was read |
| `js/lib/advice.js` | Decides, for one league: who starts, which slots nobody can fill, whom to add and who goes, what happens if a questionable starter is ruled out. Answers are data (players, slots, points, times), never sentences. Pure: facts and the time go in |
| `js/lib/advicetext.js` | The words, used by every screen |
| `js/lib/acrossleagues.js` | Puts the answers of all leagues together: one player, every league where he matters |
| `js/views/acrossweek.js` | Card "This week, all leagues" on Home |

Home's plan, the Lineup tab, the badge on Free Agents and the cuts in Roster Rank read `advice.js`. Trades, sell/buy ideas and "Upgrade at" stay in `actionplan.js`: they rest on season values, not on this week.

## What an answer holds
What to do now · what if he plays · what if he is out · whom to add first · who goes for him · in which leagues · until when · what is not confirmed · whether it is done.
- **Until when** is the first kick-off among everybody the change touches, the one who is dropped and the one who only moves to another slot included.
- **Done** is what Sleeper's own rosters show ("Done, seen in Sleeper at …"). Nothing is ticked off by hand. Taken back in Sleeper, it is asked for again.
- **"X is out" / "X plays"**: the owner may know before Sleeper does. It counts in every league for this week, is in the backup, can be undone, and Sleeper's own "Out" always wins.
- **Too late**: a change whose game has started is not offered any more and is named once, so that it is not taken for done. Open screens look again at every kick-off and 90 minutes before it.

## Rules
- Legal first. Never advised: a player whose game has started, who is out, on bye, on IR or taxi, who does not fit the slot, or a drop that leaves a starting position short.
- The inactive players are due 90 minutes before kick-off. Whoever plays before that is no replacement; the answer says so and until when to decide without the news.
- A starter who is still Questionable in injuries read after that moment stays a question on Home's card and in the Lineup tab until he is listed as out, the owner answers, or he kicks off: Sleeper may not have the news yet. Nobody is asked to add anyone for him any more; what to do if he is out stays readable. The plan names him, before and after, only where somebody can come in.
- The order in which the season list has them decides who goes; an unranked kicker or defense that does not start goes first for another one of his kind; whoever stands by for a questionable starter goes last. One free place is promised once, and nobody goes for two players (`adds`: what is asked for together; the other `pickups` are choices).
- **Until when, for a slot:** whoever still stands in it locks it with his own kick-off, also when the one who would come in plays at night.
- Insisted on: a starter who cannot play, an empty slot, or 3 points a week and more. In a dynasty league not when a player of value would have to go for this one week; the price is said instead. A pickup worth less than 1 point is not shown.
- An old or missing file: no start/sit by points, and the screen says so. A starter who cannot play is named anyway.
- **Never shown, because no source gives it:** the odds that somebody plays, points a player would get in another role, a bid, later weeks. The next man on Sleeper's depth chart is named as a fact, with the note that the projections do not count on it.

## What is different from the version before
Compared on 6,000 invented leagues, old plan against new plan; every kind of difference was looked at.
1. If a questionable starter is ruled out: who comes in, by which moves, until when, and whether somebody must be added first. New.
2. A change that needs more than one move lists the moves in order. Before: "needs more than one move, check the slots". It therefore counts as sure now, and its deadline includes everybody who moves.
3. The best lineup is found exactly. Before, a few leagues got a pair that was not the best, or "nobody can play here" for a slot somebody could fill after one move.
4. The plan says how many lineup changes it has no room for. Before they were silently cut.
5. Pairs nobody can judge (no projection on one side) are left out; kickers and defenses without a projection keep their place unless they cannot play.
6. Every "Add" names who goes for him, by one order on every screen, and what that costs when the season list has the one who goes at least 5 spots higher.
7. Adds below 1 point a week, or below 5 spots without a weekly file, are gone.
8. In a dynasty league the plan also shows a pickup for this week when it is worth 3 points or more.
9. A free player for a slot nobody can fill says so, with his projection. Before: "about 19 points more". The entry names who stands in that slot now ("Replace X at RB"), not only the slot.
10. The notice about started games lists only changes that really would have been made.
11. Roster Rank does not offer as a cut whoever starts this week, or whose game has started. Whoever stands by for a questionable starter is cut last, and then it says so.
12. Kick-off warnings say what is wrong: postponed, no game found, or times not available.
13. An "Add" for the season never sends away somebody who starts this week, unless the new one takes that very slot. Between the seasons nobody starts, and the list alone decides.
14. Somebody the season list does not know (most kickers and defenses): the price of the one who goes cannot be compared, and the plan says exactly that.
15. A starter who cannot play goes out for a bench player without a projection when nobody else can; no number is given.
16. In the NFL's own playoffs there is no weekly card: fantasy lineups are finished.
17. A league that is over asks for no lineup any more, while the other leagues go on. Before, every league got lineup advice in the NFL's last week. Its Lineup tab shows what Sleeper has, without changes or warnings. A redraft league gets no moves at all then, on Home, on the Lineup tab and on Roster Rank, all winter (nobody plays with those rosters again); a dynasty league keeps its moves for next year on Home and Roster Rank. "Over" is only what is proved: Sleeper says "complete", or the usual playoff settings (one week a round) and a week given by Sleeper that lies after the last round, also for the teams outside the playoffs. Otherwise the advice goes on until Sleeper says "complete". In the NFL's own playoffs no league has a lineup to set.

## Tests
- `test/advice-worlds.test.mjs`: random leagues (superflex, TE premium, one QB, deep benches, several injuries, started games, old files) against rules written down in the test itself. `WORLDS=3000 node --test test/advice-worlds.test.mjs` before a release.
- `test/advice-pickups.test.mjs`: one small league for each case the independent review found: whose kick-off locks the slot, who goes, what it costs, who may never go.
- `test/across-week.test.mjs`: one player in several leagues, done and taken back, left open across kick-off, the owner's own word, old facts, an unreadable league.
- `test/smoke/week.mjs`: the card in a browser at phone size.

## Way back
Revert the merge of this branch; the start-up branch below it stands on its own. Stored data is unchanged apart from two additions the earlier version ignores: the setting `marks` and `ffcc:week-moves` in local storage.
