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
and drop a bench player, or keep. The value of "add" is the weighted lineup points over the remaining weeks (best available players fill the
marginal lineup slots; byes and injuries open slots), plus keeper points, minus the claim cost, times the chance the claim wins. Rules see only
projections (true mean + error). Rules compared:
1. **Rule 1** today's: add if this week's projected gain is at least 1, dropping the **lowest-projected bench player**. In the scenarios where the drop is forced to be an injured star or a keeper stash, this
   makes Rule 1 drop a player production would not pick (see Rule 1 prod. drop).
1b. **Rule 1 (prod. drop)**: the same bar, but the drop is chosen as production's `dropCandidate` does: lowest SEASON rank on the bench, so an injured star with a good season rank is not the drop and the next-worst bench player is.
    It equals Rule 1 wherever the drop is not an injured star. A young stash with a low season rank *is* still picked by it (production is redraft-only, so keeper stashes do not arise there).
2. **Rule 2** rule 1 + the two adjustments: (a) bar 0.5 in the last week that still counts; (b) keep a likely future starter (projected within 2 of your worst starter) unless the gain is 3 or more.
3. **Rule 3** the full model: expected gain over all remaining weeks (shrunk projections, injuries, byes, playoff weights) + keeper points - claim cost > 0, also trying the next-worst bench player as the drop. "Rule 3 lite" (not in the table) is the same without injuries, core byes and shrinkage.
4. **Rule 4** (an extra candidate, **not validated**): if the drop is injured and expected back before the last counted week (or carries keeper value), drop the next-worst bench player instead; add if the gain is 1 or more, **or** (free claim, a later counted week exists) the add is projected at least 2 above the drop.
5. **Always add**: adds every time, dropping the lowest-projected bench player. A check on how much of Rule 4's and Rule 3's number is simply eager adding.
6. **Ceiling**: hindsight, adds only when the realised value is positive. Not a rule anyone can follow.

Rule 3's inner model has the same structure as the simulated world, so it is an upper bound for a real model. Double counting is avoided by
construction: later value is one lineup comparison (add in / drop out, same replacement floor), keeper points and claim cost are each added once, and a re-add is not allowed.

### Assumptions (every one invented or a judgement)
**Two assumptions carry most of the headline gain: the free-agent level against the bench level, and the cost of the bench spot (none beyond the player dropped).** See the gap rows below.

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
"Gain" is the average over all decisions, so a rule that rarely adds scores low. `se` is the standard error of the paired difference Rule 3 - Rule 1 over 3000 shared worlds; weekly point
noise is left out, so a real season is noisier than any se here. Verdict: the simplest rule whose gap to the best rule is within noise (a gap counts only above 2 se **and** 0.1 points).
"R2 differs from R1" is how often the two adjustments change today's decision.

