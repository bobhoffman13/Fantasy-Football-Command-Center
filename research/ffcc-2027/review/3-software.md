# Review 3: software

Chair 3. The reviewer wrote none of the work. Every player and league in the checks is invented. Rows 1 to 15 describe the **first** version of the repair set (commit a983bf5).
Rows 1 to 8 have been repaired since, see "Second look". Every row was reproduced with the command in it, except 21 to 23, which come from reading and counting; anything else unproven is called a suspicion.

Preparation, in `research/ffcc-2027`: `bash review/3/make-copies.sh /tmp/first a983bf5; export FFCC_COPIES=/tmp/first` (without the commit: today's version).
`repairs "x"` stands for `node review/3/repairs-check.mjs "x"`, in the same way `browser` for `browser-check.mjs` and `engines` for `engines-check.mjs`.

| # | Where | What happens | Evidence | Weight | Smallest correction |
|---|---|---|---|---|---|
| 1 | `js/lib/actionplan.js:277` | Only the quarterback file is loaded: Home's first line benches a star receiver for a backup quarterback (4.5 points). Today's app says nothing | `repairs "only the quarterback"` | high | the guard (`covered`) the other generator has |
| 2 | `js/lib/actionplan.js:249` | On Tuesday Home asks for LAST week's file and hides all start and sit advice. The Lineup page was repaired for this, Home was not | `repairs "tuesday"` | high | one shared function for the week |
| 3 | `js/lib/actionplan.js:219` | Two running backs who cannot play share the slot name RB: one is named. Never more than two lines | `repairs "three starters"` | medium | one line per slot |
| 4 | `js/lib/rollover.js:50` | First launch: alert limits, lists and marks the owner removed this season come back from last season | `repairs "settings the owner"` | medium | skip leagues already set up |
| 5 | `js/store.js:258,324` | One flag for two stores: "Not saved" disappears when the other store is written | `repairs "two stores"` | medium | remember it per store |
| 6 | `js/lib/actionplan.js:265`, `js/views/lineupview.js:232` | Home and Lineup pair the same changes differently in 42% of 558 line-ups with two to four changes | `repairs "same changes"` | low | same call in both |
| 7 | `js/lib/match.js:19` | Mike/Michael, Joe/Joseph, Jake/Jacob, Jimmy/James, Tommy/Thomas no longer match when the file has no team | `repairs "nicknames"` | low | short list of nicknames |
| 8 | `js/rankingsync.js:102` | Without a connection every return shows "Failed to fetch" | `repairs "without a connection"` | low | say it once, in words |
| 9 | `shared/js/lineup.mjs:66` | One missing projection ends the search: wrong total in 60% of rosters with 15% missing. `optimalLineup` in the same file copes | `node review/3/lineup-check.mjs` | medium | drop missing values first |
| 10 | `js/main.js:69-79` | The app comes back, Sleeper is slow, the owner connects another season: the late answer overwrites it ("season 2027, leagues of 2026"). Not in today's app | `browser "changing the season"` | high | after the wait compare user and season, drop a late answer |
| 11 | `js/main.js:45-50`, `js/views/home.js:35` | Back after three days: the new player list is loaded, the plan is not recalculated. A starter ruled out since then is not named until Refresh. After a visit to another page the footer says "NFL data loaded 1s ago" above the old plan | `browser "three days"` | high | clear the plans after `loadAccount` |
| 12 | `js/views/home.js:286` | Refresh without a connection deletes the plan and empties the Lineup page. Today's app keeps both | `browser "Refresh without"` | medium | delete only when the new answer is there |
| 13 | `offline.patch`, `sw.js:61` | "Old and new files never mix" is wrong: one old file from the server while the new version is saved stays for good (three launches). Today's app asks the network first, so the next launch repairs it (read in the code, not run). How often GitHub does this cannot be checked here | `browser "one file is still"` | high | at installation compare the files with VERSION, refuse if different |
| 14 | `js/views/freeagents.js:42` | 20 of 20 unranked kickers listed in a league without a kicker slot, today none | `browser "kickers"` | low | only if the league has the slot |
| 15 | tests of the app | 24 of 27 repaired files can be put back to today's version, one at a time, and the app's own unit tests still pass (both versions of the set). The three changed "rebuild" tests pass with the old rule too. The real proof stays in `research/` | `node review/3/files.mjs` | high | move the audits' tests into `test/` in the same commit |
| 16 | `shared/js/league.mjs:1`, `b-valuation/engine.mjs:162`, `d-trades/desk.mjs:66,109` | "Can be pointed at real league objects without an adapter" is wrong. Sleeper sends `settings.type: 2`, the engines look for `type: 'dynasty'`. A real dynasty league silently becomes redraft: no goal "later", picks "cannot be traded" | `engines "exactly as Sleeper"` | high | read `settings.type` |
| 17 | engine and desk, input | Missing fields change answers without a word. No catches per game: the tight-end premium is gone (11.2 instead of 14.8 points). No spread and availability: title chances 2 to 15% instead of 4 to 13%. One missing projection: that team wins 0%. Unknown player, or `taxi: null` in the desk: crash | `engines "only the fields"`, `"without a projection"`, `"do not know"`, `"null instead"` | high | one gate that names what is missing and refuses |
| 18 | `d-trades/desk.mjs:89-92` | Each further list of positions multiplies the time: 0.6 s, two more 2.7 s, four more 15.3 s. RB/WR and WR/RB count as two. How many a real league has cannot be checked here | `engines "position lists"` | high | sort the lists, keep only positions the league starts |
| 19 | `b-valuation/engine.mjs:129`, `d-trades/desk.mjs:67` | Two pick engines. A used pick is worth 3,234 in one and 0 in the other. With the season as text, as Sleeper sends it, the desk accepts used picks | `engines "the same pick"`, `"seasons as text"` | medium | keep `picks.mjs`, make seasons numbers |
| 20 | `b-valuation/engine.mjs:89` | In week 17 still 6 teams "can win": beaten teams play again. Six points per passing touchdown and bonuses for backs are ignored silently | `engines "in the middle"`, `"scoring rules"` | medium | refuse and say so |
| 21 | `l-architecture/REPORT.md:179` | L keeps "the network-first service worker", `offline.patch` replaces it: two opposite orders | reading | medium | decide for A, after 13 |
| 22 | `shared/params/` | Four files from Python scripts in four directories, raw data outside the repository. The commands are spread over three reports; nothing says what to run once a year and in which order | search in all `.md` | medium | one script and one page; until then frozen for 2027 |
| 23 | engine, picks, desk, trades | 901 lines hold 98,600 characters: 109 per line (app 42), 132 lines over 200, longest 753. In the app's style about 2,350 lines | `wc`, `awk` | medium | format once when copying |

## Claims checked by my own route
- **Confirmed:** the authors' numbers (app 215, core 38, decisions 60, platform 78; engines 5, 14, 21, 21; L 37). Finished weeks: 0 of 1,872 wrong for 8 to 14 teams, odd numbers, median games and late starts (today 924).
  Play-off odds after week 3: told 91%, came true 90% (today 94 and 86). `node review/3/season-check.mjs`
- **Weaker:** "1.2% of the teams told to rebuild still get in". Mine: 1.7% (today 15.8%), but 4.3% in median leagues: the rule counts weeks, those leagues play two games a week.
- **Wrong:** 13 and 16.
- **Core confirmed:** `optimalLineup` best in 13,500 random rosters. The app's own solver, repaired or not, misses the best line-up in 6 to 22% of rosters with one to three two-position players, by about 5 points.
  Expected points when players may not play: exact against every combination. Title odds: within 0.6 percentage points of my own simulation for 8 to 14 teams, one- and two-week rounds, median games.
  Trades: nothing illegal with 8 or 14 teams, without picks, in redraft or with a two-week final. Both pick engines agree within 2% on future picks.
- **Also sound:** saving on a full phone answers now (today it hangs). When Sleeper hangs, the draft room says "No connection" after about 17 seconds. The error screen appears without a connection, and "Try again" recovers.
- One check cannot fail (`d-trades/trades.test.mjs:88`). Suspicion: one drill of L depends on the speed of the machine (failed once under load, passed four times).

## Can the owner's desktop lead maintain it?
The repairs: yes, once 15 is done. The engines: as sealed parts with their tests, yes; to change them, no, not in this form.
**Riskiest step: the adapter from Sleeper, the owner's lists and FantasyCalc to the lab's league. Nobody has written it.** The app has ranks, one week of projections and FantasyCalc prices.
The engines want points per game, catches, spread, risk, availability and prices on another scale (`10376` in `desk.mjs:81`).

| Order | Part | Verdict | Hours |
|---|---|---|---|
| 1 | `repairs.patch` | copy after 10 to 12, 14, 15 | 6 |
| 2 | `offline.patch` | copy after 13, then try the real iPhone | 3 |
| 3 | adapter with gate (16, 17) | write new | 14 |
| 4 | `shared/js` league, lineup, prng | copy; replaces the app's solver | 3 |
| 5 | `b-valuation/engine.mjs`, `aging.json` | copy, run in a worker | 6 |
| 6 | `c-picks/picks.mjs`, `picks.json` | copy, delete `picksFromParams` | 2 |
| 7 | `d-trades` desk, trades | copy after 18, new screen | 14 |
| 8 | `i-weekly` weekly, roster (no report yet) | interface only looked at; needs kickoff times, which the app does not have | 6 |
| 9 | `g-draft` draft, tables | interface only looked at; copy, use the shared slot table | 10 |
| 10 | `h-opponents` | interface only looked at; copy | 4 |
| 11 | L: `snapshot`, `freshness` | copy; the daily history job first, it cannot be made up later | 5 |
| 12 | L: `vault` | only for notes, not for data that can be fetched again | 4 |

About 77 hours for a supervised session or a developer who knows the app. Estimated from size, missing inputs and tests, not measured; it can be off by half. Rows 1 to 4 (26 hours) are useful alone.
**Throw away for the app:** `maxWin` in `winprob.mjs` (its own header says the gain is too small), `budget`, `check_texts`, the text gate in `explain`, `briefing` until somebody reads it, `f-seasons`,
every `exp-*`, `bench*` and Python file. Keep the 17 MB on a research branch: `main` is the public site.
**L, judged as a plan:** right on no server, two alarms, no language model. "6.5 hours a year" is ASSUMED and leaves out the yearly parameters. A second repository with a second key can wait until there are notes.

## What is missing
- Nobody ran B, C or D on a league in Sleeper's shape. That one test would have found 16, 17 and 19.
- Nobody asked which answers of the engines survive when the input is what the owner has: ranks, not points.
- Nothing has run on the real iPhone: service worker, speed of the trade search, storage.
- Not judged: `f-seasons` (no report yet) and the numbers inside `g-draft`, `h-opponents` and `i-weekly`.

## Second look: the corrected repair set (commit a9c926b)
My scripts run again: 1 to 8 are repaired. The authors' `review.test.mjs` fails 10 of 10 on the first version and passes 10 of 10 on the new one. App tests 215 of 215, browser smoke test passes.
**10, 11, 12, 13 and 14 are unchanged** (they were not in my interim file). New:

| # | Where | What happens | Evidence | Weight | Smallest correction |
|---|---|---|---|---|---|
| A | `js/lib/actionplan.js:297` | A receiver is ruled out and the receiver file is missing: Home says "Your starters at WR are left alone" and never names him. Without any weekly file Home says it correctly; the Lineup page does too | `repairs "ruled out"` | high | a starter who is out: compare by season rank |
| B | `js/rankingsync.js:102` | An expired key is announced once, then never again (1 of 14 daily launches). GitHub keys do expire | `repairs "has expired"` | medium | say it again after a day |
| C | `js/lib/lineup.js:56` | A projected quarterback who is also listed as a tight end makes TE "covered": false alarm "Fill your empty TE slot" (opponent's player), or "Start him over your tight end" (own) | `repairs "tight end"` | low | use the position in the file |
| D | `js/lib/rollover.js:55` | A league where the owner already repaired one lost setting by hand never gets the others back | `repairs "by hand"` | low | name them once in Setup |
