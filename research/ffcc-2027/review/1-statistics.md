# Review 1: statistics

I wrote none of the work. Everything below comes from my own code and joins in `review/1/` (`cd review/1; /home/user/ffcc-venv/bin/python aN_*.py`, each under a minute; run a1 and a5 first),
results in `review/1/results/`. Taken from the authors' caches, so not independently checked: their model forecasts (a7, a9), their player forecast (a4b), the asset table behind "0.47 [0.31, 0.62]" (a6),
the extracted 1QB pages before 2020 (a3, a5, a8, a11) and the draft and college tables (a12). Square brackets are 95% intervals.
Five of their scripts, rerun from a copy, gave identical files (`check_raw.py`, `s1_realtrades.py`, `trades_power.py`, `07_worth.py`, `q2_sources.py`).

**In one sentence:** the seven headline results are real and I found no leak, but five of them are stated for more than they show: one season, one price scale, invented leagues or the wrong unit.

| # | Claim and place | Verdict | My evidence | Matters | Smallest correction |
|---|---|---|---|---|---|
| 1 | Expert line-ups are worth 0.00 wins [-0.10, 0.09]; never starting an absent player +0.10 (LEDGER:60) | **confirmed** | a1: -0.03 [-0.13, 0.06]; +0.08 [0.06, 0.10] | High | None. Keep "one season" |
| 2 | Luck 48%, rosters 42%, moves 6%, line-ups 5% (LEDGER:61, behaviour:15) | **weaker than claimed** | a2, no expert ranks needed: luck 46% in 2020, 56% in 2019. 48/42 is 2020 alone. Of the 42, only 17 were visible on day 1; 24 are breakouts and injuries. Intervals of 1 point (behaviour:76-81) resample leagues of one season; the seasons differ by 10 points | High: "Work on rosters" rests on it | LEDGER:61: "2020: luck 48, visible roster 17, what players turned into 24; luck 51 to 56 in 2019" |
| 3 | At the same dynasty price the younger player gains +0.40 / +0.47 in a year (LEDGER:54) | **confirmed** | a3, own age thirds: +0.37 [0.28, 0.47], +0.37 [0.31, 0.43]. Not regression (measured from day 90: +0.30, +0.29), not survivorship (listed players only: same), not curvature (straight line in rank +0.14, +0.18), not the pairs (shuffled birth dates: 0 of 200 as big). a11: 2026, June to December, +0.23 and +0.18, as in earlier years. Cost: 20 [11, 30] points above replacement a season | High | None |
| 3b | 335 real swaps, +54% [30, 86] (same line) | **weaker than claimed** | a5: 323 swaps, +54% [27, 85], but in 260 the young side is in his first or second year; the other 63 give +28% [-11, 79] | Medium | Add "four in five were rookies or second-year players" |
| 4 | Redraft favourite scored more in 62% of same-price pairs (LEDGER:29) | **confirmed** | a4: 60% [56, 65] and 62% [59, 65]. The target counts only weeks in which a forecast that starts from the redraft rank clears replacement (`panel.py:63`): slightly circular, worth about 1 point (a4b). 2026: 59% and 64% on my pairs, not 66% (B:9) | High | B:9: 2026 is one season, give it as 59 to 66% |
| 5 | Of 100 paper points 47 [29, 61] are left; "factor 0.5 in every trade view" (LEDGER:62) | **confirmed**; the rule: **weaker than claimed** | a6: 0.47 [0.31, 0.62]; players only 0.46 [0.17, 0.72] or, as a ratio of sums, 0.36 [0.14, 0.59]; by half year 0.25 to 0.66 | High | "0.5 on consensus values; players only about 0.4; not tested on FantasyCalc values, which the app shows" |
| 6 | Next year's first costs 50 to 85% more in January and February (LEDGER:64) | **weaker than claimed** | a6: +69% and +67%, but 8 and 17 trades, two winters, one operator. No interval over two winters is possible | Medium | "Two winters" beside the number; advice stays "promising" |
| 7 | The pick side leads by +0.46 [0.33, 0.64] after two years (markets:96) | **weaker than claimed** | a8, next firsts only: +0.84, by class 0.64, 0.91, 1.34; with the class as unit [0.09, 1.84]. These are the classes with the biggest rookie edge; C sees it shrink to 1.2 times by 2025 | High for 2027 | Interval by draft class; do not carry the number into 2027 |
| 8 | Two players for a star add up to 0.78; "ready" (LEDGER:63, CAPABILITIES:56) | **weaker than claimed** | a6: 0.77 [0.69, 0.86] on the DynastyProcess scale, 0.94 [0.87, 1.06] on R1's flatter curve. The number belongs to the scale | High: wrong offers if used on other values | Name the scale in both lines; keep 0.78 away from FantasyCalc values |
| 9 | Own weekly model -0.65 against Sunday's experts (LEDGER:52) | **confirmed** | a7: -0.59 [-0.83, -0.34], 0 of 6. Lists were committed 2.6 to 10.4 hours before kickoff in all 101 weeks. Fair: with Friday's injury report the model only equals Thursday's experts (+0.04 [-0.68, 0.75]) | High | None |
| 10 | Untouched Thursday line-up -2.36 (LEDGER:53) | **weaker than claimed** | a7: -1.87 [-2.49, -1.24] with my rosters; 70% of it is absent players. Real managers lose only 0.7 to 0.8 points a week that way (R2, a1) | Medium | Add "real managers already repair most of it" |
| 11 | May rookies 1.51 times; 1.11 for 2027 (LEDGER:37) | **confirmed** | a8: 1.50 and 1.50; 72 recipes give 1.31 to 1.63. 2027: medians 1.16 and 1.07. "Mostly gone" is shaky in Superflex: trend p 0.21 in the median recipe, not 0.01 | High | LEDGER:37 mixes formats: Superflex 2025 is 1.24, not 1.16 |
| 12 | College numbers add nothing after the draft (LEDGER:38) | **confirmed** | a12, own model, 1,044 players: -0.002 [-0.009, 0.005]; draft position alone 0.161 | Medium | None |
| 13 | Own opinions deserve 24% [17, 28]; 11.9 promised, 6.5 arrived (LEDGER:44) | **weaker than claimed** | a9: 0.24 [0.13, 0.34] with players resampled; for choosing inside a position 0.15 [0.04, 0.27]; another opinion ("last season again") 0.07. Own search: 12.7 promised, 9.0 [6.5, 11.6] arrived. It is workstream E's model, not the owner's ranking; leagues are drawn, no trade was ever offered | High | Label LEDGER:32 and 44 "REAL points, invented leagues" (as G does); weight 0.15 inside a position until the owner's ranking has a record |
| 14 | 84% of team-weeks have a starter who cannot play, 19.3 points [19.1, 19.5]; "gone" wrong for 13.0% (LEDGER:18, 21) | **confirmed**, but 19.3 misleads | a1: 77% and 83%, 19.1 and 21.6 points; a2: 13.1%, level on wins 33%. 19.3 is the cost of a line-up nobody leaves alone; the interval is narrower than the gap between the two seasons | Medium | Add "about 0.8 points are left after what managers fix themselves" |
| 15 | "REAL = history the method had not seen" (LEDGER:5) | **wrong** | CONTRACTS:16 also allows "descriptive". Most of R1, R2, A and the ten season rules describe the years they were found in; season report:36 says the list was fixed after a first look at them | High: decides how all rows are read | Use the CONTRACTS wording and mark each row "tested" or "described" |
| 16 | Yearly pick discount "0.85 ASSUMED until R1 delivers" (CAPABILITIES:122, c-picks:292) | **wrong (out of date)** | R1 delivered: 0.54 to buy, about 0.8 in worth (markets:136-138). Also B:160 and D:45 still use a price gap of 1.58 where R1's final is 1.49 | Low | Replace the three places |

