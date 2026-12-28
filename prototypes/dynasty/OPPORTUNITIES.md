# Which teams get few trades, and what changed

Invented leagues only. Numbers come from `node prototypes/dynasty/funnel-report.mjs > numbers.json` (about 1.5 minutes; measurement in `funnel.mjs`; size 11 pieces, up to 3 per side, 5 total). Nothing here loosens a gate.

## The funnel (pairs of packages, summed over all teams)

| League | generated | size/legal shape | quarterback rule | price window (<=1.58x) | owner test | partner level >=2 | roster legal |
|---|---|---|---|---|---|---|---|
| sf-tep (12 teams) | 13,775,086 | 6,102,959 | 4,942,983 | 859,114 | 255,906 | 11,125 | 10,067 |
| oneqb (10 teams) | 8,690,329 | 3,890,578 | 3,890,578 | 599,805 | 176,942 | 452 | 299 |

The two big cuts are the price window (about 83% die) and the other manager's plausibility (about 96% of what passes the owner test dies). Reasons counted (overlapping): sf-tep minPoints 606,087, minLater 584,430, giveUp 128,684, spend 159,244 on the owner side; partner level 0: 175,199, level 1: 69,582, fairRatio 1.24: 109,817. oneqb is the same shape.

Few trades is not a property of strong teams. The two sf-tep strong contenders have the MOST legal packages (team 1: 2,311, team 9: 3,013); the fewest are sf-tep team 3 (competitive but vulnerable, 28) and oneqb teams 1 (strong contender), 7 (competitive but vulnerable) and 8 (rebuilding), with 0 each. oneqb team 1: 17,370 in the price window, 1,201 pass its own test, 7 pass the partner, 0 are legal; its surplus is not what any rival is short of. The gates are right; such a team truly has no good move and the screen says so.

## Gate or generator?

Mostly the generator. The old inbox (`scenarios.mjs`) built one example for each of five hand-written shapes, in one direction, and showed 1 to 5 offers per team. Of those, 15 of 55 (sf-tep) and 1 of 31 (oneqb) were answered take, ask or change, and only 7 counters appeared in total. The search space holds thousands of legal packages (table above). Shapes at size 11 that survive both sides (sf-tep): pick plus player 6,576, picks for player 2,827, three or more pieces 625, one-for-two 29, two-for-one 6, like-for-like 2, position swap 2. At size 16 the same shapes grow (pick plus player 38,746), so more breadth finds more, but nothing new in kind: like-for-like and swaps stay rare because the engine's price window and level rules are tight for equal-value trades.

## What changed in generation

`opportunities.mjs` now takes candidates from (a) the owner's own `findTrades` and (b) every other team's own search aimed at the owner. A trade is shown only if it is legal, keeps a quarterback, and passes acceptance for both sides. Since the repair of 2026-12-28 one rule decides for the owner: the owner's own desk must answer the trade **take** as an offer (`answer`, which counts a next-year gain at 60%); an **ask** is shown as a counter. The other team must send it (`judge`) or take it (`answer`). No threshold was changed. Result, per team (top three at most; candidates, then refused by your own desk as an offer, then by the other team):

- sf-tep: 3 trades for nine teams, 2 for teams 4, 8 and 12, none empty (candidates 16 to 41; refused by your desk 2 to 16, by the other team 0 to 6).
- oneqb: 3 trades for team 2, 1 for teams 3 and 7, 0 for teams 1, 4, 5, 6, 8, 9 and 10, each with its reason on the page (candidates 1 to 13; most are refused by your own desk as an offer).
- Before the repair the same pool showed 45 trades, 8 of which the owner's desk would have refused as offers; now 38 (36 take, 2 counters), none refused.
- A hold card ("Not a trade") is no longer one of the three; it appears apart, only for a sell-list player whose candidate sales were checked (5 teams).

**Who moves first (lead's check, 2026-12-28).** "Passes acceptance for the partner" has two forms: the partner takes it as an offer from you ("you propose"), or the partner's own search would send it ("they propose"). In the second form the partner's desk often does not take the same trade as a received offer, because a received offer counts next-year gain at 60%. Such a card therefore no longer says "Propose to ...": it says not to count on a yes if you send it, carries the chip "only if they offer it" and `firstMove: 'theirs'`, and is chosen only after the trades you can propose yourself. In the two invented leagues: 38 trades shown, 34 you can propose, 4 only if they offer.

**Beyond next year.** Every shown trade states the second year: picks against players where they go opposite ways, otherwise everything sent against everything received (the engine's 24-month over 12-month figures).

## Why counters are rare

Of 163 other-manager offers answered in sf-tep: take 98, ask 6, change 25, no 34 (oneqb 29: take 9, change 8, no 12). The counter search tried 17,146 variants in sf-tep; 4,621 failed the partner level, 874 the owner goal, 710 the fair ratio; 248 reached the exact check and 49 passed. So a counter needs a one or two piece change that keeps the asked-for piece AND satisfies both sides; that is a narrow target, so counters are rare by construction, not by a bug. Rule-built one-for-one offers almost never hit it (1 in about 100).

## Engine change

`prototypes/trade/d-trades/answer.mjs`: an optional `stats` argument that counts counter variants and why they fail. Instrumentation only; no answer changes (test "funnel: ... answer stats hook changes nothing").

## Limits

Player ceilings and floors restate the desk's own limits (judgement); a player's ceiling is a per-trade allowance, not a value of the player. A pick's ceiling and floor restate its value for you and its projected worth (the lower and the higher). The hold rule is a prototype rule. The 1QB league yields few trades by its fixtures.
