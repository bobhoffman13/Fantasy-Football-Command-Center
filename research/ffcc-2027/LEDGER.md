# Research ledger

One entry per hypothesis that was actually tested. Newest entries at the bottom of each workstream.
Fields: hypothesis, method, evidence type, result, limits, confidence, next action. Square brackets are 95% intervals.
REAL = measured on real history: **tested** = the method had not seen the seasons it is judged on; **described** = what happened in the seasons that were looked at, no test of
the future. SYNTHETIC = invented leagues. EXECUTED = the app's own code was run. Details and commands: the report of each workstream.
Rows marked ¹ were corrected after the independent statistics review (`review/1-statistics.md`), which repeated the main results with its own code. By its count the lab ran
about 950 searches for an edge, so about 48 "significant" results are expected from chance alone. What survives a 5% false-discovery rate is named there.
After that count about 130 more were tried (landing spot, look-alikes, sold firsts, liquidity, offers after an injury, corrections of the trade engine).

## 0. Foundation (PI)
| Hypothesis | Method | Evidence | Result | Confidence | Next |
|---|---|---|---|---|---|
| Public point-in-time data is good enough for honest backtests | Cloned DynastyProcess history (2,644 commits), nflverse releases | REAL, described | Yes: weekly dated dynasty values and pick values since Apr 2020, daily expert consensus since Dec 2019, stats to 2026 week 15 | High | Used by B, C, E, G |
| Our scoring function matches nflverse | Recomputed PPR points for every 2025 player-week | REAL, described | Matches except return touchdowns (0.3% of rows) | High | None |
| The app's assumed 0.5 receptions per projected TE point is right | Preseason-ranked TEs 2020-2025, half-PPR | REAL, described | 0.49 measured | High | Keep it |
| Slot-independent greedy with matching is exact for any flex mix | Compared with brute force on 400 random rosters | Proof + test | Exact | High | Offer to the app |

## A. Audit of the app (`a-audit/`)
| Hypothesis | Method | Evidence | Result | Limits | Confidence | Next |
|---|---|---|---|---|---|---|
| Home tells you when a starter cannot play | The app's code on 436 invented cases; weekly line-ups of 129,610 real team-weeks | EXECUTED, REAL, described | **False. 0 of 436 named.** With weekly projections loaded he is skipped without a word. In 84% of real team-weeks a starter of last week cannot play; leaving the line-up alone costs 19.3 points [19.1, 19.5] | Real leagues of one operator | High, checked in the code by the PI | `combined/repairs.patch` |
| "Refresh" fetches injury news | Browser and Node with a pretend phone | EXECUTED | **False.** Up to 24 hours old, while the page says "Updated 0s ago" | Chromium only | High, checked by the PI | Same patch |
| The line-up optimiser and the play-off mathematics are right | Brute force; 1,090 real leagues | REAL, described | True. Clinched and eliminated are exact. The odds are too sure early: 96% shown came true 88% of the time | Odds repaired in the patch | High | Keep |
| "This year is gone" is good advice | Every real team that met the rule | REAL, described | False for 13.0% (a third of those level with the last seed). "Too far back for the games left" is wrong for 1.2% | | High | Same patch |
| The trade pages can find trades people make | 27,597 accepted dynasty trades | REAL, described | 81% contain picks, which the pages ignore. The Trade Finder could have shown about 4% | | High | Replace by D |
| The alerts work | Run history of the public repository | REAL, described | 0 of 361 runs succeeded | | High | Owner: wanted at all? |
| The three repair sets fit together | Merged, all checks of all audits | EXECUTED | 215 + 38 + 60 + 78 checks pass on a copy of the app | Not tried on an iPhone | High | Desktop review |

## B. Value of a player (`b-valuation/`)
| Hypothesis | Method | Evidence | Result | Limits | Confidence | Next |
|---|---|---|---|---|---|---|
| The dynasty price is enough to choose for this season | Pairs within 5% in price, August, 6 seasons | REAL, tested | **No.** The redraft favourite scored more in 62% of pairs, +12 points of accuracy [8, 16]; 72% when the gap is 2 points a game or more | 6 seasons | High | Show both rankings |
| Our own long-term values beat the consensus price | 17 rules and models, 13 dates | REAL, tested | **Failed.** At most 0.01 of rank correlation. The discounted five-year surplus is clearly worse | 4 to 6 independent seasons | High | Do not build |
| One trade score can work | Proof, counterexample, invented leagues | SYNTHETIC | **Impossible.** Wrong direction for title odds in 24% of sides, 54% when the prices look equal | | High | Four separate values |
| The engine sees line-up changes | 2,880 random trades between real players | REAL, tested | Right sign 62% [60, 64], price 54%. About 70% of a predicted change arrives | Modest | High | Shrink, show ranges |

