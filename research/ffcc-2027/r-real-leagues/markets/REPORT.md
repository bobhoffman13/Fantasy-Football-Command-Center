# Markets: what real managers paid, and who won

Workstream R1. Asked: what are players and picks worth in trades that managers really accepted, how much of a paper gain is left later,
who wins, and what do winning waiver bids buy? Data: 32,180 accepted trades and 94,000 winning bids of about 700 paying 12-team dynasty
leagues in the public DynastyProcess MFL archive (CC0), February 2019 to May 2021; FantasyPros consensus of the day before each trade, and up to
December 2026 for what came later. All numbers are REAL unless marked. Intervals are 95%. They resample stars, quarters or leagues, never
single trades, because one star sits in dozens of trades. "Consensus value" is the scale the lab uses (DynastyProcess, best player about 10,100).

## The short answer: what to do differently
1. **Count only half of a paper gain.** Of 100 points you seem to win on the trade day, 47 [29, 61] are left after a year and 34 [11, 52] after two.
2. **Do not pay extra for the star.** When two players bought one, they added up to only 78% [71, 85] of his consensus value (Superflex).
3. **Buy next year's first-round picks between June and early October, not in January.** The same pick cost 50% and 85% more in January and February
   (the two yearly cycles in the data). In summer it costs about as much as the 70th player of the consensus, or a pick just after this year's 1.12.
   January is not the top: known slots cost another 1.20 times as much after the NFL Draft [1.16, 1.26]. Whoever wants to sell a first sells it in May.
4. **Ask whose pick it is, because the seller hardly does.** From March to August the best team's first cost only 10% less than the worst team's [21% less, 2% more].
   In January the gap is 43% [34, 50].
5. **If you do not need points now, sell players from age 27 on.** Two years later they had 37 to 39 of 100 points left, running backs from 27 on had 12.
   The same happens in the years 2022 to 2026.
6. **Youth and picks cost you points now.** The side that got picks won clearly in value and lost clearly in points for two years. Pick one goal per team.
7. **A rookie is not for sale at his consensus rank.** From May to August managers paid 1.8 times the price of an equally ranked 26-year-old receiver.
8. **Bid early and stop chasing.** Big bids in weeks 1 to 3 brought 16 points above a free replacement, in weeks 4 to 9 seven or eight. Bids over
   40% of the budget brought nothing at all in 47% of cases. A third of the teams never spent half of their money.

## What is not true, although many believe it
| Belief | What the trades say |
|---|---|
| "You must overpay to get the best player." | The buyer of the star paid less than the summed list price, in every star tier (section 1). |
| "Whoever gets the best player wins." | At an equal consensus price: no lead after 12 or 24 months (+0.01, 0.00) and slightly fewer points (-0.08). |
| "Next year's first is worth 80% of this year's." | It is charged at 54% (Superflex) and 60% (1QB) of an average known first. |
| "Buy low, sell high." | Players whose rank rose or fell for eight weeks: no edge after a year or two. |
| "An accepted trade is a fair trade." | On the best price scale I found, the larger side is worth 1.33 times the smaller in the median deal, and 1.69 times or more in one of four. On consensus: 1.49 and 2.36. |
| "The winner on paper wins the trade." | After two years he is ahead in 54% of the deals. |

