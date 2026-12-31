# Rankings downloader (PC only)

Downloads the PlayerProfiler rankings the owner pays for, with their own login, into a local
folder for their own use. Nothing it downloads, and no login, ever goes into this repository
(it is public). Runs on the owner's PC only — never in GitHub Actions.

**What and when** (`targets.json`, `schedule.mjs`): half-PPR weekly QB, Flex, DST and K every day
Wednesday–Sunday (about 7:15; on Sunday also 8:15 and 9:15, before the 10 am kickoffs); dynasty (Superflex, TE premium) checked weekly and kept only when it
changed. The timer runs hourly 07:13–22:13; a run with nothing due exits without starting a
browser, and in gaming mode it logs `deferred` and the next hour tries again.

**Files** (`~/rankings`, or `FFCC_RANKINGS_DIR`): `weekly/latest/{qb,flex,dst,k}.csv` (newest, what you
upload), `weekly/<date>/` (60 days of history), `dynasty/latest-superflex-tep.csv`, `fetch.log`, `state.json`.
Each file is checked with the app's own CSV parser before it replaces anything, so a login page or
a half-empty download never overwrites good rankings.

## Setup
1. Owner: put the login in `~/.config/ffcc-rankings/credentials.env` (`PP_USER=`, `PP_PASS=`; file mode 600).
2. Only if the site changes: `node tools/rankings-fetch/fetch.mjs --discover` (AI mode) records each page's controls and a
   screenshot in `~/rankings/_discover/`. In `targets.json`, `steps` are the scoring buttons to press and `expect` is what the
   Download link must then contain; a file with other scoring is refused.
3. `node tools/rankings-fetch/fetch.mjs --force`, check `~/rankings`.
4. Install: the job runs from its own clone, not from the working folder.
   `git clone ~/code/Fantasy-Football-Command-Center ~/.local/share/ffcc-rankings/app && cd ~/.local/share/ffcc-rankings/app && npm ci --ignore-scripts`
   then `cp tools/rankings-fetch/systemd/ffcc-rankings.* ~/.config/systemd/user/ && systemctl --user daemon-reload && systemctl --user enable --now ffcc-rankings.timer`
   Update after a change to the tool or the CSV parser: `cd ~/.local/share/ffcc-rankings/app && git fetch -q origin && git checkout -q --detach origin/main && npm ci --ignore-scripts`. (its origin is the working folder, so `main` there must be up to date first.)
   If the refresh service is installed (docs/REFRESH.md), then also `systemctl --user try-restart ffcc-refresh`: it keeps running its old code otherwise.
   Remove: `systemctl --user disable --now ffcc-rankings.timer` and delete the two files.
   The service pins Node's path (nvm); after a Node upgrade, update it.

## How often dynasty is checked
Once a week unless `~/.config/ffcc-rankings/refresh.json` says `{ "dynastyCadence": "daily" }` (then once per local calendar day, from
7:00). Daily is off: PlayerProfiler's terms are to be cleared up first, and that is the owner's decision.

`state.json` and the published `manifest.json` keep, per file, `checkedAt` (last successful look at PlayerProfiler, also when nothing had
changed), `attemptAt` and `error` (last try). `savedAt` is when the contents last changed. A failed try never moves `checkedAt`.
Only one run works at a time (kernel lock on `~/rankings/run.lock`). Files whose upload failed are sent by the next hourly run
without downloading them again.

After 3 failed runs in a day it stops until the next day. Look in `~/rankings/fetch.log`.

## Refresh from the phone
`service.mjs` starts this same tool with `--only=<dynasty|weekly|all>`. Installed on the PC; design, setup and limits: `docs/REFRESH.md`.
