# Weekly models: what helps on Sunday and what does not

Workstream E1. All results are REAL unless a line says otherwise: real players, points, ranks, injury reports and betting lines.
Tests run on 2021 to 2026 (2026 to week 15), one season at a time, and every model learned only from earlier seasons. Scoring is
half-PPR. Square brackets are 95% intervals with the season as the unit. Six seasons make them wide, but honest.

## The short version

1. **No model of ours beats the experts' ranking on Sunday morning.** Our best one costs 0.65 points per superflex lineup and week
   [0.33, 0.97] and lost in all six seasons.
2. **Mixing our model with the experts does not help either:** +0.02 [-0.13, +0.17] points. Do not build a weekly projection model.
3. **A fresh lineup is worth far more than a clever one.** A lineup set on Thursday evening and never touched again loses 2.36 points
   a week against Sunday morning, which is 2.7 points of win probability. Replacing inactive starters before
   each kickoff window adds another 0.53.
4. **The costly habit is trusting averages.** Starting players by season average loses 2.70 points a week, by last game 6.28.
5. **Floors and ceilings can be trusted** when they come from position and projection. A personal "boom or bust" label cannot.
6. **"Buy low" on expected points is not an edge.** About nine tenths of the gap are gone in the next game, the experts already know,
   and the dynasty price keeps following the points instead of coming back. At equal price and age, prefer the player who has scored more.
7. **Rest of season has a simple rule:** the preseason expectation counts as much as five games. That is nearly as good as the experts.
8. **Waivers:** of the first three names on the experts' Wednesday list 46% become startable within four weeks, of the first ten 37%.
   Our signal model finds equally many, not more.
9. **Role jumps:** believe about a quarter of a one-game jump in target share and half after three games. Carry share: 39% and 63%.
10. **A questionable starter plays 75% of the time.** Practice tells the rest: 94% after full, 76% after limited and 53% after no practice.

## Corrections to earlier work in this lab

`shared/params/weekly_dist.json` is now version 2. No key was removed. Values changed, so anything that copied them should be refreshed.

| What | Before | Now | Why |
|---|---|---|---|
| Play probability, questionable (all / full / limited / none) | 68 / 82 / 69 / 43% | 75 / 94 / 76 / 53% | The old table counted fringe players whom coaches scratch without an injury |
| Play probability, no designation | 91 to 96% | 97 to 99% | Same. Healthy starters do not miss 5% of their games |
| Injured reserve, back within 4 / 6 / 8 games | 13 / 24 / 35% | 20% / 36% / 44% | Seasons with the old eight-week rule were mixed in |
| Link with the opposing defence, QB / RB / WR / TE | -0.43 / -0.30 / -0.18 / -0.08 | -0.41 / -0.29 / -0.17 / -0.07 | Defence points lacked fumble-return touchdowns and blocked kicks |
| Spread of a superflex lineup around its projection | 24 (assumed) | 22.1 (measured), 1QB 19.0 | Never measured before |
| Quarterback range at low projections | from projection 10 | from projection 12 | Backups who take a few snaps made the floor of a starter look like zero |
| First claim that a blend helps in the flex | +0.14 per decision | +0.04 [-0.07, +0.14] | The first baseline was too weak. The experts' own points figure, converted to half-PPR, already contains that gain |

Both earlier experiments (links and injuries) were reproduced to the last digit before I changed them. New keys: `pPlaySundayMorning`, `pPlayAnyPlayer`, `lineups`, `calibration`, `restOfSeason`, `roleChange`, `expectedPoints`, `waivers`.

## 1. Does any model beat the experts?

Baseline: the expert consensus of Sunday morning, converted to half-PPR points per position. Each contender filled 12,120 superflex and as many
1QB lineups. The rosters are SYNTHETIC (dealt from the real player pool in 12-team leagues); players, ranks and points are REAL.
The baseline lineup scores 113.3 points, the best lineup in hindsight 125.1. One point more is worth 1.2 points of win probability.

