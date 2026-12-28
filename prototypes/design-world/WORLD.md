# World v2.3 guide for designers

Read `README.md` first for rules. This file lists every part of `world.v2.3.json`, the clock it belongs to, the formula behind each displayed number, the price scale of every price and the meaning of every displayed field. Formula ids are explained in `CALCS.v2.3.md`; where each is used is in `world.v2.3.calcs.json`. What changed, field by field: `CHANGES-v2.3.md` from v2.2 (words and three kinds of fields, no figures), and `CHANGES-v2.2.md` from v2.1 and the complete list from v2. v2, v2.1 and v2.2 stay unchanged for provenance; build on v2.3.

## Clocks
- `sunday-urgent`: Sunday week 11, 8:12 AM. Inactives 11:30 AM; kickoffs 1:00, 4:25, 8:20 PM; trade deadline in week 12. Rashad Mills (questionable) and Tobias Wren (out) matter today.
- `offseason-quiet`: January 2027, final records. Slow decisions: assessments, targets, picks.
- `draft-night` (L3 only): May 2027, the live rookie draft.

Figures from different clocks may disagree, and that is honest: `assessments` are read in January (`offseason-quiet`), trades and odds on the Sunday. Example: in t2 the engine's `partnerView` calls Sun Kings a contender on the Sunday, while the January assessment calls them retooling after their season ended. Label the clock wherever such a label is shown.

## Leagues
L1 Granite Dynasty (superflex, 12 teams, you: Northside Anvils), L2 Night Shift (superflex, TE premium, Max PF draft order, you: Graveyard Crew), L3 Practice Squad (1QB, 10 teams, you: Rookie Contract FC), L4 Hail Larry and L5 Garbage Time (redraft; only your roster is detailed).
`leagues.<id>.teams[].record.<clock>`: `w`, `pf` source; `l` = `math.sub`; `rank.<clock>` = `standings.rank`.

## Parts and formulas
| Part | Contents | Formulas |
|---|---|---|
| `odds` | title and playoff chance with range, per team (L1-L3, sunday) | `eng.odds` |
| `assessments` | label, mode, window, signals, lineup and bench rank, capital for every team; full position detail and aging for your teams (January) | `eng.assess` |
| `demos.home` | one headline per league per clock; redraft odds | `standings.rank`, `eng.odds`, `sim.season`, `text.fmt` |
| `demos.quietDay` | buy/sell lists, the five values of the first buy target, one answered recommendation per dynasty league | `eng.targets`, `eng.player`, `confidence.gap` |
| `demos.urgentSunday` | order and decisions: Mills (L1), Wren (L4, L5) with Mills as the other questionable starter in L4, win chance, expected points, drop candidate | `clock.minutes`, `urgency.order`, `lineup.best`, `lineup.diff`, `roster.dropCandidate`, `lineup.sd`, `injury.playChance`, `week.lineupChange`, `win.prob`, `math.mix`, `confidence.points` |
| `demos.assessments` | points to `assessments` (nine team archetypes across L1-L3) | `eng.assess` |
| `demos.draftCapital` | per league and clock: your picks, other teams' picks shown for their status, your picks traded away; list prices and the trade-engine price of each pick, with totals | `eng.picks` (uses `draft.order` for configured slots), `eng.pickTrade`, `math.total` |
| `demos.incomingTrades` | t1 decline, t2 two packages vs hold (gross and net), t3 a sale | `eng.offer`, `eng.title`, `eng.rosterAfter`, `eng.items`, `eng.counterDetail`, `text.agree22`, `text.relabel`, `math.counted`, `math.sub`, `math.mul`, `confidence.scenario` |
| `demos.counteroffer` | engine search for one-piece changes, proposed counter, whether the other side would send it | `eng.offer`, `eng.title`, `eng.counterDetail` |
| `demos.playerIntelligence` | Andre Kessler: market A, future B, value for you U, ceiling, floor, trend, role, stance | `eng.player`, `player.stance`, `confidence.gap` |
| `demos.liveDraft` | board scores, if-gone table, take, trade-down valuation | `tags.fromAssess`, `draft.mySlots`, `draft.board`, `eng.tradeDown` |
| `demos.scenarioComparison` | win-now vs build for Graveyard Crew on four separate measures, with the picks behind the capital totals | `eng.scenario`, `eng.title`, `eng.pickPrices`, `confidence.scenario` |

