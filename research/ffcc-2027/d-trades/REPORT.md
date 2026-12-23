# D. Trades: finding them, judging them, negotiating them

Labels: **REAL** = historical data. **SYNTHETIC** = invented leagues with a hidden truth; it shows whether the arithmetic works, not that it
wins in real football. **ASSUMED** = a choice, not a measurement. Intervals in square brackets are 95%.
The real trades come from public dynasty leagues of one operator with paying members (full PPR, mostly 12 teams, 2019 to 2021). Your leagues may behave differently.
Updated on December 23 after the statistics review: section 4a says what changed and what it did to the results.

## 1. The short version

1. **Own opinions about players make a trade finder look much better than it is.** (REAL points, invented leagues) Let it choose the best of 10,000 possible trades with
   own projections at full weight, and it promises 11.9 points a week. 6.5 arrive. The more trades it searches, the bigger the gap. The opinion tested was workstream E's model, not your ranking.
2. **The cure is simple: believe an opinion only as much as it has earned.** (REAL) That is 24% [13, 34] over all players and 15% [4, 27] for one player against others at his position.
   With both shares the promise becomes honest (REAL points, invented leagues): 7.8 promised, 7.1 arrived [5.7, 8.3]. It did not prove that it finds *better* trades (+0.6 points [-1.4, +2.5]).
   Most of the gain comes from fitting rosters together, not from knowing players better than the experts.
3. **Half of a price advantage is gone after a year. The engine now counts it that way.** (REAL) In 15,698 accepted trades 47% [29, 61] of the price gap between the two sides was left 12 months later.
   The next-year numbers of the first version delivered 65% [48, 77] of what they promised. The new ones deliver 98% [79, 114]. It cuts both ways: the future value you pay to win now also costs only about half.
4. **Do not punish a trade because many were searched.** (REAL points, invented leagues) That popular correction made the real result worse: -1.0 points [-1.7, -0.3].
5. **For resale value a year later, a ranking from last season's production is worthless and buying dips loses.** (REAL) Of the disagreement with the
   market, -4% [-9, +1] came true for production, -26% [-39, -15] for buying players whose price fell. Age is the opinion that works: 64% [40, 86].
6. **People who trade do not split the difference, and they rarely both get a better line-up.** (REAL) The price balance tells you almost nothing about which deal happened
   (51 to 52 out of 100, 50 is a coin flip). "Both line-ups must get better" is even a bad rule (44 out of 100). What tells you more: the points flow to the team with the better record (64 to 65 out of 100).
7. **You cannot learn one manager's habits from his trades.** (REAL) Only 6% [4, 9] of how one-sided a trade is belongs to the person. You would need about
   15 trades of one person; the average manager makes fewer than 4 a year. So the engine gives reasons and levels, never "72% chance of a yes".
8. **Against simple rules (SYNTHETIC):** in dynasty the proposals gained 4.7 points a week in truth [+3.7, +5.8] and 6% left you worse off. The simple rule "equal price, sorted by my line-up gain" arrives at 5.6, but the other side should refuse 75% of its deals.
   In redraft the engine is not convincing: +1.1 [-0.2, +2.3], 33% bad for you.
9. **Give the engine the price list of your app, but only its order.** Real managers paid a stable price per rank (REAL). With `list` the desk uses that price, and packages add up without a star factor.
   Never tested: whether FantasyCalc's order is as good as the experts' order that was measured.
10. **The app's current finder** (SYNTHETIC): its trades are worth about nothing in truth (-0.3 points a week [-0.9, +0.3] in dynasty), and the other side should refuse 52% of them.

## 2. What was asked
Find trades without checking every combination; judge them from every side; handle three teams and "do B only if A worked"; give an opening offer, a fair target and
a walk-away point; never invent a probability of acceptance. Then try to break it: missed trades, trades that are bad in truth, the winner's curse, real accepted trades against fakes.