## C. Picks and rookies (`c-picks/`)
| Hypothesis | Method | Evidence | Result | Limits | Confidence | Next |
|---|---|---|---|---|---|---|
| Rookies bought in May beat veterans of the same price | Consensus a year later, 5 classes | REAL, described | 1.51 times [1.27, 1.79] Superflex; 1.24 in the class of 2025; 2027 forecast 1.11 [0.76, 1.61], the review gets 1.16. That the edge is shrinking is only a hint in Superflex ¹ | 5 classes | Medium | Do not assume it in 2027 |
| College metrics help once the NFL draft position is known | Added to a model with draft position | REAL, tested | **Failed.** -0.003 [-0.017, 0.012]. PlayerProfiler's own scores could not be tested | | Medium | Desktop test with dated exports |
| The team that drafts a rookie matters once the pick is known | Vacated work, veteran ahead, volume, offence, rival rookies; 21 classes, one left out at a time | REAL, tested | **Failed for three years:** 0.000 [-0.007, 0.008]. First season a little: +3.7 points in total [1.3, 6.2] between most and least open work | Knows the summer's moves, so rather too kind | High | Ignore the landing spot in dynasty drafts |
| Look-alikes from the past or prospect types beat the plain draft-pick curve | 10, 25, 60 nearest; four types per position | REAL, tested | **Failed.** Worse in six of six versions (-0.003 to -0.037); types -0.003 | | High | No "comparable players" as a forecast |
| Moving up in a rookie draft pays | Consensus values, drafts | REAL, described | Never at consensus value. A player ranked 4 to 6 lasts three more picks 16% of the time | | Medium | Show the price of moving |

## D. Trades (`d-trades/`)
| Hypothesis | Method | Evidence | Result | Limits | Confidence | Next |
|---|---|---|---|---|---|---|
| A search over thousands of trades finds real gains | Best of 10,000 trades, 7 seasons | REAL points, invented leagues, tested | Promised 11.9 points a week, 6.5 arrived. With opinions weighted at 24% ([13, 34] once players are resampled ¹): 8.0 and 7.0. For choosing inside one position the weight is 15% ¹. It is the lab's model that was weighed, not the owner's ranking | The honest promise is proven, better trades are not (+0.5 [-1.5, 2.1]) | High | Keep the weight |
| Trades people accept are balanced in price | 3,363 real trades against made-up ones | REAL, described | **No.** Price balance is a coin flip (0.51). Need and timeline 0.63 to 0.66 | One operator, 2019 and 2020 | High | Reasons, not balance |
| A manager's habits can be learned from past trades | Variance between and within managers | REAL, described | **Hardly.** 6% [4, 9]; about 15 trades needed | | High | No acceptance chances |
| The engine finds good trades | Hidden truth, invented leagues; since the football review also real players and real rosters, see "Added after the football review" | SYNTHETIC | 40 fresh leagues of each kind: dynasty +5.7 points a week [5.2, 6.2] of 5.8 promised, 5% bad. **Redraft not convincing:** +2.6 [1.7, 3.5] of 3.4, 29% bad, and only 87 of 240 places filled. The app's finder: -0.1 [-0.5, 0.3] | Everybody accepts | Medium | Dynasty first |

## E. Predictive models (`e-models/`)
| Hypothesis | Method | Evidence | Result | Limits | Confidence | Next |
|---|---|---|---|---|---|---|
| Our weekly model beats the experts of Sunday morning | 6 seasons, 12,120 line-ups | REAL, tested | **Failed** in 6 of 6 seasons, -0.65 points a week [-0.97, -0.33]. Mixed: +0.02 [-0.13, 0.17] | | High | Do not build |
| A fresh line-up matters more than a clever one | Same | REAL, tested | Thursday's line-up never touched again: -2.36 points a week [-2.90, -1.83], the review gets -1.87. Real managers already repair most of it and still lose about 0.8 ¹ | | High | Inactive check on Sunday |
| Age tells what the crowd will pay in a year | Same price, young against old, 7 years; 335 real swaps | REAL, tested | +0.40 [0.30, 0.50] of the price Superflex, +0.47 [0.38, 0.55] 1QB; repeated by the review (+0.37 both formats, also in 2026); real swaps +54% [30, 86], but four in five of those were first or second-year players, the rest +28% [-11, 79] ¹. Costs 2 to 3 points a week for a 3,000 player | Value is what experts say, not a sale | High | Offer to teams that are not chasing |
| Breakout lists, touchdown luck, buying dips, contract years, boosted trees | Out of sample, 7 years | REAL, tested | **All failed** | | High | Do not build |

## R. What real leagues do (`r-real-leagues/`)
| Hypothesis | Method | Evidence | Result | Limits | Confidence | Next |
|---|---|---|---|---|---|---|
| Better line-ups win more games | 7,032 managers, dated expert ranks | REAL, described | **Hardly.** Thursday ranks 0.00 wins [-0.10, 0.09]; ceiling with Sunday news +0.22. Never starting an absent player: +0.10 [0.08, 0.12] | One season (2020) | Medium | Small, exact Sunday check |
| Seasons are decided by rosters | Split of the differences in wins | REAL, described | 2020: luck 48%, rosters 42% (17 visible on day one, 24 what players turned into), in-season moves 6%, line-ups 5%. 2019: luck 56% ¹ | 2019 and 2020 | Medium | Work on rosters |
| A paper gain lasts | 15,698 trades, consensus a year later | REAL, described | **Half of it.** 47 of 100 [29, 61] after one year, 34 [11, 52] after two; trades of players only about 40. Consensus values, not yet checked on FantasyCalc values ¹ | About 58 independent stars | High | Factor 0.5 in every trade view |
| You must overpay for the star | 615 two-for-one trades | REAL, described | **No surcharge.** The two add up to 0.78 [0.71, 0.85] of his value on the DynastyProcess scale and to 0.94 [0.87, 1.06] on a flatter one: the number belongs to the price list ¹ | Superflex; redraft unknown | High | No star tax in dynasty |
| Next year's first is worth 80% of this year's | Real trades | REAL, described | Charged at 54%. Dearer in January and February than from June to early October (+50% and +85%), but that rests on 25 trades in two winters: a hint ¹. Known slots cost another 1.20 times as much after the NFL Draft [1.16, 1.26], so "sell in January" was wrong: sell on the clock | Two yearly cycles, 2019 to 2021 | Medium | Check in the owner's leagues |