| Who sets the lineup | Superflex, points per week against the experts | Better in | 1QB | Typical miss per player |
|---|---|---|---|---|
| Experts (baseline) | 0 | - | 0 | 6.92 |
| Last game's points | -6.28 [-7.06, -5.49] | 0 of 6 | -4.21 [-4.92, -3.51] | 9.58 |
| Average of the last three games | -3.69 [-4.08, -3.30] | 0 of 6 | -2.74 [-3.02, -2.45] | 7.90 |
| Season average | -2.70 [-2.94, -2.46] | 0 of 6 | -2.03 [-2.38, -1.68] | 7.61 |
| Preseason expectation and season so far, tuned weights | -1.50 [-1.86, -1.14] | 0 of 6 | -1.13 [-1.28, -0.98] | 7.15 |
| The same, counting usage as well as points | -1.47 [-1.75, -1.19] | 0 of 6 | -1.17 [-1.45, -0.89] | 7.14 |
| Hierarchical model (Kalman filter on points and usage) | -1.24 [-1.62, -0.87] | 0 of 6 | -1.10 [-1.31, -0.89] | 7.11 |
| Gradient boosting, everything known on Sunday morning | -0.88 [-1.22, -0.54] | 0 of 6 | -0.73 [-1.00, -0.46] | 7.04 |
| Linear regression, same inputs | -0.64 [-0.90, -0.39] | 0 of 6 | -0.56 [-0.87, -0.26] | 7.02 |
| **Average of the two: our best own model** | -0.65 [-0.97, -0.33] | 0 of 6 | -0.62 [-0.86, -0.39] | 7.01 |
| **Experts mixed with our best model (main test)** | +0.02 [-0.13, +0.17] | 2 of 6 | +0.00 [-0.09, +0.09] | 6.92 |
| Boosting trained on what the experts missed | -0.07 [-0.12, -0.02] | 0 of 6 | +0.00 [-0.13, +0.13] | 6.93 |
| Experts, corrected for injury reports | -0.00 [-0.03, +0.03] | 3 of 6 | +0.00 [-0.02, +0.02] | 6.92 |
| Experts, corrected for injuries and the closing betting line* | +0.00 [-0.11, +0.12] | 2 of 6 | +0.04 [-0.07, +0.16] | 6.91 |
| Experts mixed with a model that knows the closing betting line* | +0.05 [-0.07, +0.17] | 3 of 6 | +0.06 [-0.00, +0.13] | 6.90 |

*The closing line is not known on Sunday morning. These two rows are an upper limit, not a plan.

- Simple against complex: the tuned mix of preseason and season so far loses 1.50, the Kalman filter 1.24, linear regression 0.64, boosting 0.88.
  More inputs help. A more complex method does not: boosting is no better than the straight line.
- Close calls inside a position (56,412 pairs): the experts pick the better player 53.6% [53.2, 54.0] of the time, the blend 53.3%. A coin flip costs
  0.44 points per decision against the experts, perfect hindsight gains 3.34. Most of what decides a close call is luck nobody sees in advance.
- Close flex calls between positions: blend +0.04 [-0.07, +0.14] points per decision.
- The best single hint of a gain is tight end: +0.10 [-0.04, +0.24] per close decision with the blend. The interval includes zero.
- Overruling the experts only when our model disagrees by a point or more: +0.32 [-0.43, +1.07] (n 868). Not proven either.
- What the best model lives on: leaving out usage, snaps and expected points together raises its miss by only 0.027 points. No single group matters more than that.

**Worth building?** No. Even the upper end of the interval (0.17 points a week) is a fifth of a point of win probability, and it would need
a full usage pipeline every week.

## 2. When to look at the lineup

| Habit | Superflex, points per week | Win probability | 1QB |
|---|---|---|---|
| Set on Thursday evening, never touched | -2.36 [-2.90, -1.83], 0 of 6 | -2.7% [-3.3, -2.0] | -1.28 [-1.78, -0.78] |
| Sunday morning (baseline) | 0 | 0 | 0 |
| Sunday morning, and one look at the inactives before the early games | +0.35 [+0.19, +0.52], 6 of 6 | +0.4% [+0.2, +0.6] | +0.14 [+0.07, +0.22] |
| The same look before every kickoff window | +0.51 [+0.29, +0.74], 6 of 6 | +0.6% [+0.3, +0.9] | +0.22 [+0.12, +0.33] |
| The same, with the later kickoffs placed in FLEX and SUPERFLEX | +0.53 [+0.30, +0.76], 6 of 6 | +0.6% [+0.4, +0.9] | +0.23 [+0.12, +0.34] |
| Ceiling: every absence known in advance | +0.69 [+0.41, +0.96], 6 of 6 | +0.8% [+0.5, +1.1] | +0.34 [+0.20, +0.48] |

