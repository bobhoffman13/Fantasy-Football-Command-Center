# Review 6: cost and complexity

Chair 6. I wrote none of the work. EXECUTED: rows that name a script in `review/6/`. JUDGEMENT: hours called "mine", and the year below. My leagues are invented; no iPhone, no real Sleeper. Wins: one season, all five leagues together (70 games).

**Verdict.** Most of what I checked is true, but the plan is at least twice as big as it needs to be. Five small parts, about 30 hours, carry every win the lab could measure. The rest buys looks, comfort and records.

| # | Claim and place | Verdict | Evidence | Weight | Smallest correction |
|---|---|---|---|---|---|
| 1 | `SUMMARY.md`: "About 77 hours of supervised work in total" | wrong | The steps in `ROADMAP.md` add up to **92**; "ten hours: steps 0, 1 and 2" to 15 (`hours.py`). The whole app so far took 39 to 61 (`pace.py`, git history) | high | Say 92, or cut. Mine: 65 (45 to 85) |
| 2 | `ROADMAP.md` step 5: ten proposals are judged after 39 hours of building | too late | The engine beats managers' own trades by 1.2 points a week [0.1, 2.1], just outside chance; the partner loses 3.7 this season [3.4, 4.0] (REAL, `real_rosters.json`). Nobody knows who says yes | high | First ten proposals from a script on the PC. No page unless five would be sent |
| 3 | Step 9: in September a new page names the free player who would start | too late, no page needed | In 268 of 880 redraft team-weeks a free player adds two points or more. The repaired Home names him, or one as good, in 1%, and says nothing in 44% (`home-pickup.mjs`). The Lineup page has the right rule | high | 19 lines on Home, in January. On a copy: named in 100%, all 415 tests pass (`home-pickup.patch.py`) |
| 4 | `l-architecture/REPORT.md`: "about 6.5 hours of care a year" | weaker | That is without the PC. Its own table says 12.5 with it, and the PC job runs today | high | "12.5 with the PC". Mine: 20 for everything, 8 for the five parts without the PC |
| 5 | Same report: "The app reads `status.json` and says when the job has stopped" | wrong | No patch and no step does that. When a season starts, the job saves only leagues already renewed, reports no failure and ends green (`job-gap.mjs`) | high | One line on Home: date and number of leagues. Red when one is missing |
| 6 | `HANDOFF.md`, "The files each step needs" | wrong in 3 of 6 rows | In an empty folder step 2 lacks `ladder.mjs`, step 9 `winprob.mjs` (its row says to leave it), the tests of step 4 nine files (`weigh.mjs`) | medium | Name them |
| 7 | `shared/params/README.md`: "or: refresh.sh base \| aging \| weekly \| picks" | wrong | Run two parts one after the other and the first result is gone, without a word (`forgotten.sh`). About 50 lines in 13 files change by hand; the list forgets some (`rookie_window.py:219`, `07_worth.py:74`; read, not run) | medium | **Never refresh**, not in step 7 either: a forgotten year moves a projection by 0.15 points a game, the method misses by 1.8 to 2.8 |
| 8 | `SUMMARY.md`: own forecasts, "In a year you would know" | wrong for dynasty | J: "No verdict before several years" | medium | Say so, drop the five forecasts |
| 9 | `offline.patch` in January | weak | Saves 1.1 seconds a start on a slow link, 0.2 on a good one (`start.mjs`). Offline the leagues are still missing (A3-35). Every later change needs a new version number | medium | Wait until leagues work offline |
| 10 | Trade page with all reasons and warnings | too long | 148 words a proposal, 2,500 a team: 11 minutes (`words.mjs`) | medium | Three proposals, two lines each, the rest behind a tap |
| 11 | $0 a month; 415 tests; refresh "about 10 minutes" | confirmed | 31 of 2,000 free minutes a month. All pass, 18 seconds on one core. 7.4 minutes, and today's files come out again | - | - |