| Scenario | Rule 1 | Rule 1 (prod. drop) | Rule 2 | Always add | Rule 4 | Rule 3 | Ceiling | adds R1 / R3 | R2 differs from R1 | R3 - R1 ± se | Verdict |
|---|---|---|---|---|---|---|---|---|---|---|---|
| baseline: Mid-season, 12 teams, 6 bench, free agent, redraft |  3.20 |  3.20 |  3.08 |  5.79 |  5.79 |  5.79 |  6.38 | 27% / 99% | 1.3% |  2.59±0.11 | rule 4 enough |
| league size: 8 teams |  5.86 |  5.86 |  5.07 |  7.82 |  7.82 |  7.82 |  8.86 | 44% / 99% | 8.1% |  1.96±0.12 | rule 4 enough |
| league size: 10 teams |  4.19 |  4.19 |  3.97 |  6.42 |  6.41 |  6.42 |  7.17 | 34% / 99% | 3.1% |  2.23±0.11 | rule 4 enough |
| league size: 12 teams |  2.66 |  2.66 |  2.61 |  5.37 |  5.36 |  5.36 |  6.03 | 26% / 99% | 1.0% |  2.70±0.12 | rule 4 enough |
| league size: 14 teams |  2.15 |  2.15 |  2.13 |  5.37 |  5.36 |  5.37 |  5.99 | 18% / 98% | 0.2% |  3.22±0.12 | rule 4 enough |
| bench depth: 2 bench spots |  6.58 |  6.58 |  5.96 |  11.30 |  11.24 |  11.50 |  12.17 | 40% / 93% | 7.5% |  4.92±0.16 | full model needed |
| bench depth: 4 bench spots |  4.28 |  4.28 |  4.08 |  8.20 |  8.15 |  8.19 |  8.77 | 31% / 98% | 2.7% |  3.91±0.13 | rule 4 enough |
| bench depth: 6 bench spots |  3.10 |  3.10 |  3.00 |  5.71 |  5.70 |  5.71 |  6.32 | 27% / 99% | 1.1% |  2.61±0.11 | rule 4 enough |
| bench depth: 8 bench spots |  2.03 |  2.03 |  1.98 |  3.88 |  3.88 |  3.88 |  4.54 | 22% / 97% | 0.8% |  1.86±0.10 | rule 4 enough |
| scoring: Half PPR, the add is a TE |  3.00 |  3.00 |  2.88 |  5.46 |  5.46 |  5.46 |  6.10 | 26% / 99% | 1.6% |  2.46±0.11 | rule 4 enough |
| scoring: TE premium: the TE add is worth +2.5 a week |  15.96 |  15.96 |  15.60 |  20.03 |  20.02 |  20.03 |  20.48 | 68% / 100% | 2.2% |  4.07±0.18 | rule 4 enough |
| scoring: Superflex: 4 slots, QB-heavy, noisier projections |  17.23 |  17.23 |  16.50 |  20.94 |  20.94 |  20.94 |  21.63 | 74% / 100% | 4.8% |  3.71±0.18 | rule 4 enough |
| season timing: Early season (week 3) |  4.68 |  4.68 |  4.50 |  9.03 |  9.01 |  9.03 |  9.89 | 24% / 99% | 1.1% |  4.34±0.16 | rule 4 enough |
| season timing: Late regular season (week 12) |  1.48 |  1.48 |  1.42 |  2.34 |  2.34 |  2.34 |  2.79 | 26% / 94% | 1.2% |  0.86±0.06 | rule 4 enough |
| season timing: Week 13, playoffs ahead, 50% to make them |  1.07 |  1.07 |  1.02 |  1.63 |  1.63 |  1.63 |  2.00 | 27% / 90% | 1.3% |  0.56±0.05 | rule 4 enough |
| season timing: Playoffs, alive (week 15) |  0.63 |  0.63 |  0.61 |  0.81 |  0.81 |  0.80 |  1.12 | 24% / 73% | 0.8% |  0.17±0.03 | rule 4 enough |
| season timing: Week 16, in the playoffs |  0.36 |  0.36 |  0.35 |  0.42 |  0.42 |  0.41 |  0.56 | 24% / 55% | 1.1% |  0.05±0.01 | rule 1 enough |
| season timing: Championship week (17), alive |  0.18 |  0.18 |  0.18 |  0.18 |  0.18 |  0.18 |  0.33 | 24% / 10% | 8.1% | -0.00±0.00 | rule 1 enough |
| eliminated: Eliminated (week 15), redraft |  0.00 |  0.00 |  0.00 |  0.00 |  0.00 |  0.00 |  0.00 | 24% / 0% | 1.6% |  0.00±0.00 | rule 1 enough |
| eliminated: Eliminated, drop is a stash with 20 keeper points | -4.76 | -4.76 | -3.43 | -20.00 |  0.00 |  0.00 |  0.00 | 23% / 0% | 6.7% |  4.76±0.16 | rule 4 enough |
| keeper / dynasty: Dynasty, the drop is an old spare part (0 keeper points) |  2.93 |  2.93 |  2.84 |  5.60 |  5.59 |  5.60 |  6.24 | 26% / 98% | 1.4% |  2.67±0.11 | rule 4 enough |
| keeper / dynasty: Dynasty, the drop is a young stash worth 10 |  0.44 |  0.44 |  0.67 | -4.68 |  6.26 |  6.28 |  7.00 | 27% / 98% | 7.4% |  5.84±0.13 | rule 4 enough |
| keeper / dynasty: Dynasty, the drop is a young stash worth 25 | -3.42 | -3.42 | -2.20 | -19.68 |  6.15 |  6.16 |  6.83 | 25% / 98% | 6.9% |  9.58±0.21 | rule 4 enough |
| keeper / dynasty: Dynasty, championship week, stash worth 25 | -6.20 | -6.20 | -8.09 | -24.83 |  0.20 |  0.20 |  0.33 | 25% / 11% | 7.5% |  6.40±0.20 | rule 4 enough |
| keeper / dynasty: Dynasty, the add is young and worth 12 himself |  6.33 |  6.33 |  6.03 |  17.60 |  17.27 |  17.60 |  17.65 | 27% / 100% | 1.4% |  11.28±0.17 | full model needed |
| injured return: Injured star returns in 3 weeks, no IR slot: he is the drop | -3.87 |  2.26 | -3.87 | -18.29 |  4.28 |  4.30 |  4.84 | 27% / 97% | 0.0% |  8.17±0.19 | rule 4 enough |
| injured return: Same star, but an IR slot is free: the drop is a spare |  1.93 |  1.93 |  1.88 |  3.23 |  3.23 |  3.23 |  3.74 | 26% / 97% | 1.3% |  1.30±0.07 | rule 4 enough |
| injured return: Injured player cannot return before the season ends (week 15) |  0.83 |  0.84 |  0.83 |  1.15 |  1.15 |  1.15 |  1.44 | 24% / 76% | 0.0% |  0.31±0.04 | rule 4 enough |
| insurance: Add is the handcuff of your RB (4.5 a week, 13 if he is hurt) |  0.04 |  0.04 |  0.04 |  7.59 |  3.51 |  7.59 |  7.62 | 0% / 100% | 0.0% |  7.55±0.18 | full model needed |
| insurance: Same, in playoff week 15 |  0.00 |  0.00 |  0.00 |  1.62 |  0.77 |  1.55 |  1.62 | 0% / 96% | 0.0% |  1.55±0.09 | full model needed |
| FAAB left: $1 bid, full budget |  3.13 |  3.13 |  3.00 |  5.69 |  3.13 |  5.68 |  6.31 | 27% / 97% | 1.5% |  2.55±0.11 | full model needed |
| FAAB left: $25 bid, full budget (a quarter of it) |  2.09 |  2.09 |  2.05 |  2.28 |  2.09 |  3.12 |  4.32 | 26% / 53% | 0.9% |  1.03±0.09 | full model needed |
| FAAB left: $12 bid, only $20 left |  1.75 |  1.75 |  1.71 |  1.16 |  1.75 |  2.41 |  3.78 | 25% / 45% | 1.2% |  0.66±0.08 | full model needed |
| FAAB left: $25 bid in week 16 (playoffs) |  0.16 |  0.16 |  0.15 | -0.23 |  0.16 |  0.20 |  0.45 | 22% / 14% | 1.2% |  0.03±0.01 | rule 1 enough |
| FAAB left: $25 bid in the championship week (nothing left to spend on) |  0.24 |  0.24 |  0.24 |  0.24 |  0.24 |  0.24 |  0.34 | 23% / 9% | 8.5% |  0.00±0.01 | rule 1 enough |
| waiver type: Rolling waivers, you hold the top spot |  2.15 |  2.15 |  2.10 |  2.89 |  2.15 |  3.32 |  4.33 | 26% / 64% | 1.3% |  1.17±0.09 | full model needed |
| waiver type: Rolling waivers, middle of the order |  1.66 |  1.66 |  1.63 |  2.90 |  1.66 |  2.93 |  3.45 | 26% / 83% | 0.9% |  1.27±0.07 | full model needed |
| waiver type: Rolling waivers, championship week |  0.18 |  0.18 |  0.18 |  0.18 |  0.18 |  0.18 |  0.28 | 24% / 10% | 9.6% | -0.00±0.00 | rule 1 enough |
| waiver type: Player is on waivers: the claim only helps from next week |  2.22 |  2.22 |  2.17 |  4.13 |  2.22 |  4.14 |  4.73 | 27% / 90% | 0.9% |  1.92±0.09 | full model needed |
| waiver type: Free agent, instant, no cost (same as baseline) |  3.00 |  3.00 |  2.89 |  5.64 |  5.64 |  5.64 |  6.20 | 26% / 99% | 1.3% |  2.64±0.11 | rule 4 enough |
| competition: FAAB, 3 other teams want him: you bid $25 and win 50% |  1.05 |  1.05 |  1.05 |  1.08 |  1.05 |  1.54 |  2.11 | 26% / 54% | 1.4% |  0.49±0.04 | full model needed |
| competition: Same, but you bid $5 and win 15% |  0.41 |  0.41 |  0.40 |  0.71 |  0.41 |  0.72 |  0.84 | 27% / 86% | 1.3% |  0.31±0.02 | full model needed |
| bye weeks: The add is on his bye this week (rule sees +0 from him now) |  0.00 |  0.00 |  0.00 |  5.70 |  5.69 |  5.70 |  6.30 | 0% / 99% | 0.0% |  5.70±0.17 | rule 4 enough |
| replacement quality: Rich free pool (everyone +2): drops are easy to replace |  5.72 |  5.72 |  5.02 |  7.80 |  7.79 |  7.80 |  8.76 | 42% / 99% | 7.5% |  2.07±0.11 | rule 4 enough |
| replacement quality: Barren free pool (everyone -2) |  1.78 |  1.78 |  1.78 |  5.25 |  5.23 |  5.24 |  5.82 | 14% / 99% | 0.2% |  3.46±0.12 | rule 4 enough |
| replacement quality: Only 2 candidates to choose from |  1.11 |  1.11 |  1.05 |  2.70 |  2.68 |  2.70 |  3.15 | 11% / 91% | 0.7% |  1.59±0.08 | rule 4 enough |
| free agent vs bench gap: Free-agent candidates 4 worse than baseline (the key assumption) |  0.01 |  0.01 |  0.01 |  0.09 |  0.11 |  0.11 |  0.16 | 0% / 22% | 0.1% |  0.10±0.02 | rule 1 enough |
| free agent vs bench gap: Free-agent candidates 2 worse than baseline (the key assumption) |  0.30 |  0.30 |  0.28 |  1.02 |  1.02 |  1.02 |  1.35 | 5% / 85% | 0.4% |  0.73±0.05 | rule 4 enough |
| free agent vs bench gap: Free-agent candidates 1 worse than baseline (the key assumption) |  1.26 |  1.26 |  1.22 |  2.88 |  2.88 |  2.88 |  3.36 | 14% / 95% | 1.0% |  1.63±0.09 | rule 4 enough |
| free agent vs bench gap: Free-agent candidates 1 better than baseline (the key assumption) |  6.58 |  6.58 |  6.39 |  10.57 |  10.57 |  10.57 |  11.18 | 42% / 99% | 1.9% |  3.99±0.15 | rule 4 enough |
| free agent vs bench gap: Free-agent candidates 2 better than baseline (the key assumption) |  12.64 |  12.64 |  12.37 |  16.54 |  16.54 |  16.54 |  17.09 | 62% / 99% | 1.6% |  3.90±0.16 | rule 4 enough |
| projection noise: Projections twice as noisy (error 3) |  2.47 |  2.47 |  2.39 |  3.31 |  3.31 |  3.31 |  4.66 | 44% / 98% | 3.0% |  0.85±0.08 | rule 4 enough |

