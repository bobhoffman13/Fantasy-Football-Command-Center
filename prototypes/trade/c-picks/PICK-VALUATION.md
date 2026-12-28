# Draft-pick valuation: generic or projected, and what lies between

Sprint 4, item 1 (approved research). Nothing here changes a screen other than a closed card in the hidden Trade lab. No method is chosen for the owner.

Labels used for every finding:
**MEASURED** = our own executable experiment (seeded, rerunnable); **MARKET OBSERVATION** = read off FantasyCalc's public rows on one date;
**PROVIDER STATEMENT** = what FantasyCalc itself says (see 2.4); **ASSUMPTION / JUDGEMENT** = a choice, not measured.

Rerun everything:
```bash
node prototypes/trade/c-picks/experiments/gap.mjs           # section 2 and the headline numbers
node prototypes/trade/c-picks/experiments/simulate.mjs      # section 4 (about 8 s); add "calibrate" for the world constants
node prototypes/trade/c-picks/experiments/sensitivity.mjs   # section 7
node --test prototypes/trade/c-picks/valuation.test.mjs test/tradelab-picks.test.mjs
```

## 1. The question

FantasyCalc (superflex, 12 teams, half PPR, 2026-12-26) prices a plain "2027 1st" at 2,966 but "Early" 5,347, "Mid" 3,520, "Late" 2,772
(equal mix 3,880). The lab's projected approach gives the weakest team's first 4,639, the middle team's 3,908 and the strongest team's 3,204: even the
strongest team's projected first is priced above the generic first. Is that appropriate? Keep both values; explain the gap before calling it an uncertainty discount.

## 2. Data and the gap

**Data.** One-off reads of `api.fantasycalc.com/values/current?isDynasty=true` on 2026-12-26 for superflex 10/12/14 teams full PPR, 1QB 12 teams full PPR and
superflex 12 teams half PPR. Only the 24 pick rows per setting (name, value, 30-day trend) are kept: `data/fantasycalc-picks-2026-12-26.json`. No schedule, no collection.
The half-PPR rows reproduce the numbers above exactly; the other settings differ by a few percent.

### 2.1 Internal consistency (MARKET OBSERVATION)

| Round (SF 12, half PPR, 2027) | Early | Mid | generic | Late | equal mix | k = generic / mix | generic's place from Late (0) to Mid (1) | weight on Early and on Mid that reproduces generic |
|---|---|---|---|---|---|---|---|---|
| 1st | 5,347 | 3,520 | 2,966 | 2,772 | 3,880 | 0.764 | 0.26 | 0.058 each (Late 0.88; any mix needs Late 74% to 92.5%) |
| 2nd | 2,278 | 1,936 | 1,777 | 1,620 | 1,945 | 0.914 | 0.50 | 0.161 |
| 3rd | 1,379 | 1,191 | 1,141 | 1,055 | 1,208 | 0.944 | 0.63 | 0.187 |
| 4th | 944 | 850 | 829 | 786 | 860 | 0.964 | 0.67 | 0.194 |

- In **every round, every format and every league size** the generic row sits between Late and Mid. It is not between Mid and Early, nor at the equal mix.
- The ratios are the **same to three decimals** in superflex and 1QB and in 10, 12 and 14 teams (k = 0.764 or 0.765 for a 1st everywhere), and the values change by
  only about 1% from 10 to 14 teams. This is consistent with one fixed curve times a scale factor per setting, rather than rows measured separately per league size or format (the provider does not say). An "Early 1st" means the same value in a 10-team league (picks 1 to 3) and a 14-team league (1 to 4).