## 3. How it works
- **Values come from workstream B.** The partner is judged with the expert consensus only, you with your own projections after they have been pulled toward the consensus.
- **Next-year value** counts a price gap only as far as it lasts: 47% (section 4a).
- **Two goals, never added up.** "Win now" means at least 0.5 points a week more, paid for with a limited amount of next-year value. "Later" means more next-year value for a limited loss of points.
  Which goals make sense depends on the title chance: contender, middle, rebuilder. In redraft leagues only "win now" exists.
- **Finding.** For each rival the 11 most useful pieces of both teams are combined up to 3 for 2. A fast line-up check (exact when everybody always plays) removes most of them.
  Then the engine of B checks the best ones exactly, and the best version of each target is improved piece by piece over both full rosters.
- **Rules are assertions.** One owner per player and pick, roster size with cuts, injured reserve and taxi, picks already traded away, a legal line-up for both teams, trade deadline. A trade that breaks one is not shown.
- **Reasons in words** for both sides, a level (they should refuse, long shot, could go either way, good reason) and the direction: how often accepted trades look like this one.

## 4. The numbers it runs on
All are in `PARAMS` in `desk.mjs`, with a label, and can be replaced without touching the code. The first four rows belong to the DynastyProcess value scale (expert consensus).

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
| Weight of the age effect | 65% | REAL | same file, 64% Superflex, 68% 1QB |
| Weight of workstream C's pick edge | 50% | REAL in part | fits the +15.6% that picks gained in a year at equal price (`who_wins.json`) |
| Price advantage left after 12 months | 47% [29, 61] | REAL | R1, 15,698 trades; the number is read from B's `MARKET.lasting`, so there is one source. Used for every difference between what a side gets and gives, for both sides |
| Part of a predicted line-up gain that arrives | 87% | REAL | `results/curse_real_points.json` |
| What a weekly point is worth in next-year value (`perPoint`) | 560 contender, 320 middle, 170 rebuilder | ASSUMED, the numbers are REAL quartiles | **your decision**, see 4a; best player is about 10,400 |
| Share of the roster's next-year value one trade may cost (`spend`) | 6%, 2%, 0% | ASSUMED | **your decision** |
| Smallest gain worth a message | 0.5 points a week, or 10% of the bigger side in next-year value (`minPoints`, `minLater`) | ASSUMED | **your decision** |

`deskFor(L, { prices: 'real' })` judges every deal with R1's measured prices (dynasty only): packages then add up without a star factor, and the window is 1.14 to 1.34 times.
With `list` (section 4a) they add up too, and the window is 1.13 to 1.32 times: the closest quarter and half of the accepted trades on the rank curve (REAL, `results/lasting_check.json`).
All other numbers in this report use consensus values. On that scale R1's larger sample gives 1.19 and 1.50 for deals with players and picks (n 13,460), close to the two values above.

## 4a. What the review changed, and what it did to the results
**1. Next-year value counts only what lasts.** The first version added up paper gains in full. Now the price gap between the two sides counts 47%. What is known about age and picks is added on top, as before.
A player you have to cut counts in full, and so does what a team owns. The rule holds for you and for the partner, in the search and in the exact check. REAL test on 15,698 accepted trades, one year later:

| Next-year gain counted as | Part of the promise that arrived |
|---|---|
| First version: the whole gap | 65% [48, 77] |
| 47% of the gap, market drift taken off a second time (first suggestion) | 106% [82, 125] |
| **47% of the gap (used now)** | **98% [79, 114]** |

The 47% was measured with the drift of the whole market in it, so the drift must not be taken off again. Trades of players only: 97% [53, 140].

**2. Any price list works.** `deskFor(L, { list })` takes a list in order, or values on any scale, and uses only the ranks (dynasty). R1's curve turns a rank into a price: `10000 x ((rank + 12) / 13) ^ -1.333` in Superflex, `^ -1.498` in 1QB.
On that curve packages add up without a star factor: two players for one star come to 94% [87, 106] of him in Superflex and 90% [76, 110] in 1QB (REAL, `review/1/results/a6_market.json`). Two lists with the same order and different scales give the same proposals (tested).