### What the table says
- **The big baseline effect is eager adding, not a clever rule.** Always-add scores 5.79 in the baseline, the same as Rule 4 (5.79) and Rule 3 (5.79); today's rule adds in 27% of decisions and scores 3.20, a gap of +2.59 ± 0.11. A better free agent than your worst bench player fills slots whenever a starter is hurt or on bye. Rule 4's "at least 2 above the drop" clause is almost always true in this world (best of 6 candidates against the lowest of 6 bench players), so it adds nothing over always-add here; it is **not** validated as a rule.
- **The size of that effect rests on the free-agent vs bench gap.** If the free-agent candidates are 4 points worse than baseline, Rule 3 earns 0.11 (always-add 0.09); 2 worse, 1.02; 1 worse, 2.88; baseline 5.79; 1 better, 10.57; 2 better, 16.54. The other key assumption is that the bench spot has no cost beyond the player dropped and no better use next week (no re-add in the sim). Both need real data.
- **Scale:** +2.6 weighted points per decision is about 0.3 a week over the ~10 remaining counted weeks, and with roughly 1.5% of one win per point (invented, from a team-score sd of about 25) about 0.04 wins per decision. Decisions in different weeks overlap (the same bench spot), so they do not add up.
- **Rule 2 (the two adjustments) is within noise of Rule 1 in the baseline and worse where it fires often** (8-team league: 5.07 vs 5.86; it differs from Rule 1 in 8% of decisions there, 1.3% in the baseline). It cannot protect an injured player by construction (an injured player projects 0 this week, so he never looks like a likely starter), and with the lowest-projected drop it rarely fires at all (1% in most scenarios).
- **Where Rule 4 is not within 0.3 of Rule 3:** the handcuff (3.51 vs 7.59; it needs your starter's injury risk), a young add with keeper value (17.27 vs 17.60: it does not know the add's keeper points), and every costed claim (FAAB, rolling, contested: Rule 4 = Rule 1 by design; Rule 3 leads by +0.3 to +1.2, and that lead depends on the invented cost constants 30 and 4 points). In `inj-late` (injured player who cannot return before the season ends) the flag is off and Rule 4 earns 1.15, the same as Rule 3 and 0.3 above Rule 1 (0.83); an earlier version flagged it and earned 0.
- **Injured returners and keepers, restated:** "dropping an injured star costs 3.9 points" holds only for a drop rule that would pick him. Production's drop is by season rank, so Rule 1 (prod. drop) earns +2.26 there, not -3.87; production also excludes IR, taxi, reserve and locked players. A young keeper stash (low season rank) would be picked by that rule, but production pickups are redraft-only. So the -4 to -6 results are "if a drop rule ever picked such a player", not a measured defect of today's rule.
- **The last two weeks barely matter:** every rule earns under 0.4 weighted points in weeks 16-17. The FAAB / rolling-priority cost is zero there, so spend freely.
- **Eliminated:** all rules earn 0 unless the drop is a keeper.

