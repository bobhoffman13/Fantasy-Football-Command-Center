# Pickup intelligence (experiment, not in the app)

Status: owner-approved experiment, 2026-12-26. Nothing here changes the released Home pickup, and nothing here is real data.
Code: `prototypes/pickups/model.mjs` (the additive model, `test/pickup-model.test.mjs`), `sim.mjs` + `scenarios.mjs` + `sweeps.mjs` (the simulation, `test/pickup-sim.test.mjs`),
`node prototypes/pickups/run.mjs 3000 sweeps` prints every table below. **All results are SYNTHETIC: invented players, invented rules of thumb, seeded random numbers.**
They show where a rule's logic holds or breaks inside the assumptions below, not how many points a real league would gain.

## Today's rule
Home (redraft, current weekly file) names the free player who lifts **this week's** lineup most, if he brings at least
**one projected point**, and drops the bench player with the worst **season rank**. In replayed seasons this was the most
useful weekly job (research: about +0.2 wins per redraft league per season, invented rosters with real points). It ignores:
what the drop is worth later, what the claim costs, the playoff weeks, and the end of the season.

## A model that counts more than this week
Everything in points: `net = gain now + what the add brings later − what the drop would have brought later − claim cost`.
"Later" sums, over your remaining weeks, the chance the player is in your best lineup × his points above the player who would
play instead; playoff weeks can count more. The claim cost is the share of the FAAB budget spent, or the value of your waiver
spot under rolling waivers. A net below the projection noise (about a point) is "close", not a firm add.

## Hand-built scenarios (the first experiment)

| Scenario | Today | Model | Why |
|---|---|---|---|
| Mid-season, the drop is a spare part | add | add | The usual case: today's rule is right |
| +1.5 now, but the drop is a bench back who starts whenever a slot opens | add | **keep** | He is worth ~11 points later |
| The final (no later weeks) | keep (+0.6) | **add** | Nothing after this week counts: even half a point is worth a free move |
| Week 13, the drop has the good playoff schedule | add | **keep** | Playoff weeks count double; he is a likely starter then |
| Rolling waivers, the claim costs the top priority | add | **keep** | The top spot is expected to win more later |
| FAAB, a $1 claim | add | add | Nearly free |
| FAAB, contested, 25% of the budget for +2 | add | **keep** | The budget is worth more later |
| +0.7 now, but the add just took over a starting job | keep | **add** | He starts most weeks from now on |

## The simulation

One decision, repeated 3000 times per scenario with the same random worlds for every rule: add the best free agent (best projection of 6 candidates)
and drop the lowest-ranked bench player, or keep. The value of "add" is the weighted lineup points over the remaining weeks (best available players fill the
marginal lineup slots; byes and injuries open slots), plus keeper points, minus the claim cost, times the chance the claim wins. Rules see only
projections (true mean + error). Four rules, plus a ceiling:
1. **Rule 1** today's: add if this week's projected gain is at least 1.
2. **Rule 2** rule 1 + the two adjustments: (a) bar 0.5 in the last week that still counts; (b) keep a likely future starter (projected within 2 of your worst starter) unless the gain is 3 or more.
3. **Rule 3** the full model: expected gain over all remaining weeks (shrunk projections, injuries, byes, playoff weights) + keeper points - claim cost > 0. "Rule 3 lite" is the same without injuries, core byes and shrinkage.
4. **Rule 4** (extra, not asked for; the simplest stand-in found for rule 3): never drop an injured-but-returning or keeper-valued player; otherwise add if the gain is 1 or more, **or** (free claim, a later counted week exists) the add is projected at least 2 above the player dropped.
5. **Ceiling**: hindsight, adds only when the realised value is positive. Not a rule anyone can follow; it shows what is left on the table.

Rule 3's inner model is the same structure as the simulated world, so rule 3 is an upper bound for a real model, not an estimate of one. Double counting is avoided by
construction: later value is one lineup comparison (add in / drop out, same replacement floor), keeper points and claim cost are each added once, and a re-add is not allowed.

