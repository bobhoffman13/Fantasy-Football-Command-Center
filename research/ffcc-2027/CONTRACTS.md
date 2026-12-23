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
- Do not contact PlayerProfiler, log in anywhere, or widen the existing downloader.

## Honesty
- Label every number REAL (historical data, out-of-sample or descriptive), SYNTHETIC (simulated world) or ASSUMED.
- Every REAL comparison needs: chronological split, a simple baseline, n, and a confidence interval that resamples
  whole seasons or players, not rows. State when there are only 5 to 7 independent seasons.
- A negative result is a full result. Say plainly when the sophisticated version does not beat the simple one.
- A synthetic win only shows the method works in a world built like its assumptions. Never call that validation.
- Consensus values here come from expert rankings (FantasyPros via DynastyProcess), not from real trades.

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
Two CPU cores and 7 GB shared by everyone. One heavy process per workstream, single-threaded (`n_jobs=1`,
`num_threads=1`), normally under 5 minutes per run. Hot simulation loops: typed-array JavaScript or C, not pandas.
Run Python with `python3 -W ignore`. Keep temporary files in `/tmp/<workstream>/`.

## Every workstream directory ends with
- `REPORT.md`: what was asked, method, results tables with n and intervals, **what failed or did not help**,
  limitations, confidence, and a capability table using exactly these classes: `Ready for production integration
  review` / `Promising but requires further validation` / `Blocked by data availability` / `Requires an owner
  decision` / `Not recommended`.
- Runnable code, `*.test.mjs` (Node's test runner) or `test_*.py` where logic can break, and `results/*.json`.
- A "Reproduce" section with exact commands from the repository root.
Write short, plain sentences. No filler, no hype.