**3. Own opinions get two weights.** 24% for how high a whole position is seen, 15% for one player against others at his position. REAL points, invented leagues, best of 10,000: 7.8 promised, 7.1 arrived; with one weight 8.0 and 7.0.

**Before and after** (SYNTHETIC, points a week; "same code today" separates my changes from the new pick prices and the weaker opinions of the test world). The last column was measured again after the reviews: the invented leagues stand before their rookie draft, and a first of next year is now worth 0.56 of a first of this year until that draft is over, as it is in real leagues:

| | First version, as reported | Same code today | **Now** |
|---|---|---|---|
| Dynasty, win now: proposals | 144 | 142 | 142 |
| ... promised, arrived | +5.1, +4.9 [+3.9, +6.0] | +4.9, +4.6 [+3.7, +5.6] | +5.3, +4.7 [+3.7, +5.8] |
| ... bad for you | 3% | 4% | 6% |
| Dynasty, later: proposals | 141 | 141 | 129 |
| ... next-year value shown | +2,015 | +1,937 | +1,354 |
| ... of that likely to last | not known | +1,391 | +1,354 |
| ... points a week that arrived | -1.1 [-2.1, -0.1] | -1.2 [-2.2, -0.2] | -1.4 [-2.5, -0.2] |
| Redraft: proposals, arrived, bad for you | 72, +1.0 [-0.4, +2.3], 36% | 67, +1.1 [-0.2, +2.4], 33% | 68, +1.1 [-0.2, +2.3], 33% |
| Search: best gain found, best ten found | 87%, 68% | not run | 92%, 73% |

**Better:** the next-year numbers now hold. Counted that way the proposals for later gain about as much as the old ones (+1,354 against +1,391 points of value that is likely to last). Only 28% of the old proposals for later would still be made (the same check passes 100% of the new ones).
**Worse:** there are fewer proposals for later (129 instead of 141), the gain they show is 30% smaller, and they cost 1.4 instead of 1.2 points a week.
Win-now proposals promise 0.6 points more than arrives instead of 0.3, and 6% instead of 4% are bad for you. The intervals overlap, so none of the differences in points is proven. This is the honest version, so it stays.

**What your three limits mean now**
- **What a weekly point is worth in next-year value (`perPoint`): changed.** The old 1,500, 750 and 250 were paper value. The limit has two jobs: the most a team pays for a point, and the least it takes for one.
  New: 560 for a contender, 320 in the middle, 170 for a rebuilder. These are the quartiles of 1,141 accepted trades in which one side bought line-up points (REAL: 167, 316, 556).
  So a contender pays no more than three of four buyers did, and a rebuilder takes no less than three of four sellers got.
- **Smallest next-year gain worth a message (`minLater`, 10% of the bigger side): kept.** It is stricter now, because the gain must be one that is likely to last. In 80% of accepted trades one side gained that much (REAL).
- **Share of your roster one trade may cost (`spend`, 6%, 2%, 0%): kept.** It now means what it says: value that is really gone a year later. It matters: 58% of the win-now proposals cost more than half of the limit.

## 5. Does it find the best trades?
SYNTHETIC. All possible trades in the price window were checked in 20 small and full leagues (34 searches by goal; in 16 of them at least one trade passed all rules), then compared with the fast search.

| Pieces per team in the search | Best trade: gain found | Of the ten best targets found | Worst league |
|---|---|---|---|
| 7 | 82% [70, 92] | 54% [41, 67] | nothing |
| **11 (used)** | **92% [86, 98]** | **73% [62, 83]** | 61% |
| 18 | 93% [86, 98] | 80% [71, 88] | 61% |