Inactives are announced 90 minutes before a game. A player whose game has started is locked, so a late absence can only be filled from a game that has not
started. The table respects that. It matters in about one week in 12, and then it is worth 6.6 points.

Most of the Thursday loss comes from players who did not play. Among players who did play, Thursday ranks cost only 0.51 points [0.22, 0.80].

**Worth building?** Yes, first of all: a reminder with the current expert order on Sunday morning, and an alert for inactive starters. If you already set your lineup on Sunday with a
current list, you have the first gain today. The reminder protects it, and the alert is the part that is new.

## 3. What the experts miss

27 signals were tested against the experts' miss, with a correction for trying many. Effect: points gained when the signal goes from its 10th to its 90th percentile (yes/no: yes minus no), after removing season and position means.

| Signal | Points the experts are off | Survives the correction |
|---|---|---|
| Team expected to score a lot (closing line) | +1.11 [+0.80, +1.42], 6 of 6 | yes, but known too late |
| Team favoured (closing line) | +0.72 [+0.54, +0.91], 6 of 6 | yes, but known too late |
| Listed questionable, and he plays | -0.72 [-0.94, -0.50], 0 of 6 | yes |
| Questionable without any practice | -2.12 [-4.07, -0.18], 1 of 6 (75 cases) | no |
| Home game | +0.44 [+0.08, +0.81], 6 of 6 | no |
| Recent form better than his season | -0.39 [-0.72, -0.06], 1 of 6 | no |
| Season points above expected points | -0.31 [-0.90, +0.28], 2 of 6 | no |
| Snap share jumped in the last game | +0.07 [-0.51, +0.65], 4 of 6 | no |
| Last game better than his form | -0.05 [-0.56, +0.46], 3 of 6 | no |
| Usage left behind by an injured teammate | +0.16 [-0.08, +0.40], 5 of 6 | no |

The survivors are real but do not change lineups: correcting for them moves -0.00 [-0.03, +0.03] points a week (injury) and -0.01 [-0.10, +0.08] (closing line).

**Game scripts and betting lines:** even with the closing line, which nobody has on Sunday morning, a lineup gains +0.00 [-0.11, +0.12]. Use the expected team
score as an explanation next to a player. Do not build a correction.

## 4. Floors, ceilings and "boom or bust"

A range is good when 10% of results land below the 10% mark, 80% inside the 10 to 90 range, and so on. The score (CRPS) is in points, lower is better.

| How the range is made | Score | Change against the first row | Results below the 10/25/50/75/90 marks | Inside 10 to 90 |
|---|---|---|---|---|
| Observed misses of that position, wider for higher projections | 3.416 | - | 12/24/50/75/90 | 78% |
| Gamma curve | 3.414 | -0.002 [-0.007, +0.004] | 13/26/49/73/90 | 77% |
| The same, widened by the player's own volatility | 3.416 | +0.000 [-0.001, +0.001] | 12/24/50/75/90 | 78% |
| Quantile regression | 3.416 | +0.000 [-0.005, +0.006] | 11/24/50/75/90 | 79% |
| Quantile boosting, all inputs | 3.424 | +0.008 [-0.009, +0.025] | 12/24/50/75/89 | 78% |
| Bell curve, spread grows with projection | 3.468 | +0.052 [+0.035, +0.069] | 4/28/58/78/89 | 85% |
| Bell curve, one spread per position | 3.507 | +0.091 [+0.074, +0.109] | 5/25/58/78/90 | 84% |
| The player's own last 16 games | 3.722 | +0.306 [+0.275, +0.338] | 16/28/50/71/85 | 69% |
| Best and worst expert rank | 4.465 | +1.050 [+1.006, +1.093] | 51/55/59/62/65 | 14% |

- The simple method is calibrated in seasons it never saw. No refinement beats it. A bell curve is clearly worse, because fantasy points lean to the right.
- Is a player's own volatility real? Within a season a little: odd and even games agree with r = 0.15 (pure luck gives -0.05 to 0.06; 1,028 player-seasons).
  From one year to the next no: r = 0.05 (luck: up to 0.07; 803 pairs). Using it improves the range by exactly nothing.
- The best and worst expert rank is not a range of outcomes. It holds 14% of the results instead of 80%.

**Worth building?** Yes, from `weekly_dist.json`. Never show expert disagreement as floor and ceiling, and never call a player boom or bust from his game log.