## The two thresholds you asked about

### (a) Half a point in the last week that still counts
Weighted points of "add if projected gain >= t", with in brackets the change from t = 1 (today's rule) ± the paired standard error (3000 decisions per cell). Only differences above 2 se are claimed.

| Condition | t=0 | t=0.25 | t=0.5 | t=1 | t=1.5 | t=2 |
|---|---|---|---|---|---|---|
| Championship week, free agent, normal noise |  0.21 (+0.01±0.00) |  0.21 (+0.01±0.00) |  0.21 (+0.01±0.00) |  0.21 (+0.00±0.00) |  0.21 (+0.00±0.01) |  0.20 (-0.01±0.01) |
|   noisier projections (error 3) |  0.01 (+0.00±0.00) |  0.01 (+0.00±0.00) |  0.01 (+0.00±0.00) |  0.01 (+0.00±0.00) |  0.01 (+0.00±0.00) |  0.01 (+0.00±0.00) |
|   very noisy (error 5) and 12 candidates |  0.00 (+0.00±0.00) |  0.00 (+0.00±0.00) |  0.00 (+0.00±0.00) |  0.00 (+0.00±0.00) |  0.00 (+0.00±0.00) |  0.00 (+0.00±0.00) |
|   precise projections (error 0.5) |  0.61 (+0.11±0.01) |  0.60 (+0.11±0.01) |  0.60 (+0.10±0.01) |  0.49 (+0.00±0.00) |  0.36 (-0.13±0.01) |  0.25 (-0.24±0.02) |
|   14-team league (thin pool), noisy (error 3) | -0.00 (+0.00±0.00) | -0.00 (+0.00±0.00) | -0.00 (+0.00±0.00) | -0.00 (+0.00±0.00) | -0.00 (+0.00±0.00) | -0.00 (+0.00±0.00) |
|   FAAB $25: cost is 0 (nothing left to spend on) |  0.17 (+0.00±0.01) |  0.17 (+0.00±0.01) |  0.17 (+0.00±0.01) |  0.16 (+0.00±0.00) |  0.16 (+0.00±0.01) |  0.16 (+0.00±0.01) |
|   dynasty: the drop carries 8 keeper points | -7.43 (-5.61±0.07) | -2.78 (-0.96±0.05) | -2.40 (-0.58±0.04) | -1.82 (+0.00±0.00) | -1.21 (+0.61±0.04) | -0.78 (+1.04±0.05) |
|   dynasty: the drop carries 2 keeper points | -1.74 (-1.41±0.02) | -0.59 (-0.26±0.01) | -0.51 (-0.18±0.01) | -0.33 (+0.00±0.00) | -0.17 (+0.16±0.01) | -0.08 (+0.25±0.01) |
|   the player is on waivers (claim helps only from next week) |  0.00 (+0.00±0.00) |  0.00 (+0.00±0.00) |  0.00 (+0.00±0.00) |  0.00 (+0.00±0.00) |  0.00 (+0.00±0.00) |  0.00 (+0.00±0.00) |
|   the claim is won only 50% of the time |  0.10 (+0.01±0.00) |  0.10 (+0.01±0.00) |  0.10 (+0.01±0.00) |  0.10 (+0.00±0.00) |  0.09 (-0.01±0.00) |  0.08 (-0.02±0.01) |
| Last counted week is week 16 (out if you lose), free agent |  0.14 (-0.00±0.00) |  0.14 (-0.00±0.00) |  0.14 (-0.00±0.00) |  0.14 (+0.00±0.00) |  0.14 (-0.00±0.01) |  0.14 (+0.00±0.01) |

- **The half-point bar is not universal, and its gain is tiny.** Only with precise projections (error 0.5) is a lower bar clearly better: +0.10 ± 0.01 weighted points (about 0.002 wins). With realistic or noisy projections every bar from 0 to 2 is within noise of 1.
- **It loses points when the drop carries keeper value** (0.5 vs 1: -0.58 ± 0.04 with 8 keeper points, -0.18 ± 0.01 with 2); there a higher bar is better, though still negative (do not drop him).
- **On waivers (the claim helps only from next week) the final-week gain is exactly 0 for every bar**, so no bar matters; the claim must not be sold as a this-week gain.
- Not worth a release.

### (b) Protect a likely future starter when the gain is under 3
Weighted points when the drop's true mean is varied; "keep the likely starter unless gain >= X" (X = 1 is today's rule). Brackets: change from X = 1 ± paired se. The condition fires in about 1% of decisions in the baseline (R2 differs column), 8% in an 8-team league.