Read it like this: the best proposal is usually nearly as good as the best trade that exists. The list of ten misses about a quarter. In the worst league the best proposal reached 61% of the best trade.
In 3 of 4 small Superflex leagues no trade passed the rules at all, for either goal. The stricter next-year rule leaves fewer trades to find, so these numbers are not fully comparable with the first version (87% and 68%).
The fast line-up estimate agrees with B's engine (correlation 0.97, average difference 0.36 points a week, 1,372 trades).

Time in a real browser (Chromium; the lab machine was busy, so these are upper values). 4 times slower stands for a phone.

| Step | Superflex dynasty | Same, 4 times slower | Redraft | Same, 4 times slower |
|---|---|---|---|---|
| Load the league and all teams | 0.29 s | 1.06 s | 0.10 s | 0.36 s |
| Find proposals with all partners | 0.71 s | 2.56 s | 0.25 s | 0.96 s |
| ... longest pause for one partner | 0.09 s | 0.32 s | 0.03 s | 0.13 s |
| Check five proposals in full, with title odds | 0.11 s | 0.47 s | 0.06 s | 0.24 s |
| One negotiation sheet | 0.01 s | 0.04 s | 3 ms | 0.01 s |
| Three-team trades | 0.06 s | 0.23 s | 0.03 s | 0.11 s |

Memory: 15 MB in the browser. Searching sequences takes 3.4 s in Node, so run it only when asked. Search one partner at a time in the app, so the screen never freezes for the whole search.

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
| Age: young up, old down | 64% [40, 86] | 68% [49, 84] |
| Momentum: rose in the last 3 months | 26% [14, 41] | 31% [16, 47] |
| Buying the dip | -26% [-39, -15] | -31% [-49, -16] |

Shrinking turns the two worthless opinions from losses into gains. For the good ones it made no clear difference.

**Recommendation:** pull every opinion toward the consensus by the share it has earned, measured every year; no penalty for the number of trades searched, no higher minimum gain.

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
- Next-year value goes to the team with the worse record (59 [57, 60] and 60 [59, 62]). With the next-year values of the first version it was 56 and 57, so the corrected values also describe real trades better.
- Only 3.4% of real trades get "could go either way" or better from us on both sides, fakes of equal price 2.0%. The engine is much pickier than people are. It ranks trades; it does not imitate managers.
- Old veterans go to good teams (60 [58, 62]), young packages go to bad teams (42 [41, 44] to the team with the better record).

## 8. Are the proposals good in truth?
SYNTHETIC. Fixture leagues know the true strength of every player; the finder does not. 12 leagues each of Superflex dynasty, 1QB dynasty and half-PPR redraft. Numbers are points a week for you.

| Format | Finder | n | Promised | Arrived in truth | Bad for you | Partner should refuse | Partner loses on both counts in truth |
|---|---|---|---|---|---|---|---|
| Dynasty, win now | **This engine** | 142 | +5.3 | +4.7 [+3.7, +5.8] | 6% | 0% | 4% |
| Dynasty, win now | This engine, own opinions in full | 144 | +8.6 | +4.1 [+3.2, +5.2] | 8% | 0% | 14% |
| Dynasty, win now | This engine, consensus only | 140 | +5.2 | +4.6 [+3.8, +5.7] | 4% | 0% | 4% |
| Dynasty, win now | Simple rule: equal price, sorted by your line-up gain | 144 | +5.8 | +5.6 [+4.5, +6.8] | 12% | 75% | 1% |
| Dynasty, win now | Simple rule: equal price, sorted by the smaller of both gains | 144 | +1.4 | +1.1 [+0.4, +1.8] | 20% | 15% | 13% |
| Dynasty, win now | The app's finder today | 144 | +0.2 | -0.3 [-0.9, +0.3] | 22% | 52% | 26% |
| Redraft | **This engine** | 68 | +1.7 | +1.1 [-0.2, +2.3] | 33% | 0% | 37% |
| Redraft | This engine, own opinions in full | 72 | +6.0 | -0.2 [-1.6, +1.2] | 55% | 0% | 25% |
| Redraft | This engine, consensus only | 58 | +1.6 | +1.1 [-0.4, +2.2] | 38% | 0% | 36% |
| Redraft | Simple rule: equal price, sorted by your line-up gain | 72 | +1.4 | +2.1 [+0.9, +3.1] | 29% | 92% | 53% |
| Redraft | Simple rule: equal price, sorted by the smaller of both gains | 72 | +0.8 | +0.9 [+0.1, +1.8] | 33% | 21% | 29% |
| Redraft | The app's finder today | 72 | +0.3 | -0.7 [-1.5, +0.1] | 54% | 57% | 45% |

