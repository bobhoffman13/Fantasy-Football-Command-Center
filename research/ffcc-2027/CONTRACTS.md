# Lab rules and interfaces

Read this before touching anything. It applies to every workstream and every reviewer.

## Safety (the repository is PUBLIC)
- Work only inside `research/ffcc-2027/`. Never edit the app (`js/`, `css/`, `test/`, `docs/`, `.github/`, ...).
- Never commit or push from a workstream; the principal investigator (PI) does that.
- Never write into the repository: raw datasets, per-player consensus rankings or projections, provider content,
  credentials, real league/manager/owner information, or text from the owner's private brief.
  Aggregated statistics derived from public data are fine (cite the source). Player-level examples from
  public NFL box scores are fine in moderation; player-level expert rankings are not.
- Synthetic players, teams and managers only (`shared/js/fixtures.mjs`) in fixtures and demos.
- Do not contact any provider, log in anywhere, or widen existing automation.

## Honesty
- Label every number REAL (historical data, out-of-sample or descriptive), SYNTHETIC (simulated world) or ASSUMED.
- Every REAL comparison needs: chronological split, a simple baseline, n, and a confidence interval that resamples
  whole seasons or players, not rows. State when there are only 5 to 7 independent seasons.
- A negative result is a full result. Say plainly when the sophisticated version does not beat the simple one.
- A synthetic win only shows the method works in a world built like its assumptions. Never call that validation.
- Consensus values here come from expert rankings (FantasyPros via DynastyProcess), not from real trades.

## Picking up existing work
Several directories hold code and results from an earlier session that was cut off before its reports were written.
Read your directory first. Reuse what is sound, rerun every headline number before you rely on it, fix what is wrong and
say what you changed. Do not start again from zero, and do not trust a results file just because it exists.

## Checkpoints
A usage limit can stop everyone without warning. Write files as you go, start `REPORT.md` early and keep it true. Keep
tests passing. The PI commits what is on disk about every 20 minutes. Edit only your own directory.

## Network
Reachable: GitHub (git reads, release files, raw files), PyPI, npm. Blocked: Sleeper, FantasyCalc, PlayerProfiler,
KeepTradeCut, FantasyPros and most other sites. For documentation and public pages use the WebSearch tool, and the
`web-fetch` agent for a single page. Never log in, never bypass a block, never scrape a site whose terms forbid it.

## Data (outside the repository, in `$FFCC_DATA`, default `/home/claude/data`)
`shared/py/ffdata.py`: `player_weeks()`, `ecr()`, `snapshot_before()`, `weekly_ecr()`, `dp_values()`, `dp_picks()`,
`games()`, `ids()`, `cluster_bootstrap()`. Read its header for two leakage traps. Extra raw files: `nflverse/`
(snap_counts, injuries, roster, roster_weekly, depth_charts, combine, draft_picks, games, contracts) and
`ffo/ep_weekly_YYYY.parquet` (expected fantasy points). Coverage: stats 1999 to 2026 week 15; consensus Dec 2019 to
Dec 18 2026; dated dynasty player and pick values Apr 2020 to Dec 2026. The 2026 season is incomplete.

Data traps found so far:
- `dp_picks()` is a FORMULA, not a market: each future year is the previous one times 0.8, and exact slots glitch every
  February. Never use it as evidence of trade prices, discounts or seasonality. Use `shared/params/picks.json`.
- About 28 players were renamed or changed `fp_id` around their NFL Draft. Join dated consensus by id and name
  (`c-picks/rookie_window.py link()`), or they look worthless afterwards.

- `dp_values()` changes method between the 2021-04-23 and 2021-05-12 snapshots (its earlier 2QB column is modelled from the
  1QB page). For Superflex value CHANGES use `sf_values()`, the raw superflex page, 2020-10-16 to 2026-12-18.

- `weekly_ecr()` dates are UTC: the snapshot is really Thursday evening New York time, before Friday's injury designations.
  Sunday-morning snapshots (2021 on) come from `e-models/weekly/extract_weekly_history.py` (output stays outside the repository).
  The weekly RB/WR/TE pages rank for FULL PPR, not half-PPR.

