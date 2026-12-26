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
- Estimated size (research estimate, not measured on real data): about 7 MB a year for five leagues.

## Files
- `tools/history/snapshot.mjs`: what to save and the rules above. No network or disk of its own.
- `tools/history/job.mjs`: runs it with real `fetch` and writes files (writes go through a temporary file and a rename).
- `tools/history/asof.mjs`: a file as it was at a moment.
- `test/history.test.mjs`: 7 tests on an invented world.

## To turn it on (owner decisions, not done)
1. Sleeper's terms of use say nothing clear about keeping copies of league data; reading them is the owner's call.
2. Where it runs: a scheduled job in the private rankings repository (free minutes, no PC needed) or the PC's existing daily job.
3. Which leagues and whether prices are kept (prices add a daily call to FantasyCalc from a new place).
