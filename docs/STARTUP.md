# How the app starts, and how old what it shows may be

Branch `lead/phase0-startup`, built on release `78b50c6`. Not released: a push to `main` publishes, and that needs the owner's yes.

## What it does
1. **The app's own files** come from one complete copy on the phone (`sw.js`). Every file of a release has a fingerprint; a release counts only
   when all of them have arrived and match. A release that arrives halfway is thrown away and the one before stays in use.
2. **Sleeper's last answers** (week, leagues, rosters, managers, matchups, kick-offs) are kept on the phone with the time Sleeper gave them
   (`js/api/kept.js`). Sleeper gets 0.8 seconds. Then the copy stands in, and Sleeper's answer replaces it when it comes.
3. **A line above the tab bar**, on every screen, says so for as long as an old copy is in use: "Asking Sleeper… Leagues and rosters are from 8:10 AM",
   "Sleeper does not answer", "No connection". It asks again by itself after 15, 30, 60 and then every 120 seconds, and at once when the connection is back.
   Old kick-off times and scores have their own words: one missing list does not make the rosters look old. When Sleeper's answer says the same as the copy, the line
   goes away and the screen stays as it is.
4. **Plan and lineup** say what their advice rests on (`js/lib/asof.js`): rosters older than 20 minutes, injuries read before the inactive players of the next
   kick-off were due (90 minutes before), or on game day (or when the kick-offs are not known) injuries older than 6 hours. This is said too when there is nothing to change. Each such move carries "Not confirmed: …". The app never says that the
   inactive lists are out: it knows when they are due, and when it last read the injuries. Nothing else.
5. **A screen left open** asks for the rosters again after 20 minutes, without a copy standing in meanwhile, and looks again at every kick-off and 90 minutes before it. It is painted again only when the
   advice has changed.
6. **New versions** load in the background. "A new version of the app is ready. Update" appears, also beside another message (the new version may be the cure for it); without a tap it takes over when the app goes to the
   background and nothing is being typed, refreshed or replaced. A message to a league and the players picked for a trade are there again afterwards. Setup shows the version and has "Check for a new version".

Limits. Sleeper asks for the player list (injuries) at most once a day, so the app does not load it more often by itself; Refresh loads it when it is older than 10
minutes, or when the screen has just said that it misses the inactive players. After a failed download the app waits ten minutes before it fetches the list again by itself.
Trade values (FantasyCalc) are asked for again after 6 hours; prices up to three days old are shown at once meanwhile, with the time they were read (plan, Trade Finder,
Targets). Injury badges and "add / drop" on the roster, free agent and trade screens have no note of their own: there the line above the tab bar is all.

## Rules for changes
- After any change to a file of the app: `node tools/release-files.mjs` (writes the list in `sw.js` and `js/release.js`). `test/release.test.mjs` fails otherwise, and a phone would
  refuse the release.
- A new kind of answer that a main screen needs without a connection: add its address to `KEPT` in `js/api/sleeper.js`.
- Anything that shows an old answer must use its own time (`whenRead`: when it was asked for), never the time of the newest list.
- Before a merge to `main`: `node tools/release-files.mjs --check`. Nothing on GitHub stops a push with a stale list, and phones that have the app would then stay on the release before without a word.

## Way back
Revert the merge on `main` and push. The earlier `sw.js` (network first, cache `ffcc-v1`) comes back with it; phones find it in the background at their next visit, it takes over by itself and
removes the copies of this version; the open app then offers "Update", or shows the earlier version at the next visit. Rankings, settings, tokens and choices are stored as before and are not touched in either direction. The kept answers stay in the
database unused (well under 1 MB) until this version returns and prunes them after 30 days. Should a release not start at all, `js/rescue.js` removes the copy of the app's files after 12 seconds and
loads the app from the site, once (a file that does not arrive at all: `index.html` opens the app again, three times at most); when the site does not answer it says so after another 8 seconds.
Known limit: a browser tab that is *reloaded* without a connection while a new version is waiting can stay blank, because Chromium changes to the waiting copy in the middle of the reload.
Closing and opening works. On the home screen there is no reload.
Tested in both directions with data written by the earlier version: `test/smoke/newversion.mjs`.

## Measured, before and after
Five invented leagues, a player list of real size, Chromium in phone size with the processor 6 times slower, median of 3, seconds after opening. Before is `78b50c6`, after is `01c22ad`.
"Advice" is the plan of an opened league card. Made on a PC: the differences count, not the exact figures. Not measured on an iPhone.

| Situation | Leagues visible, before | after | Advice, before | after | Requests, before | after |
|---|---|---|---|---|---|---|
| First visit ever | 0.6 | 0.6 | 2.8 | 2.3 | 83 | 148 |
| Again the same day | 0.6 | 0.3 | 1.5 | 1.4 | 75 | 19 |
| First time that day (new player list) | 0.6 | 0.3 | 3.2 | 2.1 | 77 | 20 |
| Slow line (1 Mbit/s, 400 ms) | 4.1 | 0.7 | 5.1 | 1.8 | 75 | 19 |
| Slow line, new player list | 4.1 | 0.7 | 17.7 | 1.9 | 77 | 20 |
| No connection | never, error after 0.3 | 0.3 | never | 1.2 | 2 | 0 |
| Connection that never answers | never, blank | 1.1 | never | 2.1 | 2 | 19 |
| The same, back after 20 s | 20.6 | 1.1 | 21.5 | 2.0 | 75 | 19 |
| Sleeper down | never, error after 0.6 | 0.4 | never | 1.3 | 59 | 19 |
| Sleeper never answers | never, error after 10.5 | 1.1 | never | 2.1 | 59 | 20 |
| FantasyCalc never answers, its values old | 0.6 | 0.3 | never within 30 s | 1.3 | 78 | 20 |

Early screens rest on the copy on the phone and say so until Sleeper has answered. The first visit asks for more files because the complete copy is loaded in the background.

## Checks
| What | Where |
|---|---|
| Copies, patience, ages, pruning | `test/kept-answers.test.mjs`, `test/asof.test.mjs` |
| The real start on a silent or dead line, touch and typing, asking again | `test/stale-start.test.mjs` |
| Screens left open: 20 minutes, 90 minutes before kick-off, kick-off | `test/kickoff-open.test.mjs` |
| Worker: whole or not at all, which files, which copies go | `test/audit/platform/static.test.mjs`, `test/release.test.mjs` |
| Real browser and worker: no connection, silent line, half a release, update, step up, way back, a release that cannot start | `test/smoke/offline.mjs`, `test/smoke/newversion.mjs` |
| Times | `node test/perf/startup.mjs [folder]` (the same tool measured the release before) |