| Condition | X=1 | X=2 | X=3 | X=4 | X=5 | X=8 |
|---|---|---|---|---|---|---|
| Spare part (mean 4), mid-season |  3.18 (+0.00±0.00) |  3.01 (-0.17±0.04) |  2.78 (-0.40±0.05) |  2.58 (-0.60±0.07) |  2.50 (-0.67±0.07) |  2.43 (-0.75±0.08) |
| Bench depth player (mean 7), mid-season |  2.03 (+0.00±0.00) |  1.84 (-0.19±0.05) |  1.60 (-0.43±0.07) |  1.32 (-0.71±0.09) |  1.18 (-0.86±0.10) |  1.07 (-0.96±0.10) |
| Likely starter (mean 8.5), mid-season |  1.48 (+0.00±0.00) |  1.26 (-0.22±0.06) |  0.95 (-0.53±0.09) |  0.73 (-0.75±0.10) |  0.63 (-0.85±0.10) |  0.55 (-0.93±0.11) |
| Starter-level (mean 10), mid-season |  0.15 (+0.00±0.00) |  0.35 (+0.20±0.07) |  0.28 (+0.13±0.09) |  0.25 (+0.10±0.10) |  0.22 (+0.07±0.10) |  0.20 (+0.05±0.10) |
| Likely starter (8.5), early season (week 3) |  2.19 (+0.00±0.00) |  1.92 (-0.27±0.08) |  1.48 (-0.71±0.12) |  1.27 (-0.93±0.14) |  1.20 (-0.99±0.14) |  1.07 (-1.12±0.15) |
| Likely starter (8.5), week 12 |  0.69 (+0.00±0.00) |  0.61 (-0.08±0.04) |  0.50 (-0.19±0.05) |  0.40 (-0.29±0.05) |  0.34 (-0.35±0.06) |  0.32 (-0.37±0.06) |
| Likely starter (8.5), playoffs alive (week 15) |  0.49 (+0.00±0.00) |  0.47 (-0.03±0.03) |  0.34 (-0.15±0.04) |  0.27 (-0.23±0.04) |  0.20 (-0.29±0.05) |  0.15 (-0.34±0.05) |
| Likely starter (8.5), 8-team league (rich pool) |  4.54 (+0.00±0.00) |  3.95 (-0.60±0.09) |  3.01 (-1.53±0.13) |  2.16 (-2.38±0.15) |  1.75 (-2.79±0.17) |  1.45 (-3.10±0.18) |
| Likely starter (8.5), 14-team league (barren pool) |  0.48 (+0.00±0.00) |  0.46 (-0.02±0.05) |  0.38 (-0.09±0.07) |  0.35 (-0.13±0.07) |  0.29 (-0.19±0.08) |  0.27 (-0.21±0.08) |
| Likely starter (8.5), shallow bench (2) |  2.25 (+0.00±0.00) |  2.16 (-0.08±0.07) |  2.00 (-0.25±0.10) |  1.75 (-0.49±0.11) |  1.53 (-0.72±0.12) |  1.45 (-0.80±0.13) |
| Likely starter (8.5), dynasty: +10 keeper points | -0.88 (+0.00±0.00) | -0.29 (+0.59±0.07) |  0.01 (+0.89±0.10) |  0.07 (+0.95±0.11) |  0.05 (+0.93±0.11) |  0.01 (+0.89±0.11) |
| Likely starter (8.5), FAAB $25 claim |  0.50 (+0.00±0.00) |  0.68 (+0.18±0.06) |  0.63 (+0.14±0.08) |  0.52 (+0.03±0.09) |  0.46 (-0.03±0.09) |  0.40 (-0.09±0.10) |