- **30-day trend** (the provider's own field): the three tier rows rose 4.1 to 5.7% in 30 days, the generic row 0.7% (+21). If the generic row were the
  same picks as the tier rows in a fixed mix, they would move together. They do not, so the generic and the tier rows behave like separately
  estimated series, at least over time.
- To reproduce the generic price from the tier rows, a pick of unknown slot would have to be Late at least 74% of the time (74% if all the rest is Mid, 92.5% if all the rest is Early, 88% with equal Early and Mid). Equivalently: the strongest team's own
  projection falls to the generic price only at r = 0.63 (the lab's r after about 3 games); the second strongest at 0.78, the third at 0.89 (MEASURED, `gap.mjs`).
- The discount (1 - k) shrinks with the round: 24%, 9%, 6%, 4%. It grows with the spread of the tiers (coefficient of variation of the equal mix 0.28, 0.14,
  0.11, 0.075) roughly in proportion (1 - k is 0.84, 0.62, 0.51, 0.49 of it). This fits an uncertainty discount, but also a selection effect that matters most where tiers differ most.

### 2.2 Candidate explanations and what supports each

| Explanation | For | Against / unknown | Label |
|---|---|---|---|
| **Uncertainty (risk) discount**: managers pay less for an unknown slot | discount grows with tier spread (2.1) | 24% is large for a lottery whose worst case is the Late price; risk aversion alone rarely gives that | hypothesis, not tested |
| **Selection: which picks are traded as "generic"**. Firsts sold in-season come mostly from contenders (they buy players with them); if a trade of such a pick is recorded as a plain "1st", the plain row is a contender's pick | the generic row sits near Late (0.26 of the way to Mid); it equals a top-3 team's projection in mid-season | we cannot see FantasyCalc's trades or how it labels picks | hypothesis, not tested |
| **Timing**: tier rows and the plain row estimated over different windows (tiers recent and rising toward the draft, the plain row older or smoother) | 30-day trends: tiers +4 to 6%, generic +0.7% | the window lengths are not published | MARKET OBSERVATION + hypothesis |
| **Provider methodology**: a fixed curve scaled per setting | ratios identical across formats and sizes | the rule itself is not published | MARKET OBSERVATION |
| **Liquidity / trade volume**: thin tier samples | none: the API's `maybeTradeFrequency` and spread fields are empty for picks | unknown | not checkable |
| **Manager behaviour** (anchoring on "a 1st") | plausible | no data here | ASSUMPTION |

Conclusion: **the gap cannot be attributed to an uncertainty discount alone.** At least part of it is likely a property of how the provider builds the rows
(same ratios everywhere, separate trends). None of the explanations can be confirmed with public data. Hence both values are kept.

### 2.3 Our own side (MEASURED, `gap.mjs`)

- **Convexity.** The middle team's expected slot is 6.3 (a Mid pick, 3,520), but its expected price over the slot chances is 3,908 (+11%): the Early tail
  is worth far more than the Late tail costs. B is the right expectation if the slot chances are right; it is not a price at the expected slot.
- **Is the strongest team's chance of an Early pick realistic?** At the pre-season r = 0.44 the model gives 9.3% (12 teams); the simulation (section 4)
  realises 8.2%. The engine's correlation was also checked on real leagues before (picks.json `check`: chance of staying in the bottom four, model 0.503,
  measured 0.503, REAL). After week 3 the model's 2.0% is below the simulation's 3.8% (see 4.2, point 5).
- **Today's date.** The headline 4,639 / 3,908 / 3,204 is the pre-season r 0.44. On 2026-12-26 the lab (in-season, week 17) uses r 0.99 and the weakest
  team's first is priced 5,347, the strongest's 2,772. **Defect found and fixed (review round 1):** once Sleeper's season type became "off" (after the NFL
  season, before the rookie draft) `runTradeLab` passed `weeksPlayed: 0`, so the projection fell back to the pre-season 0.44 (weakest 4,639 instead of 5,347,
  strongest 3,204 instead of 2,772) while the strength still came from the full record. Weeks played now come from the records themselves (`weeksPlayedOf`:
  median of wins + losses + ties per weekly game), so confidence always matches the strength it projects from, in season and out of it. A slot confirmed by
  Sleeper's draft order is used as known (`withConfirmedSlot`, `built.draftSlots`), but the lab view does not load Sleeper's draft object yet: the app has the
  calls (draft screen), the lab does not use them. Playoff results are not read either, so after the season r 0.99 still misplaces playoff teams a little (4.2).

### 2.4 Provider statement

**PROVIDER STATEMENT** (FantasyCalc FAQ, read by the lead on 2026-12-27):
- values come from real trades;
- an optimization pass sets the initial values;
- trades with a large value gap are removed;
- the algorithm runs separately for 1QB and superflex, and a regression adjusts for TE premium, PPR and team count;
- the final value is a recency-weighted average of implied trade values;
- values follow an exponential curve.

