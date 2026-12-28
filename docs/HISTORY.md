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
- `tools/history/simulate.mjs`: a synthetic year through the real code (see "Synthetic year").
- `test/history.test.mjs`: 21 tests on an invented world; `test/history-year.test.mjs`: the synthetic year.
- `tools/history/pc-run.mjs`: the same job as a PC timer would start it (lock, recovery, local commit; see "PC timer").
  `tools/history/pc/`: unit file templates, installed nowhere. `test/history-pc.test.mjs`: 12 tests with real processes that are killed.

## Synthetic year (2026-12-26, no live data, nothing activated)
`node tools/history/simulate.mjs [folder] [seed]` (about 15 seconds, CPU-light) drives the real job and snapshot code with a seeded fake Sleeper, a fake clock
and a temporary git repository that commits like `history.yml`'s Save step. Invented leagues, ids and names only. 5 leagues (3 dynasty, 2 redraft; 5 price
formats), 365 days from 2027-09-01 (crossing both daylight-saving changes and a leap day; commit dates carry US Eastern offsets).
Injected: 6 outages of 1 to 6 days (21 days), failed league rosters (500, an object instead of a list, a null entry, players as a string, a list one
short, a cut-off JSON body), failed traded picks, player list down and too small, one price format down, the league list down, an empty state answer,
single requests that fail once and succeed on retry, 12 duplicate runs on one day (the second after the world moved), one unchanged day, a run clock
15 minutes ahead just before midnight, 20 minutes behind just after it, 3 hours behind, a league renewed to a new id (dynasty keeps players, redraft
starts empty), a league deleted, a league never renewed, and two runs killed mid-write (a rosters file cut in half; a `.part` never renamed, status.json
not written).

Results (seed 20270901, 356 runs, 357 commits):
| Check | Result |
|---|---|
| Restore | `git bundle --all`, wipe, `clone`: every working file byte-identical (sha-256 over 26 files), same head and same tree and date of every commit, `git fsck --strict` clean, and `asOfDay` on the restored copy gives the same answers |
| `asOfDay` (`tools/history/asof.mjs`) | 8,784 answers (366 days x 24 files) against the generator's ground truth: 5,433 exact, 1,901 stale (with the reason and when the value was saved), 600 gap (value null, last and next run named), 850 none (file not yet existing); 0 wrong, 0 gap answered with a value |
| `check.mjs <folder> --audit` | 35 findings: 21 failed parts, 9 gaps (6 outages, the 2 killed days, the run labelled into the next day by the clock), 3 clock faults, 2 killed runs; every injected fault found, 0 missed; the deleted league is reported for exactly 3 runs; the duplicate days are noted |
| Storage | 4.26 MB of git after `gc --aggressive`, 131 KB of current files, 3.9 MB bundle. Larger than the 2.4 MB above because this year has 5 price files of 600 rows changing daily where the earlier one had 2; prices are the bulk, so without prices expect well under 1 MB. Not measured on real data. |

`asOf` (an instant) keeps returning the last commit at or before it; for "what was true on that day" use `asOfDay`, which answers `gap` or `stale` instead of
quietly using another day. A day is the UTC date of the run's own `ranAt`; a machine clock that is wrong but steady cannot be seen by anything here (a skew
across midnight shows up as a gap plus a duplicate, and `check --audit` flags the difference between the run's clock and the commit time).

Defects found and fixed, each with a regression test in `test/history.test.mjs`:
1. A run killed before a rename left `<file>.part`, and the workflow's `git add -A history` committed it (2 in the year). The job now clears them at the start and
   adds `*.part` to the clone's `.git/info/exclude`, so a later kill cannot be committed either.
2. When one league's rosters failed, `players-status.json` was rewritten from the other leagues only: the failed league's injury rows vanished from that day's
   file. It is now skipped and reported (`players: skipped ...`).
3. A rosters answer of the right length but the wrong shape (a null entry, `players` as a string that was saved as single characters, a text `roster_id`) was
   saved as if good. It is now a failure.
4. `check.mjs` called a damaged `status.json` "never ran"; it now says damaged.
5. `status.json` did not say which price formats a run asked for, so a format no collected league uses any more looked fresh; it now records `priceFiles`.

