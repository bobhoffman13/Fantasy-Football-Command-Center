# What the reviewers found, what was changed, and where opinions still differ

Seven fresh reviewers who wrote none of the work. Their reports stay as they were written; this page says what happened afterwards.
"Repeated" means the finding was run again before anything was changed. Nothing here has been applied to the app: repairs are patches on a throwaway copy.

## 1. Statistics (`1-statistics.md`)
| Finding | What happened | Checked by |
|---|---|---|
| Seven headline results are real; about 950 searches make about 48 chance winners | Count and rule stand at the top of the ledger. Four results withdrawn: shrinking rookie edge in Superflex, NFL draft position against rookie rank, momentum, the summer price of picks | Reviewer's own code |
| "REAL" was used for descriptions and for tests | Every row now says *tested* or *described* | Ledger |
| Own opinions: 24% only for a whole position, 15% inside a position | Two weights in the trade desk. Promised 7.8 and arrived 7.1, before 8.0 and 7.0 | `d-trades/results/curse_real_points.json` |
| Half of a paper gain is gone after a year; the rule "0.5 everywhere" is too simple | Gap times 0.47, plus ageing, plus half of the pick edge. Ageing counted 65% at first; two seasons nobody had looked at showed that this was too little, now it counts in full: 107 [89, 124] of 100 promised points arrive | 15,698 real trades, 72 replayed leagues |
| 0.78 for two players against a star belongs to one price scale (0.94 on the other) | The scale is named wherever the number stands; the desk uses the real-price curve | `a6_market` |
| The owner's own rankings were never tested, and no forecast was written down in advance | **Open.** Five dated forecasts are step 2 of the roadmap | - |