## 5. Players far above or below their expected points

Gap = points minus expected points per game so far.

- **It comes back at once.** After week 8, 11% of the gap is still there in the later games [5, 16] (13 seasons). Running backs keep the most (19%), receivers 8%. It does not fade
  slowly: the very next week is already down to 13%.
- **The experts know.** Per point of gap the rest-of-season list is off by +0.03 [-0.12, +0.19] points a game and the weekly list by -0.09 [-0.24, +0.06]. Players 2.5 or more
  below expected beat the rest-of-season list by +0.27 [-0.75, +1.29] (n 453), players that far above by +0.32 [-0.32, +0.95] (n 487). No pattern.
- **The dynasty price does not come back.** Among players of the same position, price and age, the price moves by about +4.0% [+2.8, +5.2] in eight weeks
  for each extra point per game so far (6 of 6 seasons, n 2,648). Expected points add nothing: -0.5% [-1.8, +0.7]. Without the first three weeks, so that slow
  updates alone cannot explain it, +1.8% [+0.7, +2.9] is left; for valuable players (1,500 and more) +1.3% [+0.8, +1.8].
- **The same shows in points, not only in prices.** At equal price, position and age, each extra point per game so far goes with +0.18 [+0.03, +0.32] points a week in the
  next season (5 of 5 seasons, n 2,417), at receiver +0.31 [+0.23, +0.40]. Expected points: +0.04 [-0.15, +0.22]. Quarterbacks do not show it (-0.13 [-0.77, +0.50]).

**Worth building?** Not as a buy-low list: it points the wrong way on price. The opposite deserves a second look. Between two players of the same position, age and price, take the one
who has scored more, not the one with the prettier usage. The dynasty consensus reacts too slowly to points already scored. That is one price list, not trades, so the trade archive has to
confirm that real managers sell at these prices before it becomes advice.

## 6. Rest of season

Typical miss in points per game for the rest of the season, for players worth a roster spot (3,888 cases).

| Based on | after week 4 | 6 | 8 | 10 | Close decisions against the experts |
|---|---|---|---|---|---|
| Preseason expectation only | 3.44 | 3.60 | 3.79 | 4.06 | -0.09 [-0.34, +0.15] |
| Points so far only | 3.65 | 3.65 | 3.67 | 3.85 | -0.22 [-0.36, -0.07] |
| Expected points (usage) so far only | 3.62 | 3.71 | 3.75 | 3.95 | -0.25 [-0.37, -0.12] |
| Tuned mix of the three | 3.18 | 3.33 | 3.44 | 3.68 | -0.04 [-0.16, +0.08] |
| Experts' rest-of-season list | 3.13 | 3.23 | 3.39 | 3.67 | - |
| Experts and the mix | 3.11 | 3.22 | 3.36 | 3.63 | +0.03 [-0.01, +0.06] |

**The rule.** Rest of season = (5 x preseason expectation + games played x season so far) / (5 + games played), with season so far = half points, half expected points.
Example: expected 12 before the season, after five games 16 points and 14 expected points: (5 x 12 + 5 x 15) / 10 = 13.5.
- Without any fitting the rule misses by 3.37, the tuned mix by 3.37 and the experts by 3.32.
- Per position the best number is QB 6, RB 4, WR 6, TE 8. It jumps from season to season, so one number is enough.
- So the season so far deserves 29% after two games, 44% after four, 55% after six, 62% after eight and 67% after ten.

**Worth building?** Use the experts' rest-of-season list where it exists. Use the rule to explain a number, for players the list leaves out, and as a check on your own feeling. A better model is not needed.

## 7. Waivers

Free agent = rostered in fewer than 40% of public leagues on the Sunday before. Useful = averages at least the last regular starter's points over the next four weeks
(QB 15.4, RB 8.9, WR 7.8, TE 7.4; a missed game counts zero). About 20 of 303 free agents a week qualify. Seasons 2022 to 2026.

| List made by | First 3 right | First 10 right | First 10 right, deep leagues (under 10% rostered) |
|---|---|---|---|
| Last game's points | 30% [23, 37] | 26% [21, 32] | 18% [15, 21] |
| Last game's usage (expected points) | 37% [24, 50] | 30% [24, 37] | 20% [18, 23] |
| Model on all early signals | 47% [35, 58] | 36% [28, 43] | 25% [20, 29] |
| The same, boosted | 44% [32, 56] | 34% [29, 40] | 21% [15, 28] |
| **Experts' list on Wednesday morning** | 46% [26, 67] | 37% [32, 43] | 24% [19, 28] |
| Experts and signals together | 49% [36, 62] | 36% [28, 43] | 24% [19, 28] |

