# B. What is a player worth? Valuation engine and tests

Labels: **REAL** = historical data, tested on seasons the method had not seen. **SYNTHETIC** = invented leagues; shows how the arithmetic behaves,
proves nothing about football. **ASSUMED** = a choice, not a measurement. "Price" always means expert consensus (FantasyPros through DynastyProcess), not trades.

## 1. The short version

1. **For points this season, do not use the dynasty price. Use the redraft consensus.** (REAL) Two players cost the same in August. The one the redraft
   experts rank higher scored more in 62% of the cases, 17 points above replacement more over the season. In the 2026 season, kept apart from the averages, it was 66% (59 and 64% with the statistics review's own pairs).
2. **Only act when the projected gap is at least 2 points a game.** Then the better projected player won 72% of the time (+34 points). Below 1 point a game it is a coin flip (52%).
3. **You pay for those points with resale value.** (REAL) At equal price the player who is 3+ years older gave 12 points more this season, and the younger one
   was worth 32% more of the purchase price a year later. Contender and rebuilder should choose differently, and no formula can choose for both.
4. **Nothing we built ranks the whole list noticeably better than the consensus price, neither for points over three years nor for the price a year later.** (REAL) Seventeen rules and models,
   among them age curves, blends and machine learning, add at most 0.01 of rank correlation. The discounted five-year surplus, the most respectable-looking formula, is clearly worse than the plain price.
5. **One number per trade cannot be right.** Proof and counterexample in section 6. In synthetic leagues the price sum points the wrong way for title odds in 24% of trade sides, and in
   54% when the two sides look equal, which is exactly when you need help.
6. **The engine is the best predictor of lineup change we have, and still a modest one.** (REAL) On 2,880 random trades between real players it had the right sign 62% of the time (price 54%).
   When it predicts less than half a point a week it is right 53% of the time. Only about 70% of a predicted change arrives.
7. **Simulation noise is solved, projection error is not.** The engine now separates a 0.6 point change of title odds from noise at 1,500 runs. That is precision, not truth.
8. **No star tax in dynasty, on this price scale.** In Superflex two players for one star are fair at about 80% of the star's consensus price, not at 110 or 120%. Three separate measures agree (section 7).
   In redraft leagues it is the other way round: add 20% for the best player (SYNTHETIC).

## 2. What was asked
Reproduce and check the first version; compare ways to value a player out of sample; test whether one trade score can work; say what a star is worth in a package; build
adversarial cases; check the engine; name the calculations that only look clever. Prices paid in real trades are the job of `r-real-leagues/markets` (R1).

## 3. What was wrong in the first version
| Error | Effect | Now |
|---|---|---|
| Superflex prices came from a file whose method changed in May 2021 | It invented an edge. Production value, equal price, years 1 to 3: +6.6 points of accuracy [1.4, 11.8] became +1.9 [-0.8, 4.6] | One source, one method from October 2020 on |
| Intervals resampled 4 to 6 seasons with a percentile bootstrap | Far too narrow | t intervals over seasons; players resampled as a second check |
| The rank-to-points curve could see later seasons | Small (-0.2 to +1.3 points of accuracy) | Earlier seasons only |
| History-based value forgot one year of ageing and put rookies last | Rookies looked worthless | Fixed; blends leave rookies at their price |
| Value retention by age was jagged (tight ends of 30 "kept" 101%, of 29 only 44%) | Wrong resale forecasts for older players | Re-estimated in `shared/params/aging.json`, same keys; production and survival unchanged. Workstream E measured the price kept on monthly data: within 0.03 in 10 of 12 groups, largest gap 0.10 (old tight ends) |
| Play-off games were drawn at random | Title odds changes had almost 5 times more noise | Bracket computed exactly for every simulated season |
| Two teams could pick up the same free agent, unowned players could be traded, odd team counts broke the schedule, two-week finals were ignored | Silent wrong answers | Fixed, each with a test |

Renamed players are followed by name and id. Players who vanish from the list count as zero, they are not dropped: 4 of 1,085 players priced above 800 after 12 months, 20 of 866 after 24 months.

## 4. Who beats the crowd? (REAL)
**Test.** 13 decision dates (each August 2020 to 2026, each February from 2021). Only facts from before that date. Two targets, never mixed: points above replacement in weeks
the player would have started, and the consensus price later. 12-team Superflex, half-PPR, 0.5 tight end premium (1QB in `results/backtest.json`).
**Decision test:** all pairs within 5% in price among the top 150; which one was better? 50% = coin. Cells: share right, in brackets the difference to the price itself with its 95% interval over seasons.

| Rule for choosing at equal price | This season (6 seasons) | Seasons 1 to 2 (5) | Seasons 1 to 3 (4) | 2026 only | Price 12 months later |
|---|---|---|---|---|---|
| Consensus price | 50% | 51% | 50% | 51% | 51% |
| Points above replacement with age curves | 57% (+7 [3, 10]) | 55% (+4 [2, 6]) | 52% (+2 [-1, 5]) | 62% | 47% (-4 [-9, 1]) |
| Discounted 5-year surplus | 54% (+4 [0, 8]) | 54% (+3 [1, 5]) | 51% (+1 [-2, 5]) | 58% | 48% (-3 [-8, 2]) |
| **Redraft consensus** (August) | **62% (+12 [8, 16])** | **59% (+8 [4, 13])** | 56% (+5 [1, 9]) | **66%** | 46% (-3 [-4, -2]), with age curves |
| Price x age table | 57% (+7 [3, 12]), 5 seasons | 56% (+4 [2, 6]), 3 | one season only | 62% | **58% (+7 [1, 14])**, 4 |
| Gradient boosting | 59% (+8 [5, 11]), 5 seasons | 57% (+5 [2, 8]), 3 | one season only | 65% | 53% (+2 [-7, 12]), 4 |
| Always take the younger | 44% (-6 [-10, -3]) | 47% (-4 [-7, 0]) | 49% (-1 [-8, 5]) | 42% | **58% (+7 [5, 10])** |

**As a ranking of the 200 most valuable players** (rank correlation, difference to the price):

| | This season | Seasons 1 to 3 | Price 12 months later |
|---|---|---|---|
| Consensus price | 0.63 | 0.67 | 0.81 |
| Points above replacement with age curves | -0.07 [-0.10, -0.03] | -0.15 [-0.23, -0.06] | -0.26 [-0.30, -0.23] |
| Discounted 5-year surplus | -0.09 [-0.12, -0.06] | -0.15 [-0.23, -0.07] | -0.25 [-0.29, -0.22] |
| Redraft consensus | **+0.06 [0.04, 0.09]** | -0.03 [-0.07, 0.02] | -0.09 [-0.11, -0.07] (with age curves) |
| Half price, half redraft consensus | +0.05 [0.04, 0.06] | +0.00 [-0.01, 0.02] | not tested; 75/25: -0.01 [-0.01, 0.00] |
| Price, position, age (regression) | +0.03 [0.01, 0.04] | one season only | +0.01 [0.00, 0.02] |

**Is it big enough to matter?** Yes for a starter. 17 points above replacement a season is one lineup point a week. That point is worth 0.3 to 1.7 points of title odds, about 1 for a typical team (SYNTHETIC, all teams of five leagues, `results/engine_quality.json`).
**When may the cheaper player win?** When the redraft consensus prefers the cheaper of two players, he scored more this season in 60% [56, 63] of cases even at a price gap of 30 to 50%. Over three seasons that right to
overrule the price ends at a gap of about 15%.

### Rules for an equal-price choice in August (REAL, 2020 to 2025, 3,600 pairs within 10%)
| Situation | Better projected player won | Extra points this season | His price a year later, relative to the other |
|---|---|---|---|
| Projection gap 2+ points a game (39% of pairs) | 72% [68, 76] | +34 [26, 43] | -26% [-42, -9] |
| Gap under 1 point a game (35%) | 52% [49, 55] | +2 [-2, 6] | -6% [-9, -3] |
| He is also the younger one (20%) | 54% [48, 60] | +8 [1, 16] | +2% [-8, 12] |
| He is the older one (61%) | 65% [62, 67] | +21 [15, 26] | -29% [-41, -16] |

So the lucky case "younger and better projected" exists in one pair out of five, but its edge is small: the experts have already priced it.

### Youth, rookies, and how long a ranking lasts (REAL)
- Equal price, 3+ years apart in age: the older player gives +12 points [6, 17] this season, the younger is worth 32% [26, 38] of the purchase price more after a year (20% [9, 32] without rookies).
  Put differently, a contender who buys the older player pays about 50 to 65 price units per extra point, on a scale where the best player costs about 10,000. The middle of the list is the place to do it:
  among players priced 1,500 to 4,000 the older one gave +21 points [12, 31] at about 38 units each. Above 4,000 the extra points are not distinguishable from zero (+10 [-13, 33]).
- Rookies against veterans at the same price in August: 37% fewer points in year 1 (ratio 0.63 [0.55, 0.70]), equal in year 2 (0.96 [0.55, 1.69]), more in year 3 (1.47 [0.94, 2.21]). Their price after 12 months is 1.77 times [1.42, 2.25] that of the veterans. In year 1 and for the price every season agreed.
- The consensus stays useful for years: rank correlation with points in year 1 and year 3 is 0.65 and 0.56 for running backs, 0.62 and 0.60 for receivers, 0.48 and 0.54 for quarterbacks (`results/horizon_decay.json`, used by the multi-season simulator).

## 5. Do age curves help? (REAL)
Age curves are real: running backs lose 10% a year at 28, receivers 6%. But the market knows it. Adding the curves to a production forecast improves the ranking a little (+0.02 to +0.03) and **does not improve equal-price decisions**
(-0.5 points of accuracy [-2.1, 1.2] this season, -0.3 [-3.2, 2.6] over three). On top of the redraft consensus they change nothing measurable. Use them to explain and to plan, not to pick.

## 6. Why one trade score cannot work
**Proof.** Take any formula that turns a package into one number, and score a trade as received minus given. What A receives is what B gives, so A's score is exactly minus B's score. Whenever the score says "good" to one side it says "bad" to the other.
But trades that help both sides exist. For those the score is wrong for at least one side, whatever the formula and whatever the numbers.
**Counterexample** (test `one score cannot judge both sides`). Four teams, lineup QB + RB. A owns two good quarterbacks, B two good running backs. A gives its spare quarterback (19 points a game) for B's spare running back (15).
Both lineups go from 26 to 35 points. Title odds: A 7% to 43%, B 7% to 43%. The other two teams lose 72 points together. Any score, with any formula, says one of them made a mistake.

**How often does it matter?** (SYNTHETIC: 2,500 random trades, five league presets, sides whose title odds really change)
| Score | Wrong sign for title odds |
|---|---|
| Price, plain sum | 24% [22, 26] |
| Price after forced cuts and pickups | 24% [22, 26] |
| Points above replacement | 15% [13, 16] |
| Lineup points of this team (needs the roster, so not a score) | 1% |

| Price gap between the sides | Price has the wrong sign |
|---|---|
| under 5% | 54% [44, 65] |
| 5 to 15% | 40% [34, 45] |
| 15 to 30% | 34% [29, 39] |
| 30 to 50% | 21% [18, 24] |
| over 50% | 13% [11, 15] |

Both sides gain title odds in 3.6% [2.9, 4.4] of random trades, both lose in 10% [9, 12]. So good trades must be searched for, and "fair" on price says almost nothing about them.
**When is a scalar good enough?** To throw out offers: if the price gap is above 50%, the sign is right 87% of the time. In redraft leagues (17% wrong) more than in dynasty (26 to 31%), where price also pays for later years. Never to rank offers that look balanced.

## 7. What must the side giving up the star receive?
Three different questions with three different answers. Do not mix them.
| Question | Answer |
|---|---|
| **Points really scored** (REAL, 51,400 packages of real players on 11 dates, 2020 to 2025, 12-team Superflex, 29 roster spots, consensus prices) | A 2-for-1 breaks even at 0.82 [0.60, 1.04] of the star's price this season, 0.90 [0.73, 1.06] over three. A 3-for-1 at 0.73 [0.52, 0.94] and 0.84 [0.64, 1.03]. |
| **Price kept** (REAL) | After 24 months stars kept 72%, packages of two 61%. For equal resale the package must cost 1.19 [0.87, 1.51] times the star. |
| **Title odds this season** (SYNTHETIC) | Dynasty Superflex: 0.73 for two, 0.63 to 0.67 for three. Dynasty 1QB: 0.98 and 0.95. Redraft, priced in points above replacement: 1.10 to 1.25 for two, 1.17 to 1.30 for three. |
| **What managers accept** (REAL, R1's first version, `r-real-leagues/markets/results/premium.json`, same price scale) | 615 real 2-for-1 trades in Superflex: the side giving the star received a median 0.78 [0.71, 0.85] of his price. 1QB: 0.85 [0.72, 0.95], 235 trades. R1 has the final word. |

- **The usual "tax per extra player" is counted twice on this price scale.** The consensus curve is already steep at the top. On it, plain adding is if anything too generous to the star, not too mean: in Superflex all three measures above lie below 1.0. Only the resale price argues for asking more.
- **Shallow against deep:** in shallow redraft leagues the star is worth 10 to 30% more than the sum of his replacements, because the extra players do not start. In 25 to 30 man dynasty rosters that premium is gone.
- **The lost roster spot** costs almost no title odds: with three open spots all break-even ratios stay the same to two digits. It costs the price of the player you must drop. The engine subtracts that player by name.

**Formulas compared.** Error = typical distance in % between "fair by the formula" and "equal outcome", on leagues or seasons not used to set the formula.
| Formula | Redraft, title odds (SYNTHETIC) | Dynasty, title odds (SYNTHETIC) | Dynasty, points over 3 years (REAL) |
|---|---|---|---|
| Plain sum | 21% | 42% | 30% |
| Flat tax per extra player | 9% (tax 12.5%) | 24% (tax -20%) | 27% (tax -16%) |
| Power law | 7% (power 1.3) | 27% (power 0.8) | 22% (power 0.8) |
| Roster-spot cost | 10% | 41% | 20% (negative cost) |
| Premium on the best asset | 8% (premium 20%) | 35% | not tested |

**One simple rule.** Redraft: add 20% to the best single player in the trade, then add up (error about 8%). Dynasty: add up the consensus prices without any star tax and subtract the players you must cut. In Superflex
treat a package at 80% of the star's price as even, in 1QB one at 85 to 100%. In a single trade expect to be off by about 30%. No fitted formula was reliably better, and all fitted settings go in the opposite direction of common advice. The engine keeps curve, rule and range replaceable (`market` option) so that R1's trade-based numbers can take their place.

## 8. The engine
`engine.mjs`: plain JavaScript, no dependencies, no file access. Four quantities per asset, trade and team. They are never added up.
| Quantity | Meaning | Depends on the team? |
|---|---|---|
| `market` | consensus price as a range (`low`, `value`, `high`), for trades also the ratio and the estimated share of real accepted trades that were at least as lopsided (bell shape on the log scale ASSUMED) | no |
| `production` | points and points above replacement for the rest of this season | no |
| `utility` | change of lineup points, wins, play-off and title odds, `cuts` the move forces (only those that are not due anyway), pickups, players it `saved` from the cuts, and `titleNoise` (one standard error; ignore changes smaller than twice this) | yes |
| `longTerm` | expected price in 12 and 24 months, points above replacement in years 2 to 5 | no |

```js
import { createEngine, picksFromParams, MARKET } from './engine.mjs';
const engine = createEngine({ league, universe, teams, freeAgents, aging, pickValue: picksFromParams(picks, { league, teams, season }), learning: 12, reality: 0.8 });
engine.evaluate('p014', 3);                                   // one asset seen from team 3 (owned players: what losing them costs)
engine.trade({ a: 3, b: 7, aGives: ['p014'], bGives: ['p031', { season: 2028, round: 1, origRosterId: 7, ownerRosterId: 7 }] });
// -> { 3: { market, production, utility, longTerm }, 7: { ... } }
engine.utility({ 3: { add: ['p031'], drop: ['p014'] } }, { method: 'linear' });   // quick version for searching
engine.rosterAfter(3, { add, drop }); engine.baseline(); engine.leverage(3);
```
Options added: `market` (price curve, package rule, range), `learning` (managers find out during the season who is better than projected), `reality` (share of a predicted change that really arrives). By default the last two are off. For a final decision use `learning: 12, reality: 0.8`; without learning `reality: 0.7`.
**Added after the reviews.** Picks run through the same price curve as players. A future pick has a price (what it costs) and an expected value (what it is worth). In the long-term view the paper gap
between the two sides shrinks to 47% after a year and 34% after two (`MARKET.lasting`, REAL, R1), for the winner and the loser of the trade; on top come the expected ageing in full and half of the expected growth of a pick (REAL, workstream D: on 15,698 trades 107 [89, 124] of 100 promised points arrived). Until December 23 ageing counted only 65%. That number had been measured on a coarser age table; the table of this workstream earns 1.20 [0.97, 1.45] when the season that is judged is left out of it (`d-trades/results/age_trust.json`).
**Corrected after the software review.** The engine reads Sleeper's own league type and refuses a league whose kind nobody states; ties count half; a used pick is worth nothing; before this year's rookie draft next year's first is priced as a pick two drafts away; the season simulation refuses to run after the first play-off week, because beaten teams would play again. Players with two positions no longer slow it down: only line-ups that fit into the slots are kept (a trade search with six such players took 103 seconds, now 1.4; still exact, largest error 7e-14 points in 250 rosters).
**Still silent:** scoring rules it does not know, such as six points per passing touchdown or bonuses for backs. The projections handed in must already contain them; `adapter/check()` names them.

The range comes from accepted real trades, where the larger side was worth a median 1.58 times the smaller one (REAL, measured in this lab on 32,000 accepted trades; R1's final figure is 1.49).

**Does it predict real lineups?** (REAL: 48 leagues drafted from the August consensus of 2020 to 2025, 2,880 random trades, 5,760 sides, points really scored; "largest quarter" = the 25% of sides with the largest predicted change)
| Predictor of the change in weekly lineup points | Rank correlation | Right sign | Right sign, largest quarter |
|---|---|---|---|
| Engine | 0.36 [0.30, 0.43] | 62% [60, 64] | 74% [69, 79] |
| Sum of points above replacement | 0.30 [0.23, 0.37] | 59% [57, 61] | 70% [65, 75] |
| Sum of points per game | 0.13 [0.08, 0.17] | 55% [53, 56] | 59% [55, 64] |
| Consensus price | 0.12 [0.07, 0.16] | 54% [51, 56] | 57% [52, 61] |

**Scarcity needs no factor of its own.** Superflex quarterbacks, the tight end premium and thin positions count through the line-up of the league with its own slots and scoring, against the free agents that are really left. That is why the premium cannot be counted twice.
The engine beats points above replacement in every comparison that pairs the seasons (+0.07 [0.05, 0.08] correlation, +3 [2, 3] points of accuracy). By size of the prediction: under half a point a week 53% right [50, 55], 1 to 2 points 59% [55, 63], over 4 points 78% [71, 85].
Real change per predicted point: 0.71 [0.55, 0.87], with learning 0.80 [0.62, 0.99]. When it says both sides gain, both really did in 31% [13, 50] of cases against 9% normally (only 62 trades).

**Is the arithmetic right?** (software checks, `results/engine_quality.json`)
| Check | Result |
|---|---|
| Expected lineup against full enumeration (40 random cases) and against 4,000 random weeks for 30 full rosters | equal to 1e-9; largest gap 1.9 standard errors |
| Season odds against a separately written player-by-player simulator (own schedule, own bracket) | title odds differ by 0.4 to 0.6 points, chance alone gives 0.6; play-off odds by 1.0 to 1.4 |
| Same check with injuries in spells instead of independent weeks | no measurable difference |
| Same input twice | identical |
| Title odds noise at 1,500 runs for +0.5 lineup points a week (true effect 0.63) | 0.06, before 0.28. A +0.4 change was 1.5 standard errors before, now about 7 |
| Speed of one trade, both sides, 1,500 seasons | 15 to 40 ms in Node; 40 to 240 ms in Chromium slowed down four times to imitate a phone. Quick version for searching: 1 to 2 ms and 2 to 19 ms. The machine was busy with other jobs |

## 9. Trades built to fool a calculator (SYNTHETIC, all pass)
Cases 1 to 8 come from the brief, 9 to 17 are ours.

| # | Case | What the engine says |
|---|---|---|
| 1 | Five mediocre players for one elite | price sum says +20% for the side giving the star; its lineup -8.6 a week, title -12.7 points, 4 forced cuts |
| 2 | Spare quarterback in Superflex | same quarterback, same price: +0.0 points a week for a team with two better ones, +7.5 for a team with one |
| 3 | Tight end premium counted twice | premium of 2.5 a game enters once: +2.5 in points per game, +1.3 in the lineup, 0 in the price |
| 4 | Contender and rebuilder want the same veteran | title +14.8 points for the contender, +4.3 for the rebuilder; both lose 48% of his price in a year |
| 5 | Ageing elite for a young player at equal price and points | price 0, this season 0, price in a year +1595, points above replacement in years 2 to 5 +170 |
| 6 | Unknown future picks | first-round pick of the worst against the best team: 3920 and 1775 for the next draft; the gap is 121%, 70%, 30%, 0% one, two, three and four drafts ahead; no title value this season |
| 7 | The same three-for-one with a full bench and with open spots | full bench: 2 cuts, net price +187; two open spots: 0 cuts, net price +200 |
| 8 | Package that forces out a valuable player | received minus given +700, but players worth 1800 must be dropped: net -1100 |
| 9 | Swap two identical players | largest change in any quantity 0 |
| 10 | One trade split into two | title +1.8 at once, +0.6 and +1.2 in two steps, difference 0 |
| 11 | Everybody rests in the same week | points per game unchanged; week 9 falls by 7.0, week 6 rises by 5.4 |
| 12 | Selling the only quarterback | lineup loss -11.0 a week, not 21: the wire supplies a streamer; title -2.2 points |
| 13 | Same average, more uncertainty | price, points and lineup average unchanged; title odds: weakest team 8.5 to 11.2, strongest 29.6 to 31.0, a dominant team 90.9 to 90.6 |
| 14 | Two teams want the same free agent | 4 open spots filled with 4 different free agents, 4 cuts on the receiving side |
| 15 | Trading a player you do not own, or twice | 4 of 4 impossible trades refused |
| 16 | Injured star, and a player on injured reserve | lineup +2.9 a week if he plays a quarter of the games, +11.0 if healthy; giving away a reserve player opens no active spot (0 pickups) |
| 17 | A position the league does not use | lineup +0.0, title +0.0 |

## 10. Looks sophisticated, changes nothing
| Calculation | Evidence | Verdict |
|---|---|---|
| Discounted multi-year surplus | Ranks players worse than the plain price on every target; at equal price no better than simpler production value | Do not build |
| Age curves inside a pick decision | No equal-price decision improved (section 5) | Show, do not decide with it |
| Gradient boosting | 59% against 57% for a table of price and age; worse than the table for later price | Use the table |
| Blending price and projection | 50/50 blend 61% against 62% for the projection alone this season; no edge over three | Show both numbers side by side |
| Star tax, power law or roster-spot formula on dynasty prices | Error on unseen seasons 20 to 27% against 30% for adding up, from four seasons. Every fitted setting points against a star tax, and in 1QB leagues adding up is already right (0.98 and 0.95) | Add up, subtract cuts |
| More simulation runs | 6,000 instead of 1,500 runs halve an error that is already ten times smaller than the projection error | 1,500 is enough |
| Injury spells | Same title odds as independent weeks | Leave out |
| In-season learning | Correlation +0.006 [0.001, 0.011], changes the sign in 5% of trades; it does make the size of the change more honest | Use for the final check, not for search |

**Measured in other reports, so not repeated here:** role changes and how stable they are ([E weekly](../e-models/weekly/REPORT.md), section 8; [E season](../e-models/season/REPORT.md), section 5), how easily a player can be sold
([R1](../r-real-leagues/markets/REPORT.md), section 6), survival by age (E season, section 6), spread and links between players ([E weekly](../e-models/weekly/REPORT.md), sections 4 and 10).

## 11. What failed or stays open
- No method beats the price for three-year value of the whole list. We tried 17 rules and models.
- The points forecasts are too high: built on the redraft consensus 23% [12, 33] too high for one season and 36% [16, 57] for three. History-based forecasts are about right on average (0.97 and 1.08).
- My first version of case 13 was wrong. I expected uncertainty to hurt the favourite. It helps every team below roughly even odds; it only hurts a dominant team.
- The first exact bracket had a bug with first-round byes (title odds added up to 470%). The existing test caught it before any result was used.

## 12. Limits and confidence
- **Few seasons.** Six for one-year points, four for three years, and multi-year windows overlap. One season (2026, weeks 1 to 15) was kept apart from all averages. We looked at it more than once while correcting errors, but changed no method or setting because of it. High confidence in findings 1, 2, 3 and 5, medium in 4 and 6, low in exact three-year numbers.
- Replacement levels and availability rates are averages over 2020 to 2025. They are properties of the format, but strictly speaking they saw the test seasons.
- Before October 2020 the archive has no Superflex ranking; August 2020 uses a formula.
- The engine starts players by projection, streams the third-best free agent into empty slots, and draws schedules at random unless you pass one. Not supported: re-seeded brackets and odds computed after the play-offs began.
- ASSUMED: half of the season-long uncertainty is learned by mid-season (`learnShare`), both sides of a trade are equally uncertain about price, cuts weigh one lineup point a week like 1,000 price units (the real history says 800 to 1,100), the outlook for future pick slots, the discount of 0.85 a year.
- Title odds themselves have not been checked against real leagues here.

## 13. What each part is ready for
| Capability | Class | Why |
|---|---|---|
| Four separate quantities for every trade, both sides | Ready for production integration review | Proof, counterexample, all tests pass, runs in a browser |
| Exact expected lineup and season odds | Ready for production integration review | Matches brute force and a second simulator; needs the owner's real projections |
| Redraft consensus for win-now choices, with the 2-point rule | Ready for production integration review | Right in all 6 seasons and in the 2026 hold-out. Needs a redraft ranking as input, the dynasty list is not enough |
| "Younger at equal price" for resale, price x age table | Promising but requires further validation | 5 of 5 seasons, but the target is an expert ranking, not a sale |
| Size of title odds changes | Promising but requires further validation | Only 70 to 80% of a predicted lineup change arrives on real players; title odds never checked against real leagues |
| Engine as a filter for "both sides gain" | Promising but requires further validation | 31% against 9%, but only 62 cases |
| Package rule for dynasty (add up, no star tax, range not point) | Promising but requires further validation | Points, title odds and R1's accepted trades agree in direction; take the final price curve from R1 |
| How much this season counts against later years | Requires an owner decision | It is a preference. The data only say what it costs: about 50 to 65 price units per extra point |
| One trade score, letter grades, "fairness %" | Not recommended | Wrong by construction |
| Discounted multi-year surplus as a ranking | Not recommended | Worse than the plain price |
| Machine-learned player value | Not recommended | No better than a table of price and age |

## 14. Reproduce
From the repository root. The raw data are fetched with `shared/py/fetch_data.sh`; intermediate tables go to `/tmp/b-valuation/`.
```bash
sh research/ffcc-2027/b-valuation/run_all.sh                     # everything, 10 to 13 minutes on one core
node --test research/ffcc-2027/b-valuation/*.test.mjs            # tests only
node research/ffcc-2027/b-valuation/adversarial.mjs              # the table in section 9
```
`FFCC_PYTHON` names another Python (it needs pandas, numpy, pyarrow, scipy, scikit-learn, numba and lightgbm). The phone check uses the preinstalled Playwright.
| Section | Script | Result file |
|---|---|---|
| 3, 4, 5, 11 | `py/cohorts.py`, `py/backtest.py`, `py/rookies.py`, `py/horizon.py`, `py/aging.py` | `backtest.json`, `rookies.json`, `horizon_decay.json`, `aging.json`, `shared/params/aging.json` |
| 6 | `scalar.mjs` | `scalar.json` |
| 7 | `py/packages.py`, `consolidation.mjs` | `packages.json`, `consolidation.json` |
| 8 | `py/engine_real.py`, `engine_real.mjs`, `quality.mjs` | `engine_real.json`, `engine_quality.json` |
| 9 | `adversarial.mjs` | `adversarial.json` |
