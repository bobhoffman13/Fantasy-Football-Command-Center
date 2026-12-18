# Rankings downloader (PC only)

Downloads the PlayerProfiler rankings the owner pays for, with their own login, into a local
folder for their own use. Nothing it downloads, and no login, ever goes into this repository
(it is public). Runs on the owner's PC only — never in GitHub Actions.

**What and when** (`targets.json`, `schedule.mjs`): half-PPR weekly QB, Flex, DST and K every day
Wednesday–Sunday; dynasty (half PPR, Superflex, TE premium) checked weekly and kept only when it
changed. The timer runs hourly 07:13–22:13; a run with nothing due exits without starting a
browser, and in gaming mode it logs `deferred` and the next hour tries again.

**Files** (`~/rankings`, or `FFCC_RANKINGS_DIR`): `weekly/latest/{qb,flex,dst,k}.csv` (newest, what you
upload), `weekly/<date>/` (60 days of history), `dynasty/latest-superflex-tep.csv`, `fetch.log`, `state.json`.
Each file is checked with the app's own CSV parser before it replaces anything, so a login page or
a half-empty download never overwrites good rankings.

## Setup
1. Owner: put the login in `~/.config/ffcc-rankings/credentials.env` (`PP_USER=`, `PP_PASS=`; file mode 600).
2. In AI mode: `node tools/rankings-fetch/fetch.mjs --discover` → `~/rankings/_discover/` has each page's
   controls and a screenshot. Set `steps` (scoring choices) and `export` in `targets.json` from it.
3. `node tools/rankings-fetch/fetch.mjs --force`, check `~/rankings`.
4. Install the timer:
   `cp tools/rankings-fetch/systemd/ffcc-rankings.* ~/.config/systemd/user/ && systemctl --user daemon-reload && systemctl --user enable --now ffcc-rankings.timer`
   Remove: `systemctl --user disable --now ffcc-rankings.timer` and delete the two files.
   The service pins Node's path (nvm); after a Node upgrade, update it.
