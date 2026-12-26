# History archive: design and prototype

Status: **ready, not active** (2026-12-26). The owner approved activation on conditions; all technical conditions are met (below), but two
material questions went back to the owner: Sleeper's Terms of Use of 22 December 2026, and GitHub Actions minutes. Nothing is scheduled or installed.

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

## Activation readiness (owner's conditions of 2026-12-26)
| Condition | How it is met | Evidence |
|---|---|---|
| Price collection explicit, off by default | `history-config.json` `prices`; only the value `true` switches it on | test "prices are off unless switched on exactly": 6 values, zero FantasyCalc requests, no price file; the job refuses the FantasyCalc host before the network |
| Reconciled with production | `lead/history` merged with `main` (`daede13`) | full test suite on the merge |
| Only the chosen leagues and their real renewals | `leagues` list in the config; a renewal counts only when it is in the owner's own list and its `previous_league_id` is a saved league; the followed ids are kept in `status.json` `tracked` | tests "only the chosen leagues" (other leagues not even requested), "a renewal is followed, staggered renewals" (two leagues renewed a month apart, a second renewal a year later, a stranger's league ignored) |
| Little personal information | per roster only the owner's Sleeper user id (Sleeper's own advice for a stable key); no usernames, display names, avatars, team or league names, co-owners or metadata | test "no usernames, display names ..." |
| No private data in public places | the job runs in the private repository; its log prints counts only; code comes from this public repository at a fixed commit and carries no data | workflow template test |
| Least privilege | no secret at all (Sleeper needs none); repository default token is read-only (checked 2026-12-26), the job asks for `contents: write` on that one repository | `tools/history/history.yml` |
| Cannot touch rankings files | separate branch `history`; the PC sync pulls and pushes `main` only (`push.default` unset = simple, checked); the job writes only `history/**` and `status.json` and refuses any other path | test "writes only under history/ ..." |
| Concurrent writes | different branches; one history run at a time (`concurrency`); push retries with a rebase | template |
| Partial failures, retries, duplicate runs | a failed or short answer never replaces a good file; three tries per request; a second run the same day changes nothing but `status.json`; files are written under a temporary name and renamed | tests "a failure mid-run keeps every good file ...", "twice on one day changes nothing" |
| Season change, staggered renewals | old league kept until renewed; gone leagues reported for three runs | tests above |
| Retrieval and restore | `asOf` reads any day; a `git bundle` restores every day | tests "asOf", "a git bundle ... restores every day" |
| Missed runs and stale history | a failed run fails the workflow (GitHub's standard failure e-mail to the account, already on); a skipped schedule shows as a `ranAt` older than 2 days in `tools/history/check.mjs`, which every lead session runs; later an app line (`historyLine`, needs a release) | test "history check" |
| Cost | about 1 minute a day, 30 to 35 a month | see "Open: Actions minutes" |

## Open: Sleeper's Terms of Use (material, back to the owner)
The API documentation (docs.sleeper.com) offers the read-only API "free to use for non-commercial purposes", needs no key, asks to stay under
1000 calls a minute, and says of the players list: "save this information on your own servers ... once per day at most".
The General Terms of Use, updated 22 December 2026 (support.sleeper.com article 5486620), section 12, forbid without Sleeper's express written
consent to "Access, query, extract, or receive any data or content from the Services through any automated means, bot, script, spider, robot,
and/or other technology", and to "Monitor, use, or copy the Services and/or any content posted to the Services, including but not limited to
information about or regarding other people that use our Services"; 12.3 forbids third parties automated access without a written agreement.
"Services" are the apps and the website; the API is not named, and no API carve-out was found. A daily unattended job that copies every
manager's roster is exactly what these new clauses describe, even though the documentation invites it. Options: (a) ask Sleeper for written
consent (support contact; no cost); (b) start anyway on the documentation's permission, accepting the risk (worst likely case: IP or account
block of the job; the job uses no account); (c) collect only on the owner's own action: the app saves a copy when the owner opens it
(human use, no schedule; misses days the app is not opened); (d) wait. Recommendation: (a) now, with (c) as the interim if the owner wants
data before an answer. The same question applies to any future scheduled alert poller.

## Open: Actions minutes (back to the owner)
GitHub Free includes 2,000 private-repository minutes a month, shared by all of the account's private repositories. A wall-clock estimate of
the account's other private workflows this month came close to or above that (details only in the lead's private notes). GitHub's billable
figure and the account's plan cannot be read with the current token (needs the `user` scope, not requested). If the free minutes are used up, private workflows stop until the month ends (no charge unless a payment method and a spending
limit above $0 are set). Before activation the owner checks github.com/settings/billing: plan, minutes used, spending limit $0.
Alternative without Actions: the PC's existing daily timer (free, but misses days the PC is off).

## Worth keeping as well? (assessment, nothing collected)
| Data | Value | Can it be rebuilt later? | Recommendation |
|---|---|---|---|
| Trade prices by format (FantasyCalc) | high for dynasty: price trends, "bought low" checks | no: FantasyCalc serves only today | keep once allowed; one request per format a day, same as the app's cache |
| Draft-pick prices | high: tests whether picks rise toward the draft (the open question of the trade lab) | no | the same request as player prices, rows already parsed by the app |
| Recommendation history (what the app advised) | high: the only way to measure advice | no: the advice depends on the data of that moment | save on the phone and sync to the private repo; needs an app release |
| Owner decisions and overrides | high: separates bad advice from advice not taken | no | same, recorded when the owner acts |
| Trade proposals and answers | high: acceptance rates | partly: Sleeper keeps completed trades; offers and refusals are not public | owner records voluntarily in the app |
| Lineup recommendations | medium: points left on the bench vs advice | partly: actual lineups and scores rebuildable from Sleeper; the advice is not | with recommendation history |
| Projection timestamps (which file was used) | medium: which source was right when | yes: the rankings repo's git history dates every file | nothing to add |
| Team strength and direction estimates | medium | yes: recomputable from saved rosters, prices and the same code | store the code version, not the numbers |