How often a single early sign was right:

| Sign | Per week | Useful |
|---|---|---|
| any free agent | 303 | 6% [5, 8] |
| usage of a starter in his last game | 23 | 25% [21, 28] |
| points of a starter in his last game | 28 | 22% [19, 25] |
| both | 15 | 28% [23, 34] |
| points but not usage | 6 | 11% [8, 14] |
| snap share up 25 points or more | 21 | 13% [9, 16] |
| starter ahead of him missed or left the game | 75 | 7% [5, 10] |
| starter out AND his own usage jumped | 11 | 17% [11, 23] |
| experts already rank him as a starter | 7 | 37% [26, 48] |

- Usage beats points: a big game without the usage behind it is right in only 11% of cases.
- An injured starter alone says little (7%). It counts when the backup's own usage jumped as well (17%).
- Who is first? Of 417 useful players our signals had 22% in the top ten before the experts, the experts 31% before us, and 32% were on neither list.
- Depth charts (`m-competitive/wire_vs_experts.py`, 243 changes, 2025 to 2026): a newly named starter beats his weekly expert rank by 0.71 points [0.08, 1.40] in the next game only, 0.01 over four games.
- The crowd is slow: useful names on the experts' Wednesday list went from 23% to 37% rostered by the next Sunday.
- Timing limit: our copy of the expert file is from Wednesday morning, about 36 hours after the Monday kickoff. Many leagues have run their claims by then. Whether the experts are as good on Tuesday night is not known. Usage data is.

**Worth building?** A list in the experts' order with the usage signs next to each name: yes. An own waiver model: no gain yet. One thing to test live: our list on Tuesday night.

## 8. How fast to believe a new role

Bayesian updating in its simplest form: how much a new observation moves the old expectation, measured instead of assumed.

Share of the change that is still there in the three games after it (13 seasons).

| Share | after 1 game | after 2 | after 3 | Four games predict the next four (r) |
|---|---|---|---|---|
| WR target share | 23% | 38% | 49% | 0.70 |
| TE target share | 21% | 36% | 46% | 0.65 |
| RB carry share | 39% | 55% | 63% | 0.71 |
| RB target share | 17% | 29% | 38% | 0.49 |
| WR snap share | 43% | 58% | 68% | 0.72 |
| TE snap share | 40% | 55% | 65% | 0.78 |
| RB snap share | 39% | 54% | 61% | 0.67 |

- New expectation = old share + the percentage above x the change. A receiver who goes from 15% to 27% of the targets in one game is now at about 18%, after three such games at 21%.
- Snaps and carries are the fastest honest signs, targets for running backs the slowest. A jump while a teammate is out lasts about as long as any other.
- The experts already include this in the weekly rank (section 3, snap jump: no miss left). Use it as an explanation and as a brake, not as a correction.

## 9. Injuries and returns

How often he plays, by how the question is asked (cases in brackets):

| Friday report | Worth starting | Startable on Thursday's list | Still startable on Sunday's list |
|---|---|---|---|
| Questionable, all | 75% (1,668) | 77% (697) | 84% (736) |
| Questionable, full practice | 94% (243) | 96% (82) | 96% (97) |
| Questionable, limited practice | 76% (1,143) | 79% (481) | 84% (521) |
| Questionable, no practice | 53% (268) | 57% (122) | 71% (106) |
| No designation, no practice | 97% (304) | 99% (198) | 100% (213) |
| Not on the report | 99% (15,588) | 100% (7,866) | 100% (8,619) |
| Doubtful | 1% (191) | 0% (38) | 0% (3) |

- By position, questionable: QB 62%, RB 71%, WR 80%, TE 81%.
- When a questionable player does play he scores a little less: 0.50 points under his Sunday rank [0.18, 0.83], 2.07 without practice [0.60, 3.55]. Section 3 compares him with healthy players instead and finds 0.72.
- **Late games** (ASSUMED arithmetic from the REAL rates above): if you cannot swap him later, count a questionable player as 0.8 x (projection - 0.5). A 12 becomes 9.2. On Sunday
  morning such a player still plays 84% of the time in the early games (424 cases), 81% on Sunday night (54) and 77% on Monday (47). With a replacement in the same or a later window you can use the full number.