**Not published:** how pick rows are priced, what Early / Mid / Late cover, and the recency half-life. So the question of section 1 (why the plain
"1st" row is below every tier) is still not answered by the provider. Earlier, second-hand only: a third-party article says FantasyCalc "greatly devalues
future picks, partially because it's agnostic as to where they'll end up" (thirdc.cc, "are you overpaying for picks"). Open question 1 narrows to the pick rows.

## 3. The methods (valuation.mjs)

All on the provider's scale. G = generic row, T(s) = tier (or slot) price of slot s, p = slot chances of the pick's ORIGINAL team, c = confidence (section 5).

| | Rule | No information | Known slot |
|---|---|---|---|
| **A generic** | G | G | G |
| **B projected** | sum p(s) T(s) | equal mix (3,880) | T(slot) |
| **C blend** | G + c (B - G) | G | T(slot) |
| **D market-consistent** | low + (B - low) (q + (1 - q) c); low = cheapest slot still possible; q solved so that no information gives G (q = 0.175 for a 1st) | G | T(slot) |
| D-mult (rejected) | B k^(1-c) | G | T(slot) |

D says: you are always paid for the worst slot the pick can still become, and for a share of the upside that grows from the market's own share (17.5%) to all of it
as the slot becomes known. The discount is applied once, only to tier prices, never to G. D-mult was rejected because it can price a pick below every slot it can
become (strongest team at r 0.44: 2,666 against Late 2,772: MEASURED), which no buyer would accept. When the generic row is below every tier (not seen in the data)
D falls back to C.

### Headline (2027 1st, SF 12 half PPR, 2026-12-26)

| r (when) | weakest A / B / C / D | middle | strongest |
|---|---|---|---|
| 0.44 (pre-season) | 2,966 / 4,643 / 3,500 / 3,591 | 2,966 / 3,908 / 3,069 / 3,073 | 2,966 / 3,201 / 3,041 / 2,960 |
| 0.66 (after 3 games) | 2,966 / 5,033 / 4,316 / 4,387 | 2,966 / 3,904 / 3,236 / 3,239 | 2,966 / 2,930 / 2,943 / 2,885 |
| 0.82 (after 9) | 2,966 / 5,271 / 4,992 / 5,022 | 2,966 / 3,871 / 3,442 / 3,441 | 2,966 / 2,805 / 2,824 / 2,801 |
| 0.99 (season done) | 2,966 / 5,347 / 5,347 / 5,347 | 2,966 / 3,535 / 3,518 / 3,516 | 2,966 / 2,772 / 2,772 / 2,772 |