- **In 9 of 12 conditions every protection level loses points** (e.g. likely starter mid-season: X = 3 is -0.53 ± 0.09; 8-team league -1.53 ± 0.13), because a likely starter is only worth keeping if he is worth more than the add, which "gain now" does not say.
- **Where it helps beyond 2 se:** keeper value on the drop (+0.89 ± 0.10 at X = 3, +0.95 ± 0.11 at X = 4) and, a little, at X = 2 for a starter-level drop (+0.20 ± 0.07) and a FAAB-priced claim (+0.18 ± 0.06). At X = 3 the starter-level (+0.13 ± 0.09) and FAAB (+0.14 ± 0.08) gains are noise, so the stated X = 3 is not supported there.
- "Loses almost everywhere" is true in this world for a drop that is the lowest-projected bench player and a free claim; it is not tested for a drop rule that picks a likely starter often.
- Not worth a release in the form stated.

## What the app would need
| Input | Source | New provider? |
|---|---|---|
| Rule 4's "projected at least 2 above the drop" | **no unit in the app**: rankings are ranks, not points. It needs a points projection for both players (weekly file projections exist only for the current week) or a rank-gap equivalent calibrated on replayed seasons | open |
| The drop is injured but coming back (expected week back) | Sleeper injury status; return week is not given, an estimate is needed | partly |
| Bye weeks and playoff schedule | Sleeper's scores list for the coming weeks, the endpoint RC3 already uses | no (same endpoint, more weeks) |
| Waiver type, FAAB budget left, claim only effective next week | league settings (`waiver_type`, `waiver_budget`, roster `waiver_budget_used`), `waiver_day_of_week` | no |
| Your waiver position and its worth; FAAB dollar value | roster `waiver_position`; both worths are invented constants here (4 and 30 points) | no, but unvalidated |
| Your starter's injury risk (handcuffs) | needs an injury-rate table | yes, or a hard-coded rate |

