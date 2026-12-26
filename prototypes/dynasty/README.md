# Dynasty management prototype

A standalone page that runs the repository's REAL trade engine (`prototypes/trade/`) in the browser on **invented** dynasty leagues, so the owner can judge the whole
experience before anything is integrated. It does not change the app's screens, makes no network calls (the only requests are this repository's own static files),
stores nothing, and every transaction is review-only: the page says what to do by hand in Sleeper.

## Open it
```bash
python3 -m http.server 8080        # from the repository root
# then open http://localhost:8080/prototypes/dynasty/index.html  (phone width works best)
```
Tests: `node --test --test-timeout=60000 test/dynasty-proto.test.mjs`.

## Views
- **Teams**: two invented leagues (Superflex TE-premium, 12 teams, week 9; 1QB, 10 teams, off-season). Each team shows its intended type and the engine's own label. Tap one to play as it.
- **My team**: direction (engine label, owner override, "what if contending / rebuilding", side-by-side of what changes), competitive window, position-by-position rank against the league with
  vulnerabilities, who loses value soon, line-up and bench rank, future draft capital with the pick valuation (market price, price for this pick, expected worth, how sure).
- **Offers**: example incoming offers built by rule for your team, plus a builder for your own. Each shows hold vs accept vs counter, the legal line-up before and after, forced cuts (with IR and taxi moves), and the six answers.
- **Targets**: buy and sell candidates with a concrete package, the other team's direction, needs and surplus, and the six answers.
- **Hard cases**: offers worth more on the price list that the engine does not recommend (below).

The six answers on every recommendation: what to do, why, why the other manager would agree, what you give up, what could change it, how confident (low / medium / fairly high).
A, B and C are always shown apart: **A** market price today, **B** expected value in a year, **C** value for your team. A market discount alone is never called undervaluation.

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
- **Everything in `leagues.mjs` is invented**: players, teams, records, traded picks and the FantasyCalc-like price table (players and pick rows; 2030 has no pick rows on purpose).
- Engine parameters keep their own labels (REAL / ASSUMED / JUDGEMENT) in `prototypes/trade/d-trades/desk.mjs`.
- Prototype judgements: the competitive-window text, the strength / weakness thirds, "thin" (backup under 62% of the weakest starter), "old" ages, the flex split between RB and WR, the cut-offs that turn the engine's uncertainty into low / medium / fairly high, the hard-case offer rules, the inbox rules.
- Confidence uses only engine figures: the promised weekly points (measured wrong-rates by size), the gap between the price difference and the experts' own spread, the pick model's own slot confidence, the quarterback rule. It is never raised to look decisive.

## Hard cases and what the engine said (sf-tep league, seed fixed)
1. Contender offered five firsts for a starting RB (1.26x on the price list): engine **no** (-6.2 points a week, title chance 30% to 21%).
2. Rebuilder offered an old WR at 55% of his price (1.63x): engine **no** (+7.1 points a week but -1,097 next-year value; the discount itself is no reason).
3. Superflex team with one startable QB offered two skill players for him (1.17x): engine **no** (would be left without a starting QB).
4. TE-premium team offered three players for its best TE (1.37x): engine **take** (+5.9 points a week). This does NOT match the lesson we expected (a positional edge); the page says so.

## Known limits
- Invented leagues; real leagues need the adapter's data and FantasyCalc values (not wired here).
- Counteroffers are rare in the engine (only about 1 in 100 one-for-one offers gets one), so most offers answer take or no; the Offers view searches for one example per team when it exists.
- Team types are intentions; engine labels differ for some (rebuilding and young teams read "asset accumulation", the pick-rich team too). Tests document this.
- Pick slots come from simulated team strength; no draft order is known. Tight-end and quarterback depth use a simple starter count.
- Draft capital "substantial / lacking" cut-offs are judgement. Season simulations use 300 runs (the lab uses 1,500), so title chances move a point or two between runs of different settings.
- Not final design: layout is for clarity only.