## G. Live draft (`g-draft/`)
| Hypothesis | Method | Evidence | Result | Limits | Confidence | Next |
|---|---|---|---|---|---|---|
| A new draft engine beats the app's assistant | Seven real seasons in simulated rooms, same seat and dice; 2026 kept untouched to the end | REAL seasons, simulated rooms, tested | **Failed.** Against "best player on the list": assistant +2.0 points of win rate [0.8, 3.2], better in 7 of 7; engine +2.0 [-0.5, 4.5], 5 of 7, and -0.2 in 2026 | A season is the unit, so seven observations | High | Keep the assistant |
| Value over replacement is the right yardstick | Same | REAL seasons, tested | **Failed.** -1.7 [-4.9, 1.5] | | Medium | Do not build |
| Famous strategies give an edge (no early back, early quarterback, late quarterback and tight end) | Same | REAL seasons, tested | **No.** Only one clear result and it is bad: both late, -3.0 [-5.6, -0.5] | | Medium | Leave out |
| We can say honestly whether a player lasts until the next pick | 280 real drafts not used before | REAL, tested | Yes: said 75%, happened 75%. The usual ADP rule makes twice the error | Needs a real ADP; an expert list raises the error by half | High | Add to the app |
| Drafting for need helps in rookie drafts | 5 to 7 classes, value a year later | REAL, tested | **It costs 18 to 25% of the value.** Take the top of the list | Few classes | Medium | Say so on the draft screen |
| Learning the room live, position runs, manager profiles, deeper look-ahead | Same bench | REAL and simulated, tested | **All failed** | | Medium | Do not build |


## J. Data sources and PlayerProfiler (`j-data/`)
| Hypothesis | Method | Evidence | Result | Limits | Confidence | Next |
|---|---|---|---|---|---|---|
| PlayerProfiler's lists deserve extra weight | Search for dated copies that may be used | Search | **Cannot be known yet.** None exist outside the owner's own files. The test is written and tried on opinions of known quality | Never seen a real PlayerProfiler file | High | Let the files collect; verdict after 2027 |
| How its files may be loaded and kept | Terms of use | Reading | For the owner only, in the private notes | | | Owner |
| At equal dynasty price the season favourite brings points, the younger player brings value | Own code, 30 start dates, same position | REAL, tested | 58% [55, 61] and 57% [54, 62]. Confirms B and E with other code | | High | Show both prices |
| An old weekly list is better than none | 82 weeks, 24,600 drawn rosters | REAL, tested | **False.** Last week's list as it is costs 5 to 6 points a week, this week's season list 0.3 to 0.4 | Points only | High | Order of substitutes in `ladder.mjs` |
| The free expert list is fresh on Sunday morning | Commit times 2021 to 2026 | REAL, described | 86 of 90 Sundays until 2025, only 2 of 15 in 2026, never after the inactive lists | | High | Check the status, not the ranking |
| Trade prices move before the experts do | 111 days of a public daily copy | REAL, described | A little: experts close 11% [5, 18] of the gap in four weeks, trade prices 8% [-3, 17] | One season, one source | Low | Watch only |
| The archive survives crashes, damage and a wrong clock | 11 cases against the earlier prototype | EXECUTED | Earlier prototype failed all 11, the new one passes 29 tests | Invented activity | High | Git repository stays the archive |

## M. Competitors (`m-competitive/`)
| Hypothesis | Method | Evidence | Result | Limits | Confidence | Next |
|---|---|---|---|---|---|---|
| A commercial product already does what the owner wants | About 25 products, claims from search excerpts | Reading | Every single feature exists, mostly free. None found that joins the owner's list, leagues and decision history | No product was tried | Medium | Buy nothing |
| A new name at the top of the depth chart is an early signal | Dated depth charts, two seasons | REAL, described | **Weak.** +1.7 points [0.05, 3.4] for one game after a first promotion, nothing later. The first version had looked into the future; corrected | 55 cases | Low | One line in the Tuesday list |

