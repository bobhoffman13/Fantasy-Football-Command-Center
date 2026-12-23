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
| The owner's own rankings were never tested, and no forecast was written down in advance | **Open, and out of the plan.** An answer would take more than four seasons (reviews 6 and N). Until then the list counts as an opinion | - |

## 2. Football (`2-football.md`, three looks)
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
| Third look, answers to offers: "take it" said nothing about the price; 69% of such answers for now gave at least 15% more than they got | New answer below 0.87: "worth it, but not yet", with a better version to ask for. If they refuse, the offer still stands | 211 such offers: the better question brings +0.5 points [0.1, 1.0] and +752 value [540, 983] more, if they agree |
| 123 of 564 counters offered something dearer than the rival had asked for | A counter keeps the piece they asked for and adds nothing dearer | None in 468 counters |
| A rebuilding team refused three useful pieces because of points it does not need | From 1.1 times the price on, this season's points do not count for a rebuilder | Before, 50 such refusals gave away 468 of value each [269, 679]; now 11, worth about nothing (66 [-400, 457]) |
| "Take it for later" kept 63 of 100 promised points of value: the sender knows what suits them | The promise of an offer that comes in counts 60% | +535 [395, 652] arrived of what was promised as +555 |

**What the PI got wrong.** The first test on real rosters counted stars who were missing in the source as free agents. That gave single trades up to 8,500 in value. Thrown away, corrected, run again; the headline moved by a tenth of a point. While repairing the answers to offers a new test found a wrong sign in the quick price estimate (the premium for a star). It never touched a result on real data, where that premium is zero; it would have on a price list without ranks.
**Where opinions still differ.** The PI raised the weight of ageing from 65% to 100% after a look at the replays. The reviewer calls it sound because it takes the age table at its word, but notes that the table, the PI's test and the reviewer's test share the same seasons. Only the summer of 2027 can settle it.

## 3. Software (`3-software.md`)
| Finding | What happened | Checked by |
|---|---|---|
| 14 faults in the first merged app repairs, 4 more in the second version | Repaired in two rounds. One stays open because code cannot decide it: a league whose lost settings the owner already repaired by hand | `prove.mjs`: 215 tests of the app and 200 of the audits, 89 defects shown repaired |
| 24 of 27 repaired files could be put back and the app's own tests still passed | The audits' tests were moved into the app's form: 419 tests, and each of the 30 changed files is noticed when it is put back | Guard run over all 30 files |
| A dynasty league as Sleeper describes it ran as redraft | The engines read Sleeper's own number and refuse a league whose kind nobody states | `engines-check.mjs` |
| Two pick engines, a used pick worth 3,234 in one and 0 in the other | One rule. Both engines agree within 5%, a used pick is worth nothing | New test |
| Players with two positions: 0.6 seconds became 15.3 | Cause removed, not only the order sorted. Six such players: 103 seconds, now 1.4 | `engines-check.mjs`, still exact in 250 rosters |
| In week 17 six teams "can still win" | The simulation refuses to run after the first play-off week | New test |
| Missing fields change answers without a word | `adapter/check()` names what is missing and refuses, question by question | 89 tests |
| Yearly refresh: commands spread over three reports | One page and one command that works on a copy (`shared/params/`) | Run once completely |
| Dense code, 109 characters a line | **Not changed.** It gets formatted once, when a file is copied into the app | - |
| 77 hours to build everything in, against "6.5 hours a year" in the architecture report | Overtaken by reviews 6 and 7: 8 hours that are certain, 22 more only after a trade was accepted; care 12.5 hours a year with the PC | Roadmap |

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
| A second repository for notes with a key that may write is too much | **Accepted against the architect.** The backup button is enough for now, once in August. The monthly reminder we had promised here is gone: the cost reviewer found it in no plan, and nobody would follow it | Roadmap |
| Everybody can read how this tool values a trade | **Owner decision.** The repository is public | - |