## The chair's question
**Out of sample?** The model tests of B, C, D and E are: they train on earlier seasons only, and I found no feature or price from the future. (In B the yardstick, not the predictor, is fitted on all six seasons: replacement level, forecast weight.)
Most of R1, R2, the audit and the season rules are descriptions, not tests.
**Right unit?** Mostly (season, class, star and quarter). Not in rows 2, 7, 13 and 14, where seasons, draft classes or players were left out and the intervals are too narrow.

**How many tests?** By my count of the reports about 950 searches for an edge (season models 320, markets 275, picks 125, valuation 100, weekly 75, trades 30, behaviour 25). Chance alone makes about 48 of them "significant",
24 in the hoped-for direction. A machine count of all result files (a10, approximate) finds 2,550 effects with an interval, about 30 of the significant ones probably false.

- **Survive the hardest correction (p below 0.00005):** the age effect in 1QB (p 0.000006) and the shrinking of paper gains.
- **Survive a 5% false-discovery rate (p up to 0.03), and were single main questions, not picks from a list:** age in Superflex, redraft favourite, May rookies, own weekly model worse, Thursday line-up. Age and the redraft favourite also held in 2026.
- **Do not survive:** the shrinking of the rookie edge in Superflex, NFL pick against rookie rank (0.08 after its own 26 tests), momentum in real swaps (p 0.02, one of ten rules), the summer price of next year's first and the pick side's lead (too few cycles and classes to test).

## What nobody tested
1. **The owner's own rankings.** Every "own opinion" result is about a box-score model. The app exists for those rankings, and no dated copy has been scored.
2. **Any real trade after May 2021**, or outside one operator's paid leagues. Whether R1's prices hold today cannot be checked with public data.
3. **Whether 0.5, 0.78, 0.54 and the pick prices hold on FantasyCalc values.** They were measured on DynastyProcess values. The app shows FantasyCalc.
4. **Price and points together.** Buying young gains price and costs 20 points above replacement a season. None of the reviewed workstreams asked whether a team that does it wins more over two or three years (F was still running).
5. **A second season of real line-ups with expert ranks.** Row 1 and the 48/42 split rest on 2020, the Covid season.
6. **A forecast written down in advance.** Fix the age rule, the 1.11 for rookies and the 0.5 now, with dates, and score them in 2027.