## H. Opponents and the five-league portfolio (`h-opponents/`)
| Hypothesis | Method | Evidence | Result | Limits | Confidence | Next |
|---|---|---|---|---|---|---|
| A rival's habits repeat | Constants from 2019, judged on the later year, 559 dynasty leagues; pass rule fixed before the first run | REAL, tested | **Four do:** how often somebody trades and picks up, size of winning bids, starting absent players. Positions he buys or sells: noise | One operator, no redraft data | High | Show activity only |
| "He traded twice, so he is a trader" | Raw count against "everybody is average" | REAL, tested | **False.** The raw count is 32% [25, 39] worse than knowing nothing, the pulled count 9% [8, 11] better | | High | Always pull toward the average |
| Asking the most active trader first saves time | Order of rivals, trades of the next four weeks | REAL, tested | First name traded in 31% [30, 32], an average one in 19%. Says who trades, not who accepts | | High | Order the trade desk's list by it |
| Rivals' bidding habits help you bid | Forecast of the winning price | REAL, tested | **No.** 3% worse. The league's own price level helps (4 to 11%) | | High | League level into the bid |
| Failed claims and lost bids are hidden | 9,701 recorded claims in public code archives | REAL, described | **False, our own brief was wrong.** 3,362 failed claims are recorded, 84% with the bid. Rejected offers stay invisible | One live call must confirm | Medium | Save them weekly |
| Spreading players over leagues makes a title safer | 16,200 invented seasons with five leagues, correlations from real leagues | SYNTHETIC | **No.** Never owning a player twice: 0.62 instead of 0.76 titles a year and at least one title in 50.1 instead of 53.6% of years. Only a tie-break within 3% is free | | Medium | Play every league for itself |
| Many shared starters are a spreading problem | Own list at full weight against its earned weight | SYNTHETIC, size of opinions ASSUMED | They are a sign that the own list is trusted too much: 4.6 shared starters and 0.44 titles, against 1.8 and 0.76 at 24% weight | | Low | One line of warning |

## L. Architecture, cost, failures (`l-architecture/`)
| Hypothesis | Method | Evidence | Result | Limits | Confidence | Next |
|---|---|---|---|---|---|---|
| The app needs a backend for 2027 | Five designs against twelve failure drills, cost and yearly care | SYNTHETIC drills, prices REAL, hours ASSUMED | **No.** Phone, private repositories and one free daily job pass every drill. $0 a month, about 6.5 hours a year; a backend about 16 | Prototype, not the app | High | Keep the design |
| The GitHub alerts can be repaired | 3,477 planned starts, 361 happened, 0 worked | REAL, described; share of Sundays calculated | **No.** Even repaired, a run would fall between inactive list and kickoff on 53% of Sundays | | High | Remove; alarm in the phone's clock |
| One look on Sunday is enough | 314 starters who dropped out late, five seasons | REAL, described | One look catches 49% [45, 52], two 73%, three 81%, four 88% | How early Sleeper marks them is unknown | Medium | Two looks |
| A language model improves the app | Six jobs, prices, a check on free text | SYNTHETIC, prices REAL | **No.** The check let 20 of 22 false texts through even after a repair. Plain code writes the explanations | | High | None in the app; copy the briefing |
| The trade search freezes the phone | Timed with the processor slowed down four times | SYNTHETIC, Chromium | 3.1 s frozen on the page, 0.02 s in a background worker | No iPhone | Medium | Worker for trades only |

## F. Several seasons ahead (`f-seasons/`)
Title points are percentage points of title chance, added up over the seasons named and compared with doing nothing special.
| Hypothesis | Method | Evidence | Result | Limits | Confidence | Next |
|---|---|---|---|---|---|---|
| A simulated league can forget as fast as real ones | 700 invented leagues against 275 real ones, 2019 to 2020 | REAL against SYNTHETIC, partly tuned | Yes for one year: all-play 0.39 against 0.38, bottom four stay 45% against 45%. Rosters persist too well (0.68 against 0.51) | One year is all that can be checked | High for one year, none after it | Say so wherever a plan is shown |
| There is one best plan for a dynasty team | Seven plans, three starts, five versions of the market, same players and luck for every plan | SYNTHETIC | **No, it depends on how many seasons count.** Three: turn depth into elite players or go for it (+28/+24/+19 and +27/+22/+19 for a strong, middling, weak team). Five: strong teams go on, the others sell for a year or two and then buy (+44/+44) | The lead over doing nothing is an upper bound; about two thirds remain if any fitting deal is taken | Low to medium | Owner decision: three, five or eight |
| A rebuild pays by itself | Sell and buy, sell and wait, never stop selling | SYNTHETIC | **Only with an end.** +29/+48/+42 if it then buys, +5/+22/+16 if it waits, -20/-2/-4 if it never ends | | Medium | Decide the end when you start |
| Selling an older starter for a younger one of equal price wins titles later | Same leagues, every title chance | SYNTHETIC | **No**, not within three seasons; level after five | | Medium | Sell for need, not for age |
| Next year's first for an older producer at the deadline | From playoff places and from outside | SYNTHETIC | From a playoff place +3 points this season, nothing left after five. From outside it costs | | Medium | One line in the trade advice |
| The app needs this simulator | Two-line rule against a simulation made for one team, five seasons | SYNTHETIC | **No.** Rule +43.8 (error 1.3), simulation +40.3 (error 1.5) | | High | Rule only |
| A first bought cheaply returns 0.8 of a known one | F's cross-check of two of our own results | REAL, two sources | **Settled, both are right.** Bought at 0.54 and 1.34 times dearer a year later is 0.72 of an average first. Firsts that are sold land one slot later and are worth 0.89 of an average one (2,477 firsts, below): 0.72 / 0.89 = 0.81 | 25 trades behind the summer price | Medium | Prefer firsts of weak rosters; take a tenth off an offered one |

