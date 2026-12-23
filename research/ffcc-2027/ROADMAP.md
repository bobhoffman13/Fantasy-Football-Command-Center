# Roadmap to the 2027 season

A proposal. Nothing here is approved; each step needs the owner's yes, and every release to `main` needs its own yes.
**The rule behind this version:** first what wins games or stops wrong advice, in the smallest form that does. Everything without a measured win stands further down, as a wish.
The first version had 92 hours; the review of cost and complexity found that 30 of them carry every win the lab measured (`review/6-cost.md`).

## The plan: about 30 hours, and only eight of them are certain
Hours are estimates for a supervised session and can be off by half. "Worth" is for a manager who already reads the inactives and makes a claim every week, per league and season of 14 games (`review/7-does-it-win.md`).

| When | Step | Hours | Worth | Needs the owner | Done when |
|---|---|---|---|---|---|
| **0. Now** | Saturday: AutoSub for doubtful starters. Two alarms on Sunday (8:35 and 12:00 Pacific): open Sleeper, look at the inactives | 0.5 | up to +0.1 wins, for managers who do not look today | AutoSub switched on in the leagues | - |
| **1. January, before the first league renews** | **Three small releases, one after the other.** (a) Invented test files instead of three old ones (why: private notes). (b) `repairs.patch` with its moved tests: 83 checked defects, two of them critical. (c) `pickups.patch`: Home names the free player who would start for you, redraft leagues only | 6.5 | (b) Few wins if you check everything yourself. It ends wrong advice: following the app without its quarterback file costs 8.4 points a week. (c) +0.21 wins [0.03, 0.40] in each redraft league | A yes for each | `prove.mjs` green, every screen seen once on the phone |
| **2. January to June** | **Trade ideas as plain text from a script** (`adapter/try.mjs`, already built). Ten proposals per dynasty league to read on the phone: would you send it? Then send the ones you like. When an offer comes in, write it into the chat; the script answers it | 1 | **+0.65 wins [0.45, 0.85] and about 5 points of title chance for every extra trade that is accepted**; +0.1 [-0.2, 0.4] if it only replaces one of yours | Yes or no to each, and a look whether players, picks and rules match Sleeper | See the two gates below |
| **3. By August, only through both gates** | **The trade check as a page, dynasty only.** First the answer to an offer that somebody sends you: take it, ask for more, change it, or no. Then three ideas per league, two lines each, the rest behind a tap. It replaces Targets and Trade Finder | 22 | The same trades, with less effort for each. Its gain is more offers, not better ones | How much of next year's value may a weekly point cost? Which players are never offered? | It opens in two seconds on the phone, and ten real answers made sense to the owner |
| **From June** | The pick calendar, three sentences: buy firsts of weak teams from June to early October. Sell a first you do not want when it is on the clock. Count an offered first one slot later than its team's record says | 0 | none measured, it is about value | - | - |

**The two gates before step 3.** (1) You would send at least five of ten proposals. (2) By June at least one was accepted, or two brought a serious counter-offer. Whether anybody says yes is the one thing this lab could not measure, and the whole gain depends on it.
Until then the script is enough: it does the same work, the desktop session starts it when you ask. (JUDGEMENT)

**One rule for everything new:** what was not opened by 1 November goes out again in January.

## Wishes, without a measured win
Good reasons may exist. Winning is not one of them.

| Wish | Hours | What it brings | Our advice |
|---|---|---|---|
| **Daily copy of prices, rosters and moves** in the private repository | 2, then 2.5 a year | Nothing now. In some years you can look back; what is not saved cannot be fetched later. Sleeper's terms do not say clearly whether a daily job is allowed | Decide in January. The only wish that waiting makes impossible |
| **A new look** for Home, line-ups and team pages | 1 to choose, 16 to build | Pleasure. No wins, no minutes saved | If one of the three designs wins you over, choose it before step 3, so that the trade check is built only once. Otherwise step 3 takes today's look |
| "Will he last until my next pick" in the draft room | 7 | The draft engine that used it did not beat today's assistant | Not for 2027 |
| The app opens without a connection (`offline.patch`) | 2 | One second at the start on a slow link. The leagues themselves still need a connection | Only together with offline leagues |
| Rookie chances per slot as a page | 6 | A picture of the risk. The order to follow stays the experts' | After step 3, if you miss it in May |