Goal "later" in dynasty (129 proposals): +1,354 next-year value that is likely to last, for -1.4 points a week [-2.5, -0.2]. None of them made you worse off in both.

- **Dynasty: most of the promise arrives.** +5.3 promised, +4.7 [+3.7, +5.8] arrived (88%), 6% of the proposals leave you worse off. Small promises are the weak ones:
  of those of 2 to 4 points a week 19% cost you points (31 trades), from 4 points on it is 8% (104 trades). Promises of 1 to 2 points were rare (7 trades); at real prices there were 18, and 33% of them cost you points.
- **The simple rule finds more for you, because it ignores the other side.** +5.6 points a week in truth, but 75% of its deals are ones they should refuse, and in truth they cost the partner 6.1 points a week.
  Sorting by the smaller of both gains repairs that, and then +1.1 points are left for you.
- **Redraft: not convincing.** Without future value a trade helps both sides only when both rosters fit badly. +1.1 points a week [-0.2, +2.3], 33% of the deals are bad for you, and a bigger promise did not make them safer.
  The simple rule arrives at +2.1, but 92% of its deals should be refused.
- **The app's finder** finds trades worth about nothing: -0.3 [-0.9, +0.3] in dynasty, -0.7 [-1.5, +0.1] in redraft; 52% and 57% should be refused.
- "Partner should refuse" is 0% for this engine by construction: it only shows deals that make sense from the partner's own point of view. The last column is the truth the partner cannot see.

**The same test judged at prices real managers paid** (`prices: 'real'`, workstream R1; packages add up, no star tax, window 1.14 to 1.34 times). SYNTHETIC, 24 dynasty leagues.

| Finder, dynasty, win now | Consensus values: arrived | bad for you | partner should refuse | Real prices: arrived | bad for you | partner should refuse |
|---|---|---|---|---|---|---|
| **This engine** | +4.7 [+3.7, +5.8] | 6% | 0% | +4.1 [+3.2, +5.2] | 6% | 0% |
| Simple rule: equal price, your line-up gain | +5.6 [+4.5, +6.8] | 12% | 75% | +6.3 [+5.4, +7.2] | 4% | 68% |
| Simple rule: equal price, the smaller of both gains | +1.1 [+0.4, +1.8] | 20% | 15% | +0.9 [+0.4, +1.5] | 18% | 24% |
| The app's finder today | -0.3 [-0.9, +0.3] | 22% | 52% | -0.6 [-1.1, -0.2] | 28% | 31% |

The gain for you changed from +4.7 to +4.1 points a week; the intervals overlap, so this test does not say which price scale is better. The goal "later" gave -1.4 and -1.7 points a week.
This test cannot judge the prices themselves: its invented leagues are priced on the consensus scale. The evidence for the real prices is R1's: given one side of a real trade and 19 possible other sides, they pick the side that was really
exchanged better than consensus values do (held out, +0.21 bits per pick [0.18, 0.23] in Superflex, REAL). So use them to judge what a partner will find fair.

## 9. The ten worst trades it still proposes
SYNTHETIC. The ten proposals that turned out worst for you in truth, out of all proposals above.