## I. Weekly decisions (`i-weekly/`)
Wins are per league and season of 14 games.
| Hypothesis | Method | Evidence | Result | Limits | Confidence | Next |
|---|---|---|---|---|---|---|
| Sunday pickups win games | Free player who would start, added to rosters dealt from dated ranks, six seasons; real rosters for deep dynasty | REAL points, SYNTHETIC rosters; dynasty REAL | **Redraft yes:** +0.64 [0.40, 0.88] against a roster nobody touches, +0.20 [0.15, 0.26] on top of one good claim a week, which is the owner's number. **Deep dynasty no:** -0.01 [-0.08, 0.06] | Rosters dealt, not drafted by people | High | One line on Home (`a-audit/combined/pickups.patch`) |
| Only a gain of two points or more is worth a move | Same leagues, limit 0, 1, 2 and 3 points, 288 team-seasons, players nobody claimed | REAL points, SYNTHETIC rosters | **No, one point is the right limit:** +0.64 wins [0.45, 0.83] with 6 moves a season, without limit +0.66 with 8.4; from two points +0.55, from three +0.47. In the hardest version 0.32, 0.33, 0.23 and 0.21 | Rosters dealt | High | On Home, one player a week |
| A clever bidding plan beats a simple share | Exact plan against "a third of what is left, two backups" | REAL bids of 2020 | **No difference.** Mistakes that cost: saving the money, bids of 1%, no backup | One season | Medium | One line of advice, no planner |
| A defence chosen by the betting line scores more | 17 seasons | REAL, tested | Yes, +1.3 points a week [0.6, 2.1], better in 15 of 17 seasons, about +0.24 wins; gone if two rivals do it too | The app has no source for lines | High | After a free source is found |
| Sunday line-ups beat Thursday's | Same players, two dates | REAL, tested | +0.38 wins in Superflex, +0.24 in 1QB; inactives +0.06 and +0.04 more | | High | Morning list on Sunday |
| Refusing questionable starters is prudent | The app's "Cautious" setting | REAL, tested | **It loses:** 0.28 and 0.21 wins a season | | High | Remove or explain the setting |
| Line-ups by win probability, ceiling and floor, play-off schedule, kickers, handcuffs, blocking a rival, late kickoffs in the flex | Exact search and six to seventeen seasons | REAL, tested | **Nothing in every test** (at most 0.01 wins) | | High | Do not build |

## From the app to the engines (`adapter/`)
| Hypothesis | Method | Evidence | Result | Limits | Confidence | Next |
|---|---|---|---|---|---|---|
| The engines can work on what the app already knows | Rankings, rosters and prices of the app turned into the engines' input; 93 tests | EXECUTED on invented leagues in Sleeper's form and on 41 real dynasty leagues from public files | Yes, with a gate that names what is missing and refuses. Eight faults of the engines found this way, all corrected | No real answer from Sleeper was tried here | Medium | `adapter/try.mjs`: ten proposals and the numbers to compare, as a text file |
| Scoring rules the curves do not know can be counted with averages | Weekly statistics: fitted 2016 to 2020, tested 2021 to 2025, 7 rules and 12 real dynasty scorings | REAL | Yes. Error between positions, median over the real scorings: 0.81 points a game ignored, 0.06 counted | One player: 0.41 and 0.17. Points a carry or a first down leave 0.5 | High | Counted instead of refused. Before, 38 of 41 real dynasty leagues got no answer |
| An engine that works in invented leagues works in real ones | The finished script on 41 real dynasty leagues | REAL rosters and settings | **No.** 3 of 41 answered, then 12 of 29 offers "impossible" because the only kicker was cut | Leagues from public test files, 22 groups of managers | High | Both repaired with tests, 29 of 41 answered; the other 12 are refused with a reason |
| Ranks are good enough to judge a trade | Dated August ranks against points scored, six seasons | REAL, tested | Right side in 53/57/68/86% of trades at a gap under 1, 1 to 2, 2 to 4, over 4 points a week. A points forecast is no better | August trades | High | **Do not call gains under 2 points a week better or worse** |
| The title chance shown is honest | Chance in August against the season's result | REAL points | Correlation 0.39 | | Medium | Words, no decimals |

## N. Can you prove a recommendation was good? (`n-accountability/`)
| Hypothesis | Method | Evidence | Result | Limits | Confidence | Next |
|---|---|---|---|---|---|---|
| The higher-ranked of two close players usually scores more | 34,720 pairs, Sunday ranks, six seasons | REAL, described | **Hardly.** Within 3 rank spots he wins 52.7% [52.5, 52.9]; at 16 or more spots 69.8% | Full-PPR ranks | High | Call these "coin flips" and stop spending time |
| A season of decisions shows whether the advice works | Power calculation from the same pairs | REAL spread, calculated | **No.** A true one-point edge needs about 750 decisions, more than four seasons | | High | Test rules on history, not the owner on a season |
| Trades can be graded after a month | 4,415 pairs of equal price | REAL, described | **No.** The side ahead after one month is ahead after 24 months in 57%, after 12 months in 78% | Expert values, not trade prices | High | No verdict before 12 months |

## K. Three design directions (`k-ux/`)
| Hypothesis | Method | Evidence | Result | Limits | Confidence | Next |
|---|---|---|---|---|---|---|
| One screen can answer "what now" for five leagues | Three working prototypes on the same invented leagues, 47 tests, two phone sizes, dark and light | SYNTHETIC, Chromium | Yes, in one to three taps in all three. Where the answer stands on the screen differs most: 8 to 78% of the way down | Never seen on an iPhone or by the owner | Medium | Owner's five-second test |
| The prototypes handle the moment a starter is ruled out | Independent critic, by touch; again after the revision | EXECUTED | **No, in none of the three.** All stopped before the line-ups in Sleeper were right. Since the revision each ends with a list for Sleeper that stays until ticked | The second check was made by tests and by the coordinator, not by the critic | High | Try it on the phone |
| Three honest designs give the same advice on the same trade | Same sample trade in all three | SYNTHETIC | **No.** "Send it", "too close", "offer". Differences came from an untouched slider and from which count decides. Since the revision one shared rule decides | | High | Done |

