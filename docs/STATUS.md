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
- Progress: started 2026-12-17.

## Delivered
- Up to 2026-12-12, before the import: everything listed in `docs/PROJECT.md` under "What it does today".

## Next
1. Work through A, B, C (see Approved scope).

## Roadmap detail
- **A. Housekeeping (small, now):** merge PR #3 (TE premium; merges cleanly into main, 99/99 tests pass on the merge, checked 2026-12-17); delete the five fully merged `claude/` branches; decide the Waiver Alerts workflow.
- **B. Safe to push during the fantasy playoffs:** a Playwright smoke test that opens every tab at phone size against recorded Sleeper/FantasyCalc responses (no live API), run before every push to main; unit tests for the untested logic that drives decisions (`actionplan`, `match`, `tradevalue`, `playoffsim`, `csv`).
- **C. Offseason (January on):** season rollover to 2027 (renewed leagues get new IDs; the calendar guess in `js/api/sleeper.js` decides the season), then dynasty/rookie-draft work. Needs the owner's input on what they use in the offseason.

## Waiting for the owner
- Waiver Alerts schedule back on? (currently disabled_manually)
- D (proposal, not approved): daily automatic download of PlayerProfiler weekly rankings into the app. Needs decisions on credentials, where it runs and keeping the paid data out of the public repo.
- The open questions in `docs/PROJECT.md`.

## Waiting for AI Mode
- [ ] A browser check of the app (static server on port 8080 plus Playwright at phone size): that the screens load against the live Sleeper API.

## How it fits together
`index.html` loads `js/main.js`; `js/router.js` switches the views in `js/views/`; logic in `js/lib/` (tested in `test/`); Sleeper and FantasyCalc
calls in `js/api/`; storage in `js/store.js` and `js/lib/idb.js`. `companion/` is the separate alert script.