- Time missed: ruled out while on the active roster, back within 1 / 2 / 3 / 4 games: 32% / 56% / 72% / 79%. Injured reserve since 2022 (n 239): 20% / 36% / 44% within 4 / 6 / 8. Plan without him for five games at least.
- First game back: no discount needed. Against his own form -0.02 [-0.50, +0.47] after one missed game, -0.25 [-1.19, +0.69] after two or three, -0.61 [-1.95, +0.73] after four or more. Snaps are down by 14 points after a long absence. The experts price this correctly.

## 10. Who scores together

Quarterback with his first receiver 0.36, second 0.34, third 0.26, tight end 0.28, running back 0.09. Two receivers or two backs of one team: no link. Opposing quarterbacks 0.18.
A stack makes a lineup wilder (spread 22.1 to 23.1). For an underdog by 10 points that is worth 0.26 points of win probability, as much as 0.2 projected points. It only breaks ties.

## How look-ahead was ruled out

- Every input is joined by date: a game's inputs use strictly earlier games, the expert file last saved before the Sunday slate and the Friday injury report.
- The table was rebuilt for three weeks (2019, 2023, 2025) with all later results deleted: no value changed (`harness.py check`).
- `test_weekly.py` scrambles later results and checks that earlier predictions stay the same for the blends, the corrections, the rest-of-season models and the waiver signals.
- Nobody drops out of the tables: a player has a row if he played, was ranked or was on the injury report. A ranked player who did not play counts with zero points, not as missing.
- Sanity both ways: random noise added to the experts never wins, a small true signal is found.
- The three models that use the closing betting line are marked. They are not usable on a Sunday morning.

## What did not work

- Every own weekly model, every blend, a model trained on the experts' misses, and corrections for injuries and betting lines: no lineup gain.
- Personal volatility, quantile boosting, quantile regression, nearest neighbours: no better range than the simple method.
- Expected points as a buy-low signal: no gain for lineups, wrong direction for price.
- Snap jumps, vacated usage, soft matchups, rest days, age, week of the season: nothing left that the experts miss.
- A waiver model on early signals, alone or added to the experts: same precision.

## Limits

- Six test seasons. A gain below about 0.15 points a week cannot be seen. It would not matter either.
- The rosters in sections 1 and 2 are drawn, not real leagues. Your scoring may differ (tight end premium, six-point passing touchdowns).
- The weekly lists rank for full PPR; the conversion to half-PPR is mine. Order inside a position is untouched.
- The Sunday file can be up to 40 hours old. A live Sunday-morning source is at least as good.
- Injury reports of 2025 and 2026 carry no time stamps. Their rates agree with the earlier seasons.
- Public leagues define "free agent". In a deep dynasty league most of these players are already owned; the last column in section 7 is closer.
- Dynasty prices are a consensus list, not trades. Kickers and defences were not modelled.
- Your own weekly ranks were not tested. `harness.py eval` can do it as soon as they are saved with a date before kickoff.
- After a first look I made the baseline stronger (see the corrections). That worked against our models, not for them.
- 27 signals and about 25 models were tried. Only one comparison (blend against experts, superflex) was fixed as the main test in advance.

**Confidence.** High: no model beats the experts, fresh lineups, ranges, play probabilities. Medium: the five-game rule, role changes, waiver precision. Low to medium: the slow dynasty price (two tests agree, both use one price list).

## Ranking by decision value

