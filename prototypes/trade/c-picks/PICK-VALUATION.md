# Draft-pick valuation: generic or projected, and what lies between

Sprint 4, item 1 (approved research). Nothing here changes a screen other than a closed card in the hidden Trade lab. No method is chosen for the owner.

Labels used for every finding:
**MEASURED** = our own executable experiment (seeded, rerunnable); **MARKET OBSERVATION** = read off FantasyCalc's public rows on one date;
**PROVIDER STATEMENT** = what FantasyCalc itself says (see 2.4: we could not read it); **ASSUMPTION / JUDGEMENT** = a choice, not measured.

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
| 1st | 5,347 | 3,520 | 2,966 | 2,772 | 3,880 | 0.764 | 0.26 | 0.058 each (Late 0.88) |
| 2nd | 2,278 | 1,936 | 1,777 | 1,620 | 1,945 | 0.914 | 0.50 | 0.161 |
| 3rd | 1,379 | 1,191 | 1,141 | 1,055 | 1,208 | 0.944 | 0.63 | 0.187 |
| 4th | 944 | 850 | 829 | 786 | 860 | 0.964 | 0.67 | 0.194 |

- In **every round, every format and every league size** the generic row sits between Late and Mid. It is not between Mid and Early, nor at the equal mix.
- The ratios are the **same to three decimals** in superflex and 1QB and in 10, 12 and 14 teams (k = 0.764 or 0.765 for a 1st everywhere), and the values change by
  only about 1% from 10 to 14 teams. The provider's pick rows are one curve times a scale factor per setting; they are not measured separately per league
  size or format. An "Early 1st" means the same value in a 10-team league (picks 1 to 3) and a 14-team league (1 to 4).
- **30-day trend** (the provider's own field): the three tier rows rose 4.1 to 5.7% in 30 days, the generic row 0.7% (+21). If the generic row were the
  same picks as the tier rows in a fixed mix, they would move together. They do not, so the generic and the tier rows behave like separately
  estimated series, at least over time.
- To reproduce the generic price from the tier rows, a pick of unknown slot would have to be Late 88% of the time. Equivalently: the strongest team's own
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
  measured 0.503, REAL). After week 3 the model's 2.0% is below the simulation's 3.8% (see 4.3).
- **Today's date.** The headline 4,639 / 3,908 / 3,204 is the pre-season r 0.44. On 2026-12-26 the lab (in-season, week 17) uses r 0.99 and the weakest
  team's first is priced 5,347, the strongest's 2,772. **Defect found, not fixed:** once Sleeper's season type becomes "off" (after the NFL season, before
  the rookie draft) `runTradeLab` passes `weeksPlayed: 0`, so the projection falls back to the pre-season 0.44 although the order is settled. Proposed fix for the lead.

### 2.4 Provider statement (could not be checked)

fantasycalc.com is a client-rendered app; its FAQ text could not be read without a browser, and no search result came from the site. Second-hand only:
a third-party article says FantasyCalc values come from real trades and that FantasyCalc "greatly devalues future picks, partially because it's agnostic as
to where they'll end up" (thirdc.cc, "are you overpaying for picks"). **We have no PROVIDER STATEMENT on how tier and plain rows are computed.** Open question 1.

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

### 4.1 12 teams, reverse standings (playoff teams by playoff result, champion last)

| games | lab r | best-fit r | mean c | bias A / B / C / D | RMSE A / B / C / D | slope realised on B | strongest P(Early) model / realised |
|---|---|---|---|---|---|---|---|
| 0 | 0.44 | 0.48 | 0.17 | -914 / 0 / -755 / -755 | 1,416 / 987 / 1,289 / 1,276 | 1.10 | 0.093 / 0.082 |
| 3 | 0.66 | 0.60 | 0.41 | -914 / 0 / -534 / -536 | 1,416 / 909 / 1,091 / 1,080 | 0.94 | 0.020 / 0.038 |
| 6 | 0.75 | 0.73 | 0.54 | -914 / 0 / -409 / -411 | 1,416 / 806 / 945 / 935 | 0.99 | 0.005 / 0.007 |
| 9 | 0.82 | 0.80 | 0.66 | -914 / 0 / -303 / -305 | 1,416 / 700 / 801 / 792 | 1.03 | 0.001 / 0.001 |
| 12 | 0.92 | 0.88 | 0.84 | -914 / 0 / -132 / -134 | 1,416 / 577 / 600 / 597 | 0.99 | 0 / 0 |
| 14 | 0.99 | 0.93 | 0.98 | -914 / 0 / -12 / -11 | 1,416 / 441 / 438 / 439 | 0.95 | 0 / 0 |

By strength, pre-season (bias A / B / C / D): weakest third -1,436 / -56 / -1,143 / -1,080; middle -884 / 11 / -784 / -787; strongest -420 / 45 / -337 / -397.
Realised against expected slot: weakest 4.72 vs 4.89, middle 6.53 vs 6.50, strongest 8.25 vs 8.11. After 9 games the same within 0.25 of a slot.

