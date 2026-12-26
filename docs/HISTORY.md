# History archive: design and prototype

Status: **prototype only.** Nothing here is scheduled, installed or run against live accounts. Turning it on is an owner decision (see "To turn it on").

## Why
The app only sees today. Some things can never be fetched again once a day has passed, and without them nothing the app advises can be checked later
(was the recommendation right, how did a player's price move, who was on injured reserve on Sunday morning).

| Cannot be fetched later | Saved as |
|---|---|
| League rules as they were (scoring, roster slots, type) | `history/<league>/rules.json` |
| Rosters with starters, injured reserve and taxi, per day | `history/<league>/rosters.json` |
| Traded picks (dynasty) | `history/<league>/traded-picks.json` |
| Injury status of rostered players, per day | `history/players-status.json` (rostered players only) |
| Trade prices per format, per day | `history/prices/<format>.json` |
| The rankings files of the day | already kept by the rankings downloader's private repository |

Left out because they can be rebuilt: matchups, completed transactions, NFL statistics.

## Design
- Plain JSON files with sorted keys, one array entry per line. A git repository does the rest: every change is dated, an unchanged file costs nothing,
  and the state on any day is one query (`asOf` in `tools/history/asof.mjs`).
- **Private repository only.** Rosters and league rules are league data and never go into this public repository. Never squash or force-push the archive.
- One run a day. One failed part never stops the others; an empty or short answer never replaces a good file; a failed league list never counts leagues as gone.
- Season change: a league stays under its old number until its commissioner renews it; a league that disappears is reported for three runs, then counted as left.
- The app would show one line from `status.json` (`historyLine`): silent while all is well, a warning on Home when the copy stopped or is incomplete.
- Size, measured 2026-12-26 on a synthetic year (5 leagues of 12 teams, 26 players each, 3 roster moves per league a day, 25 injury changes a day,
  600 prices in 2 formats changing every day, 365 daily commits): 2.4 MB of git history after `git gc`, 124 KB of current files. The research
  estimate was 7 MB. Real rosters have the same saved fields, so the real figure should be of the same order; it is not measured on real data.

## Files
- `tools/history/snapshot.mjs`: what to save and the rules above. No network or disk of its own.
- `tools/history/job.mjs`: runs it with real `fetch` and writes files (writes go through a temporary file and a rename).
- `tools/history/asof.mjs`: a file as it was at a moment.
- `test/history.test.mjs`: 7 tests on an invented world.

## Recommendation for live activation (2026-12-26)
- **Collect:** the same public, read-only Sleeper answers the app already reads (league list, rules, rosters, traded picks, player status), once a day.
  FantasyCalc prices only if the owner agrees (today only the phone asks FantasyCalc; a daily job would be a new place asking). Optional later:
  game status from Sleeper's scores answer, so kick-off and lock history can be checked.
- **Coverage:** only from the first day it runs. Past days' rosters, injuries and prices cannot be fetched later. Past league rules can still be
  read now through `previous_league_id`. Matchups and transactions stay rebuildable and are left out. Start before the January renewals, so
  that the change of season is captured.
- **Retention:** keep everything. About 2.5 MB a year needs no pruning. Never squash or force-push.
- **Portability:** plain sorted JSON in git. Any clone holds the whole history, `asOf` works offline, and nothing depends on a service.
- **Backup:** the private GitHub repository plus a clone on the PC (two copies), and a monthly `git bundle` into the PC's existing backups.
- **Where:** a daily scheduled job in the private rankings repository (`ffcc-rankings-data`), in its own `history/` folder. It runs when the PC
  is off; a missed day cannot be recovered later, which favours this over the PC timer. About 1 minute a day, about 30 of the free private
  minutes a month. Cost: 0.
- **Shown in the app:** one line from `status.json` (`historyLine`), only when the copy stopped or is incomplete.

## To turn it on (owner decisions, not done)
1. Sleeper's terms of use say nothing clear about keeping copies of league data; reading them is the owner's call.
2. Where it runs: a scheduled job in the private rankings repository (free minutes, no PC needed) or the PC's existing daily job.
3. Which leagues and whether prices are kept (prices add a daily call to FantasyCalc from a new place).
