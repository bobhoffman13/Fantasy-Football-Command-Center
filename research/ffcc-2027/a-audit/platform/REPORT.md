# Platform audit (workstream A3)

## What was asked
Is the ground under the app solid? Fresh data, storage, offline use, privacy, hostile names, alerts, use on a phone, speed. Every answer had to come from a
check that ran, not from reading code. The app itself was not changed.

## The short answer
1. **The app shows old information as new.** This is the one pattern behind six of the ten most important findings. The worst case is Sunday morning:
   "Refresh" says "Updated 0s ago" and "live" injuries, but it fetches no injury news. The copy can be 24 hours old.
2. **It copes badly with a missing answer.** If Sleeper does not reply at start, you see "0 leagues" or an empty screen. Offline, the app forgets your leagues.
3. **It is safe against hostile names, keeps your secrets off the public repository, and is fast enough** apart from two short freezes (first action plan, Playoff Race).
4. **Three test files need replacing first (A3-24).** Why is in the owner's private notes.
5. **The corrections are ready to review.** `corrections.patch` repairs 28 of the 46 defects: the critical one, 7 of the 9 high ones and 20 others.
   Missing among the high ones: leagues offline (A3-35, not built) and the test files (A3-24, your decision). In a throwaway copy all of the app's own tests still pass. Nothing was changed in the app itself.

51 findings: 46 verified defects, 2 missing functions, 3 suspected risks. By weight: 1 critical, 9 high, 25 medium, 16 low. All are in `findings.json`.

## How it was checked
| Method | What runs | Label |
|---|---|---|
| 78 tests in Node | The app's real modules with a pretend phone (storage, network, clock). The alert script runs as its own process, the upload logic between throwaway git repositories. Each defect test passes as long as the defect exists and turns into a regression test with `FFCC_EXPECT_FIXED=1`. | SYNTHETIC |
| Real browser (Chromium) | The app behind two local servers that behave like GitHub Pages and Sleeper: five leagues, 15 screens, slow, silent or failing answers, the app's own service worker, a player list of 11,000 players and 5 MB. | SYNTHETIC |
| Public football data | How often startable players are scratched late, 2021 to 2025. How often the app's week guess is wrong, 2018 to 2026. | REAL |
| Public GitHub data and history | Counts of commits, files and alert runs. No personal value was stored. | REAL |

## The ten findings that matter most
| Id | What happens to you | Proof | Smallest correction |
|---|---|---|---|
| A3-30 critical | A starter is ruled out on Sunday morning. The app keeps recommending him, also after Refresh and after a restart, for up to 24 hours. | Browser: 0 player requests at Refresh; benched only after 24 h | Refresh fetches the player list; every screen shows its age |
| A3-32 high | "Rankings updated" appears, the open lineup and plan stay old. | Browser: old quarterback stays; footer promises the opposite | Add three names to one list; same for Lineup |
| A3-31 high | The app stays open from Sunday to Thursday and remains in last week. | Browser: week 15 shown in week 16 until a restart | Reload week and leagues when you come back |
| A3-38 high | Setup says Dynasty, everything else treats the league as redraft until you tap the button. | Test: "Dynasty" in Setup, "redraft" on Home | Use the league type that Sleeper delivers |
| A3-33 high | Sleeper hiccup at start: "0 leagues", no error, no retry. | Browser: three kinds of failure, same result | Show the error and a Retry button |
| A3-34 high | Connection that does not answer: empty screen. | Browser: still empty after 15 and 20 s | Start from the phone; give up after 10 s |
| A3-35 high | Offline: the app opens, your leagues are gone. | Browser: 0 leagues, rankings still there | Keep the last answers on the phone, with their age |
| A3-01 high | Lost rankings are never fetched again. "Already up to date." | Test: 0 downloads | Check that the list is really there |
| A3-03 high | PC off for days (as now): the phone says all is well. | Test: six days, same message | Show when the PC last delivered |
| A3-24 high | Three test files need replacing. | Private notes | Invented files, ready |

