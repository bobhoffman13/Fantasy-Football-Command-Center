# The adapter: from the app's objects to the lab's engines

The app now has a tested way into every engine. Ranks are enough for most answers, but not for this week's FLEX. Small trade gains cannot be read, neither with ranks nor with a points forecast.

REAL = measured on real data. SYNTHETIC = invented leagues. ASSUMED = my guess.

## What it does, and how to call it
`toLab()` takes the app's objects as they are and returns the input of all engines. `check()` says which of eight questions may be answered, and why not. Nine invented leagues in Sleeper's shape run through everything (SYNTHETIC): Superflex with tight-end premium, 1QB, redraft, median games, 8 to 14 teams, preseason to week 9, empty slots, injured reserve, taxi. 89 tests pass, also with the file readers of the repaired app.

```js
const ctx = await loadLeagueContext(id), own = getProfiles().find((p) => p.type === 'redraft'); // a list for THIS season
const market = (dynasty) => getConsensusValues(leagueToConsensusParams(ctx.league, dynasty));
const consensus = await market(leagueTypeOf(id) === 'dynasty'), drafts = await getLeagueDrafts(id), matchups = {};
for (let w = 1; w < (ctx.league.settings.playoff_week_start || 15); w++) matchups[w] = await getMatchups(id, w);
const lab = toLab({ ...ctx, leagueType: getState().settings.leagueTypes[id], consensus, crowd: await market(false),
  pickRows: consensus?.picks, season: own && { ...own, ...buildRankingLookup(own.rows, ctx.players) }, matchups,
  tradedPicks: await getLeagueTradedPicks(id), drafts, draft: drafts?.[0] && await getDraft(drafts[0].draft_id) },
  { base, pickPrices }); // shared/params/base.json, r-real-leagues/markets/results/pick_prices.json
const gate = check(lab), board = createPicks({ params: picks, ...lab.board });
if (gate.answers.trades.ok) desk = createTradeDesk(lab, { ...lab.desk, aging, picks, pickValue: board.pickValue, params });
else say(gate.answers.trades.why); // run.mjs shows the other engines; howSure(gain) says how often such a gain was real
```

**After the season** a dynasty league is not finished but on its way into the next one. `comingSeason(app)` returns it as it goes there: a year later, before its rookie draft, no games, no injuries. During the season, for
redraft and for a league that is already renewed it returns nothing, so call `toLab(comingSeason(app) ?? app, ...)`. A renewed league gets its draft order from last season's results: `app.lastSeason = results(oldRosters)`.
Without any list for the coming season the market's dynasty order gives everybody's points, corrected for age, and your own dynasty list counts as an opinion.

**Your own list is an opinion, not the truth.** With `crowd` (FantasyCalc's order for this season) everybody's points come from the market, and your season list goes to the trade desk as `views.points`. There it counts 15% inside a position and
24% for a whole position, the shares opinions have earned (REAL). The football review found that this was not connected: a receiver 45th for the market and 5th for the owner was believed at 14.8 points, also when judging the partner.
Now it is 8.6 for the partner and a little more for the owner. `ownListIs: 'truth'` gives your list its full weight back; how much it counts is your decision. Without `crowd` there is no market to compare with and the list is used as it is.
Checked on REAL players of 2026 (rosters SYNTHETIC): eight noisy own lists now promise 3.7 points in their trades and the market's list sees 3.6 in the same trades; before 4.1 against 2.9 (`CROWD=1`, `review/2/own_list_and_drops.mjs`).

## Try it before you build it: `try.mjs`
```bash
node research/ffcc-2027/adapter/try.mjs <Sleeper name> --list my-dynasty.csv              # every dynasty league
node research/ffcc-2027/adapter/try.mjs <Sleeper name> --offer "Jon Doe + 2028 1st for Max Roe"
node research/ffcc-2027/adapter/try.mjs <Sleeper name> --want "Max Roe"                  # what would he cost me? cheapest first
```
Also `--sell "Jon Doe"` (who pays for him?), `--with "part of a team name"` (only this partner), `--keep "Jon Doe, 2028 1st"` (never offered). A question that fits only one of the leagues is answered there.
It reads Sleeper and FantasyCalc (no key, nothing is sent but the name) and writes one text file per league into `ffcc-try` in the home folder: up to ten proposals in two lines each with "Would you send it? yes / no", and
below them what must be compared with Sleeper first: slots, scoring, own picks, points of the twelve dearest players, every team. It refuses a folder inside a git repository, because the files name rivals.
**If fewer than five of ten get a yes, do not build the page.** Tried against an invented Sleeper only (`try.test.mjs`), because this lab may not reach the real one. The test includes a rehearsal with untidy leagues: no owner, no draft order, a smaller taxi squad, two new teams, odd names, a passed deadline.
When rosters stand above the limit after the rookie draft, it says who has to cut how many. Two of theirs for one of yours saves them a player then. It is also the shortest complete example of how the engines are called.

## What it derives, and how good that is
REAL, preseason ranks of 2021 to 2026, curves from earlier seasons only, points a game, 95% intervals over six seasons:

| | QB (n 222) | RB (449) | WR (572) | TE (235) |
|---|---|---|---|---|
| Mean error of ranks turned into points | 2.8 | 2.8 | 2.4 | 1.8 |
| Everybody the same | 3.5 | 4.2 | 3.5 | 2.4 |
| Bias (plus = too high) | +0.9 [0.5, 1.3] | +0.3 [0.0, 0.6] | +0.6 [0.3, 0.9] | +0.1 [-0.3, 0.5] |
| Same players: ranks / points forecast | 2.8 / 2.6 | 2.9 / 2.9 | 2.3 / 2.3 | 1.8 / 1.8 |

- **In season** the points scored so far are mixed in. An August list misses by 3.0, a fresh one by 2.7, the August list with the points since by 2.7 (REAL, five seasons).
- **No list for this season?** The app downloads only weekly and dynasty lists. Then FantasyCalc's order for this season stands in (ASSUMED to be good enough), then the dynasty list: 7 to 12% more error, 1 to 7% once corrected for age (REAL).
- Catches, weekly spread and games played are averages by position and rank. Season risk is 1.1 to 1.2 times wider. Time missed: injured reserve REAL, other marks ASSUMED. All kickers are equal, and so are all defences.

**Prices: convert through ranks.** Pick table, ageing, expert spread and all limits are on the lab's scale, FantasyCalc is on another. So its number 20 gets the lab's price of place 20. Its own numbers are for display only. Its pick rows get their place among its players. With a tight-end premium tight ends move up as if they cost 1.3 times as much (REAL).

## What ranks can answer
REAL, right in % at a predicted gap of under 1 / 1 to 2 / 2 to 4 / over 4 points a game. Safe = points would not do better.

| Question | Right | Points forecast disagrees | Verdict |
|---|---|---|---|
| Two players, same position | 57 / 64 / 73 / 87 | 10 / 0 / 0 / 0 | Safe |
| RB, WR, TE against each other | 55 / 63 / 72 / 90 | 26 / 2 / 0 / 0 | Safe from 1 point |
| QB against another position | 51 / 62 / 74 / 95 | 28 / 6 / 1 / 0 | Safe from 1 point |
| Trades (72,000 drawn, first step 0.5 to 1) | 53 / 57 / 68 / 86 | 15 / 5 / 1 / 0 | Safe from 2 points |
| This week's FLEX and SUPER_FLEX | 52 / 57 / 63 / 74 | 33 / 11 / 1 / 0 (experts' order) | Needs projections |