(B 4,643 at r 0.44 against the lab's 4,639 at its exact 0.4381; at 0.4381 the module gives 4,639 too: sensitivity.mjs, table by games played.)

## 4. Experiment: which method predicts the realised slot (MEASURED, `experiments/simulate.mjs`, seed 20261226)

**World (ASSUMPTION, calibrated):** true strength N(0,1); weekly score 0.5 x strength + N(0,1); the roster seen before week 1 is strength + 1.15 x N(0,1);
14 weeks of random pairings; 4 playoff teams with 10, 6 with 12 and 14; the lab's own strength rule (record after 3 games, roster as tie-break) and its own r.
The two constants were fitted by grid search so that the best-fitting r is 0.44 before week 1 and 0.82 after week 9 (the REAL values in picks.json).
**Target:** the tier price of the slot each pick became, on today's rows: "what it would cost today if its slot were known". So the experiment measures the
slot question only, not the market's drift toward the draft. 4,000 leagues (12 teams, standings), 2,000 otherwise.

### 4.1 Headline: calibration by strength group (12 teams, reverse standings, playoff teams by playoff result)

**Read this first: what is and is not evidence.** Every simulated season fills each slot exactly once, and the slot chances of `projectLeague` add up to
one per slot across the league (a doubly stochastic matrix). So **league-wide** B's bias is 0, A's bias is the generic row minus the equal mix (-914), and the
blend weight that makes C unbiased is 1.00, for any r and any draft rule: these are **arithmetic identities, not findings** (the toilet-bowl world shows the
same 0). The world's two constants were also fitted so that the lab's r is right at 0 and 9 games. The non-circular evidence is: the bias **within
strength groups** (below), the out-of-sample weeks 3 and 6, the over-confidence under other draft rules (4.3), and the market observations of section 2.

| games | lab r | best-fit r | B bias weakest / middle / strongest third | realised minus expected slot, same groups | A bias minus its constant shift, weakest / strongest | strongest team P(Early) model / realised |
|---|---|---|---|---|---|---|
| 0 | 0.44 | 0.48 | -56 / 11 / 45 | -0.17 / 0.03 / 0.14 | -523 / +493 | 0.093 / 0.082 |
| 3 (out of sample) | 0.66 | 0.60 | 25 / 8 / -33 | 0.11 / 0.08 / -0.19 | -717 / +657 | 0.020 / 0.038 |
| 6 (out of sample) | 0.75 | 0.73 | -9 / 28 / -18 | 0.00 / 0.15 / -0.15 | -883 / +776 | 0.005 / 0.007 |
| 9 | 0.82 | 0.80 | -62 / 72 / -10 | -0.12 / 0.23 / -0.11 | -1,045 / +862 | 0.001 / 0.001 |
| 12 | 0.92 | 0.88 | -25 / 95 / -70 | -0.02 / 0.34 / -0.32 | -1,198 / +913 | 0 / 0 |
| 14 | 0.99 | 0.93 | 49 / 101 / -150 | 0.05 / 0.45 / -0.50 | -1,357 / +932 | 0 / 0 |

B stays within about 100 of the realised price in every group up to 12 games; after 14 games the strongest third is over-valued by 150 and the middle under-valued
(playoff results, which the lab does not read, still move them). A cannot tell weak from strong: with its constant shift removed it is still 500 to 1,350 too low
for the weakest third and too high for the strongest. 10 and 14 teams: B group biases within 60 up to 12 games in both, same pattern.

### 4.2 Accuracy, and what part of it is only the constant shift

| games | RMSE A / B / C / D | RMSE with each method's league-wide shift removed A / B / C / D |
|---|---|---|
| 0 | 1,416 / 987 / 1,289 / 1,276 | 1,082 / 987 / 1,045 / 1,029 |
| 3 | 1,416 / 909 / 1,091 / 1,080 | 1,082 / 909 / 952 / 938 |
| 6 | 1,416 / 806 / 945 / 935 | 1,082 / 806 / 852 / 839 |
| 9 | 1,416 / 700 / 801 / 792 | 1,082 / 700 / 742 / 731 |
| 12 | 1,416 / 577 / 600 / 597 | 1,082 / 577 / 585 / 582 |
| 14 | 1,416 / 441 / 438 / 439 | 1,082 / 441 / 438 / 439 |

1. **Most of the gap in RMSE between A, C, D and B is the constant shift** (the identity above), not forecasting skill. With the shift removed B is still best
   up to 12 games, but by less: against D by about 4% from 0 to 9 games and 1% at 12; against A by 9% at 0 games and 35% at 9.
2. **B does not have the lowest RMSE at every week.** After 14 games it is narrowly worst: 12 teams 441 against C 438 and D 439; 10 teams 366 against 365; 14 teams
   398 against 397. Once the regular season is over, a little shrinkage toward the middle helps, because the playoffs still move playoff teams.
3. **A, C and D are lower than the realised slot price by construction**, because the generic row is. That does not make them wrong as *prices* (the market may
   really pay less for an unknown slot); it means they are not forecasts of the pick's later value. The experiment has no market in it and cannot tell which reading is true.
4. **A blend toward the generic row cannot be justified by accuracy.** That the unbiased blend weight is 1.00 is an identity; the least-squares weight is 0.97 to 1.02
   under reverse standings (0.83 to 0.95 under the other rules, i.e. only where the slot chances themselves are over-confident). So C and D are price conventions,
   to be justified as a market discount (section 2), not by forecasting.
5. The slot chances are calibrated in this world (slope of realised on B 0.94 to 1.10; realised slots within 0.25 of the expected up to 9 games). Since the world was
   fitted to the lab's r at 0 and 9 games, only weeks 3 and 6 are an outside check: there the simulation's best-fit r is 0.60 and 0.73 against the lab's 0.66
   and 0.75, so the lab's week-3 projection is slightly over-confident in this world (strongest team P(Early) 2.0% against 3.8%).

### 4.3 Other draft-order rules (12 teams; the lab always assumes standings)

| rule | best-fit r at 0 / 3 / 9 / 14 games (lab: 0.44 / 0.66 / 0.82 / 0.99) | slope realised on B at 9 games | weakest P(Early) after 9: model / realised |
|---|---|---|---|
| potential points (all teams by points possible) | 0.55 / 0.58 / 0.73 / 0.80 | 0.85 | 0.96 / 0.85 |
| lottery for non-playoff teams (ASSUMPTION: worst team most tickets) | 0.40 / 0.55 / 0.73 / 0.83 | 0.92 | 0.96 / 0.84 |
| toilet bowl (consolation winner picks first) | 0.35 / 0.50 / 0.68 / 0.75 | 0.82 | 0.96 / 0.68 |

Under any rule other than reverse standings the lab's projection is **over-confident** (slope below 1), most for a toilet bowl. The fix is a rule-specific r (the
best-fit column above is a first estimate from this synthetic world), not a blend toward the generic row. The lab does not know a league's rule (open question 3).