**How much is fresh injury news worth?** REAL, regular seasons 2021 to 2025, startable players only (`results/late_inactives.json`):

| Final injury report | Did not play | 95% interval (over seasons) | n |
|---|---|---|---|
| Questionable | 26.3% | 23.8 to 29.4 | 882 |
| No entry | 0.8% | 0.7 to 0.9 | 9,893 |
| Doubtful | 99.1% | 98.0 to 100 | 105 |
| Out | 100% | - | 460 |

For 45 starting places in five leagues this means about **1.25 players a week** who looked available on Friday and did not play. Each one is a zero in a lineup
unless somebody notices. With the present 24-hour copy the app often cannot notice. The number says how often it matters, not how many wins it brings.
One caution: Sleeper asks programs to load the player list about once a day, and it is large (documented as 5 MB; third-party pages report almost 15 MB in
November 2026; found by web search, not opened). So load it by hand on game days, not on a timer.

## The eight questions
**1. Cache and refresh.** Players and injuries: 24 hours. Public trade values: 6 hours. Week: once per start. Rosters and leagues: 5 minutes, in memory only.
Rankings: checked when you open the app, at most every 30 minutes. "Refresh" on Home recalculates; it fetches rosters only if they are older than 5 minutes and
players never. One failing league out of five spoils only its own card. Quick switching between leagues and tabs always ends on the last choice.

**2. Storage.** Small: settings 1 kB, rankings under 100 kB, player list 5 MB. A backup is complete and restores completely. But a full phone, a lost database
connection or a damaged backup are not noticed (A3-05, 07, 08). Real Chromium with a full disk: the app shows the new rankings, and after a restart they are gone.
iOS: according to WebKit's own posts the 7-day deletion applies to Safari tabs, not to apps on the home screen, and the app already asks to keep its data. So use
the installed app, not a Safari tab. This could not be tested here.

**3. Service worker.** SYNTHETIC, Chromium (`results/offline.json`):

| Situation | Result |
|---|---|
| Offline after the first visit | blank screen (1 of 47 files saved) |
| Offline after the second visit | app and rankings there, leagues gone |
| Good signal | Home complete after 0.5 s |
| Weak signal (0.4 s delay, 400 kbit/s) | 5.5 s, although every file is on the phone |
| Very weak signal (1.5 s delay) | 15.5 s |
| Connected, but the website of the app does not answer | nothing after 20 s |
| New release, page reloaded three times within 10 minutes | old, old, old |
| The same when main.js has already expired in the browser | blank, blank, blank |
| Then closed and opened again | new, new, new |
| Five releases in a row | 51 saved files before, 51 after: no growth |

"Blank" means: one new and one old file met, the app did not start, and there was no message. Closing and opening the app repaired it here. Whether an iPhone does the
same with the real site was not testable: the test server has a home-made certificate, and browsers keep files from such servers differently.

**4. Privacy.** No secret, token or real league id in 99 public commits. The GitHub token leaves the phone only towards GitHub, never in a backup, a file or an
address. Problems: Pushover keys in the backup (A3-09), an alert job that would write your targets
into its log (A3-20), and three points for the owner alone (A3-24, A3-25, A3-50).

**5. Hostile names.** Ruled out. Seven kinds of code, a 140-letter word, right-to-left and stacked characters were placed in player, team, league, manager,
division, file and list names. 15 screens in two leagues: no code ran, no element was injected, no screen crashed, the names appear as plain text. Only a
140-letter word without a space stretches four screens sideways; 30 letters do not. A strict content policy would break nothing (0 violations) and is a cheap
second lock.

**6. Alerts and downloader.** The alert rule is right, and the script the app hands out equals the one in the repository. But the job never worked: REAL, 361 runs,
0 successes, median gap 121 minutes instead of 15. It also loses alerts when the push service refuses once (A3-18) and stops at the first league that fails
(A3-19). The downloader's upload is not repeated after a failure until a file changes (A3-23). No login was touched.