![Price of next year's first-round pick](results/next_year_first.png)
![Value two years later](results/value_after_two_years.png)

## 1. What an asset is worth
**A trap first.** If you call the side with the higher consensus value the "star side", noise alone makes it look overpaid. All trades: larger over
smaller side 1.60, but with random sides the median is 1.0. Two for one: 0.66 if the single player is also the best asset by consensus, 0.78
if you only count heads. So 40% of that discount was an artefact. The trade desk also picks the star by consensus, so 0.66 is what such accepted
deals look like to it, and 0.78 is the careful number.

Smaller pieces added up, divided by the shorter side, players only, consensus value:

| Shape | Superflex | n | 1QB | n |
|---|---|---|---|---|
| 2 for 1 | 0.78 [0.71, 0.85] | 615 | 0.85 [0.72, 0.95] | 235 |
| 2 for 1, the single is the best asset | 0.66 [0.60, 0.73] | 484 | 0.70 [0.56, 0.83] | 182 |
| 3 for 1 | 0.83 [0.67, 1.03] | 99 | too few | 33 |
| 3 for 2 | 0.95 [0.77, 1.07] | 193 | 0.98 [0.71, 1.12] | 52 |
| 2 for 1, star ranked 13-24 / 25-48 / 49-96 / 97-180 | 0.69 / 0.70 / 0.76 / 0.90 | 70 / 119 / 191 / 139 | | |

**A curve on which packages add up.** Price = 10,000 x ((rank + 12) / 13) ^ -a, with a = 1.33 (standard error 0.05) in Superflex and 1.50 (0.10) in 1QB. Measured against
the best player, real managers pay less than the consensus curve says for ranks 5 to 140, and more for the deep bench (from about rank 150):

| Consensus rank | 1 | 12 | 24 | 36 | 60 | 84 | 132 | 200 |
|---|---|---|---|---|---|---|---|---|
| Consensus value | 10,136 | 7,833 | 5,913 | 4,464 | 2,544 | 1,450 | 471 | 96 |
| Market price, Superflex | 10,000 | 4,416 | 2,573 | 1,753 | 1,021 | 696 | 405 | 242 |

Two checks on trades the curve had not seen:

| Check | This curve | DynastyProcess curve |
|---|---|---|
| Superflex trades of 2021, steepness from earlier trades: many over few (n = 292) | 1.01 [0.90, 1.17] | 0.77 [0.69, 0.90] |
| 1QB, same (n = 50) | 1.13 [0.84, 1.51] | 0.93 [0.78, 1.24] |
| Pick the real partner of a side among 20 look-alikes, other leagues, Superflex (n = 6,784): right order | 75.1% | 74.4% |
| Same, information gained per trade against DynastyProcess | +0.21 bits [0.18, 0.23] | 0 |

Read the third row honestly: both curves recognise real partners about equally well. The gain is that packages add up without a correction. Raw ranks (58.8%) and the
1QB list in Superflex leagues (68.5%) are clearly worse. The curve is not perfect: for stars ranked 13 to 24 the pieces reach only 0.62 of his price, for
players ranked 97 to 180 they reach 1.43. That is partly noise (a very high rank is partly luck), so use the factors by star rank in the file.

## 2. How much of a paper gain is left
Every trade with a side worth 500 points or more (n = 15,698, but only about 58 independent stars and 10 quarters). Look-alikes are pairs of equal
size, shape and month that were never traded for each other.

| Months later | Left of 100 | Look-alikes | Difference: what your partner knew | Paper winner still ahead |
|---|---|---|---|---|
| 1 | 76 [72, 80] | 83 | -7 [-11, -4] | 83% |
| 6 | 55 [45, 63] | 69 | -14 [-22, -5] | 67% |
| 12 | 47 [29, 61] | 64 | -16 [-26, -2] | 59% |
| 24 | 34 [11, 52] | 49 | -15 [-31, +1] | 54% |

- About two thirds of the loss is plain ageing and noise of the ranks. One third is the real winner's curse: if he accepts, he often knows why.
- The size of the gain does not matter: 45 to 55 left after a year for small and large gains (36 in one group, intervals overlap).
- Trades of players only shrink more: 79, 53, 37 [16, 54] and 25 [0, 53] are left. Use 0.4 there.
- Superflex 46, 1QB 51. Before March 2020 37 [14, 68], after 53 [35, 71]. Leaving out any quarter gives 44 to 50, any of the 15 most traded stars or 20 busiest leagues 46 to 47.
- **For the trade finder: multiply paper gains by 0.5 (range 0.3 to 0.6).** Two similar offers: prefer the one your partner has no special reason to like.

## 3. Who wins
Lead of the side that got only this kind of asset, against a side with none, as a share of the value traded, at the prices really paid. +0.46 means: two sides of
100 each, and two years later the pick side is 92 points ahead.

| The side that got | Consensus, 12 months | Consensus, 24 months | Points, 24 months, half PPR |
|---|---|---|---|
| Picks | **+0.20 [+0.11, +0.31]** | **+0.46 [+0.33, +0.64]** | **-0.17 [-0.23, -0.10]** |
| Players in their first or second NFL year | **+0.12 [+0.04, +0.21]** | **+0.21 [+0.11, +0.30]** | **-0.08 [-0.13, -0.02]** |
| Others aged 24 or less | +0.04 [-0.03, +0.10] | **+0.13 [+0.03, +0.21]** | -0.02 [-0.09, +0.05] |
| Players aged 29 or more | -0.08 [-0.18, +0.01] | -0.13 [-0.25, 0.00] | +0.04 [-0.03, +0.12] |
| Running backs (against receivers) | -0.07 [-0.14, +0.02] | **-0.17 [-0.27, -0.08]** | -0.04 [-0.10, +0.02] |
| Quarterbacks | **-0.14 [-0.24, -0.05]** | -0.09 [-0.27, +0.06] | -0.06 [-0.12, +0.01] |
| Tight ends | **-0.14 [-0.26, -0.02]** | -0.12 [-0.29, +0.05] | -0.04 [-0.12, +0.05] |
| Rising players (8 weeks) | +0.03 [-0.02, +0.10] | 0.00 [-0.09, +0.09] | +0.02 [-0.04, +0.07] |
| Falling players (8 weeks) | -0.06 [-0.16, +0.04] | -0.03 [-0.13, +0.06] | -0.01 [-0.07, +0.05] |
| Injured players, in season (533 trades) | +0.05 [-0.21, +0.16] | +0.15 [-0.41, +0.35] | cannot tell |

- **I tried to kill the pick edge.** It is +0.41 to +0.51 without any one draft class, +0.46 on the flatter market curve, +0.49 before and +0.45 after
  March 2020, +0.48 in Superflex and +0.40 in 1QB. But there are only four rookie classes behind it, and look-alikes that were never traded show the same (+0.50).
  So it is not trading skill. Picks as a group were too cheap against the experts' later ranks.
- **It is probably smaller today.** The lab's pick table (`shared/params/picks.json`, `edge.byClass`) shows the same kind of gain shrinking from 2.0 times (class of 2019) to 1.2 times (2025).
- The ageing pattern is not smaller today. Without any trades, on all ranked players: age 27 or 28 keeps 39 of 100 for two years (starts 2019 to 2021) and 43 (from 2022), age 29 and more 36 and 28, all players 68 and 70.
- Tight ends and quarterbacks cost more than their rank (section 5), and the extra price did not come back as consensus value. For tight ends this is partly the ruler: the consensus page knows no TE premium.

## 4. Picks
The rank of the average player a pick is traded for, Superflex. The range covers the three classes 2019 to 2021 and sampling error. 1QB is in the file.

| Pick | January to March: like rank | After the NFL Draft: like rank | As consensus value | Lab's older table |
|---|---|---|---|---|
| 1.01 | 22 | 17 | 6,916 (5,790 to 7,888) | 7,231 |
| 1.03 | 29 | 24 | 5,912 (4,845 to 6,742) | 4,897 |
| 1.06 | 43 | 36 | 4,488 (3,565 to 5,150) | 2,789 |
| 1.09 | 58 | 49 | 3,306 (2,514 to 3,815) | 1,630 |
| 1.12 | 74 | 63 | 2,370 (1,720 to 2,860) | 977 |
| 2.06 | 110 | 95 | 1,125 (738 to 1,491) | 379 |
| 2.12 | 152 | 131 | 481 (283 to 721) | 162 |
| 3.12 | 251 | 217 | 64 (29 to 135) | 40 |

Next year's picks, Superflex, consensus value of the price:

| Bought | before 10 April | 10 April to 9 June | 10 June to 9 Aug. | 10 Aug. to 9 Oct. | 10 Oct. to Nov. | Jan., Feb. |
|---|---|---|---|---|---|---|
| Round 1 | 1,863 | 2,473 | 2,013 | 2,065 | 2,691 | 3,888 |
| Round 2 | 266 | 532 | 278 | 205 | 289 | 661 |
| Round 3 | 40 | 112 | 43 | 28 | 46 | 155 |

- **Price and worth are two numbers.** Right after the NFL Draft a first of next year costs 0.54 of an average known first (0.46 to 0.67 by class; 1QB 0.60), a second 0.70, a third 0.87.
  Two years later it had 153 of 100 points, a known first 108. So it was charged at 0.56 on the consensus scale and turned out to be worth about 0.56 x 153 / 108 = 0.8 of a known one.
  Use 0.54 for what the other manager will ask, and the 0.8 or 0.85 of the app only for what the pick is worth to you.
- **Firsts that change hands turn out late** (`late_firsts.py`, REAL, 2,477 firsts of next year in 559 leagues, slots on a 12-team scale, average 6.5). Sold in summer they became slot 7.2 [7.0, 7.4] and were
  worth 0.89 [0.86, 0.93] of an average first; sold from September to December slot 8.3 [8.1, 8.5] and 0.73 [0.71, 0.76]. Sellers get better: sorted by last season's record, sold firsts landed at 6.4, 7.7
  and 8.7 (weak, middle, strong third), the firsts of all teams with the same records at 5.3, 6.6 and 7.6. So expect a first that is offered to you about **one slot later** than its owner's record says.
- **Check on 2021** (prices from earlier trades only, 1,375 picks-for-players deals): pick side over player side 1.08 [1.04, 1.12] with this table, 0.78 [0.77, 0.81] with the
  lab's older market prices, 0.89 [0.88, 0.92] with its expected values. Managers paid about a quarter more for picks than the older table says, mostly from 1.04 on.
- Check without any model: one pick for one player. This year's 1.10 to 1.12 brought a player of median rank 68 [55, 87] (model 63), next year's first 72 [60, 80] (model 63), next year's second 146 [131, 161] (model 154).
- The first weeks after the draft look like a loss of a quarter for known slots. That is the experts, who ranked fresh rookies too low, not the market.
- Known slots cost 1.20 times as much after the NFL Draft as from January to March in Superflex [1.16, 1.26].

## 5. Position, format, youth
Price against a 26-year-old receiver with the same consensus rank. The average traded player stands at 1.21, so divide by that when you compare with plain consensus.

| Asset | Factor | Before 2021 / 2021 |
|---|---|---|
| Quarterback, Superflex (against the Superflex rank) | 1.22 [1.19, 1.24] | 1.21 / 1.21 |
| Quarterback, 1QB | 1.44 [1.35, 1.51] | 1.46 / 1.33 |
| Tight end, TE premium | 1.50 [1.45, 1.53] | 1.54 / 1.42 |
| Tight end, no premium | 1.15 [1.12, 1.18] | 1.20 / 1.00 |
| Rookie, May to August | 1.78 [1.70, 1.86] | 1.67 / 2.44 |
| Rookie, September to November | 1.43 [1.38, 1.49] | 1.46 / no data |
| Second-year player, January to April / May to November | 1.42 / 1.23 | 1.43 / 1.38 and 1.24 / 1.31 |
| Running back; each year of age above 26 | 1.04; 1.02 | sign changes for running backs: treat both as zero |

The market was right about rookies: their consensus value rose 1.9 times within a year [1.4, 2.8] while all traded players lost 16%. Experts have learned since: the same yearly gain of all
ranked rookies was 1.73 for 2019 to 2021 and 1.38 [1.14, 1.83] from 2022 on. So the factor of 1.78 is probably too high today.

## 6. How often managers trade, and how unequal deals are
- Trades per team and league year without startup drafts: 3.3 (2019) and 2.9 (2020), median 2. About 23% of teams never traded. The busiest fifth of teams sat in 57% of all trade seats.
- Per team and month: May 0.54, October 0.46, November 0.39, April 0.34, September 0.31, March 0.26, February 0.20, August 0.18, June 0.16, January 0.14, July 0.11, December 0 (deadline). In the four weeks after the NFL Draft there were about twice as many trades as in the four weeks before, in all three years.
- **How easily can a player be sold?** (`liquidity.py`, 1,402 seasons of 579 leagues with at least one trade.) In one season a given top-12 player changes hands in 13% of Superflex leagues [12, 14] and 18% of
  1QB leagues [15, 20]. Most movement is at ranks 37 to 72 (17% and 22%), least at 121 to 200 (11% and 13%). Superflex by position: running backs 17%, receivers 17%, quarterbacks 14%, tight ends 13%.
  So nobody is unsellable and nobody is easy: a certain star moves in one league of eight. A search needs several targets, not one.
- Shapes: 2 for 1 28%, 1 for 1 25%, 2 for 2 13%, 3 for 2 9%, 3 for 1 8%. A pick is part of 76% of the deals, a first-round pick of 28%.
- Any player of the top 180 has a 16% to 22% chance to be traded in a given league and year. Stars are not harder to get: top 12 17%, 13 to 24 20%.
- Larger over smaller side, market price: median 1.33, one in four above 1.69, one in ten above 2.20, 6% above 2.5. By consensus value: 1.49, 2.36, 5.12, 23%.

## 7. Winning bids
The budget is not recorded. In 73% of league years the biggest spender used 95 to 105 dollars, so I use 100 (1,000 in two leagues). Points are half PPR above a free replacement
(quarterback 24, running back 32, receiver 44, tight end 16) in the games until week 16; bad games count as zero.

| Winning bid in season, % of budget | n | Points brought | Nothing (under 5) | Useful (30 or more) |
|---|---|---|---|---|
| 0 | 14,478 | 4.9 [3.3, 6.7] | 74% | 4% |
| 1-5 | 12,482 | 6.2 and 7.3 | 69% and 65% | 5% and 6% |
| 6-20 | 11,177 | 8.3 and 9.1 | 61% and 57% | 8% and 9% |
| 21-40 | 4,475 | 9.7 [5.5, 16.3] | 53% | 9% |
| over 40 | 2,734 | 11.5 [5.5, 20.6] | 47% | 10% |

| Bids of 10% or more | n | Points brought | Useful |
|---|---|---|---|
| Weeks 1-3 | 4,503 | 16.4 | 22% |
| Weeks 4-6 | 3,305 | 7.9 | 4% |
| Weeks 7-9 | 3,066 | 7.1 | 3% |
| Weeks 10-12 | 1,821 | 5.2 | 1% |

- Early is better because you own the player longer, not because he is better: per week left, big bids brought 1.2 points in weeks 1 to 3, 0.7, 0.9 and 1.0 in the next periods and 1.7 in weeks 13 to 16.
- Price and production hardly go together: rank correlation 0.26 over 1,256 player-weeks. The same pattern holds in 2019 and in 2020.
- What it takes to beat the winner of other leagues for the same player in the same week: typical price 5 to 10%: 12% beats three of four, 22% beats nine of ten. Typical price 10 to 20%: 22% and 37%. Typical price 20 to 40%: 43% and 65%.
- Superflex leagues paid most for waiver quarterbacks (15% on average) and got least (2.8 points [1.0, 5.9], nothing in 80%). Tight ends cost 8% and brought 8.7 [4.5, 14.6].

## 8. What failed or did not help
- A "crowd price" per player and quarter, learned from other leagues: no gain on held-out leagues at any setting. The day's consensus already holds what can be used.
- An exponential curve with a flatter slope (0.016) balances 2-for-1 deals in every star tier, but recognises real partners worse. No single curve does both.
- Position and age labels hardly help to recognise partners (+0.03 bits). They matter for the price level, not for the match.
- 1QB in 2021: 50 package trades are too few to confirm anything.
- Buying injured players: 533 trades, interval from -0.41 to +0.35. Unknown.
- Picks two or three years ahead: those leagues could not trade them. No evidence at all.
- **An injury does not open a trade window.** (REAL, 2019 and 2020, `windows.py`; the question came from the football review, the test was fixed before the first look.) A team that has just lost a good starter trades as often in the next 14 days as the
  other teams of its league: 15.8% against 16.0%, difference -0.2 [-1.3, 0.9]. It gets a player of that position in 7.0% against 6.8% of cases, +0.2 [-0.5, 1.0]. And it pays no more for him than other buyers: +1% [-4, 8], 805 deals.
  Only teams in the top half whose starter goes on the reserve list move a little: 8.8% against 6.4%, +2.4 [0.5, 4.3], and they do not pay more either (+1% [-10, 13]). That is one group of ten and 18 injured players, so a hint.
  Before the injury the same teams traded slightly less than others (-1.1), so a small push cannot be ruled out. It does not carry a feature.
- I could not find the operator's written trade rules on the web.

## 9. Traps in the data, and one error in earlier work
- `realleagues.consensus_at(..., '1qb')` starts on 2020-10-16, not in November 2018 as its header says. I built the full series from three archives (largest hole 21 days, except November 2018 to January 2019).
- Superflex consensus before January 2021 has only one or two experts. Before that I use the 1QB list with quarterbacks inserted as Superflex experts did in 2021 (rank correlation 0.991 with the real list in 2021, 0.890 without the step). This look-ahead concerns quarterbacks only.
- The operator could reverse trades above about 2.5 times on a trade calculator after protests, so the most unequal deals are partly missing.
- 486 trades were undone within 14 days and are removed. Deals of the same two teams within an hour are one deal.
- The slot of a traded future pick is not recorded. I recovered it from who drafted where: 926 drafts, 99.9% of picks fit, 91% of all future picks resolved.

## 10. Limits, and what transfers to your leagues
- **Probably transfers:** shrinkage, ageing, the shape of package prices, the calendar of trading. They come from how ranks move and how people trade.
- **May not transfer:** pick prices and the rookie factor. Dynasty managers read more about picks today than in 2020. Check them against trades in your own three leagues, which Sleeper shows.
- About three quarters of these trades come from Superflex leagues and half from TE-premium leagues. Those leagues pay full PPR, yours half PPR. That moves points between positions, hardly the value results. They had paying members and a commissioner who enforced rules.
- Only accepted trades exist. Nothing here says how often an offer is refused. The same people may own teams in several leagues; I cannot see that.
- Later value is measured by the experts, not by titles. For a contender the points column counts more.
- Only two full yearly cycles, three classes with known slots, one era.

**Confidence:** high for shrinkage, ageing and "no surcharge for the star" in Superflex; medium for pick prices as of 2019 to 2021 and for bids; low that the pick edge is as large today.

## 11. What each part is ready for
| Capability | Why | Class |
|---|---|---|
| Halve paper gains in the trade finder | 15,698 trades, both halves, both formats, look-alike test | Ready for production integration review |
| No surcharge for the star side (Superflex) | Holds on unseen trades of 2021; 1QB agrees with a wider interval | Ready for production integration review |
| The number itself: pieces at 0.78 of the star | Belongs to the DynastyProcess scale. On the flatter curve of section 3 it is 0.94 [0.87, 1.06] (statistics review). Do not use it with FantasyCalc values, which the app shows | Promising but requires further validation |
| Ageing clock for sell warnings (27 and older) | Trades of 2019 to 2021 and consensus of 2022 to 2026 agree | Ready for production integration review |
| Range of accepted inequality as a plausibility check | 19,979 trades; the most extreme deals are partly missing | Ready for production integration review |
| Market price curve for packages | Balanced on average on unseen trades, but not in every star tier | Promising but requires further validation |
| Prices of known slots and next year's picks | Beats the older table on 2021; only three classes, five years old | Promising but requires further validation |
| A first that is offered to you lands one slot later than its owner's record says | Same shift in all three thirds, 385 summer trades; one or two seasons per league | Promising but requires further validation |
| Buy next year's firsts from June to early October | Same shape in both yearly cycles, but only two | Promising but requires further validation |
| Surcharges for rookies, quarterbacks and tight ends | Stable for quarterbacks and tight ends; experts have caught up on rookies | Promising but requires further validation |
| Bid advice: early, and what beats three of four leagues | 45,300 bids in season, but budgets inferred and full PPR | Promising but requires further validation |
| Chance that an offer is accepted | Refused offers are not recorded | Blocked by data availability |
| Prices of picks two or three years ahead; buying injured players | No such trades, or too few | Blocked by data availability |
| Points now or value later, per team | The trades show the exchange rate, not your goal | Requires an owner decision |
| Buying fallers and selling risers by eight-week moves | No edge at any horizon | Not recommended |
| A weekly line about rivals who have just lost a starter | They trade no more often (-0.2 points [-1.3, 0.9]) and pay no more (+1% [-4, 8]) | Not recommended |

## 12. Files for other workstreams, and how to reproduce
- `results/market_params.json`: price curve, label factors, package ratios, accepted inequality, shrinkage, value later, who wins, base rates, bids. `results/pick_prices.json`: every slot, next year's rounds by period, original owner, checks.
- Trade finder (D): `shrinkage.recommended`, `packageRatio`, `acceptedInequality`, `labelFactors`. Picks (C): `nextYearOverThisYear` as the price others charge, not as worth. Valuation (B): `valueLater`, `valueLaterWithoutTrades`. Simulator (F): `baseRates`.

Checks done: the whole chain was run twice, the second time from an empty working folder, with identical results. Nine tests pass, among them leakage (no consensus from the trade day or later) and a
SYNTHETIC market in which the method finds the known prices. I read nine random trades line by line; sides, ranks and later values fit.

From the repository root, about 20 minutes, one process at a time. Working files with player-level data go to `/tmp/r1-markets` (or `$FFCC_R1_TMP`), never into the repository:
```bash
export OMP_NUM_THREADS=1; cd research/ffcc-2027/r-real-leagues/markets
for s in build curve premium balance direct outcomes winners robust rates today bids export charts test_markets; do /home/user/ffcc-venv/bin/python -W ignore $s.py; done
```
Which script writes what: `build` cleaning, `curve` price_curve, `premium` premium, `balance` balance and the pick table, `direct` direct, `outcomes` resolve, `winners` shrinkage and who_wins, `robust` robustness, `rates` base_rates, `today` clock_check, `bids` bids, `export` the two shared files. Added later, each run alone: `late_firsts`, `liquidity`, `windows` (3 minutes, needs `behaviour/build.py`).
