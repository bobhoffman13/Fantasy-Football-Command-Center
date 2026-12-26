# Status

Updated 2026-12-17. Newest facts only; history is in git.

## Now
- Imported from GitHub on 2026-12-17; the import commit `a4dcc47` is on origin/main (already published). 95 of 95 tests pass locally (`node --test "test/**/*.test.mjs"`).
- Published at https://bobhoffman13.github.io/Fantasy-Football-Command-Center/ by GitHub Pages; **every push to main goes live**.
- Until now worked on in cloud sessions from the phone (claude.ai/code). From here the desktop session is the lead; cloud sessions should no longer change it.

## Approved scope
Approved by the owner on 2026-12-17: roadmap phases A, B and C as listed below.
- **A. Housekeeping:** merge PR #3 (TE premium) to main (a release; approved), delete the five fully merged `claude/` branches. Not included: switching the Waiver Alerts schedule back on (owner has not answered).
- **B. Safe pushes:** Playwright smoke test of every tab at phone size against recorded API responses; unit tests for `actionplan`, `match`, `tradevalue`, `playoffsim`, `csv`.
- **C. Offseason:** season rollover to 2027. The dynasty/rookie-draft part needs the owner's input on offseason use before anything is built.
- **D. Rankings downloader** (owner's request 2026-12-17, after being told of the PlayerProfiler terms; personal use with their own paid login): a daily job on the PC logs in with a hidden browser and saves half-PPR weekly QB/Flex/DST/K files Wednesday–Sunday every day, and checks dynasty rankings (half PPR, Superflex, TE premium) once a week, keeping them only when they changed. Files to a local folder, never to the public repo. Phone sync approved 2026-12-17 ("send the files to the app"): PC pushes to the private repo `bobhoffman13/ffcc-rankings-data` (created 2026-12-17, clone at `~/.local/share/ffcc-rankings/data-repo`); the app reads it with a read-only token kept on the phone only.
- Progress 2026-12-17: A done except the release (5 merged branches deleted; PR #3 merged into `lead/roadmap`). B built: 97 new unit tests (196/196 pass), browser smoke test `test/smoke/` running in CI (GitHub runners) on pushes to `main` and `lead/**`. C built: season rollover (`js/lib/rollover.js`, Home card). Fixed on the way: Home action plan ignored weekly projections.
- Smoke test green in CI on `8d3e99d` (run 50197431206, 22 screens, screenshots checked).
- Next: then one release of `lead/roadmap` to main (needs the owner's yes). Dynasty/rookie-draft part of C waits for the owner's input.

## Delivered
- 2026-12-20 (PC job only, owner's yes): weekly download on Sundays three times (about 7:15, 8:15, 9:15), other days once; only failed runs count towards the 3-a-day limit. The job's clone runs branch `lead/next` until the next release to main; then switch it back to `main`. Reason: on 2026-12-20 QB/Flex changed between 7:14 and 8:35.
- 2026-12-18 release `7356383`: Setup → Automatic rankings; the app picks up the PC's daily PlayerProfiler files. Verified: CI green, Pages built, live files identical to the release, card opens on the live site in a fresh browser without errors. Owner confirmed on 2026-12-18 that the sync works on their phone with the real token (the token expires; GitHub then refuses it and Setup shows the error).
- 2026-12-17 release `8ae1df1`: TE premium on weekly projections in TE-premium leagues; Home plan uses this week's projections; 2027 season switch with settings carried over; 196 tests and a browser check in CI. Owner needed: twice (roadmap yes, release yes).
- Up to 2026-12-12, before the import: everything listed in `docs/PROJECT.md` under "What it does today".

## Next
1. See Approved scope "Next".

## Roadmap detail
- **A. Housekeeping (small, now):** merge PR #3 (TE premium; merges cleanly into main, 99/99 tests pass on the merge, checked 2026-12-17); delete the five fully merged `claude/` branches; decide the Waiver Alerts workflow.
- **B. Safe to push during the fantasy playoffs:** a Playwright smoke test that opens every tab at phone size against recorded Sleeper/FantasyCalc responses (no live API), run before every push to main; unit tests for the untested logic that drives decisions (`actionplan`, `match`, `tradevalue`, `playoffsim`, `csv`).
- **C. Offseason (January on):** season rollover to 2027 (renewed leagues get new IDs; the calendar guess in `js/api/sleeper.js` decides the season), then dynasty/rookie-draft work. Needs the owner's input on what they use in the offseason.

## Waiting for the owner
- Research lab roadmap (see below): which parts, if any? Recommended first: the lead reviews the repairs patch against main, so it can ship before the January renewals.
- Phone, once: set each dynasty league's Ranking profile to "PlayerProfiler Dynasty (automatic)" if it still says "Default (legacy dynasty)" (owner's dynasty rankings were in the legacy slot, 64 days old).
- Fix the Lineup START/SIT pairing quirk (see Findings)? Offered 2026-12-17.
- Dynasty/rookie draft (rest of C): what do you use in the offseason?
- Waiver Alerts schedule back on? (currently disabled_manually)
- The open questions in `docs/PROJECT.md`.

## Cloud work during the power outage (2026-12-20 to 12-25), checked 2026-12-26
- **Research lab**: branch `claude/brave-babbage-i9qtct` (515079e, 2026-12-23, 39 commits ahead of main, no PR), and an earlier `research/ffcc-2027-intelligence-lab` (3561c72, 12-22). Almost all of it is under `research/ffcc-2027/` (SUMMARY.md, ROADMAP.md, HANDOFF.md). The branch also edits `docs/STATUS.md`, `tools/rankings-fetch/*` and `test/rankings-fetch.test.mjs`. **Proposal only**: not reviewed by the lead, not merged.
- The lab's claims: 111 defects, with patches for 88 (league settings lost at renewal; Home hides inactive starters; superflex without a QB file). Its roadmap is about 30 h, starting with three small January releases. Before any of it is adopted, the repairs patch has to be checked against the current main.
- The lab's step 1a says three old test fixtures in the public repo contain private notes (`test/fixtures/*.csv`, not checked yet).
- The planning brief for ChatGPT was rewritten on 2026-12-26 and given to the owner as a file; it is not in the repo.

## Findings (not approved, proposals)
- Lineup "Changes to make" pairs START/SIT oddly when several slots shift (smoke screenshot: "START Kayshon Boutte (6.6) / SIT Rhamondre Stevenson (19.0), -12.4 points"); the suggested lineup itself is right. `pairLineupChanges` in `js/lib/lineup.js`.
- Dynasty ranking "Audric Estimé" does not match Sleeper (accent in the name).
- Home plan: a position may be flagged as a need when no opponent has a Lifetime Value there (`genPositionalWeakness`, reported by the test agent, unverified).

## Waiting for AI Mode
Nothing.

## How it fits together
`index.html` loads `js/main.js`; `js/router.js` switches the views in `js/views/`; logic in `js/lib/` (tested in `test/`); Sleeper and FantasyCalc
calls in `js/api/`; storage in `js/store.js` and `js/lib/idb.js`. `companion/` is the separate alert script.