### Assumptions (every one invented or a judgement)
| What | Value | Tag |
|---|---|---|
| Marginal lineup slots | 3 (superflex 4), plus one more per core starter out or on bye (6 core starters, 4%/week injury, 3 weeks, one bye each) | ASSUMED |
| Slot-holder quality | true weekly mean ~ N(10, 1.2) per marginal starter; N(12, 2) in superflex | ASSUMED |
| Free-agent level by league size | pool level = 8 - 0.5 x (size - 8): 8 / 7 / 6 / 5 for 8 / 10 / 12 / 14 (the best of 6 candidates is about 2.5 above it); bench mean 0.3 higher; free streamer floor 1.5 below the level | ASSUMED |
| Free-agent candidates | 6 candidates ~ N(level, 2); the one with the best PROJECTION is the add (winner's curse emerges, not set) | ASSUMED |
| Projection error | projection = true mean + N(0, 1.5) (2.2 in superflex); sd of true means 2.0 (bench 2.3), known to the full model for shrinkage | ASSUMED |
| Lineup choice | each week the best AVAILABLE players by best ESTIMATE (projection shrunk toward its prior) play, scored at their TRUE mean (no hindsight lineup; real owners start by raw projection plus judgement); weekly point noise is left out, so figures are expected points, spread is across worlds | JUDGEMENT |
| Injury / bye | players 2%/week, 3 weeks out; one bye each, uniform weeks 5-14; byes and current injuries known, future injuries not | ASSUMED |
| Week weights | regular week 1; playoff week 2 x chance still alive (default 0.5); final 3 x chance alive (default 0.25); eliminated team 0 | ASSUMED |
| Claim cost: FAAB | bid x 30/budget x (weighted weeks left/15, max 1) / (0.3 + budget left share); zero when no counted week remains | ASSUMED |
| Claim cost: rolling | priority share x 4 x (weighted weeks left/15, max 1); top spot = 1 | ASSUMED |
| Claim success | free agent 100%; waivers = scenario value; a failed claim costs nothing and changes nothing | ASSUMED |
| Keeper value | multi-year points the add / drop carry past the season, added once, undiscounted; the full model sees it with N(0, 2) error | ASSUMED |
| Re-adding later | none: one decision, no second chance to add the same player or re-claim the drop | JUDGEMENT |
| Rank as the rules see it | the drop is the lowest-projected bench player; an injured player projects 0 this week; "likely future starter" = projected within 2 of the worst starter | JUDGEMENT |
| Cost knowledge | the full model knows the claim cost exactly (real FAAB/priority worth would be an estimate: the biggest generosity to rule 3) | JUDGEMENT |
| Points to wins | not modelled; a weighted point is not a win. For scale only: a team score has sd of roughly 25, so one point is about 1.5% of one win probability | ASSUMED |

## Results (expected weighted points per decision; synthetic)
"Gain" is the average over all decisions, so a rule that rarely adds scores low. `se` is the standard error of the paired difference rule 3 - rule 1 (3000 shared worlds); weekly point
noise is left out, so the spread of one real season is larger than any se here. Verdict: the simplest rule whose gap to the best rule is within noise (a gap counts only above 2 se **and** 0.1 points).

| Scenario | Rule 1 | Rule 2 | Rule 4 | Rule 3 | Ceiling | adds R1 / R3 | R3 - R1 ± se | Verdict |
|---|---|---|---|---|---|---|---|---|
| baseline: Mid-season, 12 teams, 6 bench, free agent, redraft | 3.20 | 3.08 | 5.79 | 5.79 | 6.38 | 27% / 99% | 2.59 ± 0.11 | rule 4 enough |
| league size: 8 teams | 5.86 | 5.07 | 7.82 | 7.82 | 8.86 | 44% / 99% | 1.96 ± 0.12 | rule 4 enough |
| league size: 10 teams | 4.19 | 3.97 | 6.41 | 6.42 | 7.17 | 34% / 99% | 2.23 ± 0.11 | rule 4 enough |
| league size: 12 teams | 2.66 | 2.61 | 5.36 | 5.36 | 6.03 | 26% / 99% | 2.70 ± 0.12 | rule 4 enough |
| league size: 14 teams | 2.15 | 2.13 | 5.36 | 5.37 | 5.99 | 18% / 98% | 3.22 ± 0.12 | rule 4 enough |
| bench depth: 2 bench spots | 6.58 | 5.96 | 11.24 | 11.50 | 12.17 | 40% / 93% | 4.92 ± 0.16 | full model needed |
| bench depth: 4 bench spots | 4.28 | 4.08 | 8.15 | 8.19 | 8.77 | 31% / 98% | 3.91 ± 0.13 | rule 4 enough |
| bench depth: 6 bench spots | 3.10 | 3.00 | 5.70 | 5.71 | 6.32 | 27% / 99% | 2.61 ± 0.11 | rule 4 enough |
| bench depth: 8 bench spots | 2.03 | 1.98 | 3.88 | 3.88 | 4.54 | 22% / 97% | 1.86 ± 0.10 | rule 4 enough |
| scoring: Half PPR, the add is a TE | 3.00 | 2.88 | 5.46 | 5.46 | 6.10 | 26% / 99% | 2.46 ± 0.11 | rule 4 enough |
| scoring: TE premium: the TE add is worth +2.5 a week | 15.96 | 15.60 | 20.02 | 20.03 | 20.48 | 68% / 100% | 4.07 ± 0.18 | rule 4 enough |
| scoring: Superflex: 4 slots, QB-heavy, noisier projections | 17.23 | 16.50 | 20.94 | 20.94 | 21.63 | 74% / 100% | 3.71 ± 0.18 | rule 4 enough |
| season timing: Early season (week 3) | 4.68 | 4.50 | 9.01 | 9.03 | 9.89 | 24% / 99% | 4.34 ± 0.16 | rule 4 enough |
| season timing: Late regular season (week 12) | 1.48 | 1.42 | 2.34 | 2.34 | 2.79 | 26% / 94% | 0.86 ± 0.06 | rule 4 enough |
| season timing: Week 13, playoffs ahead, 50% to make them | 1.07 | 1.02 | 1.63 | 1.63 | 2.00 | 27% / 90% | 0.56 ± 0.05 | rule 4 enough |
| season timing: Playoffs, alive (week 15) | 0.63 | 0.61 | 0.81 | 0.80 | 1.12 | 24% / 73% | 0.17 ± 0.03 | rule 4 enough |
| season timing: Week 16, in the playoffs | 0.36 | 0.35 | 0.42 | 0.41 | 0.56 | 24% / 55% | 0.05 ± 0.01 | rule 1 enough |
| season timing: Championship week (17), alive | 0.18 | 0.18 | 0.18 | 0.18 | 0.33 | 24% / 10% | -0.00 ± 0.00 | rule 1 enough |
| eliminated: Eliminated (week 15), redraft | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 24% / 0% | 0.00 ± 0.00 | rule 1 enough |
| eliminated: Eliminated, drop is a stash with 20 keeper points | -4.76 | -3.43 | 0.00 | 0.00 | 0.00 | 23% / 0% | 4.76 ± 0.16 | rule 4 enough |
| keeper / dynasty: Dynasty, the drop is an old spare part (0 keeper points) | 2.93 | 2.84 | 5.59 | 5.60 | 6.24 | 26% / 98% | 2.67 ± 0.11 | rule 4 enough |
| keeper / dynasty: Dynasty, the drop is a young stash worth 10 | 0.44 | 0.67 | 0.00 | 1.06 | 2.35 | 27% / 19% | 0.62 ± 0.09 | full model needed |
| keeper / dynasty: Dynasty, the drop is a young stash worth 25 | -3.42 | -2.20 | 0.00 | 0.04 | 0.34 | 25% / 1% | 3.46 ± 0.15 | rule 4 enough |
| keeper / dynasty: Dynasty, championship week, stash worth 25 | -6.20 | -8.09 | 0.00 | 0.00 | 0.00 | 25% / 0% | 6.20 ± 0.20 | rule 4 enough |
| keeper / dynasty: Dynasty, the add is young and worth 12 himself | 6.33 | 6.03 | 17.27 | 17.60 | 17.65 | 27% / 100% | 11.28 ± 0.17 | full model needed |
| injured return: Injured star returns in 3 weeks, no IR slot: he is the drop | -3.87 | -3.87 | 0.00 | 0.05 | 0.27 | 27% / 1% | 3.92 ± 0.16 | rule 4 enough |
| injured return: Same star, but an IR slot is free: the drop is a spare | 1.93 | 1.88 | 3.23 | 3.23 | 3.74 | 26% / 97% | 1.30 ± 0.07 | rule 4 enough |
| injured return: Injured player cannot return before the season ends (week 15) | 0.83 | 0.83 | 0.00 | 1.15 | 1.43 | 24% / 76% | 0.31 ± 0.04 | full model needed |
| insurance: Add is the handcuff of your RB (4.5 a week, 13 if he is hurt) | 0.04 | 0.04 | 3.51 | 7.59 | 7.62 | 0% / 100% | 7.55 ± 0.18 | full model needed |
| insurance: Same, in playoff week 15 | 0.00 | 0.00 | 0.77 | 1.55 | 1.62 | 0% / 96% | 1.55 ± 0.09 | full model needed |
| FAAB left: $1 bid, full budget | 3.13 | 3.00 | 3.13 | 5.68 | 6.31 | 27% / 97% | 2.55 ± 0.11 | full model needed |
| FAAB left: $25 bid, full budget (a quarter of it) | 2.09 | 2.05 | 2.09 | 3.12 | 4.32 | 26% / 53% | 1.03 ± 0.09 | full model needed |
| FAAB left: $12 bid, only $20 left | 1.75 | 1.71 | 1.75 | 2.41 | 3.78 | 25% / 45% | 0.66 ± 0.08 | full model needed |
| FAAB left: $25 bid in week 16 (playoffs) | 0.16 | 0.15 | 0.16 | 0.20 | 0.45 | 22% / 14% | 0.03 ± 0.01 | rule 1 enough |
| FAAB left: $25 bid in the championship week (nothing left to spend on) | 0.24 | 0.24 | 0.24 | 0.24 | 0.34 | 23% / 9% | 0.00 ± 0.01 | rule 1 enough |
| waiver type: Rolling waivers, you hold the top spot | 2.15 | 2.10 | 2.15 | 3.32 | 4.33 | 26% / 64% | 1.17 ± 0.09 | full model needed |
| waiver type: Rolling waivers, middle of the order | 1.66 | 1.63 | 1.66 | 2.93 | 3.45 | 26% / 83% | 1.27 ± 0.07 | full model needed |
| waiver type: Rolling waivers, championship week | 0.18 | 0.18 | 0.18 | 0.18 | 0.28 | 24% / 10% | -0.00 ± 0.00 | rule 1 enough |
| waiver type: Player is on waivers: the claim only helps from next week | 2.22 | 2.17 | 2.22 | 4.14 | 4.73 | 27% / 90% | 1.92 ± 0.09 | full model needed |
| waiver type: Free agent, instant, no cost (same as baseline) | 3.00 | 2.89 | 5.64 | 5.64 | 6.20 | 26% / 99% | 2.64 ± 0.11 | rule 4 enough |
| competition: FAAB, 3 other teams want him: you bid $25 and win 50% | 1.05 | 1.05 | 1.05 | 1.54 | 2.11 | 26% / 54% | 0.49 ± 0.04 | full model needed |
| competition: Same, but you bid $5 and win 15% | 0.41 | 0.40 | 0.41 | 0.72 | 0.84 | 27% / 86% | 0.31 ± 0.02 | full model needed |
| bye weeks: The add is on his bye this week (rule sees +0 from him now) | 0.00 | 0.00 | 5.69 | 5.70 | 6.30 | 0% / 99% | 5.70 ± 0.17 | rule 4 enough |
| replacement quality: Rich free pool (everyone +2): drops are easy to replace | 5.72 | 5.02 | 7.79 | 7.80 | 8.76 | 42% / 99% | 2.07 ± 0.11 | rule 4 enough |
| replacement quality: Barren free pool (everyone -2) | 1.78 | 1.78 | 5.23 | 5.24 | 5.82 | 14% / 99% | 3.46 ± 0.12 | rule 4 enough |
| replacement quality: Only 2 candidates to choose from | 1.11 | 1.05 | 2.68 | 2.70 | 3.15 | 11% / 91% | 1.59 ± 0.08 | rule 4 enough |
| projection noise: Projections twice as noisy (error 3) | 2.47 | 2.39 | 3.31 | 3.31 | 4.66 | 44% / 98% | 0.85 ± 0.08 | rule 4 enough |

### What the table says
- **Free claim, a spare part to drop: today's rule leaves most of the gain.** Rule 1 adds 27% of the time, rule 3 99%, and the extra adds are worth about +2.6 points (mid-season, 12 teams).
  The cause is not this week's gain: a better free agent than your worst bench player fills slots whenever a starter is hurt or on bye, which adds up over many weeks.
  This is the biggest single effect, and it depends on one assumption (no cost to the bench spot beyond the player dropped, no better use of it next week).
- **Rule 2 (the two adjustments) is within noise of rule 1 in the baseline, and worse in rich pools (8 teams: 5.1 vs 5.9).** It does not capture the effect above.
- **Rule 4 is within 0.3 points of the full model in every free-claim scenario without a handcuff or a keeper add** (all league sizes, bench depths, scoring, early to playoffs, bye, replacement quality, noisier projections).
- **Where a simple rule fails:** handcuffs (rule 4 3.5 vs rule 3 7.6: needs the starter's injury risk), costed claims (FAAB, rolling waivers: rule 3 adds about +1 point by skipping expensive claims), a young add with keeper value (needs the keeper value), and a keeper stash worth 10 (rule 4 refuses the drop, rule 3 sometimes still takes it).
- **Injured returners and keepers:** today's rule loses 4 points dropping an injured star with no IR slot and 3.4 to 6.2 dropping a keeper stash; a flag on the drop (injury status, league type) fixes both (rule 4 earns 0 instead of a loss).
- **The last two weeks barely matter either way:** every rule earns under 0.4 weighted points in weeks 16-17. The decision is a coin toss against the noise; the cost side (FAAB/priority) is zero there, so spend freely.
- **Eliminated:** all rules earn 0 unless the drop is a keeper, where today's rule loses 4.8: never auto-drop a keeper when the season is over for you.

## The two thresholds you asked about

### (a) Half a point in the last week that still counts
The bar was lowered to 0.5 on the idea that nothing later is worth protecting. Weighted points of "add if projected gain >= t" (3000 decisions per cell):

| Condition | t=0 | t=0.25 | t=0.5 | t=1 | t=1.5 | t=2 | best t |
|---|---|---|---|---|---|---|---|
| Championship week, free agent, normal noise |  0.21 |  0.21 |  0.21 |  0.21 |  0.21 |  0.20 | 0 |
|   noisier projections (error 3) |  0.01 |  0.01 |  0.01 |  0.01 |  0.01 |  0.01 | 0 |
|   very noisy (error 5) and 12 candidates |  0.00 |  0.00 |  0.00 |  0.00 |  0.00 |  0.00 | 0 |
|   precise projections (error 0.5) |  0.61 |  0.60 |  0.60 |  0.49 |  0.36 |  0.25 | 0 |
|   14-team league (thin pool), noisy (error 3) | -0.00 | -0.00 | -0.00 | -0.00 | -0.00 | -0.00 | 0 |
|   FAAB $25: cost is 0 (nothing left to spend on) |  0.17 |  0.17 |  0.17 |  0.16 |  0.16 |  0.16 | 0 |
|   dynasty: the drop carries 8 keeper points | -7.43 | -2.78 | -2.40 | -1.82 | -1.21 | -0.78 | 2 |
|   dynasty: the drop carries 2 keeper points | -1.74 | -0.59 | -0.51 | -0.33 | -0.17 | -0.08 | 2 |
|   the player is on waivers (claim helps only from next week) |  0.00 |  0.00 |  0.00 |  0.00 |  0.00 |  0.00 | 0 |
|   the claim is won only 50% of the time |  0.10 |  0.10 |  0.10 |  0.10 |  0.09 |  0.08 | 0 |
| Last counted week is week 16 (out if you lose), free agent |  0.14 |  0.14 |  0.14 |  0.14 |  0.14 |  0.14 | 2 |

Reading: **the half-point bar is not universal, and it is rarely worth the change.**
- It holds only when projections are precise (error 0.5: t = 0.5 earns 0.60 against 0.49 at t = 1, a 0.1-point gain). With realistic projection error the whole 0 to 2 range is flat (a projected +0.5 shrinks to about +0 once you count how often the "best free agent" is just a lucky projection).
- It loses points the moment the drop has any later value that is not "this week": with 2 keeper points on the drop the bar of 0.5 loses 0.5, with 8 it loses 2.4 (best bar tested is still negative: do not drop).
- On waivers (the claim starts next week) there is no final-week gain at all, so any bar is wrong there; the claim must not be proposed as a this-week gain.
- Where it is safe (free agent, instant, no keeper value, precise projections) the gain is a tenth of a point. **Not worth a release.**

### (b) Protect a likely future starter when the gain is under 3
Weighted points when the drop's true mean is varied and rule 1 is changed to "keep the drop unless gain >= X" for a likely starter (X = 1 is today's rule):

| Condition | X=1 | X=2 | X=3 | X=4 | X=5 | X=8 | best X |
|---|---|---|---|---|---|---|---|
| Spare part (mean 4), mid-season |  3.18 |  3.01 |  2.78 |  2.58 |  2.50 |  2.43 | 1 |
| Bench depth player (mean 7), mid-season |  2.03 |  1.84 |  1.60 |  1.32 |  1.18 |  1.07 | 1 |
| Likely starter (mean 8.5), mid-season |  1.48 |  1.26 |  0.95 |  0.73 |  0.63 |  0.55 | 1 |
| Starter-level (mean 10), mid-season |  0.15 |  0.35 |  0.28 |  0.25 |  0.22 |  0.20 | 2 |
| Likely starter (8.5), early season (week 3) |  2.19 |  1.92 |  1.48 |  1.27 |  1.20 |  1.07 | 1 |
| Likely starter (8.5), week 12 |  0.69 |  0.61 |  0.50 |  0.40 |  0.34 |  0.32 | 1 |
| Likely starter (8.5), playoffs alive (week 15) |  0.49 |  0.47 |  0.34 |  0.27 |  0.20 |  0.15 | 1 |
| Likely starter (8.5), 8-team league (rich pool) |  4.54 |  3.95 |  3.01 |  2.16 |  1.75 |  1.45 | 1 |
| Likely starter (8.5), 14-team league (barren pool) |  0.48 |  0.46 |  0.38 |  0.35 |  0.29 |  0.27 | 1 |
| Likely starter (8.5), shallow bench (2) |  2.25 |  2.16 |  2.00 |  1.75 |  1.53 |  1.45 | 1 |
| Likely starter (8.5), dynasty: +10 keeper points | -0.88 | -0.29 |  0.01 |  0.07 |  0.05 |  0.01 | 4 |
| Likely starter (8.5), FAAB $25 claim |  0.50 |  0.68 |  0.63 |  0.52 |  0.46 |  0.40 | 2 |

Reading: **protection by "gain now < 3" is wrong in the simulated world almost everywhere.** A likely future starter is worth keeping only if he is worth *more than the add*, and "gain now" does not say that.
- Spare part, bench depth, a likely starter (8.5) mid-season, early, week 12, playoffs, rich or barren pools: never protecting (X = 1) is best; X = 3 costs 0.2 to 1.5 points.
- It helps when the drop is starter-level (true mean 10 = the add's level: best X = 2, +0.2), when the drop carries keeper value (+10 keeper points: best X = 4, +0.9), and slightly when the claim costs a quarter of FAAB (X = 2, +0.2).
- A better test than "gain < 3" is "add's rest-of-season projection must beat the drop's by 2" (rule 4's upgrade clause), plus the flags.
- Not worth a release in the form stated.

## What the app would need
| Input | Source | New provider? |
|---|---|---|
| The drop is injured but coming back, or carries keeper/dynasty value | Sleeper injury status and roster `status`; league type (`settings.type`, keeper/dynasty) | no |
| Add and drop rest-of-season projections | season rankings already loaded | no |
| Bye weeks and playoff schedule | Sleeper's scores list for the coming weeks, the endpoint RC3 already uses | no (same endpoint, more weeks) |
| Waiver type, FAAB budget left, claim only effective next week | league settings (`waiver_type`, `waiver_budget`, roster `waiver_budget_used`), `waiver_day_of_week` | no |
| Your waiver position, its worth | roster `waiver_position`; its worth needs an estimate | no, but unvalidated |
| Your starter's injury risk (handcuffs) | needs an injury-rate table; not available | yes, or a hard-coded rate |
| Final week / weeks left, chance still alive | `playoff_week_start`, standings | no |

## Recommendation
1. **Do not ship either adjustment as stated.** (a) is worth a tenth of a point at best and loses points with keeper value or on waivers; (b) loses points in almost every condition tested.
2. **Simplest rule worth proposing as a release candidate: rule 4**, scoped to free-agent claims in redraft and dynasty leagues:
   (i) never offer a drop who is injured-but-returning, or on a keeper/dynasty roster with keeper value; (ii) offer the add if this week's gain is at least 1 (as today) **or** he is projected at least 2 above the player dropped with at least one counted week left;
   (iii) leave FAAB, rolling-waiver and contested claims on today's rule (rule 3's extra +1 there is not yet worth the unvalidated cost estimates).
   In the simulation this is within 0.3 points of the full model in the free-claim scenarios and about +2.6 over today's rule in the baseline (see assumptions: it is the number most likely to shrink on real data).
3. The handcuff and costed-claim cases need real data before anything ships.

## What real 2027 data would validate
- **Does the upgrade clause pay?** Log, for each league-week, who the rule would add (rank-based add vs worst bench) and what that add and the drop actually scored in the next 4 and 8 weeks, and how often the slot was filled by them (replay the weekly files plus Sleeper `players/nfl/trending` and matchups). The claim is "the add out-scores the drop by about 1 point per week in expectation across the season", with the claim cost zero.
- **Does the bench spot have a cost the simulation left out?** Compare "add now" with "wait one week and re-decide" on replayed weeks (the simulation has no re-add).
- **Projection error and shrinkage:** the error of weekly projections against actual points, by position, to replace the invented 1.5; also whether adds chosen as "best of the pool" regress (winner's curse).
- **Injury and bye rates, and handcuff value:** replayed seasons give the real rate at which a starter's absence opens a flex slot.
- **Real FAAB and priority prices:** claims the owner saves (research: blocked without saved claims) price the invented 30 and 4 points.
- **Keeper value:** only the owner's dynasty leagues; the flag in rule 4 is a stop, not a price.

## Limits of this experiment
Synthetic worlds, one decision with no re-add, perfect knowledge of the claim cost by rule 3, no weekly point noise, no correlated injuries, no trades, no opponent behaviour beyond a win chance, no conversion of points to wins, and every number above is invented.
