# One tested repair set for the app

Three auditors worked independently and each delivered a patch. They overlapped. This directory holds the merged result.
Nothing here has been applied to the app.

```bash
node research/ffcc-2027/a-audit/combined/prove.mjs             # repairs and offline on a throwaway copy, all checks (about 15 s)
node research/ffcc-2027/a-audit/combined/prove.mjs --repairs   # the repairs alone
node research/ffcc-2027/a-audit/combined/prove.mjs --pickups   # the repairs and the free player on Home
bash research/ffcc-2027/a-audit/combined/steps.sh lead/next    # all release steps in order on a throwaway clone, with the test counts after each (or: main)
```

Last proof (2026-12-23, `results/proof.json`): app tests 215 of 215, core audit 38 of 38, decisions audit 63 of 63, platform audit 78 of 78, reviews 25 of 25.
With the free player on Home (`results/proof-pickups.json`): 219, 38, 63, 77 and 27, none failed.
For a repaired defect the check demands the right behaviour. For a defect that is left open it demands that the defect is still there.

In a real browser (`bash research/ffcc-2027/a-audit/combined/browser.sh`, synthetic leagues, Sunday morning, a starting back has just been ruled out):
today Home lists "Upgrade at QB" first and never names him. With the repairs the first four lines name the four starters who cannot play, and who
replaces them. All 15 screens open without an error and without sideways scrolling, before and after. Picture: `results/before-after.jpg`.

**Untidy leagues** (`bash research/ffcc-2027/a-audit/combined/states.sh`, about a minute): twenty states of real life, from a renewed league without a draft to a team without an owner, through all 15 screens, before and after. No crash and no odd word.

**Real leagues** (`real-leagues.mjs`, seven minutes): 105 whole football leagues from other projects' public test files, 6 to 16 teams, dynasty, keeper and redraft, some with defensive players, through all 15 screens of the repaired app. 1,575 visits, no crash, no empty screen.
Record and rank on Home were the same as in my own calculation in all 96 leagues with games; 62 finished ones say "Season over", 9 without games "No games yet". The one odd word was a team's name. Today's app does not crash on them either, but it tells 41 of the 62 finished leagues and 6 that have not started "In playoff spot". The leagues hold real names and stay outside the repository. Weekly results and drafts were invented.
What every screen said is written to `/tmp/ffcc-states`; read it, the sentences are the test. That is how A2-57 to A2-59 were found.

## The three patches, in this order
| Patch | What it does | Before release |
|---|---|---|
| `repairs.patch` | Repairs the two critical defects on Home (a starter who cannot play is named; Refresh fetches injury news), settings that got lost when a league renews, the Superflex advice without a quarterback file, wrong play-off odds, cut lists that dropped stars, trade pages, error screens, storage and rankings updates | Review and merge as usual. Look at the phone once: buttons and links grow to 44 points |
| `pickups.patch` | Redraft leagues only: Home names one free player who would start for you this week, whom he replaces, about how many points he brings and whom to drop. From one point a week on, one player a week | After the repairs. Worth about 0.4 wins a season in both redraft leagues together (SYNTHETIC rosters, REAL points). In 268 of 880 invented redraft team-weeks a free player adds two points or more; Home then names the best one in 100%, with the repairs alone in 1% (`review/6/home-pickup.mjs`) |
| `offline.patch` | New `sw.js`: the app opens from the phone without a connection. A new version is saved only when all its files belong together | **Not in January.** Best after the leagues themselves can be opened without a connection; alone it saves about a second at the start. **Try on a real iPhone first**, it was tested in Chromium only. A new version takes over after the app has been closed. The app test names the new `VERSION` whenever a file changes. After the release run `check-release.mjs` |

Apply on a branch with `git apply --3way research/ffcc-2027/a-audit/combined/repairs.patch`, run the app's tests, then the same for `pickups.patch`.
`offline.patch` comes last. After it one test asks for a new `VERSION` in `sw.js` and names it, and again at every later change of a file.

**In the same commit, move the tests that prove the repairs into the app:** `node research/ffcc-2027/a-audit/combined/move-tests.mjs .` writes `test/audit` and
`test/shared` (0.3 MB, invented players only). The app then runs 419 tests in about 13 seconds instead of 213, with `pickups.patch` 425, with `offline.patch` 427.
26 of them are marked "todo": known defects that are not repaired (23 after `offline.patch`). They do not make a run fail. Without this step 24 of 27 repaired files could be put back
to today's version without any test failing; with it none of 30 can (`guard.mjs`). Known defects that stay open are listed at the top of `test/audit/defect.mjs`.

**After the release:** `node research/ffcc-2027/a-audit/combined/check-release.mjs <address of the site>` compares the published files with the fingerprint the phones expect.
If an old file is still being served, phones keep the old version and try again at the next start (`half-release.mjs`, real Chromium).

