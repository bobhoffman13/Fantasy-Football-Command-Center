# Status

Updated 2026-12-26. Newest facts only; history is in git. **The newest status is on branch `lead/repairs`** (built on `lead/next`).

## Now
- Live: `main` = `7356383` (unchanged since 2026-12-18, verified 2026-12-26). Published by GitHub Pages; **every push to main goes live**.
- Owner's product decisions (21 points) and the standing authorization of 2026-12-26 are kept PRIVATE in the project's Claude memory
  (`ffcc-product-decisions`, `ffcc-standing-authorization`); never copy them into this public repo.
- Release candidates, in order (none approved yet):
  1. `lead/invented-tests` `2b3e1dc`: three paid PlayerProfiler exports in `test/fixtures` replaced by invented files, plus a guard test. 214/214 pass.
  2. `lead/repairs` (on top of 1; head named by `git log -1 lead/repairs`): the research lab's repairs.patch with its regression tests, the lead's own
     renewal tests, the downloader's no-network fix (PC job not updated), and two more repairs: backups leave the Pushover keys out (A3-09), fixtures
     declared synthetic (A3-24), and `e45a3d0`: the repairs after the independent review (no blocker; 6 findings fixed, each with a test that fails
     before it: old weekly file hid ruled-out starters; healthy players missing from the file shown as empty slots; Cautious mode said "cannot play";
     unreadable stored lists could be overwritten; damaged backup could hang the start; one short rankings file stopped the sync for good; player list
     retried on every screen). Not fixed (low): a stale K/DST file makes the whole weekly set count as old (`mergeWeeklySet` week); `loadError`
     after a Setup connect; Home's "N new leagues" count after a failed load; `importBackup` toast after a failed write; playoffsim prior weeks 3→6
     is a modelling choice for the numbers review.
     `8d641c9`: repairs after the second review (team-name aliases such as JAC/JAX when matching the file; a held rankings file is remembered even
     when a later file fails; the last-check time moves on when only held files are left; clearer swap title). Each has a test that fails before it.
     Kept on purpose: a file with no team column keeps the old "cannot score" wording. Not fixed (narrow): a save that races a just-recovered read
     could add a duplicate automatic profile. Untested by unit tests: the start-up try/catch in `main.js` and the 10-minute player-list retry.
     441 tests: 415 pass, 0 fail, 2 skipped (they need pickups.patch), 24 todo (known open defects, `test/audit/defect.mjs`).
     The same audit tests on the unrepaired app: 128 fail, covering 90 defects. Smoke test passes on `8d641c9`.
     Browser before/after (synthetic, a starter ruled out on Sunday, on `8d641c9`): before, Home never names him; after, it is the first line.
     Real iPhone not tried.
- Prototype, not a release candidate: `lead/history` `3ff19e1` (from main): history archive design (`docs/HISTORY.md`), snapshot/job/dated reader in
  `tools/history`, 7 tests on invented data, 219/219 pass. Not scheduled; turning it on needs the owner.
- Reviews done (private, `reviews/`): B numbers (most headline claims unsupported or smaller), A trade script (not fit to show yet: injured-reserve
  players count as zero for the giver and healthy for the taker in the offseason view; 19 of 26 proposals involve one), C earlier research branch
  (nothing to merge).
- Private working files (outside every repo): `~/.local/share/ffcc-private/` (`lab/` read-only research worktree, `reviews/`, `evidence/`).

## Approved scope
- **E. Repair and foundation sprint** (owner, 2026-12-26, standing authorization for reversible work on branches; details in the private memory):
  reconcile state; ops and privacy review; P0 renewal and inactive-starter repairs; P1 correctness (all 111 research defects reconciled);
  the two unfinished research reviews (A trade script, B numbers); offseason foundation (history snapshots, dynasty/trade prototypes, synthetic data only,
  no live collection); comparing the three UI prototypes. Not included without the owner: releases, history rewrite, credentials, spending,
  new providers or live jobs, schedule or notification changes, creative direction. The research roadmap itself is not approved.
  Progress 2026-12-26: reconciliation, ops/privacy review, release candidates 1 and 2, reviews A, B and C, history prototype (all above).
  Open defects: 24 todo plus A1-18 (kick-off times, needs a data source). Trade engine (7) waits for the trade-pages decision; alerts (5) for the
  alerts decision; offline.patch (A3-35/36) needs a real iPhone first. Two code reviews done and repaired (`8d641c9`).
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

## Operations check 2026-12-26 (read-only)
- Rankings timer enabled, next 07:14. Last successful download 2026-12-20 08:35 (QB, Flex, dynasty); the private data repo is in sync with it.
  PC off 12-20 to 12-25. On 12-25 the first three runs after boot failed with `ERR_NAME_NOT_RESOLVED` (network not up yet) and used the day's 3 tries,
  so no weekly files since 12-20. Defect in D: a network-down failure should not count as a try (fix prepared, not deployed to the PC job).
- Waiver Alerts workflow: still `disabled_manually`. CI `check` green on lead/next. Rankings files are kept in the private repo; local dated folders only on the PC.

## Privacy finding 2026-12-26
- `test/fixtures/{qb,flex}-week1-half.csv` and `dst-week12-half.csv` were real PlayerProfiler weekly exports (paid, licensed content: projections, Vegas totals, snap share).
  Public on `main` since 2026-09-09 / 2026-11-25, still in git history. No credentials, tokens or personal data in them.
  Remedy prepared: release candidate 1. Removing them from history (rewrite of a public repo) is the owner's decision.

## Findings (not approved, proposals)
- Lineup "Changes to make" pairs START/SIT oddly when several slots shift (smoke screenshot: "START Kayshon Boutte (6.6) / SIT Rhamondre Stevenson (19.0), -12.4 points"); the suggested lineup itself is right. `pairLineupChanges` in `js/lib/lineup.js`.
- Dynasty ranking "Audric Estimé" does not match Sleeper (accent in the name).
- Home plan: a position may be flagged as a need when no opponent has a Lifetime Value there (`genPositionalWeakness`, reported by the test agent, unverified).

## Waiting for AI Mode
Nothing.

## How it fits together
`index.html` loads `js/main.js`; `js/router.js` switches the views in `js/views/`; logic in `js/lib/` (tested in `test/`); Sleeper and FantasyCalc
calls in `js/api/`; storage in `js/store.js` and `js/lib/idb.js`. `companion/` is the separate alert script.