## Hours against wins
| Part | Roadmap | Mine | Care a year, mine | Wins, the lab's evidence | Verdict |
|---|---|---|---|---|---|
| **1. AutoSub on Saturday, two alarms** | 0 h | 0.5 h | 0 h | at most 0.5, the same wins as part 2 | now |
| **2. Repairs, with invented test files** | 7 | 4.5 | 5, the whole app | 0.5 [0.4, 0.6] REAL, and wrong advice ends | January |
| **3. Redraft: the free player on Home** | 6 | 2 | 0.5 | 0.4 [0.3, 0.5] SYNTHETIC rosters | January |
| **4. Trade check, dynasty only** | 39 | 22 | 2 | 0.5 [0.04, 0.9] above your own trades, up to 2 if you make none; only if partners say yes | test first |
| **5. Pick calendar as three sentences** | 6 | 1 | 0 | none measured, it is about value | January |
| Daily history job | 5 | 2 | 2.5 | none; cannot be made up later | only with row 5 |
| Offline start | 3 | 2 | 1 | none | wait |
| New look for Home, line-ups, team | 16 | 16 | 0 | none, and no minutes | delete |
| Draft: "will he last" | 10 | 7 | 2 | none: the engine that used it did not beat today's assistant | delete |

**The smallest product is parts 1 to 5.** Without part 4 it is 8 hours for two thirds of the measured wins: part 4 decides whether you pass 80%. Begin it with offers that others send you; there the partner has already said yes. (REAL, one season: offers the engine would take to win now brought 3.0 points a week [2, 4], those it refused 0.5 [0.1, 1.0].)

## Delete or never build
- **App, January:** `waiver-alerts.yml`, `companion/`, `js/lib/alertconfig.js` with its card (445 lines, 0 of 361 runs worked). Targets, Trade Finder (734 lines), "sell high": -0.1 points a week [-0.5, 0.3] in invented leagues.
- **Roadmap:** steps 3, 7, 8, step 9 as a page, 1c for now. The trade check gets today's look.
- **Files:** leave `ledger`, `freshness`, `weekly`, `draft`, `sunday_check`; never `switches`, `vault`, `briefing`, `explain`, `budget`. Also the tests that hold 23 known faults in place: they turn red when somebody repairs one.
- **Rules nobody will follow:** the yearly refresh; L's 30 silent comparisons; six timed checks on four to eight Sundays; notes per rival (habits explain 6%); the monthly backup reminder, which `DISAGREEMENTS.md` promises and the roadmap forgot.
- **Sentences on a trade:** "Direction: ...", "... rest on your own projections", title chances before and after.

## One year (JUDGEMENT)
| When | By hand | Gets old or breaks | Who notices |
|---|---|---|---|
| January to April | Two releases, AutoSub, ten proposals, a look at each renewed league | League settings, if the season is switched before the repairs are out (A1-01). The daily job drops leagues (row 5) | **nobody** |
| May to July | Rookie drafts; then nothing, and that is good | The number files (row 7) | nobody, harmless |
| August | Season list (the PC does not fetch it), two drafts, new keys, one backup | Last year's list | the app shows its age |
| September | Claims, AutoSub, two alarms | The weekly file, when the PC is off; part 3 needs it | the app asks for it |
| **October** | **Stops first:** measuring Sundays, notes, logging decisions, midweek claims in dynasty, the second alarm | - | nobody; little is lost |
| November, December | Deadline, play-offs | A key lives at most 366 days: made in December, it dies in the play-offs. Renew in August | the app, once a day |

## Hidden costs
- **Size.** The engines add 132 KB to 151 (compressed) and 0.5 seconds to every start on a slow link. Loaded only when the trade page opens: nothing at the start, 1.2 seconds once. `HANDOFF.md` should demand that.
- **Reading.** In the app's style the engines are about 5,850 lines; the app has 9,114. The repairs bring 681 lines of app and 3,600 of tests.
- **Sleeper.** Up to 14 requests per league, one after the other: ask together. Whether a daily job is allowed is unclear (J, L).

## What nobody asked
- What may be switched off? What was not opened by 1 November goes out in January.
- How long does the owner really need? All minutes are guesses (I says so).
- My weak points: my hours; projections drawn 15% around the average (at 10 and 20% Home names him in 1 and 2%); the forgotten year tried for two of four files; Chromium is not Safari.