## 2. Football (`2-football.md`, two looks)
| Finding | What happened | Checked by |
|---|---|---|
| The growth of a pick was measured on one price scale, its price on another. "More value for next year" gave good players away for thirds and fourths | Both on the scale of the price. Late picks come in in 62 of 1,580 such proposals, before in 80% | Second look: the promise arrived in each of five seasons |
| The owner's own list was believed completely, although the summary said it was not | The market's order makes the prices, the owner's list is an opinion and counts 15%. If the market's list is missing, the page says so. **Owner decision:** let it count fully (`ownListIs`) | Eight noisy lists: 3.7 points promised, the market's list sees 3.6; before 4.1 and 2.9 |
| "Sell firsts in January" | Withdrawn. Sell when the pick is on the clock | Known slots cost 1.20 times as much after the NFL Draft |
| The report said 6% of the trades go wrong; with real players one in four did | Every text now says one in five, and one in four for small promises | 72 replayed leagues, 520 real ones |
| Under two points a week a proposal is a coin flip | The limit is two points | Under 2 points 30 to 36% went wrong, from 4 points on 12 to 20% |
| Superflex teams were left with too few quarterbacks | Never fewer than two, for the owner and, since the second look, for the partner | None in 3,021 proposals for the owner |
| "Send the offer on the Monday after a rival lost his starter" (the reviewer's idea) | Tested on 17,784 lost starters, not built. The reviewer found a hole in the lab's test: against the weeks before, such teams trade 1.1 percentage points more often [0.5, 1.8], not 0.2. They still pay no more, and 91% buy nobody | Second look, own code |
| "A point should cost less late in the season" (the reviewer's idea) | Built, found wrong by the reviewer, taken out | Middle teams get 1.0 points a week more without it [0.1, 2.0] |
| "Watch the bye weeks" (the reviewer's idea) | Not built, 0.03 wins a season | Second look |

**What the PI got wrong.** The first test on real rosters counted stars who were missing in the source as free agents. That gave single trades up to 8,500 in value. Thrown away, corrected, run again; the headline moved by a tenth of a point.
**Where opinions still differ.** The PI raised the weight of ageing from 65% to 100% after a look at the replays. The reviewer calls it sound because it takes the age table at its word, but notes that the table, the PI's test and the reviewer's test share the same seasons. Only the summer of 2027 can settle it.

## 3. Software (`3-software.md`)
| Finding | What happened | Checked by |
|---|---|---|
| 14 faults in the first merged app repairs, 4 more in the second version | Repaired in two rounds. One stays open because code cannot decide it: a league whose lost settings the owner already repaired by hand | `prove.mjs`: 215 tests of the app and 200 of the audits, 89 defects shown repaired |
| 24 of 27 repaired files could be put back and the app's own tests still passed | The audits' tests were moved into the app's form: 415 tests, and each of the 30 changed files is noticed when it is put back | Guard run over all 30 files |
| A dynasty league as Sleeper describes it ran as redraft | The engines read Sleeper's own number and refuse a league whose kind nobody states | `engines-check.mjs` |
| Two pick engines, a used pick worth 3,234 in one and 0 in the other | One rule. Both engines agree within 5%, a used pick is worth nothing | New test |
| Players with two positions: 0.6 seconds became 15.3 | Cause removed, not only the order sorted. Six such players: 103 seconds, now 1.4 | `engines-check.mjs`, still exact in 250 rosters |
| In week 17 six teams "can still win" | The simulation refuses to run after the first play-off week | New test |
| Missing fields change answers without a word | `adapter/check()` names what is missing and refuses, question by question | 60 tests |
| Yearly refresh: commands spread over three reports | One page and one command that works on a copy (`shared/params/`) | Run once completely |
| Dense code, 109 characters a line | **Not changed.** It gets formatted once, when a file is copied into the app | - |
| 77 hours to build everything in, against "6.5 hours a year" in the architecture report | Both stand, they are different things: building once, and care each year. The first 26 hours are useful alone. The estimate can be off by half | - |

**Where the PI disagreed with a reviewer.** The reviewer wanted the season simulator thrown away. It is not for the app, that is agreed; its results answer the owner's question about three, five or eight seasons, so the research stays.

## 4. Mobile design (`4-mobile-design.md`)
| Finding | What happened | Checked by |
|---|---|---|
| None of the three ends with right line-ups in Sleeper after a starter is ruled out | Revision pass by the three authors (`k-ux/REVISION.md`): the Sleeper list stays until ticked, moves slot by slot | 37 tests of the three designs, six screen sizes without an error |
| Three designs, three verdicts on the same trade | One shared verdict from one rule, with the limit at which it would flip | `k-ux/shared/demo.test.mjs` |
| The sample league contradicted itself (needs, trade partner, "is set" while a swap waits) | Built again from one world; ten tests keep it consistent. During the revision two authors found one more: a line-up was "set" although a safer man sat on the bench. Repaired in the shared arithmetic, not in the pages | same |
| Ranking: Desk as the base, Broadcast's type and draft screen, War Room's Sleeper list | **Open on purpose.** The authors do not judge their own work and nobody asked the owner. Eight moments, five seconds each, on the owner's phone decide | - |

## 5. Data and privacy (`5-data-privacy.md`)
| Finding | What happened | Checked by |
|---|---|---|
| Texts that concern only the owner stood in this public repository | Removed, the branch published again without the older versions, the owner told privately. The scan now looks for such texts | `public_safety_scan.py` |
| Half or empty answers of Sleeper replace good ones; the app then invents holes in the line-up | Third round of repairs: a wrong shape counts as no answer, a player list that shrinks by a fifth is refused for three days, a cut-off rankings file is refused | The reviewer's six scenes, all harmless now |
| FantasyCalc turned upside down is believed | Prices that contradict the last good order are refused; the answer is kept for six hours, as their terms ask | same |
| "Clear" and "checked" could appear without a real check | Every own starter must be in the answer, and the clock must agree with the server | `j-data`, `l-architecture`, 86 tests |
| nflverse is not credited | "Sources and licences" in the README and in the handoff | - |
| A second repository for notes with a key that may write is too much | **Accepted against the architect.** Start with the backup button and a reminder once a month; the repository waits until there are notes worth it | Roadmap |
| Everybody can read how this tool values a trade | **Owner decision.** The repository is public | - |

## 6. Cost and complexity
To be added.

## 7. Does it win?
To be added.

## Results of the lab that contradict each other
| Two results | What we do |
|---|---|
| F: with a more patient market (0.8) the rebuild beats turning depth into elites. B: real pairs at equal price speak for a less patient market (12 points [6, 17] real, 23 in that setting) | The less patient market is the standard; both are reported |
| C: next year's first is worth 0.8 of a known one. F: bought at 0.54 and growing 1.34 times it is 0.72 | **Settled by a measurement.** Firsts that are sold in summer land at slot 7.2 instead of 6.5 and are worth 0.89 of an average one; 0.72 / 0.89 = 0.81. Both are right. New advice: count an offered first one slot later than its owner's record says |
| D: real prices or consensus values as the scale for a trade? In invented leagues +4.1 and +4.7 points a week, intervals overlap. On real trades the real prices pick the true partner package more often | Real prices to judge what a partner finds fair, consensus only where no real price exists |
| R2: Thursday's list costs real managers 0.7 to 0.8 points a week. E: 2.4 points if nobody touches the line-up | Both right. The gain for the owner lies between, depending on what gets repaired by hand today |
| H: spreading players over five leagues feels safer. The simulation says fewer titles | Tie-break only, within 3% |