| | Format | You send | You get | Promised | In truth for you | In truth for the partner |
|---|---|---|---|---|---|---|
| 1 | Redraft | Zeke Drumheller-Fox (TE, 28) + Dray Inglefort (RB, 23) | Luca Vostrikova (WR, 26) + Lior Rookwoode (RB, 25) | +1.1 | -8.3 | +6.1 |
| 2 | Redraft | Knox Northrupe (RB, 21) | Soren Eastmarch (QB, 30) + Dash Tolliverson (WR, 28) + Dash Hargrave-Lowe (WR, 24) | +1.9 | -7.2 | +12.9 |
| 3 | Redraft | Deshan Cobblestone (WR, 25) + Teague Dunmarrow (RB, 21) | Deshan Brightmoor (RB, 27) + Cade Drumheller-Fox (RB, 22) + Malik Pellegrave (WR, 22) | +1.3 | -5.2 | +4.6 |
| 4 | 1QB dynasty | Teague Cobblestone (RB, 22) + Rafe Mossgrove (TE, 22) + Corin Kettleburn (RB, 22) | Kesh Vandermeel (TE, 23) + Ty Oyelarin (WR, 26) | +5.7 | -4.6 | +10.2 |
| 5 | Redraft | Quade Hollinswood (TE, 21) + Soren Kettleburn (WR, 21) | Rook Yarborne (WR, 21) + Knox Umberfield (WR, 23) + Silas Cobblestone (RB, 21) | +1.4 | -3.6 | +6.4 |
| 6 | Redraft | Luca Birchwood-Osei (WR, 25) + Vance Ashgrove (RB, 22) + Tavo Ravensholt (TE, 29) | Jorell Brightmoor (RB, 23) + Tavo Eastmarch (TE, 29) | +0.7 | -3.2 | +5.8 |
| 7 | 1QB dynasty | Kesh Oyelarin (RB, 21) + Tavo Oakenshaw (WR, 21) | Team J's 2027 1st-round pick + Boone Dunmarrow (TE, 25) + Emery Rookwoode (QB, 33) | +2.6 | -3.2 | +6.4 |
| 8 | Redraft | Marlo Pinecroft (WR, 26) | Zeke Cobblestone (WR, 27) + Knox Juniperro (WR, 24) | +0.7 | -3.1 | +6.2 |
| 9 | Redraft | Silas Holloway-Reyes (TE, 31) + Bram Hargrave-Lowe (WR, 27) | Quade Wrenfield (QB, 24) + Halden Greymantle (WR, 24) + Jorell Iverdale (WR, 27) | +2.3 | -2.4 | +8.1 |
| 10 | Superflex dynasty | Remy Galbreathe (RB, 22) + Jules Drumheller-Fox (WR, 21) | Remy Greymantle (TE, 27) + Team I's 2027 1st-round pick + Orin Eastmarch (TE, 25) | +2.1 | -2.3 | +5.8 |

**Why the engine believed them.** The experts were wrong about at least one key player, and the engine cannot know that. Three things repeat: 7 of 10 are redraft trades (redraft is 20% of all proposals), in 8 of 10 you give up the best player of the deal, and 8 of 10 promised less than 2.5 points a week. The remedy is not a cleverer score. Do not send redraft proposals without your own reason, and treat small promises as noise.

## 10. Negotiation, three teams, sequences
- **Negotiation sheet.** The opening offer favours you by about as much as single experts disagree about such a package; when it goes further, the sheet says so.
  The fair target is about even at market price and still gives both sides a reason. The walk-away point is the last package that still keeps your goal, your spending limit and beats your next best deal. No fixed percentages.
  SYNTHETIC: 91% of 88 proposals had room to negotiate. In the typical one they get 19% less than they give at market price in the opening offer, 3% less at the target, and 15% more at the walk-away point. Single experts differ by about 20% on such a package, so the opening is low but not absurd.