## 6. Cost and complexity (`6-cost.md`)
| Finding | What happened | Checked by |
|---|---|---|
| The summary said 77 hours, the roadmap added up to 92. Five parts with about 30 hours carry every win the lab measured | New roadmap: these five parts first. Everything else is a wish and says so | The reviewer's table of hours and wins |
| A trade page for 22 hours before anybody has seen whether its proposals are any good | A script writes ten proposals per league as text. No page unless the owner would send five of them | `adapter/try.mjs`, 21 tests, runs against an invented Sleeper |
| The free player who would start: planned as a new page in September | A line on Home in January, one player a week, from one point on | `review/6/home-pickup.mjs`: the best one named in 100% instead of 1% of the weeks |
| One proposal has 148 words, one team's list takes 11 minutes to read | Two lines, 46 words; the rest behind a tap; three proposals, not ten | 206 proposals counted |
| The history job drops every league that is not renewed on the first day, and nobody would notice | Repaired, and one sentence for Home when it stops | 14 tests |
| "6.5 hours of care a year" is the version without the PC | 6.5 without it, 12.5 with it as today, about 20 with everything in the old roadmap | - |
| The handoff forgot files that the engines need | New table, and a check that reads it: only the 37 named files in an empty folder | `review/handoff_files.mjs`: all their tests pass there; part of `verify.sh` |
| `refresh.sh` with one part put the other parts' old files back without a word | The option is gone. Renewing the files is no step any more: a forgotten year costs 0.15 points in a projection | `review/6/forgotten.sh` |
| "In a year you would know" whether your own forecasts are good | Wrong, it takes more than four seasons. The five dated forecasts are out of the plan | Section N of the ledger |
| Opening the app without a connection saves about a second as long as the leagues still need one | Moved behind everything else | - |

**Where the PI disagreed with this reviewer.** The reviewer deletes the new look, the draft help and the offline start. They stay on the list as wishes without a measured win, because the owner asked for a design worth looking at. The history job stays an open question
for the same reason in reverse: it wins nothing, but it is the only thing that waiting makes impossible. All hours are estimates, the reviewer's and ours.

## 7. Does it win? (`7-does-it-win.md`)
The reviewer replayed 936 team seasons with and without the product, with own code. The coordinator ran the totals again and got the same numbers.
| Finding | What happened | Checked by |
|---|---|---|
| Only accepted trades (dynasty) and the free player on Sunday (redraft) move wins. Without an accepted trade the whole product brings 0.6 wins a year over five leagues | The summary now begins with this table. "Trades, picks and one honest list on Sunday carry nearly all of the value" is gone | `review/7/sum.mjs` |
| One more accepted trade: +0.65 wins [0.45, 0.85]. If it replaces a trade of the owner: +0.1 [-0.2, 0.4] | Said wherever the trade engine is praised. The roadmap builds the page only after the first yes | same |
| "Managers who bought points on the same day got 3.9 from their own trades" stood beside 4.7 from other teams | Now the comparison on the same teams: +1.2 [0.1, 2.1], and their partner had said yes | `d-trades/results/real_rosters.json` |
| A Sunday page for five leagues brings 0.01 to 0.04 wins a league to a careful manager | Not built. Home has a card per league | Roadmap |
| "In deep dynasty leagues the leftovers are worth nothing" rests on one season; six invented ones say +0.08 [0.06, 0.11] | "Worth little" | - |
| +1.62 and +1.30 wins for the weekly jobs are measured against teams nobody touches | Said in the column title, with the numbers for a careful manager | `i-weekly/REPORT.md` |
| "The first ten hours are the most valuable" cannot be shown in wins | "They stop wrong advice and show whether the trade ideas are any good" | - |
| No time is saved | Said in the summary | ASSUMED, nobody has timed it |

**Where reviewers 6 and 7 differ.** Reviewer 6 stops the trade page if the owner would not send five of ten proposals. Reviewer 7 shows that sending is not enough: only a yes counts. The roadmap uses both gates, one after the other.
**A useful surprise.** A trade to win now did not cost wins in the year after (+0.5 [0.3, 0.7]), although its market value falls by about 470. What is lost is the price, not the player's points, at least for a year.