`demos.draftCapital` covers L1 and L2 at `offseason-quiet` and `sunday-urgent`, and L3 at `sunday-urgent`, `offseason-quiet` and `draft-night`. The Sunday sheets of L1 and L2 (new in v2.2) are the clock of the trades and the scenario: use them beside an offer. L3 is the league whose pick status changes through the year (projected, then a 2027 order the commissioner has not set, then confirmed on draft night).

## Two price scales
Every price in the world is on exactly one of two scales. `meta.priceScales` gives their fixed labels and `meta.priceFields` lists the scale of every price-like field (JSON-pointer patterns; `*` is one key, a leading `**/` any prefix). Use the labels as written.

| Scale | Label | Fields |
|---|---|---|
| `list` | **list price** | players' `value` and `trend`; prospects' `value`; Kessler's `listValue` and `trend`; on the pick sheet (`draftCapital`) `A`, `B`, `C`, `D`, `ceiling`, `floor` and `listTotals`; the live-draft board (`rows.value`, `score`, `takeScore`, `margin`, `ifGone.score`) and `tradeDown` (`give`, `slot`, `future`, `net`) |
| `trade` | **trade-engine price** | every figure of a trade evaluation (`accept.marketGive/marketGet/nextYear`, `values.*`, `hold.nextYear`, `flip.nextYear`, `items`), counter options (`tradePrice`, `removedTradePrice`, `nextYearExpected`, `nextYearCounted`), t2 packages (`market`, `nextYear`, `nextYearCounted`, `grossIncoming`, `grossAMinusB`, `netMarketA/B`), the scenario (`marketGive`, `marketGet`, `marketNet`, `nextYear`, `capital` and its `picksBefore/After.tradePrice`), the pick sheet's `tradePrice` and `tradeTotal`, `quietDay` targets `A` and `B` and `firstBuyValues`, Kessler's `market`, `futureValue`, `valueForYou`, ceiling and floor, assessment `aging.now/later` and the capital rank |

Why two: the list price is what a consensus price list publishes for a player or a pick (the pick methods A to D work on it). The trade-engine price is what the engine expects a manager to really pay in a trade: the list rank turned into a price on the curve of real accepted trades, scaled to the league. The same pick can be far apart on the two: L2's 2027 1st from Sun Kings (`2027.1.2`) has list price A 2,966 and B 2,879 on the Sunday sheet, and trade-engine price 888 in package B, in the scenario and on the sheet (`tradePrice`).

**Never add, subtract or compare figures across the two scales**, and never put them in one column. A total is formed only within one scale: the sheet's `listTotals` (A to D) and `tradeTotal`; an offer's `items` add up to `values.market.give` / `get` (each item rounded, so within half a point per item); the scenario's `capital.before/after` add up their `picksBefore/After` and `capital.before` equals the Sunday sheet's `tradeTotal` (4,112 in L2). A pick whose original team is unknown has `tradePrice` null: the engine cannot price it.

## Field reference

**Assessments** (`assessments.<league>.<team>`, January)
- `signals.titleTimes`: title chance times the number of teams; 1 = an average team. The window reads "open" from 1.4, "ajar" from 0.8.
- `signals.nowRank` / `laterRank`: rank of this season's lineup / of next year's roster value in the league (1 = best). `avgAge`: average age of the core.
- `signals.picks`, `signals.firsts`: number of your picks and of your first-rounders; equal to `capital.count` and `capital.firsts`.
- `capital.rank` (= `signals.capitalRank`): rank of the total engine price of your picks (1 = most valuable), `of` teams. `capital.state` comes from the COUNT of picks: "substantial" at 1.4 times the league average or more (or price rank 1-2), "lacking" at half the average or less, else "typical". Count and price can point different ways: Northside Anvils hold an ordinary number of picks (8, typical) that are all late (rank 12 of 12). Show both.

**Recommendations** (every `answers` object): `do`, `why`, `theyAgree`, `givingUp`, `couldChange`, `confidence {level, text}`. `confidence.level` is a word set by the `confidence.*` formula named in the parts table (low / medium / fairly high / high; cut-offs in CALCS). `decider` names the measure that set it.