Not proven: real Sleeper answers and their quirks, real GitHub scheduling and delays, a git clone over the network, a machine clock that is steadily wrong,
concurrent runs (the workflow's `concurrency` is not exercised), and size on real data. A kill is emulated by the state it leaves behind, not by killing a process.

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

## PC timer (owner's choice of 2026-12-27 as the first architecture; prepared and tested, NOT installed, NOT collecting)
The owner chose the PC timer first, so that nothing depends on Actions minutes. Live collection stays off until the Sleeper question below is answered.

**How it works.** A timer on the PC starts `node pc-run.mjs <archive folder> <user id>` once a day. The archive is a local git repository of its
own, outside the app's repository, marked with an empty file `.ffcc-history-archive` and holding `history-config.json` (the leagues, prices off).
The runner refuses any folder without the marker, any folder that looks like the app, and a config without leagues. It then:
1. takes a lock inside `.git` (exclusive create). A second run that finds a live holder leaves at once (exit 0) and changes nothing. A holder
   that is dead, or whose process number now belongs to another program, is taken over. A live holder older than six hours is not taken over:
   exit 3, so that a hung run is seen and not papered over.
2. removes a `.git/index.lock` that a killed git left (only when older than two minutes; a fresh one means git is at work: leave);
3. checks the archive with `git fsck`; when that fails it writes nothing (exit 4) and the archive is restored from its backup;
4. repairs what a killed run left: temporary files are removed; a saved file that is cut off is put back to the last committed copy; whole
   files of a run that stopped half way become their own commit "History recovered <day>" without `status.json` (`check.mjs --audit` reports
   it as a killed run); a run that had finished and only missed its commit is committed as the run it was, with its own status and date;
5. runs the job (unchanged rules: a failed part never replaces a good file) and commits `History <day>` locally.
It never pushes, pulls or fetches, needs no secret, and prints counts only. Exit codes: 0 done or another run active, 1 parts failed,
2 not an archive, 3 lock held too long, 4 archive damaged.

**Safe against a power cut, as far as code can be:** every saved file is written under a temporary name, flushed to the disk, renamed, and the
folder flushed; git is told to flush what a commit needs (`core.fsync=committed`).

**Tested (synthetic data, real processes, 2026-12-28):**
| Case | Result |
|---|---|
| Four runs started at the same moment; again two runs with different data on top of existing history | one does the work, the others leave with exit 0, exactly one commit, tree clean, no lock left (repeated 6 times) |
| Lock of a dead process; process number reused by another program; unreadable lock (new or old); two runs both seeing a stale lock; a fresh lock appearing between a run's two looks | taken over only when stale; a fresh lock is never cleared; a run never removes a lock that is not its own |
| Live holder; live holder for 7 hours | busy (exit 0); stuck (exit 3), nothing changed |
| Killed (SIGKILL) while holding the lock before writing; in the middle of the job; after the job before the commit; right after the commit | next run takes over and: nothing to repair; "recovered" commit plus its own run, audit names 1 killed run; the finished run committed with its own date and status, audit names none; nothing to repair |
| Cut-off saved file, cut-off `status.json`, junk file, temporary files | all back at the last committed copy, nothing committed for them; a whole file next to a cut-off status is recovered as a stopped run, not as a finished one |
| `.git/index.lock` fresh; old | run leaves; lock removed and run completes |
| Archive with a missing git object | exit 4, files and history untouched |
| One part fails | the rest and the status naming the failure are committed, exit 1 |
| Every file of every commit in all of the above | no temporary file committed, every `.json` reads as JSON |
Each of eight deliberate faults put into the runner (no live-holder check, no fsck, no recovery, damaged files kept, and so on) makes at least
one of these tests fail.

**Not proven:** a real power cut (a killed process loses nothing the system had already accepted; a power cut can, and only the flushes above
answer that); a full disk; the real Sleeper; a year of real runs. The timer exists only while the PC and its Linux system are running;
`Persistent=true` starts a missed run at the next start, but a day the PC was off the whole day stays a gap (reported by `check.mjs`).

**What the PC timer lacks, compared with the scheduled job in the private repository:**
- No failure e-mail. Exit codes 1, 3 and 4 show in the timer's log, and `check.mjs` (run by every lead session) reports a copy older than two
  days. Notifications stay off by the owner's decision of 2026-12-27.
- **No second copy (owner decision).** The scheduled job would have had the private GitHub repository as a second copy for free. A PC-only
  archive lives on one disk. Choices: (a) a monthly `git bundle` into the PC's existing backups (already recommended above; needs no new
  access); (b) in addition a daily plain `git push` of the archive to a private repository (costs no Actions minutes, uses the access the PC
  already has for the rankings repository, but is a change to "never pushes" and a new place holding league data). Recommended: (a) at
  activation, (b) only on the owner's yes.

**To switch it on later (all of it the owner's yes, none of it done):** create the archive folder (`git init`, the marker file,
`history-config.json` with the chosen leagues), copy `tools/history` at one reviewed commit to a fixed place outside every working tree,
fill the four placeholders in `tools/history/pc/ffcc-history.service`, install and enable the timer through the PC's project tooling,
add the archive folder to the PC's backups.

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