## Added after the first reviews
| Hypothesis | Methodology | Evidence | Result | Limitations | Confidence | Next action |
|---|---|---|---|---|---|---|
| Next year's firsts that change hands turn out late (F's 0.72 against C's 0.8) | Slots recovered from who drafted where; thirds by last season's record against all teams with the same record | REAL, 2,477 firsts, 559 leagues, 2019 to 2021 | **Yes.** Slot 7.2 [7.0, 7.4] when sold in summer, 8.3 [8.1, 8.5] in season; one slot later than the owner's record says, in every third | Three classes; the trade itself makes the seller better, so part of it is cause | Medium to high | Trade page: take about a tenth off a first that a rival offers |
| Some price levels or positions cannot be sold (market liquidity) | Trades per player of a tier and league season | REAL, described, 1,402 league seasons | **No.** 11 to 17% a season in Superflex at every level, quarterbacks 14%, tight ends 13% | Leagues without any trade are not counted | Medium | Offer several targets, not one |
| A rival who has just lost a good starter trades more and pays more (asked by the football review) | 17,784 lost starters against teams of the same league, week and half of the table; 14 days before as a placebo; plan fixed before the first look | REAL, described, 2019 and 2020 | **Hardly.** Trades in 15.8% against 16.0% of cases, gets that position in 7.0% against 6.8%, pays +1% [-4, 8]. The review compared with the weeks before instead: 1.1 percentage points more often [0.5, 1.8], but not more when the hole is bigger, 91% buy nobody, and nobody pays more | 56 injured players; one group of ten stands out, so a hint | Medium | Do not build a weekly line about rivals |