**7. On the phone.** 15 screens at 375x667, 390x844, 430x932 and 1280x800 (`results/usability.json`):

| Measure | Result |
|---|---|
| Sideways scrolling | none at any size |
| Content hidden by the bottom bar | none |
| Buttons and fields under 44 points | 195 of 360 (54%); none under 24 |
| Text under 12 px | 644 of 1,877 (34%) |
| Text below readable contrast | 349 of 1,877 (19%); worst: grey tags at 2.4 to 1, needed 4.5 |
| Fields without a name for screen readers | 53 of 69 |
| Offline warning on a phone with a notch | hidden behind the clock |
| Check five lineups | 10 taps, 19 screens of scrolling; 8 screens if you read only the changes |
| Read the top moves of five leagues | 5 taps, 10 screens |
| Controls visible without scrolling | 112 of 248 (45%) are in the upper third, hard to reach with one thumb |

The app has no single list for all leagues (A3-48). For five leagues that is the largest usability gap.

**8. Speed.** SYNTHETIC: 11,000 players, 5 MB, five leagues, processor slowed down (`results/performance.json`; medians of 3). An iPhone of the last years should lie
between the first and the second column (ASSUMED).

| Step | Computer | 4x slower | 6x slower | 4x, 13 MB list |
|---|---|---|---|---|
| Start until all five league cards are complete | 0.3 s | 1.5 s | 3.7 s | 3.2 s |
| First action plan opens | 0.5 s | 1.5 s | 3.0 s | 2.7 s |
| - longest freeze in it | 0.4 s | 1.1 s | 2.8 s | 2.0 s |
| All five plans open | 0.3 s | 1.2 s | 2.3 s | 1.6 s |
| Lineup | 0.1 s | 0.3 s | 0.4 s | 0.2 s |
| Free Agents | 0.1 s | 0.3 s | 0.5 s | 0.5 s |
| Trade Finder | 0.1 s | 0.1 s | 0.3 s | 0.2 s |
| Draft | 0.1 s | 0.5 s | 1.1 s | 0.4 s |
| Playoff Race in week 8, 10,000 seasons | 0.4 s | 2.1 s | 2.7 s | 1.9 s |
| - longest freeze in it | 0.3 s | 1.1 s | 1.7 s | 1.4 s |

Two real bottlenecks. **The first action plan:** 59% of its work is matching the names of your rankings with all players; the index of names is built again for
every rankings file. **The Playoff Race** in mid-season: 10,000 seasons are simulated in one piece while the screen is frozen. Everything else is quick, and memory is
no problem (8 MB after all screens, 16 MB with the long list). A start with five leagues sends 18 questions to Sleeper; the known limit is about 1,000 a minute.

## The corrections, tried out
`corrections.patch` was applied to a throwaway copy. All 215 tests there pass: the app's own 213 and two new ones that guard the service worker. The 28 defects are
gone. Same browser measurements before and after (`results/`, `results/corrected/`; SYNTHETIC):

| Situation | Today | With the patch |
|---|---|---|
| Starter ruled out, you tap Refresh | still recommended | benched |
| App left open into the next week | old week until a restart | right week at once |
| New rankings while Lineup is open | old quarterback | new quarterback |
| Sleeper fails at start | "0 leagues" | the error and "Try again" |
| Something on the screen, weak signal | 5.0 s | 0.2 s |
| Something on the screen, very weak signal | 13.8 s | 0.2 s |
| Website of the app does not answer | nothing after 20 s | 0.1 s |
| Offline after one visit | blank screen | app starts |
| New release: page reloaded three times | old, old, old | old, old, old |
| The same, main.js already expired in the browser | blank, blank, blank | old, old, old |
| Then the app is closed and opened three times | new, new, new | new, new, new |
| Rankings do not fit on the phone | no answer, gone after a restart | "Not saved" on every screen |
| Damaged backup file | accepted, then crashes at every start | refused |
| Buttons and fields under 44 points | 195 of 360 | 16 of 360 |
| Text under 12 px | 644 of 1877 | 0 of 1877 |
| Text below readable contrast | 349 | 179 |
| Screens scrolling to read five lineups | 19.1 | 20.3 |
| First action plan, work for the processor | 228 ms | 159 ms |