**10 and 14 teams** (standings) give the same picture: A biased -803 (10) and -809 (14); B unbiased with the lowest RMSE at every week; slopes 0.95 to 1.09.

### 4.2 What this shows

1. **B is an unbiased and the most accurate forecast of the slot a pick becomes**, by week, by team strength and by league size, as long as the draft order follows
   reverse standings. Its slot chances are calibrated (slope near 1; realised slots within about 0.2 of the expected ones).
2. **A, C and D are biased low by construction** against that target: the generic row (2,966) is 914 below the average slot price. They are not wrong as *prices*
   (if the market really pays less for an unknown slot), but they are not forecasts of the pick's later value. The experiment cannot tell which reading is true:
   it has no market in it.
3. **A blend toward the generic row cannot be calibrated to be unbiased.** The confidence that makes C unbiased is exactly 1.00 in every run (B and the realised
   price have the same league average, so any weight on G shifts the level down); the least-squares weight is 0.97 to 1.02. So **"confidence-weighted blend" is a
   price convention, not an accuracy gain**: it should be justified as a market discount (section 2), not by forecasting.
4. At the end of the regular season the lab's r 0.99 is too confident for playoff teams (best fit 0.93): their order still depends on the playoffs. Small in money
   (RMSE 441, all methods equal) because playoff teams are all Mid or Late.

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
| Exact confirmed draft position | c = 1, the slot or tier price. FantasyCalc gives only Early / Mid / Late for 2027 (and no tiers at all for 2028 and 2029); the module says "the provider prices only broad tiers". The lab does not read Sleeper's draft order yet. |
| Completed regular season / playoffs | lab r 0.99 after week 14; MEASURED best fit 0.93 because playoff teams' order still moves (4.2 point 4). |
| Remaining games | the lab's r by weeks played (picks.json afterWeek, REAL); simulation agrees within 0.02 after week 6 and 9, 0.06 below at week 3. |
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
| Missing or conflicting information | unknown, foreign or conflicting original team: c = 0, i.e. the generic row, with the reason stated (tests). Tier rows without a generic row: only B is given, nothing invented. |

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
4. **Most to pay (acquisition ceiling)** = min(personal value, max(B, A)). JUDGEMENT: never more than it is worth to you, and never more than the most optimistic market
   reading, because an equal pick can then be bought elsewhere.
5. **Least to accept (selling floor)** = max(personal value, min(A, D)). JUDGEMENT: never less than it is worth to you, and never less than anyone pays for a pick of unknown slot.
   Always ceiling <= personal value <= floor, so the same team never buys and sells at one price.

In the hidden Trade lab: "Your picks, valued four ways" (closed card) lists your own picks with A, B, C, D, the slot share known, the ceiling and the floor, on FantasyCalc's scale.
Nothing else in the lab or the app changed; the lab's trade search still uses the existing pick prices.

## 9. Limits

- The target in the experiment is today's tier price of the realised slot: the market's drift toward the draft (tier rows +4 to 6% in 30 days) is not modelled.
- The simulated world is fitted to two REAL correlations; its weekly-score model, playoff sizes, lottery weights and toilet-bowl rule are ASSUMPTIONS.
- Picks one or more drafts ahead are not simulated; their r comes from picks.json (REAL one year ahead, ASSUMED later).
- One date of provider rows; no view into FantasyCalc's trades, labels or windows. No provider statement could be read.
- Tiers are thirds of the round; within a tier every slot has the tier price (the provider gives no single slots), so convexity inside a tier is ignored.

## 10. Recommendation (not a decision)

1. **Show B (projected) as the estimate of what the pick will be worth**, because it is the only method that is unbiased and most accurate against the realised slot in
   every simulated case with reverse standings.
2. **Show A (generic) as the price the market charges today**, and the gap between them as "the market's discount for an unknown slot or a quirk of its data: not known which".
3. **If one negotiating number is wanted, use D (market-consistent)** rather than C: it equals the market at both ends, never prices below the worst reachable slot, and
   discounts once. With the rows as read C and D differ by less than 100; D is the safer rule. Neither is a better forecast than B.
4. **Fix before relying on any of them:** the off-season r (2.3) and a rule-specific r for leagues that do not use reverse standings (4.3).
5. **What would change this:** a provider statement that the plain row is a typical traded pick (then A is a selection artefact and B should lead); evidence that managers
   really pay the generic price for weak teams' firsts (then D should lead); real trade data on draft-day prices against earlier generic prices (the history archive, not active).

## 11. Open questions for the owner

1. May we ask FantasyCalc (or read their FAQ in a browser) how the plain "1st" row is built: which trades, which window, how a pick is labelled Early/Mid/Late?
2. Which number should the lab lead with for a pick: the projected estimate (B), the market-consistent price (D), or both side by side as now?
3. Do your leagues order the rookie draft by reverse standings, by potential points, by lottery or by a toilet bowl? The projection's confidence depends on it.
4. Should age and future outlook of a team change its picks 2+ years out (today: no, the correlation alone fades them toward generic)?
5. Are the personal-value factors (0.85 win-now, 1.15 rebuild) acceptable as a starting point, or do you want to set them?