## 8. A fault that no reviewer found
**Rosters above the limit.** After a rookie draft most dynasty teams hold more players than the league allows, until the cuts of August. Sleeper lets them draft and trade in that state.
The engines charged every trade with the cuts a team has to make anyway. With five players too many one league got three proposals instead of ten, the other none, and nothing said why: in the weeks in which the plan wants to use the script.
All test leagues had legal rosters, so seven reviewers and all tests missed it. It came out when the coordinator sent odd rosters through the finished script.
Now every move is compared with the roster after the cuts that are due. Only additional cuts count against a trade; a player it saves counts for it, on both sides. Eight to ten proposals in all twelve cases tried, and the script names who has too many players.
| Check | Result |
|---|---|
| 12 invented leagues within the limit, old and new engine | The same to the last digit, texts included |
| The replay with real players: 13 of 864 teams had been above the limit, 11 of them in August 2021 | Repeated. For later +732 promised, +825 [493, 1,157] arrived (before: +728, +823); to win now unchanged at 4.9 and 4.9, 20% instead of 19% bad |
| The win review: 2021 and one league of 2022 repeated, 72 team seasons | The totals stay: one more trade in each dynasty league +2.50 wins a year [1.91, 3.08], +0.21 titles [0.13, 0.30] |
| The 520 real leagues of 2020 | Not touched: their size was set to the largest roster |

**A rehearsal of the first real run found three more.** Eighteen untidy states that happen in real life went through the finished script. When a league shrinks its taxi squad or switches off injured reserve, it said "0 proposals" without a reason;
now the surplus players stand on the active roster, with a note. Two leagues with the same name overwrote each other's file. With nothing to propose, the text still asked for ten marks. The rehearsal is now a test (`adapter/try.test.mjs`).

**Real leagues found what invented ones could not.** Public test files of other projects hold whole Sleeper leagues, 41 of them dynasty football since 2020. The finished script answered 3. My own tests had demanded the refusal: "0.65 points: too much" for minus 2 per interception, a rule that 12 of 19 real scorings have. Nobody had asked how common it is.
House rules are counted now (`adapter/REPORT.md`), and 29 of 41 get five to ten proposals. The questions then showed the next fault: 12 of 29 fair offers were "impossible", because the engine cut the only kicker to make room. The untidy rehearsal had a league with a kicker slot, but no team owned a kicker, so it saw nothing. Both cases are tests now.
None of the replays behind the headline numbers had a kicker slot or house rules, so they stay. The invented redraft leagues have one; they were repeated.

**The same rehearsal for the repaired app** (`a-audit/combined/states.sh`): twenty league states, all 15 screens, in a real browser. My first run reported nothing wrong and was worthless: the app waits for a tap on "Switch to 2027", so ten states had never reached the screens.
With the tap there was still no crash. Reading the advice found three false sentences on Home between two seasons and one repair that was only half done: "0-0, 1st of 12, In playoff spot" before any game, "your lineup is optimal" for an empty roster, "no results yet" next to a full record,
and a co-owner who read "No team found" above their own plan. All four are in `repairs.patch` now, with tests (A2-57 to A2-59). **A check that finds nothing must first show that it can find something.**
Then 105 real leagues went through the same screens: no crash, and record and rank on Home right in all 96 with games. Two last reviewers, for the script's answers on real leagues and for every number in the owner's documents, were cut off by the weekly limit. Their work is not done; see RESUME.md.

**What follows.** Tests with tidy leagues are not enough. The first run against the real Sleeper will find more of this kind, which is why it comes before any page.

## Results of the lab that contradict each other
| Two results | What we do |
|---|---|
| F: with a more patient market (0.8) the rebuild beats turning depth into elites. B: real pairs at equal price speak for a less patient market (12 points [6, 17] real, 23 in that setting) | The less patient market is the standard; both are reported |
| C: next year's first is worth 0.8 of a known one. F: bought at 0.54 and growing 1.34 times it is 0.72 | **Settled by a measurement.** Firsts that are sold in summer land at slot 7.2 instead of 6.5 and are worth 0.89 of an average one; 0.72 / 0.89 = 0.81. Both are right. New advice: count an offered first one slot later than its owner's record says |
| D: real prices or consensus values as the scale for a trade? In invented leagues +4.1 and +4.7 points a week, intervals overlap. On real trades the real prices pick the true partner package more often | Real prices to judge what a partner finds fair, consensus only where no real price exists |
| R2: Thursday's list costs real managers 0.7 to 0.8 points a week. E: 2.4 points if nobody touches the line-up | Both right. The gain for the owner lies between, depending on what gets repaired by hand today |
| H: spreading players over five leagues feels safer. The simulation says fewer titles | Tie-break only, within 3% |