- **Three teams.** Every team must gain, and the trade is only shown when it beats the best two-team deal. SYNTHETIC: three-team deals existed for almost every team, but they beat the best two-team deal for only 19% (win now) and 25% (later) of the dynasty teams, and on average they were worse (6.3 against 7.2 points a week). In redraft, where good two-team deals are rare, they won for 88%. Use them there, or when two teams cannot agree.
- **Sequences.** "Do B only if A was accepted." After A, both rosters are changed and B is checked again from the start. If A fails, B disappears. SYNTHETIC: a useful second step existed for 88% of the dynasty teams that play for this season; the two steps together promised 10.6 points a week against 7.2 for the best single trade (on paper).

## 11. When would a probability of acceptance be honest?
- (ASSUMED rates, exact arithmetic) If managers differ by 5 points around an average yes rate of 20%, you need 64 offers *per manager* before the manager's own rate beats the average. If they differ by 10 points, 16.
- (REAL) How much a manager overpays is only 6% [4, 9] a personal habit (4,541 trades, 3,816 managers). About 15 trades per person are needed, at least 10. Managers make about 1.1 trades during the season and 2.6 before it.
- (SYNTHETIC offers with the real signal strength) One model for the whole league beats "everybody says yes equally often" in 65% of cases after 25 offers, 90% after 50, 97% after 100.
- **Refused offers are recorded nowhere we can legally read.** The first source would be your own log of offers and answers.

## 12. What failed or did not help
- Halving the old limits for a weekly point (700, 350, 120): +5.8 promised but only +5.1 arrived, and a rebuilder would have sold a point for a price that only 16% of real sellers accepted. The quartiles of real trades replaced it.
- A penalty for the number of trades searched: worse on real players.
- "Both sides must gain line-up points": real trades look the opposite.
- Deciding contender or rebuilder by the record so far: does not separate real trades better than title odds (52 out of 100).
- Our level score is a weak detector of real trades (53 to 54 out of 100 against equal-price fakes).
- An own dynasty ranking from production, and buying players whose price fell: no resale value.
- Early versions called a trade "plausible" although the partner lost 16 points a week, or let a contender pay a first-round pick for less than a point a week. Both sides now have to pass the same test.

## 13. Limits
- **The 47% is itself uncertain** ([29, 61]), and lower when only players change hands (36 to 46%). After two years 34% [11, 52] are left; the desk shows one year only.
- **Your league format was not in R1's data exactly.** Its leagues pay full PPR, yours half PPR. Three of four are Superflex and half have a tight end premium. Expect small shifts between positions.
- **The price per rank was measured with expert ranks.** Nobody has tested it with FantasyCalc's order. It covers dynasty only.
- **The weights for own opinions come from workstream E's model.** Your ranking may deserve more or less. Measure it as soon as one season of your own projections exists.
- Title odds move by 0.86 points from one simulation to the next at 1,500 seasons. A difference of one point of title chance between two proposals is noise.
- Synthetic teams are clumsier than people: they stack bench quarterbacks and picks. Gains of 5 points a week and more come from that. Expect less.
- Real trades came from one operator's full-PPR leagues in 2020. No real redraft or half-PPR trades.
- The price window of 1.58 leaves out half of the trades that real managers made. That is on purpose: about half of such a gap is still there a year later.
- In redraft the consensus "price" is still the dynasty price. B's engine offers `redraft` values; a real redraft ranking is needed as input.

## 14. For other workstreams
- **App, prices:** pass the app's own FantasyCalc values as `list`. Do not use the star factors 0.78 and 0.85 or `prices: 'real'` with them: both belong to the DynastyProcess scale and to expert ranks.
- **App, picks:** build the board with `createPicks({ ..., prices: pricesFromTrades(pick_prices, { now, ownerStrength }) })` from `c-picks/picks.mjs` and pass `pickValue: board.pickValue`. Then a first costs what managers paid at that time of year and for that original owner (REAL, 2019 to 2021). Tested together with the desk.
- C: `board.pickValue` now returns `price12` and `price24` as well, so every user of the board sees how a first grows in a year. A pick that has been used is worth nothing in both engines.
- B: `trade().longTerm` had the same fault (59% [44, 78] of its promise arrived in trades with picks). It now trusts ageing to 65% and picks to 50%, the same rule as here, and a test keeps the two equal.
- B: `linear` underestimates large title gains (4.6 against 6.6 to 7.0 points in one case). The desk uses it only to sort, the shown trades are simulated.
- Data traps we hit: the 1QB page `dynasty-offense` mixes ranking types (use type `do`); the 1QB consensus starts on 2020-10-16; the raw Superflex page had a single expert before March 2021.

