# Design world v2

One invented dataset shared by every design prototype, so that designs are compared on design and not on different numbers. All names and numbers are invented (no real teams, players, leagues or managers).
Owner's rule: **every displayed calculation must be reproducible.** Nothing in `world.v2.json` is typed by hand: it is a source value (`source.mjs`) or the result of a formula (`formulas.mjs`) run by `build.mjs`.

## Files
| File | Purpose |
|---|---|
| `world.v2.json` | The data. About 140 KB, small enough to inline in a single-file HTML prototype. Use this. |
| `world.v2.calcs.json` | Every calculation: formula id, inputs, result; and `leaves`, which maps each JSON pointer in the world to its source path (`src:...`) or calc (`calc:cNNNN#path`). |
| `WORLD.md` | Guide to every part of the dataset, the two clock states and the formula behind each displayed number. |
| `CALCS.md` | Every formula in plain words with one worked example (generated). |
| `build.mjs`, `source.mjs`, `formulas.mjs`, `calc.mjs`, `engine.mjs` | Generator, base facts, formulas, calculation store, glue to the repository's trade engine. |
| `world.v1.json` | The old hand-written world, for comparison only. Do not build on it. |

Regenerate: `node prototypes/design-world/build.mjs` (about 5 seconds). The output is byte-identical every run; `test/design-world.test.mjs` freezes its sha256. Changing any input changes the hash on purpose: update the test in the same commit.

## Shape
`meta` (clock states, assumptions) / `proTeams` / `playOdds` / `leagues` (5 leagues; every team of L1-L3 with a full legal roster; records per clock) / `players` (every rostered player) / `prospects` / `odds` / `assessments` (engine reading of every team of L1-L3) / `demos` (the ten demonstrations).
Players are keyed by id (`p1`..`p26` are the named cast, `L1.086` generated depth). Picks are keyed `season.round.originalTeamId`, e.g. `2028.2.2`.

## Two clock states
`sunday-urgent`: Sunday of week 11, 8:12 AM, ten of fourteen games played, inactives at 11:30 AM. `offseason-quiet`: a Tuesday in January, final 14-game records, nothing playing. (`draft-night` exists for the live-draft demonstration only.)
Every demonstration says which clock it belongs to.

## Ranges
Fields that are ranges are objects `{p, lo, hi}`: the mean over five simulation seeds and the lowest and highest seed (odds, title and playoff chance). Redraft leagues use `{playoffs:{p,lo,hi}, title:{...}}` from `sim.season`. Slot chances of projected picks are `{early, mid, late}`. Pick confidence is a number between 0 and 1. Do not draw a single line where the data gives a range.

## Honesty rules
1. **Three values stay apart**: market price (what the market pays today), projected future value (expected worth after a year) and value for you (what he adds to your team in your mode). Never merge them into one score. Acquisition ceiling = min(value for you, future value); selling floor = max of the two.
2. **A market price below future value is not proof of a bargain.** Show the gap, and the confidence in it.
3. **Pick slot status is shown, not hidden**: confirmed (a draft order exists), configured (the league rule fixes it from final data), projected (depends on results to come: show the chances), unknown (original team or order unrecorded: valued as a generic pick).
4. **Prices from the engine are on the engine's price scale**, not the authored list value (`value` on a player is only the ordering).
5. **Weekly points** come in two kinds: paper (this week's projections of the best legal lineup, `paperSwap`, `lineupIf...`) and the engine's expected average over the remaining weeks (`accept.points`). Label which one you show.
6. Every recommendation has the six answers: `do`, `why`, `theyAgree`, `givingUp`, `couldChange`, `confidence {level, text}`. Confidence is derived (`confidence.*` formulas), never asserted. Where no other manager is involved or no offer exists, `theyAgree` says so.
7. Cut-offs marked JUDGEMENT or ASSUMED in `CALCS.md` are authored assumptions; show them as such.

## v1 to v2
| v1 | v2 |
|---|---|
| `clock` (one) | `meta.clockStates` (two + draft night) |
| `leagues` (5 summary rows) | `leagues` with records per clock, ranks computed by `standings.rank` |
| `teamArchetypes` (invented ranks, ages) | `assessments`: the engine's label, window, lineup rank, bench rank, positions, aging, capital for every team |
| `players` (partial, 18 named) | `players`: every rostered player with age, price-list value, projection |
| `picks` (hand-typed blends) | `demos.draftCapital`: A, B, C, D, ceiling, floor, status, slot chances per pick |
| `trades` t1-t3 | `demos.incomingTrades` t1-t3, each with the engine's evaluation and six answers |
| `nextDecisions` | `demos.urgentSunday.order` (derived by `urgency.order`) |
| `sundayLineup` | `demos.urgentSunday.decisions.L1` (and L4, L5) |
| `liveDraft` | `demos.liveDraft` (board scores, if-gone table, trade-down valuation) |
| `playerProfile` (placeholder) | `demos.playerIntelligence.kessler` |

### v1 errors fixed
t1 "+1.1 starting points a week": a plain swap is -4.0 (`paperSwap`), the engine's expected figure is -3.7 and title chance falls (v1: +1.5). t2 "Package A highest market value" compared gross incoming with net: A brings more gross but loses market value net; B wins net. Rival rosters were incomplete; weekly lineup, win chances and ranges were typed by hand; the 1QB league used superflex pick prices; two picks belonged to teams of other leagues; "7 games left" at ten games played of fourteen; the draft-night scenario mixed in-season slot chances; the trade-down "about even" claim was not computed (it is not even); archetype ranks and ages were invented; a second "aging contender" was a different archetype.
