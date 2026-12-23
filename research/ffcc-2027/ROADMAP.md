# Roadmap to the 2027 season

A proposal. Nothing here is approved; each step needs the owner's yes, and every release to `main` needs its own yes.
Order: first stop wrong advice, then save what cannot be recovered later, then the decisions that move rosters, then comfort.

## Where can wins come from?
One line per lever. A season has about 14 games. Rows overlap; do not add them.

| Lever | What it is worth | Evidence | What follows |
|---|---|---|---|
| Roster strength | Five points a week more are about +0.7 wins and +16 points of play-off chance | SYNTHETIC | Trades, picks and drafts first |
| Who is on the roster on day one and what they turn into | 42% of the difference in wins between teams in 2020; line-up choices 5%; luck about half | REAL, described | Same |
| Redraft: on Sunday pick up a free player who would start | +0.20 wins [0.15, 0.26] if you already make a claim every week; +0.64 [0.40, 0.88] against a roster nobody touches. Deep dynasty: nothing | REAL points, SYNTHETIC rosters | The best weekly job |
| Line-ups from Sunday's list instead of Thursday's | +0.38 (Superflex), +0.24 (1QB) if today nobody touches them; real managers gain 0.22 at most | REAL, tested | One list on Sunday morning |
| Starters who cannot play | +0.10 wins [0.08, 0.12] | REAL, described | Small, cheap, first |
| Draft: the app's assistant against "best player on the list" | +2.0 points of win rate [0.8, 3.2], about 0.3 wins | REAL seasons, simulated rooms | Keep it, repair around it |
| Better weekly rankings than managers use anyway | 0.00 wins [-0.10, 0.09] | REAL, described | No own weekly model |

## The steps
Hours are an estimate of the software reviewer for a supervised session; they can be off by half.

| When | Step | Hours | Needs the owner | Done when |
|---|---|---|---|---|
| **0. Now** | Nothing in the app. Two alarms on Sunday (8:35 and 12:00 Pacific): open Sleeper, look at the inactives. Saturday: AutoSub for doubtful starters | - | AutoSub switched on in the leagues | - |
| **1. First week of January** | **Three small releases, one after the other.** (a) invented test files instead of three old ones (why: private notes). (b) `repairs.patch` with its moved tests: 83 checked defects, two of them critical. (c) `offline.patch` alone, after a try on the iPhone | 1 + 6 + 3 | A yes for each | `prove.mjs` green, one look at every screen on the phone |
| **2. Same week** | **Save what is lost otherwise.** A daily copy of prices, rosters and moves in the private repository; five forecasts written down with a date | 5 | Yes to a daily job; look at Sleeper's terms first | One file a day arrives; a forecast can be checked in a year |
| **3. January** | **Choose a design:** eight moments, five seconds each, on the owner's phone | 1 | Which direction | A choice |
| **4. January to February** | **The bridge and the engines.** Adapter with its gate, shared line-up core, valuation, picks. No new screen yet | 25 | - | The numbers of the three real dynasty leagues look right to the owner, side by side with Sleeper |
| **5. March to April** | **The trade page in the chosen design.** Two prices per player, picks and cuts included, both sides checked, gains for later halved, reasons in words, the shortest version that works first. Untouchable players and two lines of notes per rival. Replaces Targets and Trade Finder | 14 | How much next year's value may a weekly point cost? | Ten proposals judged by the owner; at least five would be sent |
| **6. By May** | **Rookies and picks.** Chances per slot, price against worth of next year's firsts, warning when drafting for need. One line per dynasty team: which plan | 6 | Rookie order by record or potential points? Three or five seasons? | A mock draft on the phone |
| **7. June** | Home, line-ups and team pages in the chosen design. Parameters renewed (`shared/params/README.md`) | 15 | - | Each page passes the checks of the prototype, then replaces the old one |
| **8. August** | **Redraft drafts.** The assistant as it is, plus an honest "will he last" | 10 | Its numbers beside the advice: yes or no | A mock draft, connection cut off on purpose |
| **9. September** | **The Sunday list.** One page for five leagues: who is out, which slot is empty, which free player would start, what to type into Sleeper. It says "not checked" when it does not know | 6 | - | Four to eight Sundays measured with `j-data/sunday_check.mjs` |
| **From week 1** | Bids: only when a free player would start for you. Then a third of what is left on the best one, two cheaper backups, and early in the season | - | - | - |

**If there is only time for ten hours:** steps 0, 1 and 2. They repair the wrong advice and start the record nobody can make up later.

## Not on the list, and why
| Idea | Reason |
|---|---|
| Own weekly projections, boosted trees, breakout lists, touchdown luck, contract years | All lost to the experts or added nothing (E) |
| One trade score, grades, "fairness %" | Points the wrong way for title odds in 24% of trade sides (B, SYNTHETIC) |
| "72% chance of a yes" | No declined offers exist in public data; a manager's habits explain 6% (D, R) |
| Trade gains under two points a week | Right in 53 to 57% of trades (adapter); on real rosters 44 to 50% of them made the line-up worse (review 2). The finder no longer shows them |
| Trade advice for redraft leagues | A third of the proposals hurt (D, SYNTHETIC) |
| A simulator for several seasons in the app | A two-line rule did as well; nobody can check more than one year (F) |
| A new draft engine | Not better than today's assistant (G) |
| College and athletic scores after the NFL Draft | Add nothing (C) |
| Line-ups by win probability, ceiling and floor, play-off schedule, handcuffs, bid planner | 0.00 to 0.01 wins (I) |
| Defence by betting line | It works (+0.24 wins), but the app has no free source for lines |
| A server, a database, AI inside the app | Nothing gained, about 10 more hours of care a year (L); the check on free text let 20 of 22 false sentences through |
| Alerts from GitHub | 0 of 361 runs worked, and repaired they would still come too late on every second Sunday (A, L) |
| Trade grades before twelve months, win-loss record of followed advice | Noise (N) |
| Paid data | Nothing found that improves a decision that matters (J, M) |
| A weekly line about rivals who have just lost a starter | They trade no more often and pay no more (R, 17,784 cases) |
