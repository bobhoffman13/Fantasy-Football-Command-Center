# Fantasy Football Command Center

Imported 2026-12-17 into the computer's setup from the existing GitHub repository (80 commits, built from June 2026 in cloud sessions from the phone).
Written from what the code and README show; the owner has not yet said what it should become next.

## Purpose
A mobile-first, single-user web app for managing all of the owner's Sleeper fantasy football leagues in one place, with the owner's own player
rankings (CSV) laid over every roster, free agent and lineup decision.

## What it does today
- Connects to a Sleeper account (public Sleeper API, no login) and lists the leagues; each league marked dynasty/redraft and commish.
- Ranking profiles from uploaded CSVs, assigned per league; weekly projection files, with TE premium. The PC downloads the owner's lists on a schedule and the phone syncs them (`tools/rankings-fetch/`).
- Built, waiting for release (STATUS.md, J): how current each list is, advice that waits when a list is too old, and a refresh from the phone.
- Views: home action plan, overview, matchup, lineup optimizer, free agents, waivers, targets, trade finder (FantasyCalc values),
  roster rank (weakest 10 vs best 10 free agents), playoff race and simulation, commish tools, draft.
- Installable on the iPhone as a PWA (service worker, manifest).
- Companion: `companion/ffcc-alerts.mjs` sends Pushover alerts for highly ranked free agents; can run as a scheduled GitHub Action.

## Technology
Plain static HTML, CSS and JavaScript modules, no build step, no dependencies, no backend. Tests: Node's built-in test runner.
Runs on: the owner's iPhone in Safari, published by GitHub Pages from `main`. Data: kept in the browser (IndexedDB/localStorage) on the phone;
nothing on a server. Private: the Pushover keys in the companion config, which is git-ignored and reaches GitHub only as an Actions secret.
Costs or accounts: none known (GitHub Pages free; a Pushover account only for the alerts).

## Decisions
| Date | Decision | Why |
|---|---|---|
| 2026-12-17 | Imported as a desktop project, folder `~/code/Fantasy-Football-Command-Center` | Owner's request, same setup as the other projects |

## Open questions
- What should come next? The lead proposes a roadmap after reading the code; nothing is approved yet.
- The repository is public. GitHub Pages on a free account needs that; private would need a paid plan or another host. Recommendation: keep it public, no secrets in it.
- The scheduled Waiver Alerts workflow is switched off (disabled manually). Wanted again?
- Open pull request #3 (TE premium, October): not merged, merges cleanly, tests pass. The five other `claude/` branches are fully merged. See roadmap phase A in STATUS.md.
