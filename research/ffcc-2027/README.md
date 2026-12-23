# FFCC 2027 intelligence lab

Research for the Fantasy Football Command Center: what the app gets wrong today, what a personal general manager for 2027 can and cannot do, and prototypes
that show it. **Nothing here is part of the app and nothing here is approved.** The app's own files are untouched on this branch.

- **For the owner:** [SUMMARY.md](SUMMARY.md), then the three designs: [k-ux/index.html](k-ux/index.html)
- **For the desktop session:** [HANDOFF.md](HANDOFF.md), then [ROADMAP.md](ROADMAP.md)
- **To continue the research:** [RESUME.md](RESUME.md)

## What was asked, and where it is
| # | Deliverable | Where |
|---|---|---|
| 1 | Summary for the owner | [SUMMARY.md](SUMMARY.md) |
| 2 | Audit of the current app | [core](a-audit/core/REPORT.md), [decisions](a-audit/decisions/REPORT.md), [platform](a-audit/platform/REPORT.md) |
| 3 | Defects in order of importance, with tested repairs | [DEFECTS.md](DEFECTS.md), [the merged repairs](a-audit/combined/README.md) |
| 4 | Dynasty valuation prototype | [b-valuation](b-valuation/REPORT.md) |
| 5 | Draft pick and rookie valuation prototype | [c-picks](c-picks/REPORT.md) |
| 6 | Trade discovery prototype | [d-trades](d-trades/REPORT.md); the bridge from the app's data to the engines: [adapter](adapter/REPORT.md) |
| 7 | Predictive models and their test bench | [weekly](e-models/weekly/REPORT.md), [season and dynasty value](e-models/season/REPORT.md) |
| 8 | Historical backtests | the two above, plus real leagues: [markets](r-real-leagues/markets/REPORT.md), [behaviour](r-real-leagues/behaviour/REPORT.md) |
| 9 | Several seasons, seven strategies | [f-seasons](f-seasons/REPORT.md) |
| 10 | Live draft simulation and decision engine | [g-draft](g-draft/REPORT.md) |
| 11 | Opponents and the five-league portfolio | [h-opponents](h-opponents/REPORT.md) |
| 12 | Weekly management | [i-weekly](i-weekly/REPORT.md) |
| 13 | Data sources and PlayerProfiler | [j-data](j-data/REPORT.md) |
| 14 | Three interactive designs | [War Room](k-ux/war-room/index.html), [Broadcast](k-ux/broadcast/index.html), [Desk](k-ux/desk/index.html) |
| 15 | Side-by-side gallery and videos | [k-ux/index.html](k-ux/index.html) |
| 16 | Infrastructure, costs, failure drills | [l-architecture](l-architecture/REPORT.md) |
| 17 | Competitors and our own ideas | [m-competitive](m-competitive/REPORT.md) |
| 18 | Independent reviews and what was corrected | [review](review/) and [DISAGREEMENTS.md](review/DISAGREEMENTS.md) |
| 19 | Roadmap | [ROADMAP.md](ROADMAP.md) |
| 20 | Instructions for the desktop session | [HANDOFF.md](HANDOFF.md) |

Every capability with its class: [CAPABILITIES.md](CAPABILITIES.md). Every tested idea, including the failures: [LEDGER.md](LEDGER.md).
Can your own results prove a method works? [n-accountability](n-accountability/REPORT.md). The four files with measured numbers: [shared/params](shared/params/README.md).
**Try it on your own leagues:** `node research/ffcc-2027/adapter/try.mjs <your Sleeper name>` writes trade ideas as text, or answers an offer ([adapter](adapter/REPORT.md)).

## How to read the numbers
| Label | Meaning |
|---|---|
| REAL | Measured on real history. *Tested*: on seasons the method had not seen. *Described*: what happened in the seasons that were looked at. [LEDGER.md](LEDGER.md) says which |
| SYNTHETIC | Measured in invented leagues; shows how a method behaves, not what it earns |
| EXECUTED | The app's own code was run |
| ASSUMED | A choice we made; the report says what changes if it is wrong |

Square brackets are 95% intervals. The rules every workstream followed: [CONTRACTS.md](CONTRACTS.md).

## Run it
```bash
bash research/ffcc-2027/review/verify.sh            # safety scan, every test, app untouched (about a minute)
node research/ffcc-2027/a-audit/combined/prove.mjs  # the merged repairs on a copy of the app
bash research/ffcc-2027/a-audit/combined/browser.sh # the same in a real browser, before and after
```
Tests need Node 22 and no packages. The studies need Python 3.12 or newer with numpy, pandas, scipy, scikit-learn, lightgbm, statsmodels, pyarrow, matplotlib, lifelines
and numba, plus public data that is not stored here: `FFCC_DATA=<dir> bash research/ffcc-2027/shared/py/fetch_data.sh`. Every report ends with the commands that rebuild its numbers.

## Asked for, and not or only partly done
- **Nothing ran against the real Sleeper or on a real iPhone.** Sleeper's address is blocked in this environment. Every league here is invented, or real and years old.
- **PlayerProfiler's own numbers were never tested.** No dated files exist. The test is ready for the desktop: `j-data/pp_test.py`.
- **The owner's own rankings were never tested.** It would take dated copies from now on and more than four seasons ([n-accountability](n-accountability/REPORT.md)).
- **No chance that a rival says yes.** Refused offers are not public anywhere. Reasons and levels instead. The whole gain depends on it ([review 7](review/7-does-it-win.md)).
- **Trades in redraft leagues** were tested in invented leagues only; public data hold none.
- **Conversation with an AI:** only the check of its sentences was built and tested, and it let 20 of 22 false ones through. For a talk about a decision there is a briefing to copy ([l-architecture](l-architecture/REPORT.md)).

## What is not in here
No private rankings, no provider files, no league, team or manager names, no keys. Players in tests and designs are invented.

## Sources and licences
Every table here holds totals and averages that this lab calculated; no source file is copied.
- Player statistics, snap counts, injuries, rosters, schedules and betting lines: [nflverse](https://github.com/nflverse/nflverse-data), CC BY 4.0. Changed: scored in half-PPR, joined, averaged.
- Dated expert ranks and dynasty values: [DynastyProcess](https://github.com/dynastyprocess/data), whose lists rest on FantasyPros' consensus. Used in totals only.
- Real leagues: [data-mfl_public](https://github.com/dynastyprocess/data-mfl_public) (CC0) and the Best Ball Data Bowl set. No name and no id of a league, team or manager.
- College numbers: cfbfastR-data / CollegeFootballData (CC BY 4.0). Expected points: ffverse `ffopportunity`.

Details, and what each licence asks for: [j-data](j-data/REPORT.md) and [review 5](review/5-data-privacy.md).
