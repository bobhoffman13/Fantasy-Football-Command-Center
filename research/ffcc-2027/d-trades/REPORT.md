# D. Trades: finding them, judging them, negotiating them

Labels: **REAL** = historical data. **SYNTHETIC** = invented leagues with a hidden truth; it shows whether the arithmetic works, not that it
wins in real football. **ASSUMED** = a choice, not a measurement. Square brackets are 95% intervals.
The real trades come from public dynasty leagues of one operator with paying members (full PPR, mostly 12 teams, 2019 to 2021). Your leagues may behave differently.
Last version, December 23, after the statistics review and two looks of the football review. Section 4a says what changed and what it did to the results.

## 1. The short version

1. **The promises now hold in real football.** (REAL players, points and prices; invented rosters; six seasons, 72 leagues) To win now: 4.9 points a week promised in August and 4.9 [4.4, 5.3] arrived; before week 9 6.3 and 6.0 [5.3, 6.7]. For later: +732 next-year value promised in August and +825 [493, 1,157] arrived; before week 9 +938 and +1,172 [935, 1,410]. (On that scale the 24th player of the list is worth about 2,600, the 60th about 1,000.)
2. **On real rosters too.** (REAL, 520 dynasty leagues of 2020) To win now 5.8 promised and 4.7 [4.5, 5.0] arrived, so about 81% of it; for later +902 and +1,062 [982, 1,150]. Managers who bought points that same day got 3.9 [3.2, 4.6] from their own trade, and the engine's best idea for the same team would have brought 5.1 [4.3, 5.8]. The difference, +1.2 [0.1, 2.1], is just outside chance, for the third version of the engine that was tried on these leagues. Nobody was asked whether they would have said yes.
3. **One in five still goes wrong.** Injuries and surprises stay. Under two points a week a proposal is a coin flip, so none is shown.
4. **Own opinions make a trade finder look much better than it is.** (REAL points, invented leagues) Let it choose the best of 10,000 possible trades with own projections at full weight, and it promises 11.9 points a week. 6.5 arrive.
   The cure is to believe an opinion only as far as it has earned: 24% [13, 34] over all players, 15% [4, 27] for one player against others at his position. Then 7.8 are promised and 7.1 [5.7, 8.3] arrive. The opinion tested was workstream E's model, not your ranking.
5. **Half of a price advantage is gone after a year, and age counts in full.** (REAL) In 15,698 accepted trades 47% [29, 61] of the price gap between the two sides was left 12 months later. What the age table says comes on top, and half of what the pick table says.
   Of 100 points of next-year value promised that way 107 [89, 124] arrived. The first version delivered 65.
6. **Do not punish a trade because many were searched, and do not search wider.** (REAL points) The popular penalty made the result worse: -1.0 points a week [-1.7, -0.3]. A search five times as large finds prettier trades on paper and no better ones in reality.
7. **For resale value a year later, a ranking from last season's production is worthless and buying dips loses.** (REAL) Of the disagreement with the market, -4% [-9, +1] came true for production, -26% [-39, -15] for buying players whose price fell.
8. **People who trade do not split the difference, and they rarely both get a better line-up.** (REAL) The price balance tells you almost nothing about which deal happened (51 to 52 out of 100, 50 is a coin flip).
   What tells you more: the points flow to the team with the better record (64 to 65 out of 100).
9. **You cannot learn one manager's habits from his trades.** (REAL) Only 6% [4, 9] of how one-sided a trade is belongs to the person. You would need about 15 trades of one person; the average manager makes fewer than 4 a year.
   So the engine gives reasons and levels, never "72% chance of a yes".
10. **Give the engine the order of your app's market prices, and your own list as an opinion.** Real managers paid a stable price per rank (REAL). Never tested: whether FantasyCalc's order is as good as the experts' order that was measured.
11. **The app's current finder** (SYNTHETIC): its trades are worth about nothing in truth (-0.1 [-0.5, 0.3] points a week in dynasty).

## 2. What was asked
Find trades without checking every combination; judge them from every side; handle three teams and "do B only if A worked"; give an opening offer, a fair target and
a walk-away point; never invent a probability of acceptance. Then try to break it: missed trades, trades that are bad in truth, the winner's curse, real accepted trades against fakes.

## 3. How it works
- **Everybody is judged with the market's order** (the app's FantasyCalc list; in these tests the expert consensus). Your own list and projections are an opinion: they move only your side, and only by the share an opinion has earned. A switch counts your list in full (`ownListIs: 'truth'` in the adapter).
- **Next-year value** counts a price gap only as far as it lasts (section 4a).
- **Two goals, never added up.** "Win now" means at least 2 points a week more for you, paid for with a limited amount of next-year value. "Later" means more next-year value for a limited loss of points.
  Which goals make sense depends on the title chance: contender, middle, rebuilder. In redraft leagues only "win now" exists.
- **Quarterbacks.** In Superflex no proposal leaves you or a partner with fewer than two of the 26 best quarterbacks. One that leaves you fewer than three says what the third is worth: about 2 points a week on real players, most of it not in the numbers.
- **What the numbers leave out stands under the proposal, in one sentence each:** you give clearly more than you get ("open at the full price"); a player counts as out until the end (four in ten such players came back); a team without a chance pays with its own first.
- **A shorter version of every deal** (`simpler`): the fewest pieces that keep both main players and three quarters of the gain. REAL points: 19% of the proposals have one, with 4.9 pieces cut to 3.6. Followed instead of the long version it brought -0.36 points a week [-0.65, -0.07] in a trade to win now, and -230 [-321, -139] next-year value in a trade for later (72 league dates)
- **Untouchable players and picks** can be named, yours and theirs (`untouchable`).
- **Finding.** For each rival the 11 most useful pieces of both teams are combined up to 3 for 2. A fast line-up check (exact when everybody always plays) removes most of them.
  Then the engine of B checks the best ones exactly, and the best version of each target is improved piece by piece over both full rosters.
