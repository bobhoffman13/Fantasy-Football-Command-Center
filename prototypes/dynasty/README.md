# Dynasty management prototype

A standalone page that runs the repository's REAL trade engine (`prototypes/trade/`) in the browser on **invented** dynasty leagues, so the owner can judge the whole
experience before anything is integrated. It does not change the app's screens, makes no network calls (the only requests are this repository's own static files),
stores nothing, and every transaction is review-only: the page says what to do by hand in Sleeper.

## Open it
```bash
python3 -m http.server 8080        # from the repository root
# then open http://localhost:8080/prototypes/dynasty/index.html  (phone width works best)
```
Tests: `node --test --test-timeout=120000 test/dynasty-proto.test.mjs test/direction-rules.test.mjs`.

## Views
- **Teams**: two invented leagues (Superflex TE-premium, 12 teams, week 9; 1QB, 10 teams, off-season). Each team shows its intended type and the engine's own label. Tap one to play as it.
- **My team**: direction (engine label, owner override, "what if contending / rebuilding", side-by-side of what changes), competitive window, position-by-position rank against the league with
  vulnerabilities, who loses value soon, line-up and bench rank, future draft capital with the pick valuation (market price, price for this pick, expected worth, how sure).
- **Moves**: up to three trades for your team that both sides accept (see the verdict rule below), each with one table on one price scale, the forced cuts on both sides, and the cost beyond next year. A "Not a trade" hold card stands apart and only when it has its own reason.
- **Scenarios**: examples of accept, reject and counter, each found by search and each passing the sender check (below). A decision the search does not find twice is listed as not found.
- **Offers**: example incoming offers built by rule for your team, plus a builder for your own. Each shows hold vs accept vs counter, the legal line-up before and after, forced cuts (with IR and taxi moves), and the six answers.
- **Targets**: buy and sell candidates with a concrete package, the other team's direction, needs and surplus, and the six answers.
- **Hard cases**: offers worth more on the price list that the engine does not recommend (below).

The six answers on every recommendation: what to do, why, why the other manager would agree, what you give up, what could change it, how confident (low / medium / fairly high).
A, B and C are always shown apart: **A** price today (trade-engine price, or list price where a table says so), **B** next-year value (the full figure and the 60% your desk counts, both labelled), **C** value for your team. A market discount alone is never called undervaluation.

