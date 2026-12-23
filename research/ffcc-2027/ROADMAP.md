# Roadmap to the 2027 season

A proposal. Nothing here is approved; each step needs the owner's yes and every release to `main` needs its own yes.
Order: first stop wrong advice, then save what cannot be recovered later, then the decisions that move rosters, then looks and comfort.

## Why this order
Where can wins come from? One number per lever, with its label. A season has about 14 games.

| Lever | What it is worth | Evidence | What follows |
|---|---|---|---|
| Roster strength | Five points a week more are about +0.7 wins and +16 points of play-off chance | SYNTHETIC | Trades, picks and drafts first |
| Which players the roster has on day one and what they turn into | 42% of the difference in wins between teams in 2020; line-up choices 5%; luck about half | REAL, described | Same |
| Draft: the app's assistant against "best player on the list" | +2.0 points of win rate [0.8, 3.2], about 0.3 wins | REAL seasons, simulated rooms | Keep it, repair around it |
| Starters who cannot play | +0.10 wins [0.08, 0.12], about half a point a week | REAL, described | Small, cheap, first |
| Better weekly rankings than managers use anyway | 0.00 wins [-0.10, 0.09]; +0.22 is the ceiling | REAL, described | No own weekly model |

## The steps
| When | Step | Size | Needs the owner | Done when |
|---|---|---|---|---|
| **0. Now** | Nothing in the app. Check inactives in the Sleeper app before kickoff; set AutoSubs on Saturday for doubtful starters | - | - | - |
| **1. Before the first league renews (January)** | **Repair release.** `a-audit/combined/repairs.patch`: 87 checked defects, two of them critical. Then `offline.patch` alone, after a try on the iPhone | Small | Yes to two releases | `prove.mjs` green, one look at every screen on the phone |
| **2. At the same time** | **Save what is lost otherwise.** Weekly prices (dynasty and season value) in the private repository, offers sent and declined, what the app advised and from which files. Five forecasts written down with a date | Small | Yes to a weekly file | One file a week arrives; a decision can be traced back to its files |
| **3. January to March** | **Trade desk for the three dynasty leagues.** Two prices per player, picks included, cuts included, both sides checked, gains halved for the future, reasons in words, never an acceptance chance. Replaces Targets and Trade Finder | Large | How much next year's value may a point cost? Contender or rebuilder per league | Ten proposals judged by the owner; at least half would be sent |
| **4. February to April** | **The chosen design**, screen by screen: Home and the trade desk first | Large | Which direction | Each screen passes the same checks as the prototype, then replaces the old one |
| **5. Before the rookie drafts (May)** | **Rookies and picks.** Slot values, "will he last", warning when drafting for need, price against worth of next year's picks | Medium | Are rookie picks ordered by record or by potential points? | A mock draft on the phone |
| **6. August** | **Redraft drafts.** The assistant as it is, plus an honest "will he last", which needs a real average draft position | Small | - | A mock draft, connection cut off on purpose |
| **7. September** | **Sunday guard.** Saturday: which AutoSub to set. Sunday 85 minutes before kickoff: a check, or the words "not checked" | Small | AutoSubs switched on in the leagues | Four to eight Sundays measured with `j-data/sunday_check.mjs` |
| **8. From week 1** | **Waivers.** Spend early: big bids brought 16 points in weeks 1 to 3 and 5 to 8 later. A bid over 40% brought hardly more than one of 10% (REAL) | Small | - | - |

## Not on the list, and why
| Idea | Reason |
|---|---|
| Own weekly projections, boosted trees, breakout lists, touchdown luck, contract years | All lost to the experts or added nothing (E) |
| One trade score, grades, "fairness %" | Points the wrong way for title odds in 24% of trade sides (B, SYNTHETIC) |
| "72% chance he accepts" | No declined offers exist in public data; a manager's habits explain 6% (D, R) |
| A new draft engine | Not better than today's assistant (G) |
| College and athletic scores after the NFL Draft | Add nothing (C) |
| AI chat | Exists for free elsewhere, no gain shown (M) |
| Trade grades before twelve months, win-loss record of followed advice | Noise (N) |
| Paid data | Nothing found that improves a decision that matters (J, M) |