- **Only additional cuts count.** After a rookie draft a roster may stand above the limit until the cuts of August. Those cuts come with or without a trade, so they are not charged to it, and a player the trade saves counts for it, on both sides. (Before the repair five players too many left three proposals or none of ten, `review/DISAGREEMENTS.md`, section 8.)
- **Rules are assertions.** One owner per player and pick, roster size with cuts, injured reserve and taxi, picks already traded away, a legal line-up for both teams, trade deadline. A trade that breaks one is not shown.
- **Reasons in words** for both sides, a level (they should refuse, long shot, could go either way, good reason) and the direction: how often accepted trades look like this one.

## 4. The numbers it runs on
All are in `PARAMS` in `desk.mjs`, with a label, and can be replaced without touching the code. The first four rows belong to the DynastyProcess value scale (expert consensus) and are not used when the engine gets a list.

| Parameter | Value | Label | Source |
|---|---|---|---|
| Normal price imbalance | 1.24 times | REAL | first quartile of accepted trades (Superflex, players only, n 1,714; coordinator's first look) |
| Largest price imbalance shown | 1.58 times | REAL | median of the same trades (R1's final figure: 1.49) |
| Price of 2 players for 1 star | 78% of the star in Superflex, 85% in 1QB | REAL | `r-real-leagues/markets/results/premium.json`, n 615 and 235 |
| 3 for 1 | 83% (Superflex), 85% (1QB) | REAL / copied from 2 for 1 | same file, n 99 |
| Star premium in redraft | none | ASSUMED | no real redraft trades available |
| Weight of own points projections, whole position | 24% [13, 34] | REAL | overall share of workstream E's model, players resampled (`review/1/results/a9_curse.json`). It mixes both kinds of opinion, so for a whole position it is a cautious value |
| Weight of own points projections, one player against his position | 15% [4, 27] | REAL | same file; measured on earlier seasons only it was 13 to 16% in every year (`results/curse_real_points.json`) |
| Weight of your own dynasty values | 0% | REAL | `results/curse_real_resale.json` |
| Weight of the age table | 100% | REAL | 1.20 [0.97, 1.45] when the judged season is left out of the table, 1.12 [0.91, 1.41] when its neighbours are left out too (`results/age_trust.json`). Until December 23: 65%, measured on a coarser table |
| Weight of workstream C's pick edge | 50% | REAL in part | fits the +15.6% that picks gained in a year at equal price (`who_wins.json`); measured on the scale of the price |
| Price advantage left after 12 months | 47% [29, 61] | REAL | R1, 15,698 trades; the number is read from B's `MARKET.lasting`, so there is one source. Used for every difference between what a side gets and gives, for both sides |
| Part of a predicted line-up gain that arrives | 87% | REAL | `results/curse_real_points.json` |
| Smallest gain shown to win now (`minPoints`) | 2 points a week | REAL | below that a proposal was a coin flip on real players (review 2) |
| Gain that counts as a reason for the partner (`partnerPoints`) | 0.5 points a week | ASSUMED | |
| Starting quarterbacks in Superflex (`quarterbacks`) | never under 2 for you and the partner, warning under 3, the 26 best count | REAL | 40 proposals that left fewer than two promised 4.3 points, 1.4 arrived (review 2) |
| What a weekly point is worth in next-year value (`perPoint`) | 560 contender, 320 middle, 170 rebuilder | ASSUMED, the numbers are REAL quartiles | **your decision**, see 4a; best player is about 10,400 |
| Share of the roster's next-year value one trade may cost (`spend`) | 6%, 2%, 0% | ASSUMED | **your decision** |
| Smallest gain for later (`minLater`, `leastLater`) | 10% of the bigger side in next-year value, and at least 150 | ASSUMED, JUDGEMENT | **your decision**; under 150 it is noise (review 2) |
| "Open at the full price" (`openAt`) | under 87% of the market price | JUDGEMENT | 67 of 1,441 win-now proposals on real players (review 2) |

`deskFor(L, { prices: 'real' })` judges every deal with R1's measured prices (dynasty only): packages then add up without a star factor, and the window is 1.14 to 1.34 times.
With `list` they add up too, and the window is 1.13 to 1.32 times: the closest quarter and half of the accepted trades on the rank curve (REAL, `results/lasting_check.json`).

## 4a. What the reviews changed, and what it did to the results
**After the statistics review**
- *Next-year value counts only what lasts.* The first version added up paper gains in full. Now the price gap between the two sides counts 47%, and what is known about age and picks is added on top. A player you have to cut counts in full, and so does what a team owns.
- *Any price list works.* `deskFor(L, { list })` takes a list in order, or values on any scale, and uses only the ranks (dynasty). R1's curve turns a rank into a price: `10000 x ((rank + 12) / 13) ^ -1.333` in Superflex, `^ -1.498` in 1QB.
  On that curve two players for one star come to 94% [87, 106] of him in Superflex and 90% [76, 110] in 1QB (REAL, `review/1/results/a6_market.json`), so no star factor is needed.
- *Own opinions get two weights*, 24% and 15%.

**After the football review** (`review/2-football.md`)
- *Picks grew on the wrong scale.* The growth of a pick was measured on one price scale and its price on another. A fourth-round pick bought for 148 counted 806 a year later, so the goal "later" sold good players for late picks. Growth is now measured on the scale of the price.
- *Your list was believed completely* on the way through the adapter. Now the market's order sets the prices and yours is an opinion.
- *Gains under 2 points are gone*, quarterbacks are protected, players can be untouchable.

**The last correction.** The replay of two seasons nobody had looked at (2021 and 2022) showed that August trades for now cost more next-year value than promised: -438 promised, -615 real. The weight of ageing, 65%, came from another, coarser table. The table in use earns full weight.

**After the reviewer's second look** (24 other leagues at both dates, 3,021 proposals, `review/2/second.mjs`)
- The reviewer would now follow both lists, but not take one proposal for a sure thing.
- *One of the corrections was wrong and is out again.* Middle teams paid less for a point late in the season. That was the reviewer's own idea. Without it their win-now trades before week 9 bring 1.0 points a week more [0.1, 2.0], at no visible price (-30 [-119, 104] next-year value). Likely, not proved.
- *The partner keeps two quarterbacks too.* Before, 92 of the 3,021 proposals left them fewer, 13 none. It costs you 0.2 points a week in August and nothing before week 9.
- *Sentences for what the numbers leave out*, and no "later" proposal under 150.
- *No gain, not built:* a price floor of 95%, at most three pieces in a deal (-1.5 points), counting the third quarterback or injured reserve in the numbers, bye weeks (0.03 wins a season).

**What it did.** REAL players, points and prices, rosters drafted at random, every team once the owner, its three best proposals per goal followed to week 15 and to the prices of the next summer.

| | Before the football review | After it | **Now** |
|---|---|---|---|
| Seasons, leagues, proposals | 4, 12, 835 for now | 6, 36, 2,224 for now | 6, 36, 2,229 for now |
| August, win now: points promised, arrived | 4.6, 4.4 | 4.9, 4.9 | **4.9, 4.9 [4.4, 5.3]** |
| ... line-up worse | 28% | 19% | **20%** |
| ... next-year value promised, arrived | -545, -514 | -448, -670 | **-459, -482 [-678, -286]** |
| Week 9, win now: points promised, arrived | 5.6, 5.2 | 5.9, 5.6 | **6.3, 6.0 [5.3, 6.7]** |
| ... line-up worse | 24% | 21% | **20%** |
| August, later: next-year value promised, arrived | +900, **-34** | +685, +754 | **+732, +825 [493, 1,157]** |
| Week 9, later: next-year value promised, arrived | +1,032, +448 | +838, +1,154 | **+938, +1,172 [935, 1,410]** |

The first column is the reviewer's sample (2023 to 2026), the others have six seasons and other leagues, so compare promise with result, not column with column.
On 15,698 accepted trades 90 [76, 107] of 100 promised points of next-year value arrived with the old pick growth, 117 [98, 133] after the pick correction and 107 [89, 124] now (REAL, `results/lasting_check_curve.json`).

**What your limits mean**
- **What a weekly point is worth in next-year value (`perPoint`).** The most a team pays for a point, and the least it takes for one: 560 for a contender, 320 in the middle, 170 for a rebuilder. These are the quartiles of 1,141 accepted trades in which one side bought line-up points (REAL: 167, 316, 556).
  So a contender pays no more than three of four buyers did, and a rebuilder takes no less than three of four sellers got.
- **Share of your roster one trade may cost (`spend`, 6%, 2%, 0%).** Value that is really gone a year later.
- **Smallest next-year gain worth a message (`minLater`, 10% of the bigger side).** In 80% of accepted trades one side gained that much (REAL).

## 5. Does it find the best trades?
SYNTHETIC. All possible trades up to 2 for 2 in the price window were checked in 32 full leagues, up to 580,000 per team, and compared with the fast search.

| Pieces per team in the search | Best trade: gain found | Of the ten best targets found | Worst league |
|---|---|---|---|
| 7 | 90% [83, 95] | 57% [49, 66] | nothing |
| **11 (used)** | **98% [96, 99]** | **80% [73, 87]** | 85% |
| 18 | 98% [96, 99] | 90% [84, 96] | 81% |

**Wider is not better.** With 18 pieces and more tries the list of ten is more complete, but on real players it earned nothing: 5.1 points a week arrived in August with both, before week 9 5.4 instead of 5.8 (REAL players, 24 leagues, four seasons). It takes 2.5 times as long. The extra finds are the ones that look good by accident.

Time in a real browser (Chromium; the lab machine was busy, so these are upper values). 4 times slower stands for a phone.

| Milliseconds | Superflex dynasty, desktop speed | Superflex dynasty, 4 times slower | Redraft, desktop speed | Redraft, 4 times slower |
|---|---|---|---|---|
| Set up the league | 223 | 1,012 | 88 | 318 |
| Find trades with all partners | 705 | 3,023 | 57 | 237 |
| ... the slowest single partner | 96 | 387 | 18 | 76 |
| Full check of five proposals (title odds) | 101 | 456 | 0 | 0 |
| One negotiation sheet | 8 | 33 | - | - |
| Answer to an offer, slowest of 20 | 13 | 61 | - | - |
| Three-team trades | 52 | 199 | 34 | 130 |

Memory: 15 MB in the browser. Searching sequences takes a few seconds in Node, so run it only when asked. Search one partner at a time in the app, so the screen never freezes for the whole search.

## 6. The winner's curse
The finder shows the best of thousands of trades. The best-looking one is partly the best and partly the one whose errors happen to point upward.

**REAL points, invented leagues.** Leagues were drafted at random from real players of seven seasons (2020 to 2026; 2026 is still being played), 40 leagues per season.
"Own" is workstream E's model, trained on earlier seasons only. It is not your ranking. Seasons are resampled for the intervals.

| Best of | Own opinions in full: promised | arrived | Own opinions at 24%: promised | arrived | Consensus only: promised | arrived |
|---|---|---|---|---|---|---|
| 10 | 5.5 | 3.5 [2.4, 4.5] | 4.5 | 3.4 [2.7, 4.3] | 4.4 | 3.6 [2.9, 4.5] |
| 100 | 8.6 | 4.7 [4.0, 5.4] | 6.3 | 5.7 [4.7, 6.7] | 6.2 | 5.2 [4.4, 6.3] |
| 1,000 | 10.4 | 5.4 [4.8, 6.1] | 7.3 | 6.2 [5.6, 6.8] | 7.1 | 5.7 [5.0, 6.5] |
| 10,000 | 11.9 | 6.5 [5.3, 8.1] | 8.0 | 7.0 [6.1, 8.1] | 7.7 | 6.3 [5.1, 7.5] |

- About one in four of the chosen trades (21 to 26%) ends badly for you under every method. No method removes that.
- Compared with no correction, paired by season: 24% weight +0.5 [-1.4, +2.2], consensus only -0.2 [-2.9, +2.4], both sources must agree +0.4 [-0.7, +1.6],
  penalty for the number searched **-1.0 [-1.7, -0.3]**. Only the penalty is clearly different, and it is worse.
- **Two weights, now built in** (24% for a whole position, 15% inside it): 7.8 promised, 7.1 [5.7, 8.3] arrived. As honest as one weight, not better.
- The statistics review repeated the search with its own code: at 24% it got 8.7 promised and 8.8 [5.9, 11.7] arrived (`review/1/results/a9_curse.json`).
- 24% has the interval [13, 34] when players are resampled, and 15% has [4, 27]. So the shares are roughly right, not exactly.
- The right share changes from season to season (6 to 34%) and by position (WR 15%, QB and RB 26%, TE 35%). Measure it again every year.

**SYNTHETIC, to see why.** When opinions are pure noise, full weight costs 3.2 points a week [1.8, 4.7] against the measured share. When they are good (80% true),
ignoring them costs 4.4 [3.0, 5.6]. Averaging two sources helps only when they are truly independent: +3.0 [1.5, 4.5] at 50% true. The two real models share 80% of their
disagreements with the market, and there averaging gained nothing (+0.1 [-0.6, +0.9]).

**REAL, resale value 12 months later** (dated dynasty consensus, 19 dates Superflex, 23 dates 1QB):

| Opinion that disagrees with the market | Part that came true, Superflex | 1QB |
|---|---|---|
| Ranking from last season's production | -4% [-9, +1] | -2% [-5, +2] |
| Age, coarse groups from earlier years only | 64% [40, 86] | 68% [49, 84] |
| Age, the table of workstream B, judged season left out | 120% [97, 145] | not measured |
| Momentum: rose in the last 3 months | 26% [14, 41] | 31% [16, 47] |
| Buying the dip | -26% [-39, -15] | -31% [-49, -16] |

**Recommendation:** pull every opinion toward the consensus by the share it has earned, measured every year; no penalty for the number of trades searched.

## 7. Do real trades look like the ones we propose?
REAL. 3,363 accepted trades from the 2020 season, both rosters rebuilt as they were just before the trade. Each real trade is compared with fakes.
The number is how often the real trade scores higher than its fake. 50 means the score knows nothing.

| Score | Against random deals | Against deals of equal price between the same teams | Against the same offer to another team |
|---|---|---|---|
| Price balance alone | 77 [76, 78] | 51 [50, 52] | 52 [51, 53] |
| Line-up need alone | 55 [54, 56] | 59 [58, 61] | 58 [57, 59] |
| Timeline (record and age) alone | 60 [58, 61] | 60 [59, 62] | 64 [62, 65] |
| Our "both sides have a reason" | 64 [64, 65] | 53 [52, 54] | 54 [53, 55] |
| Need and timeline | 61 [60, 62] | 63 [62, 65] | 66 [66, 68] |
| Everything together | 80 [79, 80] | 64 [63, 65] | 67 [66, 68] |

- **Need and timeline add a little beyond value, not a lot.** They help choose the partner. They cannot tell you whether that manager will say yes.
- The best single sign: line-up points go to the team with the better record (64 [63, 66] and 65 [64, 66]). In 68% [66, 70] of real trades they did.
- "Both line-ups gain" scores 44 [43, 46]: worse than a coin flip. Real managers rarely think like that.
- Next-year value goes to the team with the worse record (59 [57, 60] and 60 [59, 62]).
- Only 3.4% of real trades get "could go either way" or better from us on both sides, fakes of equal price 2.0%. The engine is much pickier than people are. It ranks trades; it does not imitate managers.
- Old veterans go to good teams (60 [58, 62]), young packages go to bad teams (42 [41, 44] to the team with the better record).
This section was measured before the football review; the parts it uses (price balance, need, record, age) have not changed.

## 8. Are the proposals good?
Three tests. They all assume that everybody accepts.

### 8.1 Real players, six seasons
REAL players, expert lists of the day, points and prices a year later; SYNTHETIC rosters: 36 leagues of twelve teams, drafted at random from what experts thought two years earlier, with two rookie drafts after that. 2021 to 2026.
Every team is once the owner; its best three proposals per goal are followed to week 15 and to the prices of the next summer (not known yet for 2026). The engine sees only what was known on that day. Intervals: seasons.

| | Proposals | Points a week promised | Arrived | Line-up worse | Next-year value promised | Arrived |
|---|---|---|---|---|---|---|
| **August, win now** | 1,142 | 4.9 | 4.9 [4.4, 5.3] | 20% | -459 | -482 [-678, -286] |
| ... contender | 300 | 6.4 | 7.2 [4.9, 9.5] | 9% | -935 | -729 [-1,164, -294] |
| ... middle | 639 | 4.5 | 4.1 [3.3, 4.9] | 21% | -409 | -477 [-759, -194] |
| ... rebuilder | 203 | 3.8 | 3.9 [2.5, 5.3] | 29% | +109 | -23 [-642, 596] |
| ... promised 2 to 4 | 395 | 3.2 | 3.2 [2.5, 3.9] | 26% | -246 | -360 [-606, -114] |
| ... promised 4 or more | 747 | 5.7 | 5.7 [5.1, 6.3] | 16% | -576 | -538 [-778, -297] |
| **Before week 9, win now** | 1,087 | 6.3 | 6.0 [5.3, 6.7] | 20% | -418 | -276 [-629, 76] |
| ... contender | 354 | 8.6 | 8.2 [6.1, 10.4] | 13% | -1,027 | -956 [-1,485, -428] |
| ... middle | 357 | 5.9 | 5.5 [5.1, 5.9] | 21% | -389 | -275 [-739, 190] |
| ... rebuilder | 376 | 4.4 | 4.5 [3.2, 5.8] | 26% | +127 | +386 [194, 578] |
| ... promised 2 to 4 | 258 | 3.1 | 3.3 [1.9, 4.7] | 29% | +0 | +132 [21, 243] |
| ... promised 4 or more | 829 | 7.3 | 6.8 [5.9, 7.7] | 17% | -545 | -412 [-901, 78] |
| **August, later** | 1,216 | -1.4 | -1.0 [-2.1, 0.0] | 55% | +732 | +825 [493, 1,157] |
| ... contender | 248 | 0.5 | 0.6 [-1.0, 2.1] | 42% | +496 | +546 [313, 779] |
| ... middle | 611 | 0.0 | 0.2 [-0.3, 0.6] | 49% | +549 | +652 [314, 990] |
| ... rebuilder | 357 | -5.3 | -4.2 [-6.7, -1.8] | 74% | +1,227 | +1,317 [708, 1,926] |
| **Before week 9, later** | 1,260 | -2.6 | -2.6 [-4.3, -0.9] | 62% | +938 | +1,172 [935, 1,410] |
| ... contender | 327 | 0.7 | 0.7 [-0.4, 1.7] | 46% | +576 | +766 [573, 960] |
| ... middle | 348 | 0.4 | 0.5 [-1.4, 2.4] | 47% | +676 | +1,037 [602, 1,472] |
| ... rebuilder | 585 | -6.2 | -6.3 [-9.0, -3.7] | 80% | +1,287 | +1,455 [1,133, 1,778] |

- **Points: what is promised arrives, on average.** Single trades miss widely: about one in five leaves you with a worse line-up, one in four when only 2 to 4 points were promised.
- **Next-year value: right on average since the last correction.** About four of five proposals "for later" are really worth more a year later (77% in August, 82% before week 9).
- **A rebuilder pays for the future with 4 to 7 points a week.** That is a lost season. It is only worth it if five seasons count for you (`f-seasons/REPORT.md`).
- Trades that bring in a third or fourth-round pick were rare (40 in August) and brought less than they promised (+650 promised and +238 [-457, 933] arrived). Take such picks as a bonus, not as payment.

### 8.2 Real rosters, one season
REAL: 520 dynasty leagues of 2020 (421 Superflex) as they stood before their first accepted trade of weeks 2 to 9: real rosters, records, expert lists of that day, points to week 16, prices a year later. For four teams per league, the two that traded that day and two others.
ASSUMED: every team still owned its picks of 2021 and 2022. One season only, so the intervals cover leagues, not years.

| | n | Points a week promised | Arrived | Line-up worse | Next-year value promised | Arrived |
|---|---|---|---|---|---|---|
| **The engine, win now** | 4,124 | 5.8 | 4.7 [4.5, 5.0] | 22% | -527 | -201 [-294, -113] |
| ... contender | 1,623 | 7.7 | 6.8 [6.4, 7.2] | 14% | -1,039 | -582 [-739, -427] |
| ... middle | 1,495 | 5.0 | 4.0 [3.6, 4.3] | 22% | -413 | -204 [-337, -69] |
| ... rebuilder | 1,006 | 4.0 | 2.5 [1.9, 3.0] | 37% | +112 | +403 [216, 592] |
| ... promised 2 to 4 | 1,050 | 3.1 | 2.3 [1.9, 2.7] | 34% | -120 | +125 [-31, 290] |
| ... promised 4 or more | 3,074 | 6.8 | 5.6 [5.3, 5.8] | 18% | -667 | -314 [-422, -212] |
| **The engine, later** | 5,457 | -3.5 | -3.1 [-3.4, -2.8] | 67% | +902 | +1,062 [982, 1,150] |
| ... contender | 1,042 | 0.4 | -0.1 [-0.5, 0.3] | 50% | +465 | +738 [588, 877] |
| ... middle | 1,310 | 0.0 | -0.3 [-0.7, 0.0] | 50% | +515 | +607 [474, 751] |
| ... rebuilder | 3,105 | -6.3 | -5.3 [-5.6, -4.9] | 79% | +1,214 | +1,365 [1,253, 1,487] |
| **The managers' own trades,** side that bought 2 points or more | 303 | 5.0 | 3.8 [3.2, 4.4] | 25% | -543 | -605 [-852, -361] |
| ... side that bought next-year value (100 or more) | 447 | -2.0 | -1.8 [-2.4, -1.3] | 60% | +704 | +552 [336, 751] |

- 72% of the teams get a proposal to win now (100% of the contenders, 45% of the rebuilders) and 92% one for later. So the engine nearly always has something to say. That is no reason to trade: its first idea was no better than its third.
- **On real rosters 81% of the promised points arrived**, not all of them. The managers' own trades had the same shortfall: 5.0 on paper, 3.9 arrived (78%). The price was lower than promised in this year (-527 and -201).
- **What the partner gets is thinner than we show.** When you buy points, the partner gives up points (-4.5 and -3.7 a week, promised and arrived) for next-year value, and in 2020 only about half of that value came: +613 promised, +319 [228, 409] arrived.
  Over six seasons it came in full (section 8.1 is the mirror image). So their reason is real, but do not oversell it. When you sell for later, the partner gains points as promised (3.7 promised, 3.4 arrived) and pays the price (-806 and -926).

| Same team, same day (244 teams) | Points a week arrived | Next-year value arrived |
|---|---|---|
| Their own trade | 3.9 [3.2, 4.6] | -467 [-795, -218] |
| The engine's best proposal | 5.1 [4.3, 5.8] | -196 [-535, 146] |
| Difference | +1.2 [0.1, 2.1] | +220 [-142, 608] |

- **Against people who made a trade that day** the engine's best idea would have brought +1.2 [0.1, 2.1] points a week more; what it cost less (+220 [-142, 608] next-year value) can be chance. Do not lean on it: this is the third version of the engine on the same leagues, the one before showed +0.7 [-0.4, 1.6], and their trade had a partner who said yes. Ours did not.

### 8.3 Invented leagues with a hidden truth
SYNTHETIC. The true strength of every player is known there; the finder does not see it. 40 leagues of each kind that were never used while the engine was built (Superflex dynasty, 1QB dynasty, half-PPR redraft).

| Format | Finder | n | Promised | Arrived in truth | Bad for you | Partner should refuse | Partner loses on both counts in truth |
|---|---|---|---|---|---|---|---|
| Dynasty, win now | **This engine** | 449 | +5.8 | +5.7 [+5.2, +6.2] | 5% | 0% | 7% |
| Dynasty, win now | This engine, own opinions in full | 480 | +8.2 | +4.1 [+3.6, +4.6] | 12% | 0% | 9% |
| Dynasty, win now | This engine, consensus only | 441 | +5.7 | +5.5 [+5.0, +6.0] | 5% | 0% | 5% |
| Dynasty, win now | Simple rule: equal price, sorted by your line-up gain | 480 | +5.8 | +5.2 [+4.7, +5.8] | 11% | 71% | 2% |
| Dynasty, win now | Simple rule: equal price, sorted by the smaller of both gains | 480 | +1.3 | +1.4 [+0.9, +1.8] | 17% | 14% | 16% |
| Dynasty, win now | The app's finder today | 480 | +0.2 | -0.1 [-0.5, +0.3] | 16% | 56% | 30% |
| Redraft | **This engine** | 87 | +3.5 | +2.6 [+1.7, +3.5] | 29% | 0% | 31% |
| Redraft | This engine, own opinions in full | 240 | +6.1 | +1.4 [+0.5, +2.2] | 37% | 0% | 36% |
| Redraft | This engine, consensus only | 66 | +3.6 | +3.1 [+1.6, +4.5] | 27% | 0% | 35% |
| Redraft | Simple rule: equal price, sorted by your line-up gain | 240 | +1.7 | +3.8 [+3.1, +4.5] | 18% | 88% | 61% |
| Redraft | Simple rule: equal price, sorted by the smaller of both gains | 240 | +1.1 | +1.4 [+0.8, +1.9] | 33% | 13% | 29% |
| Redraft | The app's finder today | 240 | +0.2 | +0.1 [-0.3, +0.6] | 46% | 59% | 53% |

Goal "later" in dynasty (425 proposals): +1,134 next-year value for -0.7 [-1.2, -0.3] points a week. None made you worse off in both.

- **Dynasty: the promise arrives.** +5.8 promised, +5.7 [5.2, 6.2] arrived, 5% of the proposals leave you worse off. Real football is harsher (8.1: one in five), because real injuries and roles are wilder than our invented ones.
- **The simple rule finds about as much for you, because it ignores the other side.** +5.2 points a week, but 71% of its deals are ones the partner should refuse; in truth they cost the partner 5.3 points a week.
- **Redraft: not convincing.** Without future value a trade helps both sides only when both rosters fit badly. +3.5 promised, +2.6 [1.7, 3.5] arrived, 29% of the deals are bad for you, and the partner loses in 31%. The simple rule arrives at +3.8, but 88% of its deals should be refused.
- **The app's finder** finds trades worth about nothing: -0.1 [-0.5, 0.3] in dynasty, +0.1 [-0.3, 0.6] in redraft.
- "Partner should refuse" is 0% for this engine by construction: it only shows deals that make sense from the partner's own point of view. The last column is the truth the partner cannot see.
- **Judged at prices real managers paid** (`prices: 'real'`, packages add up, no star tax): 5.2 promised, 4.9 [4.3, 5.5] arrived, 8% bad (433 proposals); the simple rule should be refused in 68%. The intervals overlap, so this test does not say which price scale is better.
  The evidence for the real prices is R1's: given one side of a real trade and 19 possible other sides, they pick the side that was really exchanged better than consensus values do (held out, +0.21 bits per pick [0.18, 0.23] in Superflex, REAL).

## 9. The ten worst trades it still proposes
SYNTHETIC. The ten proposals of the 40 fresh leagues that turned out worst for you in truth.

| | Format | You send | You get | Promised | In truth for you | In truth for the partner |
|---|---|---|---|---|---|---|
| 1 | Redraft | Malik Nightwell (RB, 25) + Vance Silverlake (TE, 30) | Amari Umberfield (QB, 27) + Silas Northrupe (TE, 21) | +3.3 | -5.8 | +4.8 |
| 2 | Redraft | Kade Vostrikova (WR, 21) + Jax Kingsbarrow (RB, 21) | Jules Hargrave-Lowe (RB, 21) + Knox Cobblestone (RB, 26) | +2.1 | -5.7 | +5.8 |
| 3 | Redraft | Tavo Okonrae (QB, 25) + Kade Fenwicke (TE, 25) | Jax Abernale (RB, 23) + Orin Drumheller-Fox (RB, 23) + Kade Hollinswood (TE, 23) | +2.1 | -4.9 | +11.3 |
| 4 | Redraft | Quade Pellegrave (RB, 23) + Tavo Thackerley (QB, 25) | Teague Cobblestone (WR, 24) + Rafe Lockridge-Vale (RB, 24) + Wells Wintersmere (QB, 31) | +2.7 | -4.5 | +11.2 |
| 5 | Superflex dynasty | Tobin Pellegrave (RB, 25) + Orin Farrowgate (WR, 22) | Lior Yarborne (QB, 25) + Luca Rookwoode (WR, 27) + Quade Fenwicke (WR, 26) | +3.9 | -3.7 | +9.2 |
| 6 | Redraft | Quade Iverdale (WR, 28) + Teague Umberfield (WR, 26) | Brix Kettleburn (TE, 22) + Rook Oyelarin (WR, 24) + Kesh Pellegrave (TE, 24) | +2.0 | -3.3 | +6.2 |
| 7 | 1QB dynasty | your 2027 1st-round pick + Marlo Fenwicke (TE, 26) + your 2028 1st-round pick | Tobin Castellory (TE, 23) + Tavo Dunmarrow (RB, 23) | +3.4 | -3.3 | +7.4 |
| 8 | 1QB dynasty | your 2027 1st-round pick + your 2029 1st-round pick + Dash Oakenshaw (WR, 25) | Rafe Yarborne (WR, 29) + Malik Jessamine (RB, 21) | +3.0 | -3.1 | +1.2 |
| 9 | Redraft | Dray Farrowgate (RB, 22) + Ovie Fenwicke (WR, 25) | Halden Standish-Cole (WR, 21) + Soren Inglefort (WR, 22) | +2.7 | -3.1 | +4.2 |
| 10 | Superflex dynasty | Kade Zellwinger (QB, 29) | Orin Ravensholt (WR, 23) + Team G's 2028 1st-round pick + Ellis Ashgrove (RB, 23) | +3.4 | -2.9 | +7.8 |

**Why the engine believed them.** The experts were wrong about at least one key player, and the engine cannot know that. 6 of 10 are redraft trades (redraft is 9% of all proposals), and 10 of 10 promised less than 4 points a week.
The remedy is not a cleverer score. Do not send redraft proposals without your own reason, and treat small promises as noise.

## 10. Negotiation, three teams, sequences
- **Negotiation sheet.** The opening offer favours you by about as much as single experts disagree about such a package; when it goes further, the sheet says so.
  The fair target is about even at market price and still gives both sides a reason. The walk-away point is the last package that still keeps your goal, your spending limit and beats your next best deal. No fixed percentages.
  SYNTHETIC: 91% of 68 proposals had room to negotiate. In the typical one they get 17% less than they give at market price in the opening offer, 3% less at the target, and 18% more at the walk-away point. Single experts differ by about 22% on such a package, so the opening is low but not absurd.
- **Two lines for the phone** (`describeShort`): what you give and get, the gain that usually arrives, the price, what the other side gets, and how many notes wait behind a tap. 46 words instead of 176 (median of 206 proposals, SYNTHETIC leagues).
- **One player in mind** (`findTrades(D, { must: [key] })`): "what would he cost me?" and "who pays for him?". Same rules, same checks; the ordinary search gives exactly the same proposals as before.
- **An offer comes in** (`answer.mjs`). Four answers. *Take it*: it reaches your goal at about the full price. *Worth it, but not yet*: it reaches your goal, but you would give clearly more than you get, so ask for a better version first and keep the offer as your last word.
  *Not like this*: a version one or two pieces away reaches your goal and still gives them a reason. *Say no*: there is no such version.
  They send what suits them, so only 60 of 100 promised next-year points count. A rebuilding team that is paid 1.1 times the price or more does not count this season's points.
  A counter keeps the piece they asked for, adds nothing dearer, and is told as the change: "keep X, get Y as well". About a tenth of a second.
  REAL: both sides of the 520 accepted trades of 2020, each asked as if the other side had just sent the offer (814 sides; 226 more could not be judged, mostly because the data do not say who owned a pick). "Take it, to win now" for 11%: 4.4 points a week promised, 3.1 [2.2, 4.1] arrived. "Take it, for later" for 18%: +723 promised, +580 [332, 849] arrived. **A no does not mean a bad trade** (63%): those sides came out about even, +0.5 [0.2, 0.9] points and -167 [-282, -55] value. A counter was found for 8%, mostly with two changes. If the other side had said yes, the first question would have brought +1.3 [-0.3, 2.8] points a week more than the accepted deal in 39 trades to win now, and +343 [96, 556] more value in 29 for later. One season; both sides of one trade were judged separately, and only 2% of the trades were a "take it" for both. 
  **3,775 offers in 20 new leagues** (REAL players, points and prices, invented rosters; the football reviewer's test, repeated after the correction, `review/2/offers.mjs`): what was taken at once to win now brought 3.9 points a week [2.1, 5.5] of 4.1 promised. For 211 dear offers (0.79 back for 1 given) the better first question would have brought 0.5 points [0.1, 1.0] and 752 next-year value [540, 983] more than the offer itself, ASSUMED they agree. Refused offers would have cost 2.0 points a week and 883 value. No counter puts a dearer piece on the table than the one they asked for; before the correction one in five did.
- **Three teams.** Every team must gain, and the trade is only shown when it beats the best two-team deal. SYNTHETIC: three-team deals existed for almost every dynasty team, but they beat the best two-team deal for only 38% (win now) and 38% (later) of the 16 teams, and were no better on average (5.9 against 7.0 points a week). In redraft a good deal of any kind is rare: two-team deals for 13% of 8 teams, three-team deals for 25%. Use them when two teams cannot agree.
- **Sequences.** "Do B only if A was accepted." After A, both rosters are changed and B is checked again from the start. If A fails, B disappears. SYNTHETIC: a useful second step existed for 88% of the dynasty teams that play for this season; the two steps together promised 10.0 points a week against 7.0 for the best single trade (on paper).

## 11. When would a probability of acceptance be honest?
- (ASSUMED rates, exact arithmetic) If managers differ by 5 points around an average yes rate of 20%, you need 64 offers *per manager* before the manager's own rate beats the average. If they differ by 10 points, 16.
- (REAL) How much a manager overpays is only 6% [4, 9] a personal habit (4,541 trades, 3,816 managers). About 15 trades per person are needed, at least 10. Managers make about 1.1 trades during the season and 2.6 before it.
- (SYNTHETIC offers with the real signal strength) One model for the whole league beats "everybody says yes equally often" in 65% of cases after 25 offers, 90% after 50, 97% after 100.
- **Refused offers are recorded nowhere we can legally read.** The first source would be your own log of offers and answers.

## 12. What failed or did not help
- **Searching wider** (18 pieces instead of 11, more tries): nicer promises, the same result on real players (section 5).
- **Sorting by "points left after paying for them"** instead of by points: 0.2 to 0.4 points a week less, and no next-year value saved.
- **Completing a good idea with one more small piece**: no better best trade.
- **Offering to teams that have just lost a starter**: they do not trade more often and do not pay more (REAL, 17,784 lost starters, `r-real-leagues/markets/REPORT.md`).
- Halving the old limits for a weekly point (700, 350, 120): a rebuilder would have sold a point for a price that only 16% of real sellers accepted. The quartiles of real trades replaced it.
- A penalty for the number of trades searched: worse on real players.
- **Paying less for a point late in the season**: 1 point a week less for teams in the middle (section 4a).
- **Bye weeks in a trade**: good against bad ones are 0.03 wins a season (REAL, `review/2-football.md`).
- "Both sides must gain line-up points": real trades look the opposite.
- Deciding contender or rebuilder by the record so far: does not separate real trades better than title odds (52 out of 100).
- Our level score is a weak detector of real trades (53 to 54 out of 100 against equal-price fakes).
- An own dynasty ranking from production, and buying players whose price fell: no resale value.
- Early versions called a trade "plausible" although the partner lost 16 points a week, or let a contender pay a first-round pick for less than a point a week. Both sides now have to pass the same test.

## 13. Limits
- **Everybody says yes in all these tests.** How many of the proposals a real manager would accept is unknown, and no test of ours can tell.
- **No engine of this lab has seen your leagues.** The league format of the real data is close, not equal: full PPR instead of half PPR, three of four Superflex, half with a tight end premium.
- **The 47% is itself uncertain** ([29, 61]), and lower when only players change hands (36 to 46%). After two years 34% [11, 52] are left; the desk shows one year only.
- **The ageing weight was corrected after a look at the replay** of 2021 to 2025. The new value comes from other tests (section 4), but the last column of section 4a is no longer a blind test. Points were not touched by it. The reviewer's 24 leagues were new, their seasons were not.
- **The price per rank was measured with expert ranks.** Nobody has tested it with FantasyCalc's order. It covers dynasty only.
- **The weights for own opinions come from workstream E's model.** Your ranking may deserve more or less. Measure it as soon as one season of your own projections exists.
- Title odds move by 0.86 points from one simulation to the next at 1,500 seasons. A difference of one point of title chance between two proposals is noise.
- The price window of 1.58 leaves out half of the trades that real managers made. That is on purpose: about half of such a gap is still there a year later.
- In redraft the consensus "price" is still the dynasty price. B's engine offers `redraft` values; a real redraft ranking is needed as input.

## 14. For other workstreams
- **App, prices:** pass the app's own FantasyCalc values as `list`. Do not use the star factors 0.78 and 0.85 or `prices: 'real'` with them: both belong to the DynastyProcess scale and to expert ranks.
- **App, picks:** build the board with `createPicks({ ..., prices: pricesFromTrades(pick_prices, { now, ownerStrength }) })` from `c-picks/picks.mjs` and pass `pickValue: board.pickValue`. Then a first costs what managers paid at that time of year and for that original owner (REAL, 2019 to 2021).
- C: `board.pickValue` returns `price12` and `price24` as well, so every user of the board sees how a first grows in a year. A pick that has been used is worth nothing in both engines.
- B: `trade().longTerm` follows the same rule as the desk (gap 47%, ageing in full, picks half), and a test keeps the two equal.
- Data traps we hit: the 1QB page `dynasty-offense` mixes ranking types (use type `do`); the 1QB consensus starts on 2020-10-16; the raw Superflex page had a single expert before March 2021.

## 15. What each part is ready for

| Capability | Class | Why |
|---|---|---|
| Legal two-team proposals with cuts, reasons for both sides and rule checks (dynasty) | Ready for production integration review | REAL players, 36 leagues at two dates, six seasons: 4.9 promised and 4.9 arrived in August, 6.3 and 6.0 before week 9. REAL rosters, 520 leagues of one season: 5.8 and 4.7. No proposal broke a rule. Never run on your leagues; whether people accept is unknown |
| The same deal with fewer pieces | Ready for production integration review | REAL points: 19% of the proposals have one, with 4.9 pieces cut to 3.6. Followed instead of the long version it brought -0.36 points a week [-0.65, -0.07] in a trade to win now, and -230 [-321, -139] next-year value in a trade for later (72 league dates) |
| Next-year value that counts only what lasts | Ready for production integration review | REAL: 107 [89, 124] of 100 promised points arrived in 15,698 accepted trades; +732 promised and +825 [493, 1,157] arrived in August, +938 promised and +1,172 [935, 1,410] arrived before week 9 in 36 replayed leagues |
| Any price list by rank (`list`), for the app's own values | Promising but requires further validation | Same proposals on every scale (tested); the price per rank is REAL but measured with expert ranks, dynasty only |
| Pulling own opinions toward the consensus by a measured share, smaller inside a position | Ready for production integration review | REAL points, invented leagues: 7 seasons, promise and result agree (7.8 and 7.1); measured on workstream E's model, so measure it for your ranking |
| Same finder in redraft leagues | Promising but requires further validation | SYNTHETIC, 40 fresh leagues: +3.5 promised, +2.6 [1.7, 3.5] arrived, 29% of the deals bad for you, the partner loses in 31%. Needs redraft prices and your own reason |
| Choosing the partner by need, record and age | Promising but requires further validation | REAL 66 out of 100, but it shows who trades with whom, not who says yes |
| Negotiation sheet with opening, target and walk-away | Promising but requires further validation | Built from both sides' values and expert disagreement; no real negotiation to test it on |
| Answer to an offer you receive: take it, ask for more first, change it, or no | Promising but requires further validation | REAL, one season: 4.4 points promised and 3.1 [2.2, 4.1] arrived for offers to take now; counters would have brought +1.3 [-0.3, 2.8] points more. Corrected after the football review (price, counters, trust in next year); the correction is tested, not reviewed again |
| Judging fairness at prices real managers paid (`prices: 'real'`) | Promising but requires further validation | REAL evidence comes from R1; SYNTHETIC here: you gain 4.9 instead of 5.7 points a week, the intervals overlap. One operator, 2019 to 2021 |
| Three-team trades and conditional sequences | Promising but requires further validation | Legal and quick enough, but only on paper; three teams win when two cannot agree |
| Probability that a manager accepts | Blocked by data availability | Needs about 15 trades per person, or about 50 logged offers in your league for a league-wide model; refused offers are not public |
| What a weekly point is worth to you, how much of your roster's future one trade may cost, and the smallest gain for later worth a message | Requires an owner decision | Set to the quartiles of real trades (560, 320, 170), 6%, 2%, 0% of the roster and 10% of the bigger side in `PARAMS` |
| Penalty for the number of trades searched, a wider search, sorting by points minus price, a lower limit late in the season | Not recommended | REAL: -1.0 points a week [-1.7, -0.3]; no gain; 0.2 to 0.4 points less; 1.0 points less [0.1, 2.0] for middle teams |
| "Both line-ups must gain" as a filter | Not recommended | REAL: real trades look less like that than fakes (44 out of 100) |
| Own production ranking for resale, buying the dip | Not recommended | REAL: -4% and -26% of the disagreement came true |

## 16. Reproduce
```bash
bash research/ffcc-2027/d-trades/run_all.sh synthetic      # tests, winner's curse, recall, truth test, multi-team, browser speed, demo
bash research/ffcc-2027/d-trades/run_all.sh real           # needs the lab data, E's season forecasts and R1's working files
bash research/ffcc-2027/d-trades/run_all.sh replay         # real players 2021 to 2026 and real rosters of 2020 (about an hour of CPU)
node research/ffcc-2027/d-trades/exp-truth.mjs 12 --real-prices   # the truth test with R1's prices; FROM=100: leagues never used while the desk was built
node research/ffcc-2027/d-trades/demo.mjs dynastySfTep 3   # five readable proposals with negotiation sheets for a synthetic league
```