**Urgent Sunday** (`demos.urgentSunday`)
- `order`: decisions sorted by `minutesToDecision`, earliest first. `minutesToDecision`: minutes from 8:12 AM until the decision must be made (L1: the inactives; L4 and L5: Wren's game). In L4 Mills has his own, earlier deadline (`alsoQuestionable.minutesToDecision`, the inactives); the L4 entry in `order` stays on the Wren decision.
- L1: `answers.do` keeps Mills in the lineup now and names the replacement only for the case that he is ruled out at the inactives report (v2.3 wording; v2.2 read as "bench him"). `lineupIfHealthy`, `lineupIfOut` (best legal lineups), `replacementIfOut` (who takes his place, from `lineup.diff`), `pointsAtStake` (difference of the two totals), `pointsLostIfLeftIn` (his projection: lost if he is out and stays in the lineup).
- L4, L5: `withoutPickup` / `withPickup` (lineups), `pickup`, `pickupHelps`, `drop` (healthy bench player with the lowest list value, `roster.dropCandidate`), `alsoQuestionable` (another questionable starter of the chosen lineup: play chance, deadline, replacement, best total if he is out, points at stake).
- `practice`: the week's practice reports, oldest first; `playChance` is read from the last one.

**Trade evaluation** (`incomingTrades.t1.evaluation`, `t3.evaluation`, `t2.packages.<A|B>.evaluation`, `counteroffer.proposal.evaluation`)
- `say`: the engine's word for you (accept / decline / counter). `hold`: you keep your team (`points` 0, `title`). `accept`, after the trade: `points` (engine's expected lineup points a week over the remaining weeks, as a change), `titleBefore`, `title` (after), `titleChange`, `wins`, `nextYear` (full expected change of next-year value), `marketGive`, `marketGet`, `cuts`.
- Every title chance is the five-seed mean, the same basis as `odds` and `home` (`eng.title`); `titleChange` = `title` - `titleBefore`.
- `values.nextYearExpected` = `accept.nextYear`. `values.nextYearNet` is the counted figure: a positive expected gain counts at 60% (the engine distrusts an offer's promised gain), a loss counts in full. t2 B: 773 expected, 464 counted; t3: 1,252 and 751.
- `legal.pickups`: free agents the engine adds to refill your roster after the trade (ids, listed in `players`).
- `plausibility {level, words, plus, minus}`: would the other manager agree. Level 0 they should refuse, 1 long shot, 2 could go either way, 3 good reason to say yes. `sender.ok`: level 2 or more and they keep a starting quarterback; `sender.why` gives the reason when not.
- `partnerView`: the engine's reading of the other team on the Sunday.
- `items {give, get}`: every asset of the offer as `{key, tradePrice}` (player id or pick key); each side adds up to `values.market`.
- `counter`: one-piece changes (add, remove or swap one asset) the engine tried. `checked`: how many it tried. `works`: up to three changes that close your gap (no shortfall against your rules) and that the other side would still accept (their level 2 or more). `cover`: the cheapest single piece of theirs that closes your gap. `near`: the change with the smallest remaining shortfall. In each change: `text`, `kind` (`add`: a piece joins one side; `swap`: a piece of theirs replaces one; `remove`: a piece leaves the deal; the text says which side: "ask for ... as well" / "add ... from your side", "ask for X instead of Y", "leave them X" / "keep X"), `points` (engine points a week, as for `accept.points`), `nextYearExpected` (full expected next-year change; v2.1 `later`), `nextYearCounted` (the 60% rule, the scale of `values.nextYearNet` and of the answers), `level` (their plausibility level, 0-3), `works`, `tradePrice` (trade-engine price of the piece the change adds or swaps in; null for a removal, which adds nothing; v2.2 had 0; v2.1 `price`), `removedTradePrice` (trade-engine price of the piece the change takes out, for a swap or a removal; null for an addition), `pickups` (free agents the engine adds with this change). Every `works` entry has a `note` that says whether it is better or worse for you than the offer as it stands and why. `basePickups`: the free agents the engine adds with the offer as it stands (= `legal.pickups`). `absent` gives the reason for a null `cover` or `near`.
- `paperSwap`: this week's projections of the best legal lineup before and after, `delta` = after - before. Not the engine's `points`.

**t2 packages** (`incomingTrades.t2.packages.<A|B>`): `titleBefore`, `titleAfter`, `titleChange`, `nextYear` (= `accept.nextYear`), `nextYearCounted` (= `values.nextYearNet`), `grossIncoming` (trade-engine price of what you get), `market` (net). `grossAMinusB`, `netMarketA`, `netMarketB`: the gross and net comparison of the two.

**Counteroffer**: `search` is the counter search of the original offer, `proposal` the counter sent back with its full evaluation, `otherMode` the same offer read in the other mode.

**Picks** (`demos.draftCapital.<league>.<clock>`)
- `picks`: your picks only (`holder` = you), sorted by season and round. `otherPicks`: picks of other teams shown because their status matters (L2: the 2028 2nd held by team 4, original team unrecorded). `tradedAway`: your own picks now held by another team (`holderName`).
- Each pick: `orig` (original team; null only when `status` is unknown), `holder`, `status` (confirmed / configured / projected / unknown), `slot` (known slot or null), `chances` ({early, mid, late}, projected only), `expectedSlot`, list prices `A` (generic list price of the round), `B` (expected worth from the slot chances), `C` (blend), `D` (market-consistent), `confidence` (0-1), `ceiling`, `floor` (list prices), `tradePrice` (trade-engine price of the same pick on that clock; null when the original team is unknown), `mode`, `notes`. Rows of `tradedAway` carry `tradePrice` too.
- `unknownBecause` (v2.3): why `status` is unknown, without reading the note. `"original-team"`: the original team is not recorded (L2's 2028 2nd); the pick is valued as a generic pick. `"order-rule"`: the original team is known but the league has no decided order for the next draft (L3 in January: the commissioner sets it); the note says so. Null for every other status.
- A pick with status unknown is valued with every slot equally likely. A = C = D = the generic list price of the round (confidence 0: nothing is known about the slot). B = the average over the league's slots of the Early, Mid or Late list price of each slot (10 teams: slots 1-3 Early, 4-6 Mid, 7-10 Late). L3 is 1QB, whose rows are 0.8 of the superflex rows (`pickRows`), so the 2027 1st is A 2,373 (generic) and B = (3 x 4,278 + 3 x 2,816 + 4 x 2,218) / 10 = 3,015; the 2027 2nd is A 1,048 and B = (3 x 1,320 + 3 x 1,032 + 4 x 864) / 10 = 1,051. B is above A because the provider's generic row is below the average of its tier rows. Ceiling and floor are min and max of A and U (U = D x 1.15 in build mode: 2,729 and 1,205).
- `listTotals {A, B, C, D}`: sums over `picks` (list prices). `tradeTotal`: sum of `tradePrice` over `picks` (trade-engine price). `valuation`: the scale of each figure in words.

**Five values** (`playerIntelligence.kessler`, `quietDay.<league>.firstBuyValues`)
- Players: `market` A, `futureValue` B, `weeklyPointsForYou` C, `valueForYou` U = B + perPoint x C, `acquisitionCeiling` = min(U, B), `sellingFloor` = max(U, B). perPoint is 560 / 320 / 170 (contend / middle / build) times the league's price-scale factor (L3: 170 x 0.454 = 77.249).
- The ceiling and floor are by definition B and U in some order, so at most three distinct numbers exist (A, B, U). When C = 0 (he would not start for you) U = B and ceiling = floor = B: Kessler (build mode, C = 0) shows 1,119 four times. That is the formulas' honest answer: he adds nothing this season, so his worth to you is his worth in a year. For a player whose values differ use `quietDay.L1.firstBuyValues` (Dax Kescott: A 4,416, B 4,319, U 5,713, ceiling 4,319, floor 5,713).
- Picks: U = B x 0.85 (contend), x 1 (middle), x 1.15 (build); ceiling = min(U, H), floor = max(U, H), with H = B when anything is known about the slot, else A. So a contender's pick has ceiling B x 0.85 and floor B; a builder's has ceiling B and floor B x 1.15.
- `stance` (`player.stance`): sell when A is above the floor, buy when A is below the ceiling, else hold.
- "Experts' disagreement" in a confidence text, for example "(939)": the spread of the expert rankings' prices for the players in the deal; a price gap inside it is noise.

**Quiet day**: `targets.buy` / `sell` are in the engine's own target order, not by price. `givingUp` quotes the acquisition ceiling of the first buy target and says whether his trade-engine price is within it.

**Live draft** (`demos.liveDraft.board`): `nextSlot` is the slot number of the next pick to be made; `onClockTeamId` / `onClockTeamName` the team that holds that slot (v2.1 `onClock`; it is a team id, not a slot); `mySlot` is your next slot; `mySlots` all your slots this round, ascending; `picksBefore` the picks made before yours; `ifGone` for each of the three best remaining prospects by list value, what you would take if only he is gone; `take`, `takeScore`, `runnerUp`, `margin`. `tradeDown.offer`: who offers (`from`, `fromName`), `youGiveSlot`, `youGetSlot` and the future pick `youGetFuture {season, round, orig, origName}`; `give`, `slot`, `future`, `net` value it by pick methods A, B and D in list prices. Slots 3 and 6 share one list price for method A (same provider tier), so A's net is the future pick alone. Prospects: `rank` is the owner's ranking, `value` the list value; they need not agree (r1 is ranked first with a lower value than r2).

**Scenario** (`scenarioComparison.plans.<plan>.evaluation`): `titleBefore`, `titleAfter` (five-seed means), `titleChange` = after - before; `ok` (every leg plausible for its partner); `capital {before, after, picksBefore, picksAfter}`: each total is the sum of the listed trade-engine prices (`{key, tradePrice}`; v2.1 `price`) of your picks on the Sunday clock (each listed price is rounded, so the total may differ from their sum by at most half a point per pick). `capital.before` equals `draftCapital.L2.sunday-urgent.tradeTotal`; it is never comparable with the sheet's A to D, which are list prices. `scenarioComparison.hold.title`: the title chance if you do nothing, equal to `titleBefore`.

## Always present, may be null
Every key listed is always present. A null value comes with its reason in the nearest `absent` object, except pick fields, whose null is explained by `status`.
- `incomingTrades.t1|t2|t3`: league, from, to, incoming, evaluation, packages, paperSwap, hold, grossAMinusB, netMarketA, netMarketB, comparison, answers, absent. Single offers (t1, t3) have null packages and comparison fields; t2 has null evaluation and paperSwap (each package has its own).
- Every evaluation: say, partnerName, give, get, mode, hold, accept, legal, values, plausibility, sender, partnerView, answers, flip, counter. `counter.cover` and `counter.near` may be null (reason in `counter.absent`).
- t2 packages: say, market, points, titleBefore, titleAfter, titleChange, nextYear, nextYearCounted, plausibility, grossIncoming, evaluation, paperSwap.
- Scenario plans: name, evaluation, marketNet, confidence, legs; the evaluation keys above, none null.
- Urgent Sunday L4 and L5: `alsoQuestionable` may be null (L5: nobody else is questionable).
- Picks: `orig`, `slot`, `chances`, `tradePrice` and `unknownBecause` may be null, as explained by `status` (`tradePrice` is null when the original team is unknown; `unknownBecause` is null unless the status is unknown).
- Counter changes: `tradePrice` and `removedTradePrice` may be null, as explained by `kind` (a removal adds nothing, an addition takes nothing out).

## Things to know
- Strong teams get few counteroffers because `counter.works` is usually empty: no single added or removed piece closes the gap. Show that honestly; do not invent a counter.
- t2 Package B is the best deal for you but `sender.ok` is false: the other manager has little reason to send it, so the action is a counter, not an accept. The counteroffer demonstration sends it as an opening counter and expects a refusal.
- `say` is the engine's verdict on the numbers (t2 package B: take); `answers.do` is the action. Since v2.2 no `do`, nested or top level, tells you to accept what the other side should refuse: the nested answer of t2 package B and of the counter proposal says the package helps you, that they would have little reason to agree, and to propose it as a counter and expect a refusal. The demonstration's `answers` (`incomingTrades.t2.answers`, `counteroffer.answers`) agree with it. Show `do` as the action.
- `theyAgree[0]` quotes only this offer's own `plausibility.plus`; when that list is empty it says the engine finds no reason on their side, with the sender verdict.
- t3: giving away a player opens a roster spot that the engine refills with the free agent Lenno Hoxburn (`basePickups`). The changes in `counter.works` that bring a player back take that spot, so they are worse for you than the plain offer (-5.4 against -1.8 points); each says so in its `note`. They are listed as working because they meet your rules and make the other side more likely to agree.
- `urgentSunday.decisions.L4|L5.winChance`: `ifNothing` is this week's win chance with the set lineup left as it is (Wren scores 0), `ifFixed` with the best lineup including the pickup.
- Known generator flaw, not fixed in v2.3: Lenno Hoxburn (L3.142, RB, 14.1 projected) is a better free agent than a real league would leave unrostered. Fixing the L3 free-agent pool would change many L3 numbers; it is left for a decision.
- Engine "points" vs paper points differ (byes, absences and the weeks left); label which one is shown.
- Prose with numbers is generated (`text.fmt` and the other text formulas) so each number traces to a calc; do not retype it.

## v2.3 corrections (lead's review of v2.2)
| Finding | Problem | Class |
|---|---|---|
| Mills `do` | "Leave him out of the early lineup decision" read as "bench him" | REAL (rebuilt from the same fields) |
| L3 unknown picks | note said the original team is unknown, it is known: the order is undecided | REAL (`unknownBecause`, note; figures unchanged, rule above) |
| counter removal | `tradePrice` 0 for a change that adds nothing | REAL (`kind`, `tradePrice` null, `removedTradePrice`) |
| Wren calls (L4, L5) | same "bench" ambiguity? | none found; not changed |
| Hoxburn | better free agent than a real league leaves | open generator flaw (unchanged) |

## v2.1 findings of the designers triaged for v2.2
REAL: fixed in the generator in v2.2. DONE: already fixed in v2.1. DOC: documented on purpose (the data is right; its meaning is written above). FINE: not a defect. Field-level detail in `CHANGES-v2.2.md`. Designers: EX exchange-2, SN sunday-night-2, FO front-office-2, PB playbook-2, FL flagship.

| Finding | Problem | Class |
|---|---|---|
| FO 1, FO 9, FL 5, PB (888 vs 2,966) | one pick, two prices; scenario capital not rebuildable from the sheet; Kessler `listValue` vs price | REAL: two named scales (`meta.priceScales`, `priceFields`), `tradePrice`, `listTotals`, `tradeTotal`, `items`; texts use the fixed labels |
| (v2.1 WORLD) | "A..D on the engine's price scale" | REAL: A to D are list prices; corrected above |
| review | nested `answers.do` of t2 B and the counter said "Accept this offer" | REAL (written from the sender check) |
| SN 13, FO 6, PB | t3 working counters worse than the plain trade, no reason | REAL (`note`, `pickups`, `basePickups`) |
| PB | counter `later` on the full scale beside counted answers | REAL (`nextYearExpected`, `nextYearCounted`) |
| SN 18, PB, FO | `onClock` 4 vs `nextSlot` 2 | REAL (`onClockTeamId`, `onClockTeamName`) |
| PB | trade-down without slots or origin | REAL (`tradeDown.offer`) |
| SN 6 | no week-11 pick sheet for L1 and L2 | REAL (Sunday sheets added) |
| review | B's theyAgree "may be a probing offer" for a package they would refuse | REAL (`text.agree22`) |
| EX 1, SN 1, FL 1, PB | Mills Cole vs Wexstead | DONE |
| SN 2 | Mills in L4 | DONE (`alsoQuestionable`) |
| EX 2, SN 3, FL 11, PB | L5 second kicker | DONE (`drop`) |
| EX 3, SN 4, FL 2, PB | 773 vs 464, 1,252 vs 751 | DONE (names) + DOC (60% rule) |
| EX 4, FL 3, PB | theyAgree vs plausibility | DONE (`text.agree`), tightened by `text.agree22` |
| EX 5 | Hoxburn not in players | DONE |
| EX 6, SN 5, FO 2, FL 4, PB | scenario title a change; hold .23 vs .232 | DONE (`titleChange`, `titleAfter`, one basis) |
| EX 7, SN 8, SN 9, FO 4, FL 6, FL 15, PB | L2 2028 2nd held by team 4; count 8 vs 9 | DONE (`otherPicks`) |
| SN 7, FL 7, PB | no picks traded away or owed | DONE (`tradedAway`); owed picks of yours do not exist in the data |
| EX 8 | pay up to above the ceiling | DONE |
| EX 9, SN 15, FL 13 | Kessler sell vs keep | DONE |
| EX 11, SN 14 | r1 rank vs value | FINE (owner's rank vs list price) |
| EX 11 | r1 college "invented State" | DONE |
| EX 12, FL 9 | "a asset accumulation" | DONE |
| EX 14 | "(see search.works)" | DONE |
| SN 16, FL 16 | counteroffer `do` said accept | DONE (top level); nested: REAL above |
| SN 17 | t1 hold .272 vs home .275 | DONE (one five-seed basis) |
| FL 14 | quiet-day `why` shape | DONE |
| FO 3, FL 8, PB | L3 without January picks | DONE (`draftCapital.L3.offseason-quiet`) |
| EX 10 | perPoint 170 vs 77.249 | DOC (CALCS, five values above) |
| EX 13 | partnerView contender vs January retooling | DOC (clocks) |
| SN 10, FO 8, FL 10, PB | capital rank 12 of 12 but "typical" | DOC: the rank is by trade-engine price, the state by count |
| SN 11, SN 12 | `titleTimes`, counter `level`, `works`, `price` | DOC (field reference; `price` is now `tradePrice`) |
| FO 5, PB | trades, counters, odds only on Sunday; assessments only in January | DOC (clocks); not added |
| FO 7 | slots 3 and 6 share one price | DOC (provider tiers; live draft above) |
| FO 10 | t2 "Do not accept Package A" | FINE (now with "at trade-engine prices") |
| FO 11 | Wren split 8.2 + 3.7 | DOC: `withoutPickup.delta` and `pickupHelps.delta` already give it |
| FO 12 | rival assessments without position or ageing detail | DOC: detail is computed for your teams only |
| FL 12 | practice reports without days | DOC (oldest first) |
| FL, t1 | experts' disagreement (939) | DOC (five values above) |
| PB | `winChance.ifNothing` | DOC (things to know) |
| PB | t2 "their line-up loses 1.3" vs A's 1.9 / 2.8 | FINE: 1.3 is package B's minus, 1.9 package A's plus; 2.8 was the v2 text (fixed in v2.1) |
| EX (Kessler) | four equal values | FINE (C = 0) |
| review | "Sun Kings's" | FINE (possessive of a plural-looking name) |
| PB | no retool plan | DOC: not added; a third plan is new authored content, a decision for the lead |
| (open) | L3 free agent Hoxburn better than a real league leaves | open generator flaw (things to know) |

## v2 problems triaged for v2.1
REAL: fixed in the generator. DOC: the data was right; its meaning is now written above. FINE: honest engine output, explained above. Field-level detail in `CHANGES-v2.1.md`.

| # | Problem | Class |
|---|---|---|
| 1 | Mills `do` named Cole, the lineup starts Wexstead | REAL |
| 2 | Mills starts in L4 without a decision | REAL (`alsoQuestionable`) |
| 3 | L5 drop named a second kicker | REAL (`drop`) |
| 4, 19 | next-year 773 vs 464, 1,252 vs 751 | REAL names (`nextYearExpected`, `nextYearCounted`) + DOC (60% rule) |
| 5, 25 | scenario `title` was a change | REAL (`titleChange`, `titleAfter`) |
| 6 | draftCapital gaps | DOC (clocks covered) + L3 offseason added (29) |
| 7 | picks traded away | REAL (`tradedAway`) |
| 8, 9 | other team's pick in your list, count 8 vs 9 | REAL (`otherPicks`) |
| 10 | capital rank 12 of 12 but "typical" | DOC (count vs price) |
| 11, 12, 18 | `titleTimes`, `level`, `works`, `price`, `onClock`, `nextSlot` | DOC |
| 13 | t3 counters with worse points | FINE (pickup) |
| 14 | prospect r1 value below r2 | FINE (rank vs value) |
| 15 | Kessler sell vs keep | REAL |
| 16 | counter `do` said accept | REAL |
| 17 | hold 0.272 vs home 0.275 | REAL (one five-seed basis) |
| 20 | theyAgree did not match plausibility | REAL (`text.agree`) |
| 21 | Hoxburn not in players | REAL |
| 22 | pay-up-to above the ceiling | REAL |
| 23 | perPoint 170 vs 77.249 | DOC (CALCS.v2.1.md) |
| 24 | field path in a text | REAL |
| 26 | Kessler's four equal values | FINE |
| 27 | capital 4,112 not reproducible | REAL (parts listed) |
| 28 | "a asset" | REAL |
| 29 | no L3 quiet-day pick values | REAL (added) |
| 30 | schema | REAL (uniform keys, `absent`) |
| 31 | r1 college "invented State" | REAL |
| 32 | partnerView contender vs January retooling | DOC (clocks) |
| 33 | practice reports without days | DOC (oldest first) |
| 34 | experts' disagreement (939) | DOC |
| 35 | scenario hold 0.23 vs titleBefore 0.232 | REAL (with 17) |
| H1-H3 | found by the hunt: Mills "do nothing" loss, t2 theyAgree without the refusal, quiet-day `why` shape | REAL |