Not in the patch: leagues and rosters offline (A3-35), the draft room (A3-39), the playoff freeze, the alert script and the downloader (A3-17 to 23), names for screen
readers (A3-45), the smaller ones, and everything that needs your decision.

## Right, and better than expected
| What | Check |
|---|---|
| Names cannot become code; a strict content policy would pass | `browser/offline.mjs injection`, `static.test.mjs` |
| No secrets in the repository or its history | `exposure.mjs` |
| Token goes only to GitHub, in a header; not in backup, export or address | `sync.test.mjs`, `storage.test.mjs` |
| Backup and restore are complete; broken settings do not stop the app | `storage.test.mjs` |
| The app asks the phone to keep its data | js/store.js:530 |
| A new weekly file replaces the same position in place; unchanged files are not loaded again; one bad file does not cost the good ones; two syncs at once become one | `sync.test.mjs` |
| One failing league of five does not touch the others; fast switching is safe | `browser/refresh.mjs` |
| Same question asked twice at once goes out once; missing trade values never stop the app | `refresh.test.mjs` |
| Playoff Race refuses to give odds when a future week is missing | `refresh.test.mjs` |
| Alerts fire once, stay quiet, and fire again after a new drop | `companion.test.mjs` |
| Starts offline from the second visit on; saved files do not pile up | `browser/offline.mjs offline` |
| No sideways scrolling, nothing under the bottom bar, main text well readable | `browser/usability.mjs`, `static.test.mjs` |
| The app's own 213 tests pass; the alert job has read-only rights | `node --test "test/**/*.test.mjs"`, `static.test.mjs` |

## What failed or did not help
- **My suspicions that turned out wrong:** code in names, content behind the bottom bar, sideways scrolling on small phones, a growing file store, mixed-up leagues
  when switching fast.
- **A repair I had proposed and withdrew:** a two-second limit per file in the service worker. It would mix old and new files more often. The patch saves complete
  versions instead. My first version of that took over while the app
  was running, and one reload hung in the test; the present one waits until the app has been closed. A third idea, throwing an error when saving fails, broke at least 10 of the app's own tests; the patch shows a message instead.
- **Measuring errors I found and corrected:** closed sections were counted as visible (this had produced a false "742 px hidden"); the first start times were taken
  without a real reload; the first playoff timing did not simulate anything because the test season was over; a first storage test had not reached the limit; how a
  release reaches a restarted app could not be settled, because browsers treat files from a server with a home-made certificate differently.