**Out-of-sample check of the world:** fitted to weeks 0 and 9, the simulation gives r 0.60 after 3 games and 0.73 after 6 against the REAL 0.66 and 0.75. Early
in the season real records are a little more telling than the simulated ones; the model's week-3 projection is a little over-confident in the simulation (slope 0.94).

## 5. Confidence: how it is estimated and calibrated

- **Definition:** c = 1 - Var(slot | what we know) / Var(slot of a random team) = (n^2 - 1) / 12. 0 = no information, 1 = slot known. It is computed from the
  slot chances, not set by hand, so it is right exactly when the slot chances are right.
- **Calibration:** the simulation calibrates the slot chances themselves (slope of realised on B, best-fit r by week and by rule, section 4). For C and D no further
  constant is needed; the shape of D's fading (linear in c) is an ASSUMPTION.

How each factor is handled:

| Factor | Handling |
|---|---|
| Exact confirmed draft position | c = 1, the slot or tier price, via `built.draftSlots` (Sleeper's slot_to_roster_id; tested). The lab view does not load the draft object yet, so today this path is unused. FantasyCalc gives only Early / Mid / Late for 2027 (and no tiers for 2028 and 2029); the card says "the provider prices only broad tiers". |
| Completed regular season / playoffs | weeks played from the records (fixed: the off-season no longer falls back to 0), so r 0.99 after 14 games, in and out of season; MEASURED best fit 0.93 because playoff teams' order still moves with playoff results, which the lab does not read (4.1). |
| Remaining games | the lab's r by weeks played (picks.json afterWeek, REAL), weeks now counted from the records; simulation agrees within 0.02 after week 6 and 9 (9 was fitted), 0.06 below at week 3. |
| Draft-order rules (standings, max PF / potential points, lottery, toilet bowl, commissioner-set) | MEASURED (4.3): standings calibrated; the others over-confident with the standings r. Commissioner-set: only an exact order helps (c = 1); otherwise unknown, fall back toward generic. |
| League size | 10 / 12 / 14 measured, same conclusions. Provider rows do not change with size (2.1). |
| Original team strength / roster depth | the lab's strength (roster value of the 10 best before 3 games, record after). Depth beyond the 10 best: not used (ASSUMPTION). |
| Age and future outlook (picks 2+ years out) | r 0.30 one year ahead (REAL), 0.15 and 0 later (ASSUMED); c falls toward 0, so C and D approach the generic row. Age is not used (open question 4). |
| Previous season | enters only through the roster; not separately. |
| Ownership transfers | a traded pick is projected by its ORIGINAL team, never the holder (tests). |
| Time to the draft | the provider's own row for each listed season (2027 to 2029); later seasons: the last row times the round's ratio per missing year (section 6). |
| Performance uncertainty | inside r. |
| Market liquidity | no data (the provider's frequency fields are empty for picks): ASSUMPTION, not adjusted. |
| Class strength | no data: ASSUMPTION that the provider's rows already hold the market's view; the lab adds none. |
| Missing or conflicting information | unknown, foreign or conflicting original team: c = 0, so the card shows only the plain market price with the reason (tests). Tier rows without a generic row: only B is given. A season without its own tier rows (2028, 2029) gets B from the 2027 tier shape scaled to its own generic row: an ASSUMPTION that can be large (2028 middle team: B 3,204 against the provider's 2,435), printed on the card. |

## 6. Time discount by round (MARKET OBSERVATION and code check)

Market one-year ratios (2028/2027, 2029/2028, superflex): 1st 0.82 / 0.84, 2nd 0.88 / 0.90, 3rd 0.91 / 0.95, 4th 0.99 / 1.00; 1QB the same. The engine's flat 0.8
(REAL, firsts) fits a 1st but overstates the wait for later rounds: a 4th loses nothing in a year on the market. Recommendation: by round, from the provider's own rows
when present (`roundRatio`), else 0.83 / 0.89 / 0.93 / 1.0 (`ROUND_RATIO`, MARKET 2026-12-26).

**Where double discounting could happen, and the guard:**
- A provider row for a later season already contains the market's wait. Multiplying it again by perYear would discount twice. `pricesFromTable` (picks.mjs) already
  uses a season's own row without perYear; `rowsFor` (valuation.mjs) does the same and applies the ratio only for seasons the provider does not list, once per
  missing year. Tests: the 2028 and 2029 rows come out unchanged in both readers; 2030 = 2029 x q, 2031 = 2029 x q^2; a 4th keeps its value.
- The unknown-slot discount is applied only to tier prices in D, never to G (tests: D with no information equals G exactly).
- A season without tiers borrows the nearest season's tier shape scaled to its own generic row (ASSUMPTION: shape does not change), not the 2027 tiers times a discount.

## 7. Sensitivity (`experiments/sensitivity.mjs`, A / B / C / D)

| change at r 0.44 | weakest | middle | strongest |
|---|---|---|---|
| as read | 2,966 / 4,643 / 3,500 / 3,591 | 2,966 / 3,908 / 3,069 / 3,073 | 2,966 / 3,201 / 3,041 / 2,960 |
| Early +20% | 2,966 / 5,340 / 3,722 / 3,822 | 2,966 / 4,265 / 3,108 / 3,111 | 2,966 / 3,300 / 3,072 / 2,988 |
| Early -20% | 2,966 / 3,945 / 3,278 / 3,352 | 2,966 / 3,551 / 3,030 / 3,036 | 2,966 / 3,102 / 3,009 / 2,935 |
| generic +10% | 3,263 / 4,643 / 3,702 / 3,932 | 3,263 / 3,908 / 3,333 / 3,344 | 3,263 / 3,201 / 3,243 / 3,038 |
| generic -10% (below Late: D falls back to C) | 2,669 / 4,643 / 3,298 / 3,298 | 2,669 / 3,908 / 2,805 / 2,805 | 2,669 / 3,201 / 2,839 / 2,839 |
| no gap (generic = equal mix) | 3,880 / 4,643 / 4,123 / 4,643 | 3,880 / 3,908 / 3,883 / 3,908 | 3,880 / 3,201 / 3,664 / 3,201 |

By r and by weeks played: see the headline table (3); r 0 gives A = C = D = 2,966 and B = 3,880 for everyone. B moves most with the Early price (the convex tail);
C and D move most with the generic row; with no gap D equals B. A 2030 first (no provider row) from the 2029 row 2,048: 1,638 at a ratio of 0.8, 1,700 at 0.83, 1,843 at 0.9.

## 8. Five outputs per pick (valuation.mjs `valuePick`)

1. **Market price now:** the generic row, plus the tier row of a known slot (or the most likely tier with its chance, for information); the slot row if the provider has one.
2. **Estimated future asset value:** B, the expected price once the slot is known, on today's prices.
3. **Personal value:** D x 0.85 (contend) / 1.0 (middle) / 1.15 (build). JUDGEMENT: a pick gives no points this season; the sizes are kept small against the market's
   own Early/Late spread (1.9x) so a mode tilts, never outweighs, the slot. The desk's mode (desk.mjs / direction.mjs, the owner's label when set) picks the row.
4 and 5 below are the buy ceiling and sell floor; also given: **market range**, from min(A, D), the lowest reading of today's market, to max(A, B), what the pick is expected to be worth.
4 and 5. **Rough guide to buying (ceiling) and selling (floor)** (JUDGEMENT, revised after review: the first version collapsed to one number in the middle mode). With H = B (expected worth)
   when anything is known about the slot, else A (the plain market price):
   - most to pay = min(personal value, H): never above what the pick is worth to you, nor above what it is expected to be worth;
   - least to accept = max(personal value, H): never below what it is worth to you, nor below what a buyer who projects the slot as we do should pay.
   So the ceiling is never above the floor, and they are equal only where nothing separates the views: a known slot, a round priced with one row, or a pick
   with nothing known about its slot, in the middle mode. Examples (2027 1st, pre-season r, most to pay / least to accept): weakest team's pick 3,048 / 4,639
   for a contender, 3,585 / 4,639 middle, 4,123 / 4,639 rebuilding; strongest team's 2,516 / 3,204, 2,960 / 3,204, 3,204 / 3,404. Between the two a trade is
   neither clearly good nor clearly bad for you. The card calls these "a rough guide, not advice".

In the hidden Trade lab: "Your picks, valued four ways" (closed card) lists your own picks in plain words: plain market price (A), price for this pick (D),
expected worth once the draft order is known (B), how sure we are of the slot (low / medium / fairly high / high), every reason and assumption, and the rough
buy / sell guide, on FantasyCalc's scale. With nothing known about the slot it shows only the plain market price and why. **Changes outside the card:** the pick
board (picks.mjs) now gives teams of exactly equal strength equal slot chances, which changes existing pick prices in the lab when strengths tie exactly (before,
the order of the team list broke the tie); and weeks played now come from the records, which changes the lab's pick prices from the end of the NFL season to the
rookie draft (section 2.3). The lab's trade search otherwise uses the existing pick prices.

## 9. Limits

- The target in the experiment is today's tier price of the realised slot: the market's drift toward the draft (tier rows +4 to 6% in 30 days) is not modelled.
- The simulated world is fitted to two REAL correlations; its weekly-score model, playoff sizes, lottery weights and toilet-bowl rule are ASSUMPTIONS.
- Picks one or more drafts ahead are not simulated; their r comes from picks.json (REAL one year ahead, ASSUMED later).
- One date of provider rows; no view into FantasyCalc's trades, labels or windows. The provider's FAQ (2.4) says nothing about pick rows.
- All accuracy here is SYNTHETIC and in-sample. Scored in worlds unlike the calibration world (`STRESS.md`), B holds up in season, but is no better than A
  when preseason strength predicts little, and its ranges are too narrow when the draft rule is not reverse standings and at week 12. There is no historical test.
- Tiers are thirds of the round; within a tier every slot has the tier price (the provider gives no single slots), so convexity inside a tier is ignored.

## 10. Recommendation (not a decision)

1. **Show B (projected) as the estimate of what the pick will be worth.** Evidence that is not an identity: it stays within about 100 of the realised price in
   every strength group up to 12 games, its slot chances match the realised slots, and with each method's constant shift removed it still has the lowest error
   up to 12 games. After the regular season C and D are as good or marginally better (4.2).

2. **Show A (generic) as the price the market charges today**, and the gap between them as "the market's discount for an unknown slot or a quirk of its data: not known which".
3. **If one negotiating number is wanted, use D (market-consistent)** rather than C: it equals the market at both ends, never prices below the worst reachable slot, and
   discounts once. With the rows as read C and D differ by less than 100; D is the safer rule. Neither is a better forecast than B.
4. **Still to fix:** a rule-specific r for leagues that do not use reverse standings (4.3), and loading Sleeper's confirmed draft order in the lab view. The off-season r is fixed.
5. **What would change this:** a provider statement that the plain row is a typical traded pick (then A is a selection artefact and B should lead); evidence that managers
   really pay the generic price for weak teams' firsts (then D should lead); real trade data on draft-day prices against earlier generic prices (the history archive, not active).

## 11. Open questions for the owner

1. May we ask FantasyCalc (or read their FAQ in a browser) how the plain "1st" row is built: which trades, which window, how a pick is labelled Early/Mid/Late?
2. Which number should the lab lead with for a pick: the projected estimate (B), the market-consistent price (D), or both side by side as now?
3. Do your leagues order the rookie draft by reverse standings, by potential points, by lottery or by a toilet bowl? The projection's confidence depends on it.
4. Should age and future outlook of a team change its picks 2+ years out (today: no, the correlation alone fades them toward generic)?
5. Are the personal-value factors (0.85 win-now, 1.15 rebuild) acceptable as a starting point, or do you want to set them?