## Added after the football review
The review replayed the engine's proposals with real players and found three faults. These rows are the repairs, the tests of the repaired engine, and the ideas that did not help. Files: `d-trades/results/`, `review/2/`.
| Hypothesis | Methodology | Evidence | Result | Limitations | Confidence | Next action |
|---|---|---|---|---|---|---|
| The engine's promises hold in real football | Its three best proposals per team and goal, followed to week 15 and to the next summer; 36 leagues at two dates, seasons 2021 to 2026 | REAL players, points and prices, SYNTHETIC rosters; 2021 and 2022 not looked at before | **Yes on average.** For now 4.9 promised, 4.9 [4.4, 5.3] arrived in August, 6.3 and 6.0 [5.3, 6.7] before week 9. For later +732 and +825 [493, 1,157], +938 and +1,172 [935, 1,410]. **One trade for now in five still made the line-up worse** (20% and 20%) | Everybody accepts. The ageing weight was corrected after a look at these seasons, the points were not touched by it | High for the average | Ready for integration review |
| They hold on real rosters too | 520 dynasty leagues before their first trade of weeks 2 to 9; plan of the table fixed first | REAL, tested, one season (2020) | **About 80% of the points:** 5.8 promised, 4.7 [4.5, 5.0] arrived, 22% worse. For later +902 and +1,062 [982, 1,150]. The managers' own trades had the same shortfall, 5.0 and 3.8 [3.2, 4.4] | One season; teams were assumed to own their picks. A first run was thrown away: stars missing in the source counted as free agents | High | Same |
| The engine does better than a manager who trades that day | Same team, same day, 244 teams | REAL, one season (2020) | **Perhaps:** +1.2 points a week [0.1, 2.1] and +220 next-year value [-142, 608] more | The third version of the engine on the same leagues; the second gave +0.7 [-0.4, 1.6]. Their trade had a partner who said yes | Low | Do not promise it |
| The growth of a pick may be measured on another scale than its price | 15,698 accepted trades; replay | REAL, tested | **No, a fault.** Fourths bought for 148 counted 806 a year later, so "for later" promised +900 and delivered -34. Corrected: 100 promised points now bring 107 [89, 124] | Prices of late picks are thin | High | Corrected in B |
| The age table deserves only 65% trust | Table with the judged season left out, 12 months later | REAL, tested | **No, it earns full trust:** 1.20 [0.97, 1.45], strictly 1.12 [0.91, 1.41]. The 65% came from a coarser table. Trades for now cost more next-year value than they said (-438 promised, -615 real in 2021 and 2022) until this was corrected | Tight ends uncertain (0.97 [0.38, 1.54]) | High | Corrected in B |
| The own dynasty list may set the prices | Lists with noise of known size, real players | REAL players, SYNTHETIC lists | **No.** Trades built on it promised 4.1 points, the market's list saw 2.9 of them. Now an opinion: 3.7 and 3.6 | The owner's own list was never tested | High | Owner decides the weight |
| Gains under two points a week are worth a message | Replay by size of the promise | REAL players, tested | **No,** a coin flip. The limit is now 2 points. From 2 to 4 points a trade in four still fails | | High | Limit in the desk |
| Sorting by points minus what they cost finds better trades | Same leagues, other order | SYNTHETIC and REAL players | **Failed.** 0.2 to 0.4 points a week less, no value saved | | High | Do not build |
| A wider search finds better trades | 11 against 18 pieces per team, all trades of 32 leagues counted as a check | SYNTHETIC and REAL players, tested | **On paper only.** Ten best targets 90% instead of 80%; what arrived: 5.1 and 5.1 in August, 5.4 instead of 5.8 before week 9 | 24 replayed leagues | Medium | Keep 11 |
| Late in the season a point should cost less (teams in the middle) | Same teams with and without the lower limit, 24 leagues before week 9 | REAL players, tested | **Failed.** Without it +1.0 points a week [0.1, 2.0], value unchanged (-30 [-119, 104]) | A dozen switches were tried | Medium | Taken out |
| A price floor, at most three pieces, bye weeks, injured reserve or the third quarterback inside the numbers make better trades | Second look of the football review, 12 to 24 leagues | REAL players, tested | **No gain** from any of them; three pieces cost 1.5 points a week | | Medium | Sentences instead of numbers |
| The partner may be left with one quarterback | Same leagues with the same limit for both sides | REAL players, tested | The limit costs 0.2 points a week in August [0.1, 0.3] and nothing before week 9; without it 92 of 3,021 proposals asked for something nobody would accept | | High | In the engine |
| An offer that comes in can be answered with a better version, one or two pieces away | Both sides of 520 accepted trades, each asked as if the other side had just sent the offer; plan of the table fixed first; repeated after the review below | REAL, one season (2020) | **Yes, but not often.** For 8% of the sides. The first question would have brought +1.3 points a week [-0.3, 2.8] more than the accepted deal (39 to win now) and +343 next-year value [96, 556] (29 for later). "Take it" to win now: 4.4 promised, 3.1 [2.2, 4.1] arrived. **"No" does not mean a bad trade:** those sides came out about even | Everybody accepts; 226 of 1,040 sides could not be judged | Medium | On the trade page |
| "Take it" may ignore the price, as they sent the offer (the football review says no) | 3,775 offers in 20 leagues with real players, answered before and after the repair | REAL players, points and prices, SYNTHETIC rosters | **No, a fault.** 337 of 647 such answers gave at least 15% more than they got. Now it says "worth it, but not yet" and asks for more first: +0.5 points a week [0.1, 1.0] and +752 next-year value [540, 983] against the offer as it stood. One in five counters put a dearer piece on the table than the one they wanted, now none does. A rebuilder is not told to refuse 1.2 times the price for a lack of points | They must agree to the better version. The repair is tested, not reviewed again | Medium | In the engine |
| A proposal fits on a phone | Words counted on 206 proposals (the cost review: 148 words each, 2,500 a team, 11 minutes) | SYNTHETIC | **In two lines:** 46 words instead of 176. The price below 0.87 and missing quarterbacks are always said, everything else is counted as notes | Nobody but us has read them | Medium | Three proposals, two lines each |
| A shorter version of a deal is as good | Shortest version that keeps three quarters of the paper gain, 72 league dates | REAL players, tested | **Not quite.** Only 19% of the proposals have one; it costs 0.36 points a week [0.07, 0.65] to win now, 230 next-year value [139, 321] for later | | High | Second choice under the proposal |
| One more small piece completes a good trade | Third search step | SYNTHETIC | **Failed.** No better best trade | | Medium | Removed |

## Added after the review of cost and complexity
The review counted hours, files and words and ran the plan on copies (`review/6-cost.md`, `review/6/`).
| Hypothesis | Methodology | Evidence | Result | Limitations | Confidence | Next action |
|---|---|---|---|---|---|---|
| The plan is as small as it can be | Hours and measured wins of every step side by side | JUDGEMENT on REAL and SYNTHETIC results | **No, about twice as big as needed.** 30 of 92 hours carry every measured win. The new look, offline start and "will he last" carry none | Hours can be off by half | Medium | New roadmap |
| The free player needs a page of its own in September | The repaired Home on 880 invented redraft team-weeks | SYNTHETIC | **No.** In 268 a free player adds two points or more; Home named him in 1%. A small patch names him in 100% | Projections drawn 15% around the average | High | January, with the repairs |
| The history job runs by itself for years | The job over a change of season, with leagues renewed late, dropped and new | EXECUTED on invented answers of Sleeper | **No, it lost every league not renewed on the first day,** without a word. Repaired: 14 tests, and one line for Home when it stops | Sleeper's real answers were not seen | High | Owner decides whether the job is wanted |
| The four number files must be renewed every year | Files as they were one season ago against today's | REAL | **No.** A forgotten year moves a projection by 0.15 points a game, the method misses by 1.8 to 2.8 | Two of four files tried | Medium | Frozen; no step of the roadmap |

