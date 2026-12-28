# World v2 guide for designers

Read `README.md` first for rules. This file lists every part of `world.v2.json`, which clock it belongs to and the formula behind each displayed number. Formula ids are explained in `CALCS.md`; the use of each is in `world.v2.calcs.json`.

## Clocks
- `sunday-urgent`: Sunday week 11, 8:12 AM. Inactives 11:30 AM; kickoffs 1:00, 4:25, 8:20 PM; trade deadline in week 12. Rashad Mills (questionable) and Tobias Wren (out) matter today.
- `offseason-quiet`: January 2027, final records. Slow decisions: assessments, targets, picks.
- `draft-night` (L3 only): May 2027, the live rookie draft.

## Leagues
L1 Granite Dynasty (superflex, 12 teams, you: Northside Anvils), L2 Night Shift (superflex, TE premium, Max PF draft order, you: Graveyard Crew), L3 Practice Squad (1QB, 10 teams, you: Rookie Contract FC), L4 Hail Larry and L5 Garbage Time (redraft; only your roster is detailed).
`leagues.<id>.teams[].record.<clock>`: `w`, `pf` source; `l` = `math.sub`; `rank.<clock>` = `standings.rank`.

## Parts and formulas
| Part | Contents | Formulas |
|---|---|---|
| `odds` | title and playoff chance with range, per team (L1-L3, sunday) | `eng.odds` |
| `assessments` | label, mode, window, signals, lineup and bench rank, capital rank for every team; full position detail and aging for your teams | `eng.assess` |
| `demos.home` | one headline per league per clock; redraft odds | `standings.rank`, `eng.odds`, `sim.season`, `text.fmt` |
| `demos.quietDay` | buy/sell lists and one answered recommendation per dynasty league | `eng.targets`, `confidence.gap` |
| `demos.urgentSunday` | order and decisions: Mills (L1), Wren (L4, L5), win chance, expected points | `clock.minutes`, `urgency.order`, `lineup.best`, `lineup.sd`, `injury.playChance`, `week.lineupChange`, `win.prob`, `math.mix`, `confidence.points` |
| `demos.assessments` | points to `assessments` (nine team archetypes across L1-L3) | `eng.assess` |
| `demos.draftCapital` | each pick: original team, status, slot chances, A, B, C, D, confidence, ceiling, floor | `eng.picks` (uses `draft.order` for configured slots) |
| `demos.incomingTrades` | t1 decline, t2 two packages vs hold (gross and net), t3 a sale | `eng.offer`, `math.sub`, `math.mul`, `confidence.scenario` |
| `demos.counteroffer` | engine search for one-piece changes, proposed counter, whether the other side would send it | `eng.offer` |
| `demos.playerIntelligence` | Andre Kessler: market A, future B, value for you U, ceiling, floor, trend, role, stance | `eng.player`, `player.stance`, `confidence.gap` |
| `demos.liveDraft` | board scores, if-gone table, take, trade-down valuation | `tags.fromAssess`, `draft.mySlots`, `draft.board`, `eng.tradeDown` |
| `demos.scenarioComparison` | win-now vs build for Graveyard Crew on four separate measures | `eng.scenario`, `confidence.scenario` |

## Things to know
- Strong teams get few counteroffers because `counter.search.works` is usually empty: no single added or removed piece closes the gap. Show that honestly; do not invent a counter.
- t2 Package B is the best deal for you but `sender.ok` is false: the other manager has little reason to send it, so the action is a counter, not an accept.
- Engine "points" vs paper points differ (byes, absences and the weeks left); label which one is shown.
- Prose with numbers is generated (`text.fmt`) so each number traces to a calc; do not retype it.