- **Safe:** prices, picks, opponents and portfolio need no points. Title chances are a rough guide: predicted and real team strength correlate at 0.39 [0.32, 0.46], with a points forecast at 0.39 too.
- **Needs projections:** this week's line-up across positions. The app has them.
- **Do not show:** trade gains under 2 points a game as better or worse, title chances that move only because of them, differences between kickers or defences. The points forecast was right just as rarely: 53 / 57 / 68 / 86.

## What it refuses
Unknown league type, keeper and best-ball leagues, slots or scoring rules without numbers, rules worth 0.5 points a game between positions (six points per passing touchdown: 3.6 for a quarterback, REAL), a finished regular season, a week without schedule, unknown players, a player on two rosters, a list with too few players at a position, a weekly file for another week, trades after the deadline. Used picks are left out. It refuses only the questions that are touched.

## For the engines: found here, corrected since
Points 1 to 9 are corrected in the engines or here, each with a test (`b-valuation/engine.test.mjs`, `c-picks/picks.test.mjs`, `d-trades/trades.test.mjs`); only 10 is open, because it is a change of the app.
1. A dynasty league known only by `settings.type: 2` silently ran as redraft. The engines now read Sleeper's own number and refuse a league whose kind nobody states (`leagueKind`).
2. A season written as text let a used pick through. Seasons are compared as numbers.
3. The desk ignored the real schedule. It is passed on.
4. A league with the extra game against the median gives two results a week. The pace counts both.
5. Before the rookie draft next year's first cost as much as this year's. The year of the next draft follows from the picks somebody still holds (`nextDraftOf`).
6. `taxi: null` or `reserve: null` crashed the desk. Both count as empty.
7. RB/WR and WR/RB were two kinds of player. Kinds are sorted and hold only positions the league starts. Eight such players now cost 1.3 seconds a search; six cost 103 before.
8. In the play-off weeks beaten teams played again. The season simulation refuses to run after the first play-off week; ties count half a win.
9. Rosters above the limit, as after a rookie draft: cuts that are due anyway were charged to every trade, so the search found three proposals or none. Only additional cuts count now. Players who no longer fit on taxi or injured reserve count as active.
10. **Open.** App, `js/api/fantasycalc.js:71`: `if (!sid) continue;` drops the pick rows. Collect `{ name: entry.player.name, value: entry.value }` and return them as `map.picks`. Until then picks cost what they did in real trades.

## Limits
- No archive of projections exists. The forecast is a stand-in and contains the ranks, so it agrees too easily. One without ranks disagrees on 41 / 31 / 18 / 4% of trades, but is right less often (49 / 54 / 64 / 85).
- Six seasons. Trades were tested from August only. Pairs in mid-season were right in 53 / 61 / 70 / 85%.
- The invented leagues follow the app's code, not a real answer from Sleeper. Compare the first real league by eye.
- The app has no bye weeks and no kickoff times.

| Capability | Class |
|---|---|
| Adapter and gate; ranks to points; prices through ranks; a finished league seen as next season | Ready for production integration review |
| Try-out script `try.mjs` | Ready for production integration review |
| Trades from 2 points up in mid-season; FantasyCalc's season order and pick rows | Promising but requires further validation |
| Plan for a late scratch, bye weeks, keeper leagues | Blocked by data availability |
| A season list next to the dynasty list; how much it counts (`ownListIs`); the limit of 2 points | Requires an owner decision |
| Smaller trade gains as better or worse; this week's FLEX from ranks | Not recommended |

Run again: `node --test "adapter/*.test.mjs"`, `node adapter/run.mjs`, `python -I adapter/ranks_real.py points pairs trades weekly rules` (first `e-models/season/s5_preseason.py`).