## Added after the last review: does it win?
Whole seasons with and without the product, same teams, schedules and luck; 360 dynasty and 576 redraft team seasons, 2021 to 2026 (`review/7-does-it-win.md`, `review/7/`).
| Hypothesis | Methodology | Evidence | Result | Limitations | Confidence | Next action |
|---|---|---|---|---|---|---|
| The product wins games for somebody who already manages well | Careful manager with and without line-up list, pickup and trades | REAL players, lists, prices and points, SYNTHETIC rosters | **Only through accepted trades and the redraft pickup.** Without a trade +0.6 wins [0.2, 0.9] a year over five leagues; with one more in each dynasty league +2.5 [1.9, 3.1] and +0.21 titles [0.12, 0.30] | Acceptance is ASSUMED | High for the size, unknown for the yes | Two gates in the roadmap |
| The engine's trades are better than one's own | Desk instead of a swap by the simple rule "same price, more points now" | same | **Not shown.** +0.11 wins [-0.18, 0.40]. On top of the own trade +0.72 [0.58, 0.86]: more trades count, not cleverer ones. It finds an offer that looks fair to the partner for 90% of the teams, the rule for 42% | Whether "fair" brings a yes is not known | Medium | Start with offers others send |
| A trade to win now is paid for next year | The same rosters one and two years later | same | **Not in wins.** +0.53 [0.34, 0.73] in the next year, +0.21 [-0.14, 0.56] in the one after. The market value does fall, by about 470 a trade | Picks from the third year on not counted; five and four seasons | Medium | Say both numbers |
| Rivals with the same idea take the gain away | The three strongest rivals trade first | same | **Two thirds of the title gain, a fifth of the wins:** +1.2 title points [0.0, 2.4] instead of +4.2 [1.7, 6.7] | | Medium | One more point for the owner's decision whether the repository stays public |
| A page for Sunday over five leagues helps | Sunday's list and inactives for a careful manager | same | **No.** +0.04 wins [0.03, 0.05] in dynasty, +0.01 [-0.00, 0.02] in redraft | | High | Not built |

## Found after the reviews
| Hypothesis | Methodology | Evidence | Result | Limitations | Confidence | Next action |
|---|---|---|---|---|---|---|
| The trade search works all year | Rosters with one, three and five players above the limit, as after a rookie draft; old and new engine | SYNTHETIC; the part of the replay with REAL players that was touched was repeated | **It did not.** Five too many: three proposals or none instead of ten, because cuts that are due anyway were charged to the trade. Repaired in both engines; within the limit nothing changes to the last digit | That Sleeper lets teams trade above the limit comes from its help pages, not from a try | High | In the script, with a test |
| The finished script copes with leagues as they really are | Eighteen untidy states through the whole script: no owner, no draft order, smaller taxi squad, reserve switched off, expansion teams, same names, deadline passed, odd team names, kicker and defence | EXECUTED on an invented Sleeper | **Three more faults**, repaired: two states ended in "0 proposals" without a reason, same league names overwrote a file | Invented answers; the real Sleeper was never asked | Medium | First real run in January |
| The repaired app copes with leagues as they really are | Twenty states, 15 screens, Chromium, before and after the repairs: 600 visits | EXECUTED on invented leagues | **No crash, before or after.** But three false sentences on Home between two seasons, and one repair that was half done; all repaired | The first run was blind: the states had not reached the screens | High | In `repairs.patch` |
| Two for one is easier to sell before the August cuts | None. It follows from the rule: the other team loses a player for nothing otherwise | JUDGEMENT | The numbers show the saved player on both sides | Nobody has measured whether such offers are accepted more often | Low | Say who has too many players, promise nothing |

## Reviews (`review/`)
| Reviewer | Claims rechecked | Confirmed | Corrected | Still open |
|---|---|---|---|---|
| 1 Statistics | Seven headline results, about 950 searches counted | All seven are real, no look into the future | Smaller effects for age and rookies; four results withdrawn as chance (rookie edge shrinks in Superflex, NFL draft position against rookie rank, momentum, summer price of picks) | The owner's own rankings were never tested; no forecast has been written down in advance |
| 2 Fantasy logic | The engines' proposals replayed with real players; go for it or rebuild; Sunday pick-ups; advice to sell picks | Points for this season arrive; draft assistant; line-up maths | Pick growth, own list, small gains, too few quarterbacks, "sell firsts in January", "+0.64 wins on Sunday". The coordinator then found the ageing weight. Second look with 24 new leagues: both lists can be followed; one of the reviewer's own corrections was wrong and is out. Third look: answers to offers ignored the price, repaired | Whether real managers say yes |
| 3 Software | Both app patches in two rounds, engines, architecture | Line-ups, title odds, finished weeks, trade legality; the plan without a server | 17 faults in the first merged patches, repaired and tested; one more cannot be decided by code. Missing projections broke the shared line-up core, corrected. League type, used picks, real schedule, play-off weeks and players with two positions in the engines, corrected and tested | Nothing ran on a real iPhone |
| 5 Data and privacy | App, repairs and public texts attacked with ten scenes | No key and no foreign code found; backup restores completely | Half answers no longer replace good ones (all scenes harmless now); texts that concerned only the owner removed from this repository | How Sleeper answers when it is overloaded |
| 4 Mobile design | 14 claims of the three designs | Buttons large enough, every control has a spoken name | 11 claims weaker or wrong, see `review/4-mobile-design.md` | The owner's own phone decides |
| 6 Cost and complexity | Hours, files, words, care and forgetting, counted and run on copies | $0 a month, all tests, the refresh gives back today's files | Plan cut from 92 to about 30 hours; free player on Home in January; proposals in two lines; history job survives the season change; missing files named | All hours are estimates |
| 7 Does it win? | Six seasons replayed with and without the product | The redraft pickup, absent starters, what five points a week are worth | The summary promised too much for lists, picks and the page for Sunday; the engine beats the owner's own trade by little | Whether anybody says yes |