## Rules behind the figures
- **One verdict per trade.** A trade is shown on Moves only if your own desk answers it **take** when it is put to you as an offer (`ownVerdict` in `opportunities.mjs`, which is `answer` in `d-trades/answer.mjs`), and the other team's desk would send or take it. An **ask** is shown as a counter: the card says to propose the better version first. The same rule decides whether you or they send first, so a recommendation does not depend on who moves first. The stricter offer rule counts a next-year gain at 60% (`OFFER.trust`); the alternative, your own search rule (`judge`, which counts it in full), let 8 of 45 trades through that your desk would refuse as offers. Result on the invented leagues: 38 trades (36 take, 2 counters), 0 contradictions.
- **One price scale per table.** Every card and table is on the **trade-engine price** (the engine's paid-price curve, `D.worth`), and its rows add up to the headline (`cardTable`). Pick tables that use the pick valuation say **list price** in their heading and are kept separate. The two scales differ a lot for picks (one pick: 2,900 list against 831 trade-engine), so they are never mixed in one sum.
- **One title chance.** Title chance before and after comes from the season simulation for both (`titleOf`), clamped to 0 to 100%, with the simulation's own noise as a range ("18% (17 to 20%)"). The linear slope is not shown. Playoff chance has a range too. 300 runs per team.
- **Borderline labels.** A team label or a mode is called borderline, with the reason, when the cut lies within 2 standard errors of the simulation (`borderOf`, `NOISE_K` JUDGEMENT; one error matches the spread over 20 seeds). Advice that depends on the mode says what the engine would answer under the other mode.
- **Headings follow the panel.** A "no" with a working change found by the search is a counter, not a reject (`verdictOf`, `headingOf`).
- **Beyond next year.** Each card has one sentence comparing the engine's 24-month figures with its 12-month ones for what you give and what you get (`beyondYear`).
- **Limits.** A pick's ceiling and floor are the lower of its value for you and its projected worth, and the higher; a player's ceiling is the per-trade allowance of the desk, not a valuation of the player.

## Which engine produces which number
| Number | Source |
|---|---|
| Player price (A), line-up points, title chance, forced cuts, IR/taxi moves | `trade/adapter.mjs`, `d-trades/desk.mjs`, `b-valuation/engine.mjs`, `b-valuation/rules.mjs` |
| Team label, mode, effects | `d-trades/direction.mjs` |
| Accept / ask / change / no, counteroffers | `d-trades/answer.mjs` (via `js/lib/tradelab.js` `judgeOffer`) |
| Buy and sell lists (A, B, C) | `d-trades/targets.mjs`; packages from `d-trades/trades.mjs` `findTrades` |
| Pick prices, expected worth, slot confidence | `c-picks/valuation.mjs` (see `PICK-VALUATION.md`), `js/lib/tradelab.js` `comparePicks` |
| Strengths, ranks, aging table, window, partner needs and surplus, confidence words | `analysis.mjs` of this folder (arrangement of engine numbers; choices marked JUDGEMENT) |

## Assumption and JUDGEMENT in this prototype
- **Everything in `leagues.mjs` is invented**: players, teams, records, traded picks and the invented price table (players and pick rows; 2030 has no pick rows on purpose).
- Engine parameters keep their own labels (REAL / ASSUMED / JUDGEMENT) in `prototypes/trade/d-trades/desk.mjs`.
- Prototype judgements: the competitive-window text, the strength / weakness thirds, "thin" (backup under 62% of the weakest starter), "old" ages, the flex split between RB and WR, the cut-offs that turn the engine's uncertainty into low / medium / fairly high, the hard-case offer rules, the inbox rules.
- Confidence uses only engine figures and only the ones the answer depends on: weekly points (measured wrong-rates by size, which exist for promised gains only, so a loss is described by its size), the gap between the price difference and the experts' own spread, whether the answer survives the measured 29% to 61% of a gap that lasts a year, the pick model's slot confidence (only when the answer could turn on it), the quarterback rule. It is never raised to look decisive.

## Fixtures are legal leagues
Every roster has exactly its active limit (22 in the Superflex league, 20 in the 1QB league) plus taxi plus the injured reserve players it really holds (none in the off-season league, where the engine counts reserve players as active). A test asserts it, and that no team is due a cut before a trade, so every forced cut the page shows is caused by that trade (the engine's own `utility.cuts`). No good free agents are left on the waiver pool (a swap pass puts the best free player of a position on a roster if he beats the worst filler there).

## Hard cases and what the engine said (sf-tep league, seed fixed)
Each offer is built by a rule and then checked from the SENDER's side: the engine's plausibility for them must be 2 or more ("could go either way") and they must not give away their last starting quarterback. The page says how many offers of that shape passed and how many the engine answered as the lesson says.
1. Contender (team 1) offered two firsts and a second for a starting WR (1.05 times on the price scale): engine **no** (-4.8 points a week, next-year +810; title chance 30% to 24%). Confidence rests on the points loss alone: fairly high.
2. Rebuilder (team 5) offered a 30-year-old star for picks (1.08 times; the discount is no reason): engine **no** (+5.9 points a week but -1,008 next-year value). Under "win now" the same offer would be accepted, and the page says so with the break-even numbers. Confidence: next-year value decides it and the answer holds across the measured 29% to 61% that lasts a year: fairly high.
3. Superflex team (team 8) with one startable QB offered two skill players for him (1.15 times): engine **no** (it would be left without a starting QB). Confidence: medium (quarterback rule).
4. TE-premium team (team 9, the league's best tight ends) offered a starter for its best TE (1.12 times): engine **no** (+1.0 points a week, -863 next year). After the fixture and sender fixes the engine agrees with the lesson; this is one of the offers of that shape, not all (see the count on the page). Confidence: medium (the gap is not larger than the experts' own disagreement).

## Counteroffers and what could change an answer
- When the engine finds a counter (about 1 in 100 one-for-one offers), the page shows it as before.
- For every answer that is not a take the page also searches one change to the offer (add, remove or swap one asset on either side), evaluates each exactly, and shows: what is missing for your rules in the engine's own limits ("+1,008 of next-year value", "+4.6 points a week"), their cheapest single piece that covers it and how the engine reads their side of that, one change that works for both sides if there is one, or the closest change that keeps their side workable.
- The offer is re-run under the other mode (win now against build for later) and the flipped verdict is stated with the break-even numbers. The 47% lasting line, the pick-order line and the injury line appear only when they bear on that answer.

## Direction changes (shared with the trade lab: `prototypes/trade/d-trades/direction.mjs`)
Pick capital is read against the league (1.4 times the middle team, or top third and 1.15 times), not an absolute 20% share. "Retooling" needs next-year rank clearly better (by a sixth of the league) than the line-up rank. An old team (average age at least 26.5, so past the old line within two seasons) that is top-third now and clearly weaker next year steps down one label at any title chance. `test/direction-rules.test.mjs` covers it; the trade lab's tests are unchanged and green.

## Known limits
- This page: invented leagues, invented prices (`invented.mjs`). The engine's own texts that name the real price list are rewritten to "the invented price list". The app's hidden `#/tradelab` screen runs the same `analysis.mjs` and `opportunities.mjs` on a real league (`js/lib/gm.js`, in a worker).
- A pack of several pieces for one star is valued by the engine at a discount, so the ratio on the price scale (shown first) and the engine's own ratio behind the partner's reasons can differ; the page shows both when they do. A sender rarely accepts to give "much more" on the list, so the hard cases are about 1.05 to 1.15 times, not 1.3.
- Counteroffers are rare in the engine; the Offers view searches for one example per team when it exists. Some teams get no trade both sides accept (see `OPPORTUNITIES.md`); the page says so with the reason instead of filling the slot.
- Scenarios: no hold example passes the sender check in the current search depth, so "hold" is listed as not found.
- Team types are intentions; the engine's labels are pinned in the tests (the young and rebuilding teams read "rebuilding" or "asset accumulation").
- Pick slots come from simulated team strength; no draft order is known. Tight-end and quarterback depth use a simple starter count. Season simulations use 300 runs (the lab uses 1,500).
- Not final design: layout is for clarity only.