## How overlaps were settled
| Point | Decision |
|---|---|
| League type (A2, A3-38) | One function, `leagueTypeOf()`: your own choice, then Sleeper's league type, then the name |
| Refresh (A2-30, A3-30) | The platform version: rosters every time, the player list when it is older than 10 minutes. Sleeper asks for about one download a day, so this stays a button, never a timer |
| Season change (A1-01) together with "Sleeper did not answer" (A3-33) | While last season's leagues are missing, the app offers nothing. At the next start it offers the change and every setting comes along (checked) |
| Tight end premium (A1-09) against a check of the decisions audit | The same weekly file must give the same numbers whether it is the default or picked by name. A file that belongs to one league only is used as it is |
| Draft room (A2-22, A3-39) | Goes live by itself, and now also says when the connection is gone (added during the merge) |

## What the independent software review changed
The first merged version had faults of its own. All are repaired and tested in `review.test.mjs`, which fails on that first version.
| Found | Now |
|---|---|
| With a position's weekly file missing, Home told the owner to bench a star for a backup quarterback, and Lineup benched the second quarterback in Superflex | Starters at that position keep their spot, and Home asks for the missing file |
| On Tuesday Home asked for last week's file | Home, Lineup and Roster Rank use one rule for the week (`lineupWeek`) |
| Two starters in slots of the same name, both unable to play: only one was named | Each gets a line |
| Settings the owner had removed this season came back once | A league with settings of its own takes nothing over at the first start |
| "Not saved" disappeared when another, smaller list fitted | Each list keeps its own flag |
| Home and Lineup paired the same changes differently | One pairing rule |
| Mike no longer matched Michael when the file had no team | Six common short forms are known |
| "Failed to fetch" at every return to the app | Plain words, once a day |

**Second look, at the corrected version.** Nine more, tested in `review.test.mjs` and `running.test.mjs`; all nine fail on the version before.
| Found | Now |
|---|---|
| The owner connects another season while an old question to Sleeper is still open: the late answer overwrote the new season | A late answer is dropped |
| Back after three days: a starter ruled out meanwhile was not named until Refresh | A plan older than ten minutes, or older than the player list, is calculated again. The old one stays on screen meanwhile |
| Refresh without a connection deleted the plan and emptied Lineup | The plan stays, shows the true age of the rosters and says that Sleeper cannot be reached |
| One old file served during a release stayed on the phone for good | The service worker compares the files with their fingerprint and saves nothing if they do not belong together |
| A starter ruled out at a position without a weekly file was not named | He is named, with the best replacement by season rank |
| An expired GitHub key was announced once and never again | Once a day |
| A quarterback who may also play tight end made the tight end file look present | Only the position in the file counts |
| Twenty kickers listed in a league without a kicker | Only where the league starts one |
| "This year is gone" counted one game a week in leagues that play two (median game) | Counts both: 1.7% of the teams told so still got in, before 4.3% (SYNTHETIC, 3,000 seasons) |

**Third look, by the reviewer of data reliability** (`review/5-data-privacy.md`, rows 17 to 19). Answers that arrive but lie. Tested in `review.test.mjs` and
`running.test.mjs`; the reviewer's own attacks (`review/5/attack-app.mjs`, scenes 1 to 5 and 10) now end harmlessly.
| Found | Now |
|---|---|
| Sleeper sends an empty or half player list: "Fill your empty QB slot", for up to a day | A list more than a fifth smaller than the last one is not taken. The old one stays, with its true age. After three days a shorter list is believed |
| `null` or `[]` for a league's rosters or for the league list: "0 leagues", "No team found" | No answer. The last good answer stays, or the screen says that Sleeper sent an empty list |
| A rankings file arrives with 60 of 230 rows, and the full one an hour later is ignored | The rows are compared with the number the PC counted. A file that is cut off, or less than half as long as the last one, is not used, is named and is fetched again |
| FantasyCalc renames a field or turns the order around: six wrong "sell high" names | Prices that do not look like prices give no tags, and the page says so |
| FantasyCalc is asked at every start of the app | Its answer stays on the phone for six hours. Its name is now a link |

Not covered: the checksum itself is not compared, only the number of rows. A file with the right number of rows and wrong content still gets in.

**Left as it is:** a league where the owner already repaired one lost setting by hand does not get the others back. Nobody can tell a removed setting from a lost one. Setup shows what is missing.

## Six tests of the app change on purpose
| Test | Old expectation | New expectation | Evidence |
|---|---|---|---|
| `actionplan.test.mjs` (3 places) | Two games back late in the season means "rebuild" | Only when too far back for the games that are left | 13.0% of the teams told so still reached the play-offs; with the new rule 1.2% (the reviewer's seasons: 15.8% and 1.7%) |
| `lineup-pickups`, `rosterrank` (2 places) | A player without a rank is the worst and is cut first | No rank means missing from the file; never offered as a cut | Cut lists named stars |
| `rosterrank` (1 place) | A Superflex league needs one quarterback | It needs two | Second quarterbacks were offered as cuts |

`playoffsim.test.mjs` has two new numbers because the odds now lean less on three weeks of scores.

## Not repaired here
- Need a design or an owner's decision: A2-08, A2-19, A2-20, A2-21, A2-26, A2-27, A2-28, A2-50.
- Platform defects without a tested repair: see `platform/REPORT.md` (offline leagues A3-35, alerts A3-22, A3-24, A3-25 and A3-50 for the owner alone, others of lower weight).
- Three files in `test/fixtures` are replaced by `core/invented-fixtures.mjs`. That is a separate, small release and comes first.