## Real leagues (outside the repository, `shared/py/realleagues.py`)
Real trades, winning bids, weekly line-ups, standings and drafts of 1,838 public dynasty league-seasons (2019 to May 2021, CC0), plus
Underdog best-ball drafts for 2021 and 2022. Read the header for traps. Functions: `leagues()`, `trades()` (one row per asset moved),
`consensus_at(dates, fp_ids, 'sf' | '1qb')` (what experts thought that day), `bids()`, `starters(year)`, `standings()`, `drafts()`, `best_ball(year)`.
- Never write league names, franchise names, league ids or franchise ids into the repository, and never single out one manager. Aggregates only.
- Those leagues are full PPR, mostly 12 teams, and run by one operator with paying members. Say so when you generalise.
- Orientation bias: if you call the side with the higher consensus value "the star side", noise makes it look overpaid by construction. Orient
  a trade by something that does not depend on the values (asset count, a coin flip), or model the noise.
- Rejected trades and losing bids are not in the archive. Never infer them.

## Shared JavaScript (plain ES modules, no dependencies, runs in the browser and in Node 22)
- `shared/js/league.mjs`: `PRESETS` (3 dynasty + 2 redraft, Sleeper-shaped), `startingSlots`, `activeRosterLimit`,
  `leaguePpg(player, league)` (adds PPR difference and TE premium exactly once), `isSuperflex`, `tePremiumOf`.
- `shared/js/lineup.mjs`: `optimalLineup(players, slots, valueOf)` (provably exact), `makeLineupScorer` (fast total).
- `shared/js/fixtures.mjs`: `makeUniverse({seed})`, `makeLeague(presetKey, {seed})` -> `{league, universe, teams,
  freeAgents, season}`, `validateLeague()`, `marketValue(player, league)`, `ARCHETYPES`.
  Player: `{id,name,pos,positions,team,bye,age,exp,posRank,ppg,recPerGame,sdWeek,seasonSd,pActive,market:{oneQb,superflex},truth:{ppg}}`.
  `ppg` = projected half-PPR points per game WITHOUT TE premium. `truth` is hidden from decision makers.
  Team: `{rosterId,name,archetype,players[],taxi[],reserve[],picks[{season,round,origRosterId,ownerRosterId}],record,strength}`.
- `shared/js/prng.mjs`: `rng(seed)`, `hashSeed(...)` for matched scenarios, `normal`, `gammaMeanSd`.
- Missing something shared? Put it in your own directory and tell the PI; do not edit `shared/`.

## Parameter files (`shared/params/`, JSON, each with `_meta` {source, seasons, method, caveats})
| File | Owner | Holds |
|---|---|---|
| `base.json` | PI | ex-ante PPG by preseason positional rank, weekly spread, availability |
| `aging.json` | B valuation | `pos[POS].production[age]`, `pos[POS].survival[age]`, value-retention curves |
| `weekly_dist.json` | E models | weekly outcome distribution around a projection, correlations |
| `picks.json` | C picks | rookie pick value by slot, outcome tiers, discount and uncertainty (use `consensusAtDraft` for a neutral price, `expectedValue` for the backtested view) |

## Compute
Four CPU cores and 15 GB, shared by up to sixteen workstreams. Keep each process under about 1 GB of memory. One single-threaded process per workstream at a time (`n_jobs=1`,
`num_threads=1`, `OMP_NUM_THREADS=1`). A command should finish in about a minute; use a longer run (in the background, up to
10 minutes) only when the answer needs it. Hot simulation loops: typed-array JavaScript, numba or C, not pandas.
Python: `/home/user/ffcc-venv/bin/python -W ignore` (numpy, pandas, scipy, scikit-learn, lightgbm, statsmodels, lifelines,
numba, matplotlib). Node 22. Playwright with Chromium is preinstalled (`require('playwright')` from any directory; never
install it). Keep temporary files in `/tmp/<workstream>/`. Stop only processes you started, by their id.

## Every workstream directory ends with
- `REPORT.md`: what was asked, method, results tables with n and intervals, **what failed or did not help**,
  limitations, confidence, and a capability table using exactly these classes: `Ready for production integration
  review` / `Promising but requires further validation` / `Blocked by data availability` / `Requires an owner
  decision` / `Not recommended`.
- Runnable code, `*.test.mjs` (Node's test runner) or `test_*.py` where logic can break, and `results/*.json`.
- A "Reproduce" section with exact commands from the repository root.
- Every number in `REPORT.md` must come from a file in `results/` or from a command listed under Reproduce.
Write short, plain sentences. No filler, no hype. The reader is the owner, not a statistician: say what a number means for a decision.

## Your final message to the PI (at most 400 words)
Headline findings with numbers and their label (REAL / SYNTHETIC / ASSUMED), what failed, what you changed in earlier work,
anything another workstream must know, open problems. The details belong in `REPORT.md`.