## Recommendation (revised after review)
1. **Do not ship either adjustment as stated**: (a) is worth about 0.1 point at best and loses with keeper value; (b) loses points in most conditions and its X = 3 gains elsewhere are noise.
2. **The one candidate worth validating is "add the best free agent more eagerly when the claim is free" (redraft, free-agent claims only)**, with a drop that skips injured-and-returning players (production's season-rank drop mostly does already). In the simulation this is worth +2.6 ± 0.1 weighted points per decision, and **always-add scores the same**, so "at least 2 above the drop" is not validated as a rule. Treat the number as a hypothesis: it shrinks to ~0 if free agents are 4 points below baseline.
3. Leave FAAB, rolling-waiver and contested claims, handcuffs and dynasty/keeper leagues on today's rule (production pickups are redraft-only; extending them is an owner decision).
4. Validation with real data (below) comes before any release candidate.

## What real 2027 data would validate
- **Does eager adding pay?** For each league-week, log who would be added (best free agent vs worst bench by rank) and what that add and the drop actually scored over the next 4 and 8 weeks, and how often each filled a lineup slot (replay weekly files and Sleeper matchups). The claim is the add out-scores the drop by about a point a week in expectation, with the claim cost zero. This directly measures the free-agent vs bench gap that the table above shows is the key assumption.
- **The cost of the bench spot:** compare "add now" with "wait one week and re-decide" on replayed weeks (the simulation has no re-add).
- **Projection error and shrinkage:** weekly projection error against actual points by position (replaces the invented 1.5), and whether "best of the pool" adds regress (winner's curse).
- **Injury and bye rates, handcuff value:** replayed seasons give the real rate at which a starter's absence opens a flex slot.
- **Real FAAB and priority prices:** saved claims would price the invented 30 and 4 points (research: blocked without saved claims).
- **Keeper value** (only if the owner extends pickups to keeper/dynasty leagues): per-league, from the owner.

## Limits of this experiment
Synthetic worlds, one decision with no re-add, perfect knowledge of the claim cost by Rule 3, no weekly point noise, no correlated injuries, no trades, no opponent behaviour beyond a win chance, no conversion of points to wins except the rough scale above, and every number is invented. A first review found the study partly a straw man (Rule 1 forced to drop players production would not drop) and Rule 4 indistinguishable from always-add; both are corrected above.
