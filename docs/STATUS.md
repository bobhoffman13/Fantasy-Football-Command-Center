# Status

Updated 2026-12-17. Newest facts only; history is in git.

## Now
- Imported from GitHub on 2026-12-17 at `main` (Merge pull request #13: Roster Rank tab). 95 of 95 tests pass locally (`node --test "test/**/*.test.mjs"`).
- Published at https://bobhoffman13.github.io/Fantasy-Football-Command-Center/ by GitHub Pages; **every push to main goes live**.
- Until now worked on in cloud sessions from the phone (claude.ai/code). From here the desktop session is the lead; cloud sessions should no longer change it.

## Approved scope
None yet.

## Delivered
- Up to 2026-12-12, before the import: everything listed in `docs/PROJECT.md` under "What it does today".

## Next
1. Lead: read the code and tests, then propose a roadmap to the owner once.

## Waiting for the owner
- Push the import commit (docs/, start section in CLAUDE.md, check workflow, .gitignore lines) to main? No app code changes, but a push to main republishes the site. Recommendation: yes.
- The open questions in `docs/PROJECT.md`.

## Waiting for AI Mode
- [ ] A browser check of the app (static server on port 8080 plus Playwright at phone size): that the screens load against the live Sleeper API.

## How it fits together
`index.html` loads `js/main.js`; `js/router.js` switches the views in `js/views/`; logic in `js/lib/` (tested in `test/`); Sleeper and FantasyCalc
calls in `js/api/`; storage in `js/store.js` and `js/lib/idb.js`. `companion/` is the separate alert script.