## 15. What each part is ready for

| Capability | Class | Why |
|---|---|---|
| Legal two-team proposals with cuts, reasons for both sides and rule checks (dynasty) | Ready for production integration review | 27 tests including all adversarial cases, 92% of the best gain found, SYNTHETIC truth +4.7 points a week, 6% bad for you |
| Next-year value that counts only what lasts | Ready for production integration review | REAL: 98% [79, 114] of the promised gain arrived in 15,698 accepted trades; the first version reached 65% [48, 77] |
| Any price list by rank (`list`), for the app's own values | Promising but requires further validation | Same proposals on every scale (tested); the price per rank is REAL but measured with expert ranks, dynasty only |
| Pulling own opinions toward the consensus by a measured share, smaller inside a position | Ready for production integration review | REAL points, invented leagues: 7 seasons, promise and result agree (7.8 and 7.1); measured on workstream E's model, so measure it for your ranking |
| Same finder in redraft leagues | Promising but requires further validation | SYNTHETIC truth +1.1 points a week [-0.2, +2.3], 33% of the deals are bad for you |
| Choosing the partner by need, record and age | Promising but requires further validation | REAL 66 out of 100, but it shows who trades with whom, not who says yes |
| Negotiation sheet with opening, target and walk-away | Promising but requires further validation | Built from both sides' values and expert disagreement; no real negotiation to test it on |
| Judging fairness at prices real managers paid (`prices: 'real'`) | Promising but requires further validation | REAL evidence comes from R1; SYNTHETIC truth +4.1 points a week [+3.3, +5.2], 6% bad for you |
| Three-team trades and conditional sequences | Promising but requires further validation | Correct and re-checked after each step; three-team deals beat the best two-team deal for 25% to 31% of the synthetic dynasty teams |
| Probability that a manager accepts | Blocked by data availability | Needs about 15 trades per person, or about 50 logged offers in your league for a league-wide model; refused offers are not public |
| What a weekly point is worth to you, how much of your roster's future one trade may cost, and the smallest gain worth a message | Requires an owner decision | Set to the quartiles of real trades (560, 320, 170), 6%, 2%, 0% of the roster and 10% of the bigger side in `PARAMS` |
| Penalty for the number of trades searched, higher minimum gain | Not recommended | REAL: -1.0 points a week [-1.7, -0.3] |
| "Both line-ups must gain" as a filter | Not recommended | REAL: real trades look less like that than fakes (44 out of 100) |
| Own production ranking for resale, buying the dip | Not recommended | REAL: -4% and -26% of the disagreement came true |

## 16. Reproduce
```bash
bash research/ffcc-2027/d-trades/run_all.sh synthetic      # tests, winner's curse, recall, truth test, multi-team, browser speed, demo
bash research/ffcc-2027/d-trades/run_all.sh real           # needs the lab data, E's season forecasts and R1's working files
node research/ffcc-2027/d-trades/exp-truth.mjs 12 --real-prices   # the truth test with R1's prices; --old-limits: with 1500, 750, 250 per weekly point
python -W ignore research/ffcc-2027/d-trades/real_lasting.py      # what lasts, what a weekly point costs, the window on the rank curve (30 seconds, needs R1's working files)
node research/ffcc-2027/d-trades/demo.mjs dynastySfTep 3   # five readable proposals with negotiation sheets for a synthetic league
```

The first version is commit a0092ca; its results in the present test world are in `results/before_after.json`.