## Your year with it (JUDGEMENT)
| When | What you do | If you forget |
|---|---|---|
| January | Two or three releases, ten proposals, a look at each league after it renews | Settings of a league are lost if it renews before the repairs are out |
| May | Rookie drafts; sell the first you do not want | Nothing breaks |
| August | Season list by hand (the PC does not fetch it), two drafts, one backup, a new key for the private repository | The app shows the age of the list. A key lives at most a year; renewed in August it does not die in the play-offs |
| September to December | One claim a week in redraft, AutoSub, two alarms, trades until the deadline | Thursday's line-up costs 1.3 to 2.4 points a week |

## Where can wins come from?
| Lever | What it is worth | Evidence | What follows |
|---|---|---|---|
| Roster strength | Five points a week more are about +0.7 to 0.8 wins, +13 to 16 points of play-off chance and +4 to 5 of title chance | SYNTHETIC, twice, with different code | Trades, picks and drafts first |
| Who is on the roster on day one and what they turn into | 42% of the difference in wins between teams in 2020; line-up choices 5%; luck about half | REAL, described | Same |
| Redraft: on Sunday pick up a free player who would start | +0.20 wins [0.15, 0.26] if you already make a claim every week; +0.64 [0.40, 0.88] against a roster nobody touches. Deep dynasty: little | REAL points, SYNTHETIC rosters, repeated by review 7 (+0.21 and +0.62) | The best weekly job, step 1c |
| Line-ups from Sunday's list instead of Thursday's | +0.38 (Superflex), +0.24 (1QB) if today nobody touches them; real managers gain 0.22 at most, a careful one 0.01 to 0.04 | REAL, tested | The two alarms |
| Starters who cannot play | +0.10 wins [0.08, 0.12] | REAL, described | Small, cheap, first |
| Draft: the app's assistant against "best player on the list" | +2.0 points of win rate [0.8, 3.2], about 0.3 wins | REAL seasons, simulated rooms | Keep it as it is |
| Better weekly rankings than managers use anyway | 0.00 wins [-0.10, 0.09] | REAL, described | No own weekly model |

## Not on the list, and why
| Idea | Reason |
|---|---|
| Own weekly projections, boosted trees, breakout lists, touchdown luck, contract years | All lost to the experts or added nothing (E) |
| One trade score, grades, "fairness %" | Points the wrong way for title odds in 24% of trade sides (B, SYNTHETIC) |
| "72% chance of a yes" | No declined offers exist in public data; a manager's habits explain 6% (D, R) |
| Trade gains under two points a week | Right in 53 to 57% of trades (adapter); on real rosters 44 to 50% of them made the line-up worse (review 2). The finder no longer shows them |
| Trade advice for redraft leagues | A third of the proposals hurt (D, SYNTHETIC) |
| A Sunday page for five leagues | 0.01 to 0.04 wins a league (review 7). Home has a card per league; with step 1 it says who is out, who replaces him and who is free. Five taps |
| Five dated forecasts, to see whether your rankings beat the market | It would take more than four seasons to know (N) |
| Renewing the measured number files every year | A forgotten year moves a projection by 0.15 points a game, the method misses by 1.8 to 2.8 (review 6) |
| A simulator for several seasons in the app | A two-line rule did as well; nobody can check more than one year (F) |
| A new draft engine | Not better than today's assistant (G) |
| College and athletic scores after the NFL Draft | Add nothing (C) |
| Line-ups by win probability, ceiling and floor, play-off schedule, handcuffs, bid planner | 0.00 to 0.01 wins (I) |
| Defence by betting line | It works (+0.24 wins), but the app has no free source for lines |
| A server, a database, AI inside the app | Nothing gained, about 10 more hours of care a year (L); the check on free text let 20 of 22 false sentences through |
| Alerts from GitHub | 0 of 361 runs worked, and repaired they would still come too late on every second Sunday (A, L) |
| Trade grades before twelve months, win-loss record of followed advice | Noise (N) |
| Paid data | Nothing found that improves a decision that matters (J, M) |
| A weekly line about rivals who have just lost a starter | They trade 1.1 percentage points more often [0.5, 1.8] and pay no more; 91% buy nobody (R, 17,784 cases) |
