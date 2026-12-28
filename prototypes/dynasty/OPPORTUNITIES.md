# Why strong teams get few offers, and what changed

Invented leagues only. Numbers come from `node prototypes/dynasty/funnel-report.mjs` (measurement in `funnel.mjs`; size 11 pieces, up to 3 per side, 5 total). Nothing here loosens a gate.

## The funnel (pairs of packages, summed over all teams)

| League | generated | size/legal shape | quarterback rule | price window (<=1.58x) | owner test | partner level >=2 | roster legal |
|---|---|---|---|---|---|---|---|
| sf-tep (12 teams) | 13,775,086 | 6,102,959 | 4,942,983 | 859,114 | 255,906 | 11,125 | 10,067 |
| oneqb (10 teams) | 8,690,329 | 3,890,578 | 3,890,578 | 599,805 | 176,942 | 452 | 299 |

The two big cuts are the price window (about 83% die) and the other manager's plausibility (about 96% of what passes the owner test dies). Reasons counted (overlapping): sf-tep minPoints 606,087, minLater 584,430, giveUp 128,684, spend 159,244 on the owner side; partner level 0: 175,199, level 1: 69,582, fairRatio 1.24: 109,817. oneqb is the same shape.

Strong contenders: sf-tep team 1 keeps 2,311 legal packages, team 9 keeps 3,013. oneqb team 1 (strong contender): 17,370 in the price window, 1,201 pass its own test, 7 pass the partner, 0 are legal. Its surplus is not what any rival is short of. The gates are right; this team truly has no good move and the screen says so.

## Gate or generator?

Mostly the generator. The old inbox (`scenarios.mjs`) built one example for each of five hand-written shapes, in one direction, and showed 1 to 5 offers per team. Of those, 15 of 53 (sf-tep) and 1 of 29 (oneqb) were answered take, ask or change, and only 7 counters appeared in total. The search space holds thousands of legal packages (table above). Shapes at size 11 that survive both sides (sf-tep): pick plus player 6,576, picks for player 2,827, three or more pieces 625, one-for-two 29, two-for-one 6, like-for-like 2, position swap 2. At size 16 the same shapes grow (pick plus player 38,746), so more breadth finds more, but nothing new in kind: like-for-like and swaps stay rare because the engine's price window and level rules are tight for equal-value trades.

## What changed in generation

`opportunities.mjs` now takes candidates from (a) the owner's own `findTrades` and (b) every other team's own search aimed at the owner. A trade is shown only if it is legal, keeps a quarterback, and passes acceptance for both sides: the sender's `judge` (own gain, partner plausibility) and the receiver's `answer` (take or ask). No threshold was changed. Result, per team (top three at most):

- sf-tep: 2 to 3 trades shown for every team, 0 teams empty (candidates 16 to 41, refused by the receiver 1 to 13).
- oneqb: 3 teams get 0 trades or only a hold, 2 teams are explicitly empty with a reason; others 1 to 3.
- Workable trades per team exceed the old inbox take/ask/change count (test "improved generation").

## Why counters are rare

Of 163 other-manager offers answered in sf-tep: take 98, ask 6, change 25, no 34 (oneqb 29: take 9, change 8, no 12). The counter search tried 17,146 variants in sf-tep; 4,621 failed the partner level, 874 the owner goal, 710 the fair ratio; 248 reached the exact check and 49 passed. So a counter needs a one or two piece change that keeps the asked-for piece AND satisfies both sides; that is a narrow target, so counters are rare by construction, not by a bug. Rule-built one-for-one offers almost never hit it (1 in about 100).

## Engine change

`prototypes/trade/d-trades/answer.mjs`: an optional `stats` argument that counts counter variants and why they fail. Instrumentation only; no answer changes (test "funnel: ... answer stats hook changes nothing").

## Limits

Player ceilings and floors are restatements of the desk's own limits (judgement). The hold rule is a prototype rule. The 1QB league yields few trades by its fixtures.