- **Not possible here:** the live site and webkit.org are blocked, so the iOS statements rest on search excerpts of WebKit's posts
  ([storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/), [7-day rule and home-screen apps](https://bugs.webkit.org/show_bug.cgi?id=237350)).

## Limits
- Chromium, not Safari. Layout, storage and service workers follow the same standards, but an iPhone kills apps, closes databases and rounds sizes in its own way.
  Before release, check by hand on your iPhone: start in flight mode, return after a night, download the backup.
- Sleeper is blocked here. Its real answer times, limits and the true size of the player list were not measured.
- Synthetic leagues and names. They prove that a defect exists, not how often you will meet it. Only the REAL rows say how often.
- Phone speed is a computer slowed down 4 and 6 times, not a phone. Other programs were running on the test machine, so read the times as upper limits.

## Confidence
High for the 46 verified defects: each has a test or a script that shows it. Medium for how often iOS closes the database (A3-07) and for the speed numbers.
The patch: high for the logic, medium for the service worker until it has run on an iPhone.
Low for zoom and backup download on the installed iPhone app (A3-47, A3-51): suspected only.

## What to do with it
| Capability | Class | Why |
|---|---|---|
| Fresh injuries on Refresh, with their age (A3-30) | Ready for production integration review | In the patch; browser: the ruled-out starter is benched after Refresh. Lineup still needs the age line |
| Open screens follow new rankings, a new week and the right league type (A3-31, 32, 38) | Ready for production integration review | In the patch; tested in Node and in the browser |
| Honest status: lost rankings, PC off, failed checks, true age, errors with a retry (A3-01 to 04, 06, 11, 12, 33) | Ready for production integration review | In the patch; tested |
| Safe saving and restoring (A3-05, 07, 08, 53) | Ready for production integration review | In the patch; tested, also with a full disk in the browser |
| Readable, thumb-sized controls (A3-41 to 44, 46, 54) | Ready for production integration review | In the patch, CSS only. It changes the look, so see it once on your phone |
| Start from the phone, complete versions (A3-34, 36, 37) | Promising but requires further validation | In the patch and measured in Chromium. Try it on the iPhone first: a faulty service worker can lock you into an old version |
| Leagues and rosters offline, with their age (A3-35) | Promising but requires further validation | Not built. Needs new stored data |
| No freezes (A3-49) | Promising but requires further validation | The patch builds the name index once: 228 ms of work become 159 ms. The Playoff Race still needs a background worker |
| One "This week" list for all leagues (A3-48) | Promising but requires further validation | Workstream K tests designs |
| Strict content policy (A3-50) | Promising but requires further validation | 0 violations in Chromium; check in Safari |
| Test files and git account (A3-24, 25) | Requires an owner decision | Replace the files in any case; the rest is in the private notes |
| Alerts from the PC at home (A3-22) | Requires an owner decision | Needs a PC that is on, and your wish to be disturbed |
| Alerts on GitHub's schedule (A3-20, 22) | Not recommended | 0 of 361 runs worked; about two hours between runs; public log |
| True size and speed of Sleeper's answers | Blocked by data availability | Sleeper cannot be reached from here; measure once on the iPhone |

**Order.** (1) Replace the three test files (A3-24); it takes no design. (2) From the patch: wrong advice (A3-30, 31, 32, 38). (3) From the patch: status, saving
and errors. (4) From the patch: CSS. (5) The service worker, tried on the iPhone, then A3-35. (6) A3-39 before the first draft of 2027. (7) The rest when the code is
touched anyway.

## Reproduce
From the repository root. Nothing here contacts Sleeper, the rankings provider or the live site.
```bash
node --test "research/ffcc-2027/a-audit/platform/*.test.mjs"                       # 78 tests, 10 seconds, nothing outside the repository
FFCC_EXPECT_FIXED=A3-30,A3-32 node --test "research/ffcc-2027/a-audit/platform/*.test.mjs"   # after a repair: these must now pass
bash research/ffcc-2027/a-audit/platform/corrections.sh            # tries corrections.patch in a throwaway copy; add "browser" for results/corrected/
node research/ffcc-2027/a-audit/platform/browser/refresh.mjs       # results/refresh.json      (needs the preinstalled Playwright, like all browser scripts)
node research/ffcc-2027/a-audit/platform/browser/offline.mjs       # results/offline.json, storage.json, injection.json
node research/ffcc-2027/a-audit/platform/browser/usability.mjs     # results/usability.json; pictures in /tmp/a-platform/shots
node research/ffcc-2027/a-audit/platform/browser/performance.mjs   # results/performance.json
node research/ffcc-2027/a-audit/platform/exposure.mjs --github     # results/exposure.json     (counts only)
/home/user/ffcc-venv/bin/python -W ignore research/ffcc-2027/a-audit/platform/late_inactives.py && node research/ffcc-2027/a-audit/platform/calendar_fallback.mjs   # REAL; needs $FFCC_DATA
```