| Rank | Model or rule | What it is worth | Feasible | Data it needs | Upkeep |
|---|---|---|---|---|---|
| 1 | Expert consensus, refreshed on Sunday morning, converted to your scoring | 2.4 points a week over a Thursday lineup, 2.7 over season averages | high | one expert file a day, schedule | four curves refitted once a year |
| 2 | Inactive starters replaced before every kickoff window, late games in the flex | 0.5 points a week | high | player status on Sunday | none |
| 3 | Play probability by report and practice | Prevents zeros in late games, feeds ranks 1, 2 and 4 | high | injury report | yearly |
| 4 | Range from position and projection | No points by itself; honest floor, ceiling and win probability | high | nothing beyond rank 1 | yearly |
| 5 | Five-game rule for the rest of the season | Equal to a tuned model, 0.05 points a game behind the experts | high | preseason list, weekly stats | none |
| 6 | Waiver list in expert order with usage signs | 46% of the first three right against 30% when chasing points | high | expert file, usage by Tuesday | weekly data job |
| 7 | Belief in role changes | Stops overreaction; no points beyond the experts | high | snaps, targets, carries | yearly |
| 8 | Slow dynasty price (points already scored) | +4.0% [+2.8, +5.2] of price per point and eight weeks | medium | dated price list, trades | needs validation |
| 9 | Player links for win probability | At most 0.2 projected points per stack | high | none | yearly |
| 10 | Experts mixed with our model | +0.02 [-0.13, +0.17] points a week | medium | full usage pipeline | high |
| 11 | Betting-line corrections | At most +0.00 to +0.05 points, with a line nobody has in time | low | live odds archive | high |
| 12 | Own model alone (regression, boosting, Kalman filter) | -0.65 to -1.24 points a week | medium | full usage pipeline | high |
| 13 | Personal volatility, regression candidates | nothing | - | - | - |

## Capabilities

| Capability | Status | Why |
|---|---|---|
| Weekly order and points from the expert consensus, refreshed through Sunday morning | Ready for production integration review | Nothing we built beats it; curves are in `weekly_dist.json` |
| Alert when a starter is inactive, before every kickoff window, with the best legal replacement | Ready for production integration review | +0.53 [+0.30, +0.76] points a week, better in 6 of 6 seasons |
| Play probability from injury report and practice | Ready for production integration review | 1,668 questionable cases of players worth starting; starters and fringe players separated |
| Floor, ceiling and chance to reach a score | Ready for production integration review | Calibrated in six unseen seasons |
| Rest-of-season estimate with the five-game rule | Ready for production integration review | As good as a tuned model; use the expert list where it exists |
| "How much of this role change is real" note | Ready for production integration review | Explanation only; the weekly rank already contains it |
| Expected length of an absence | Ready for production integration review | Rates by status and body part, injured reserve under today's rule |
| Waiver list with usage signs | Promising but requires further validation | Equal to the experts on Wednesday; the possible edge is Tuesday night and needs a live test |
| Dynasty price reacts slowly to points scored | Promising but requires further validation | Seen in later prices (6 of 6 seasons) and in next-season points (5 of 5); real trades have to confirm it |
| Test of PlayerProfiler or any other weekly source against the experts | Blocked by data availability | The test is ready (`harness.py eval`); it needs dated files saved before kickoff |
| Which expert source the app may show each week | Requires an owner decision | The free archive republishes FantasyPros consensus; its terms have to fit, or your own rankings take its place |
| Own weekly projection model, or a blend with the experts | Not recommended | No gain in six seasons, high upkeep |
| Betting-line or game-script correction | Not recommended | No lineup gain even with the closing line |
| Buy-low list from expected points | Not recommended | Already priced for lineups, wrong direction for the dynasty price |
| Boom-or-bust label per player | Not recommended | Does not repeat from year to year |

## Reproduce

From the repository root. Raw data as described in `CONTRACTS.md`; caches go to `/tmp/weekly` (or `FFCC_WORK`). Nothing about single players is written to the repository.

```bash
cd research/ffcc-2027/e-models/weekly; PY="/home/user/ffcc-venv/bin/python -W ignore"; export PYTHONPATH=../../shared/py OMP_NUM_THREADS=1
$PY extract_weekly_history.py; $PY build_panel.py; $PY harness.py check      # dated expert files, one table per player and week, look-ahead check (1 min)
$PY tune.py; $PY e1_predict.py; $PY e1_evaluate.py; $PY e1_signals.py        # weekly models, lineups, signals and ablation (4 min)
$PY e2_distributions.py; $PY e3_correlations.py; $PY e5_availability.py      # ranges, links, injuries (2 to 5 min)
$PY make_params.py; $PY e7_waivers.py                                        # the waiver test takes its starter line from the parameters
$PY e6_rest_of_season.py; $PY e4_regression.py; $PY e8_roles.py              # half a minute
$PY make_params.py; $PY test_weekly.py                                       # final parameters; 18 tests, FFCC_FULL=1 checks three weeks
$PY harness.py eval --name mysource --path <folder with YYYY-MM-DD/{qb,flex}.csv>    # any new source against the experts
```
