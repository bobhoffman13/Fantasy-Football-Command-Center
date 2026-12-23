# Season and dynasty-value models (workstream E2)

**What was asked.** Which season-level forecasts help the owner decide who to buy, sell, draft or hold? Do they know anything the expert
consensus does not already know? Rank all of them.

Every number is REAL (historical data, and tested on later seasons than the ones used for fitting unless it says "descriptive"), except where
it says SYNTHETIC or ASSUMED. "Value" is the lab's dynasty value, computed from expert rankings with a fixed curve. It is not a trade price,
except in section 1.4. Square brackets hold 95% intervals built from whole seasons. "5 of 5" counts the years that point the right way.

## The short answer

| Question | Verdict | Evidence |
|---|---|---|
| Can we predict who gains or loses dynasty value? | **Yes: age.** Everything else is small or nothing | Young beats old at the same price by 0.40 (Superflex) and 0.47 (1QB) of the price in 12 months, in all 7 league years we have |
| Does it hold in real trades? | **Yes**, after paying what managers really charge | 335 real one-for-one trades: 15% overpaid on the day, +54% of the price a year later |
| Rookies | **Buy from May to August**, several of them | +0.56 against the same price after 12 months, 7 of 7 draft classes. But only 57% of them come out ahead |
| Breakouts and collapses | **No.** Rank says it all | Best list: 3.5 right out of 10, rank alone 2.8. The candidates gain no value |
| Regression ("touchdown luck") | **No edge.** The experts already know | Luckiest against unluckiest at the same rank: -0.16 points a game [-1.25, +0.92] |
| Ageing: still useful in 1 to 3 years? | **Yes**, with a small regression. Level matters far more than age | Beats a table by age and level in 15 of 15 seasons |
| Draft: does a blend beat the consensus? | **No** | +0.05 points a game per pick [-0.40, +0.50] |
| Trade: does a blend beat the consensus? | **Yes**: consensus price plus an age table | first line |
| Hold during the season: does a blend beat the consensus? | **Maybe a little** | +0.14 points a game [-0.10, +0.37], 4 of 5 seasons |

The value of an older player pays for points today. Selling him is not free money. It is right for a team that does not need those points,
and it is a question of timing for everybody else.

## 1. Dynasty value

**Method.** On the first of every month we compare each player with OTHER PLAYERS AT THE SAME PRICE and look again later. Without that,
every rule that says "sell expensive players" looks clever. The signal uses pages up to that day, the price is the average of the 24 days
AFTER it, so noise in one page cannot pay for itself. A player who drops off the list is worth 0. Superflex page: league years 2021 to 2025
(5). 1QB page: 2019 to 2025 (7). The five Superflex years are also 1QB years, so there are 7 independent years, not 12. Top 150 players.
+0.10 means ten percent of the price.

### 1.1 Ten ideas, written down before the corrected data were run (`results/s1_rules.json`)
Buy the 20% a rule likes most, sell the 20% it likes least, look again after 12 months. The list was fixed after an earlier session's results on the old series
had been seen, but before anything was run on the corrected data.

| Idea | Superflex | years | 1QB | years | left after age and position |
|---|---|---|---|---|---|
| Young for his position | **+0.40** [+0.30, +0.50] | 5 of 5 | **+0.47** [+0.38, +0.55] | 7 of 7 | this is the age effect |
| Price rose in the last 3 months | +0.21 [+0.03, +0.39] | 4 of 5 | +0.30 [+0.12, +0.48] | 7 of 7 | +0.08 and +0.16, uncertain |
| Not a running back | +0.13 [+0.04, +0.23] | 5 of 5 | +0.10 [+0.01, +0.18] | 6 of 7 | nothing |
| High draft pick, first three seasons | +0.11 [-0.08, +0.30] | 4 of 5 | +0.07 [-0.07, +0.21] | 5 of 7 | nothing |
| Scored below expected points | +0.08 [+0.03, +0.13] | 5 of 5 | -0.07 [-0.23, +0.09] | 3 of 7 | does not repeat |
| Experts agree about him | -0.03 [-0.10, +0.05] | 2 of 5 | -0.06 [-0.12, -0.00] | 1 of 7 | nothing |
| Did not change teams | -0.05 [-0.14, +0.05] | 2 of 5 | -0.06 [-0.14, +0.02] | 1 of 7 | nothing |
| Price fell over 12 months ("buy the dip") | -0.13 [-0.35, +0.09] | 1 of 5 | -0.18 [-0.40, +0.05] | 1 of 6 | nothing, no rebound |
| More opportunity than the price suggests | -0.19 [-0.32, -0.05] | 0 of 5 | -0.22 [-0.29, -0.15] | 0 of 7 | wrong way round: an age effect |
| Our guess about the best season-phase | -0.03 [-0.08, +0.02] | 1 of 5 | -0.01 [-0.06, +0.03] | 4 of 7 | nothing |

After the correction for ten ideas only youth survives on both pages. Nine more ideas were tried afterwards (contract year, usage trend,
few games played, and so on). None adds anything except one-month momentum, which is the same idea as three-month momentum.

### 1.2 The table to use (descriptive, `results/s1_age_table.json`)
Value won against the same price in 12 months, and value kept per 1.00 paid (Superflex / 1QB).

| | young | prime | old | value kept: young, prime, old |
|---|---|---|---|---|
| QB (old from 33) | +0.15 / +0.19 | +0.04 / +0.03 | **-0.27 / -0.42** | 1.01, 0.92, 0.57 / 1.04, 0.93, 0.52 |
| RB (old from 26) | 0.00 / +0.03 | -0.05 / 0.00 | **-0.24 / -0.28** | 0.85, 0.76, 0.59 / 0.87, 0.81, 0.56 |
| WR (old from 29) | **+0.17 / +0.19** | -0.07 / -0.04 | **-0.38 / -0.40** | 1.01, 0.77, 0.49 / 1.01, 0.79, 0.46 |
| TE (old from 30) | +0.12 / +0.16 | -0.09 / -0.06 | -0.20 / -0.07 | 0.97, 0.75, 0.64 / 1.00, 0.76, 0.74 |

Young = QB under 26, RB under 24, WR and TE under 25. A young running back is the only young player who does not beat his price.

**Time of year** (exploratory: our guess made beforehand was wrong, `results/s1_calendar.json`). Older players lose 9% against the same price
from March to August, and 27 to 28% from September to February. The second half was worse in 4 of 5 Superflex years (p 0.10) and 6 of 7 1QB
years (p 0.04). There is no rebound in spring. **If you will not need his points, sell before September.** If you do need them: from September
to February an older player scored 50 to 62 points above the waiver wire per 1,000 of value, a young one 26 to 29.

### 1.3 The decision: one older player for one younger player at the same price (`results/s1_swaps.json`)

| Swap, 12 months | n | gain, share of the price | one swap ahead | five swaps ahead | points given up per 1,000 value |
|---|---|---|---|---|---|
| Old for young, Superflex | 996 | +0.53 [+0.33, +0.73], 5 of 5 | 69% | 90% | 16 |
| Old for young, 1QB | 1,297 | +0.54 [+0.41, +0.66], 7 of 7 | 74% | 92% | 9 |
| Old RB for young WR, 1QB | 614 | +0.60 [+0.39, +0.80], 7 of 7 | 81% | 95% | 10 |
| Falling for rising, same position and age, 1QB | 447 | +0.24 [+0.06, +0.41], 6 of 7 | 60% | 74% | -6 |

With 10% lost in the haggling (ASSUMED) one swap is still ahead 63 to 67% of the time, with the 20% that real managers charge 58 to 60%.
**Example.** Give a player worth 3,000 and receive a young one at the same price. A year later you hold about 1,600 more value. You gave up about
27 to 48 points above the waiver wire, or 2 to 3 points a week. Whether that is a good deal depends on your chance to win now.

A second program that shares no price code, uses one page a year and compares each player with his four nearest neighbours finds the same:
+0.59 [+0.37, +0.81], 5 of 5, and +0.55 [+0.39, +0.71], 6 of 6 (`results/check_raw.json`). A flatter or steeper value curve changes the size
of the numbers (+0.21 to +0.62), not one conclusion (`results/s1_robustness.json`).

### 1.4 Real trades (`results/s1_realtrades.json`)
One-for-one trades in public dynasty leagues, February 2019 to May 2021. The young side is chosen by age, not by value, so noise cannot flatter it.

| The side that... | trades | on the day | after 12 months | ahead after 12 months |
|---|---|---|---|---|
| gave an old player, received a young one | 335 | -15% [-30, +5] | **+54%** [+30, +86] | 67% [56, 77] |
| same, both worth 1,000 or more | 79 | -22% [-38, -6] | **+45%** [+16, +79] | 80% [62, 95] |
| received a rookie for a veteran, May to August | 119 | -18% [-37, +2] | **+79%** [+18, +171] | 69% [52, 84] |
| received the player whose price had clearly risen | 849 | -14% [-24, -2] | +25% [+5, +46] | 60% [52, 66] |

Real managers charge 15 to 22% for youth. It was not enough. Limits: only two full years, one operator, full PPR, no refused offers. The later
values come from the same expert pages, so this proves the PRICE side of the rule, not the ageing side a second time.

### 1.5 Rookies (`results/s7_rookies.json`)
- Bought from May to August, 12 months later: **+0.57** [+0.40, +0.73], 5 of 5 (Superflex); **+0.56** [+0.35, +0.76], 7 of 7 (1QB, 160 rookies).
  After taking out age and position +0.40 and +0.36 remain. Second-year players: +0.07 and +0.09, not certain.
- It is not a slow page. June, July and August purchases gain the same (+0.53 to +0.59), and the gain arrives from September to December
  (5 to 10% a month) while they play. Purchases in December still gain +0.16 to +0.27.
- **It is a lottery ticket with good odds.** 57% beat their price, the middle rookie gains 0.17 to 0.19, three in ten double, three in ten lose half.
  Buy several. Receivers are the steadiest group (+0.62, 7 of 7 classes); running backs are uncertain (+0.29 [-0.19, +0.78]).
- We found this after looking at the data. It would survive a correction for the thirty ideas tried, but it is seven draft classes.
- Redraft: rookies score what their consensus rank says (-0.44 points a game [-1.05, +0.16]). They improve by 0.73 points a game after week 10
  against veterans with the same start [+0.36, +1.10], 12 of 13 seasons. The rest-of-season rankings already know it; our own in-season mix does not (section 5).

### 1.6 Do fitted models beat the age table? (`results/s1_models.json`, walk forward)
Gain over the table when we buy the best 20% and sell the worst 20%:

| Model | 3 months, SF / 1QB | 6 months, SF / 1QB | 12 months, SF / 1QB |
|---|---|---|---|
| The age and position table itself | +0.11 / +0.12 | +0.20 / +0.18 | +0.40 / +0.44 |
| Linear, age and **momentum** adds | **+0.09** (6 of 6) / **+0.10** (7 of 7) | **+0.10** (6 of 6) / **+0.10** (7 of 7) | +0.07 / +0.04, uncertain |
| Linear with everything adds | +0.06 / +0.09 | +0.08 / +0.11 | +0.06 / +0.04, uncertain |
| Boosted trees with everything adds | +0.07 / +0.08 | +0.06 / +0.11 | -0.01 / -0.01 |

Momentum helps with timing for three to six months: do not buy a falling player yet, do not wait to sell him. Production, expected points, draft
pick, disagreement, team and contract add nothing on top. Boosted trees never clearly beat the simple line.

## 2. Breakouts and collapses (`results/s3_breakouts.json`)
Fixed beforehand. Breakout: ranked outside the top 24 at RB or WR (12 at QB, TE), finishes inside. Collapse: ranked inside, finishes outside the top
36 (18). Seasons 2020 to 2025, 1,128 candidates with 155 breakouts, 432 with 104 collapses. Half of the collapses (53%) are mostly missed games.

| Ten best candidates each August | right, breakout | right, collapse |
|---|---|---|
| Consensus rank only | 2.8 (it promised 4.0) | 2.8 (it promised 3.9) |
| Rank and 18 named signs | 3.0, difference +0.2 [-0.3, +0.6] | 3.0, +0.2 [-0.3, +0.6] |
| Boosted trees, everything | 3.5, difference +0.7 [-1.1, +2.4] | 2.7, -0.2 [-1.9, +1.5] |

- **Nothing beats the rank.** 146 tests of single signs (second or third season, vacated targets, late usage, draft pick, spread, new team): 5 look
  good, 7 would by luck, none survives. Third-season players broke out less than their rank says (9% against 13%).
- **A list of candidates is worth nothing.** Players who really broke out gained 101% of their price by March. The ten candidates of the rank model moved by
  -11% [-51, +28], those of the trees by +15% [-14, +43].
- What an app can show is the base rate. Up to 25% outside the line: QB 43%, RB, WR and TE 33%. Twice the line or worse: 4 to 6% (TE 12%).

## 3. Preseason: consensus, our own model, a blend (`results/s5_preseason.json`)
Own model: usage, expected points, luck, age, draft pick, new team, vacated work, trained on every season since 2007. Test 2020 to 2025, 1,080 draftable players.

| | order of points per game (1 = perfect) | error, points per game | best of six neighbours, points per game |
|---|---|---|---|
| Consensus | 0.646 | 2.99 | +0.19 [-0.70, +1.07] |
| Own model, linear | 0.543, worse in 6 of 6 | 3.34 | +0.28 |
| Own model, trees | 0.567, worse in 6 of 6 | 3.27 | +0.34 |
| Blend (own model gets 11 to 15% of the weight) | 0.649, better in 4 of 6 | 2.98, better in 6 of 6 | +0.24, difference +0.05 [-0.40, +0.50] |

- The blend lowers the error in all six seasons, by 0.011 points a game. That is real and useless. With full PPR scoring the picture is the same.
- Among six neighbours at a position the consensus order is hardly better than chance (+0.19). So bye weeks, roster fit or your own taste may decide there.
- **Games played cannot be forecast.** The best model correlates 0.14 with the share of weeks played. Missed games last year cost little: 72% of the
  weeks after 1 to 9 games, 83% after 14 or more.

## 4. Regression candidates (`results/s5_regression.json`)
- Touchdown luck does not repeat (year to year 0.07 [-0.06, +0.21]). Efficiency repeats a little (0.20). Expected points repeat strongly (0.74). 1,103 pairs of seasons.
- The experts already discount it. For one extra point a game of touchdown luck they give 0.32 next year; it deserves 0.23 [-0.19, +0.57].
- At the same rank the luckiest fifth scored 0.16 points a game less than the unluckiest [-1.25, +0.92], 3 of 6 seasons. Nothing to earn.

## 5. During the season (`results/s4_blend.json`, `s4_decision.json`, `s4_stability.json`, `s4_role_jumps.json`)
- **Weight of the season so far = games / (games + k)** with k = 14 for QB, 5.5 RB, 7 WR, 10 TE. The rest stays with the preseason rank. Error over the rest of the
  season 3.25 points a game, against 3.51 for preseason only, 3.46 for fifty-fifty and 4.57 for points so far. k moves little when any season is left out (QB 9.5 to 14, RB 5 to 6.5, WR 6.5 to 8, TE 9 to 11.5).
- That mix is as good as the experts' rest-of-season list (+0.02 points a game per pick of six [-0.30, +0.35]). The average of both is a little
  better: error -0.034 [-0.065, -0.002], pick +0.14 [-0.10, +0.37], 4 of 5 seasons each.
- Our mix is 0.64 points a game too low for rookies in weeks 3 to 8 [+0.04, +1.23]. The experts' list is not. Add it for rookies.
- After a jump in share, 42% of it stays for a running back, 24% for a receiver, 27% for a tight end. After two such games in a row 59, 42 and 47% (2013 to 2025).

## 6. Survival and ageing (`results/s6_survival.json`)
Useful = top 32 QB, 48 RB, 72 WR, 24 TE. 5,191 player-seasons since 1999, tests 2010 to 2024. After one year 67% are still useful, after two 55%, after three 45%.

| Improvement over the position average (log loss x 1000) | 1 year | 2 years | 3 years |
|---|---|---|---|
| Table by age | +3 [-1, +7] | +8 | +14 |
| Table by level | +81 | +79 | +67 |
| Table by age group and level | +82 [+66, +98] | +91 | +88 |
| **Regression: age, level, history, draft pick** | **+120** [+98, +141] | **+117** | **+107** |
| Boosted trees | +122 | +123 | +113 |
| One-year age table multiplied up | | -8 | -34 |

- **Level beats age by far.** An old running back in the top quarter is still useful a year later 84% of the time, one near the bottom 36%.
- The regression is enough. Trees add almost nothing. Never multiply one-year chances: players come back, and that method is worse than no model.
- **Against workstream B** (`shared/params/aging.json`): one-year survival by age differs by 0.03 on average (largest: QB aged 33, 0.14, 37 cases). Value kept
  agrees within 0.05 in every group except old tight ends (we find 0.64, B 0.54). No real disagreement. But B's survival by age alone says little (+9);
  use its split by tier (+66), or better the regression.

## 7. Acting on the biggest disagreements (`results/s8_selection.json`)
- **Redraft: 15% of what our own projection promises arrives** ([9, 22], linear) or 24% ([16, 31], trees). The ten biggest "steals" a year promised +3.1 points a
  game and delivered 0.0 (linear) or +0.7 (trees). Rule: multiply a disagreement with the consensus by 0.15 to 0.25 before showing it.
- **Dynasty: the promise holds.** We think that is because the model is fitted on the difference to the same price and shrunk while fitting. The ten biggest 12-month
  buys and sells of the linear model delivered 105 to 132% of the promise. Over all players multiply by 0.8. The trees need 0.8 as well.
- SYNTHETIC check: in a world where the right multiplier is 0.15, the ten best of 180 deliver 15% of the promise, and multiplying repairs it exactly.

## What failed or did not help
Buy-low on price, more usage than the price suggests, expert disagreement, contract year, new team, draft pick beyond the price, our guess on the calendar, breakout
lists, collapse lists, touchdown-luck alerts, own preseason rankings, games-played forecasts, boosted trees everywhere, multiplied survival chances.

## What we changed in the earlier work
- Dropped the old 2QB value series (method change in May 2021) and Superflex pages before March 2021: **one single expert stood behind them in late 2020**.
- Signal and price came from the same page. That noise looked like profit from buying low. They are separated now, and the apparent rebound is gone.
- The old "+41% spread" of the models was mostly price level. Everything is measured against the same price now. `s1_signals.py` and its old result were removed.
- Fixed: renamed players and double rows, league year of early March, "FA" counted as a team, a crash of `s4_blend.py` with the current pandas.
- Added: collapses, base rates, the price check for breakouts, season-level decision tests, 13 tests, a second program for the headlines.
- A rerun of everything from empty caches gave the same 19 results files, byte for byte.

## Limits and confidence
- **Few independent years**: 5 (Superflex), 7 (1QB), 6 (preseason). Neighbouring 12-month windows overlap. We also compared every rule with 500 random signals that stick to
  players just as long (`placebo_p`).
- The values are expert opinions put through an ASSUMED curve. After May 2021 there are no real trades to check against.
- **From mid September to February only about 5 to 12 experts stand behind the dynasty pages** (20 to 30 in spring and summer, `results/experts_per_page.json`, estimated). Weekly value
  changes during the season are mostly noise. Our tests use averages of three pages.
- Consensus preseason pages rank for full PPR, the lab scores half-PPR. We ran the preseason study for both: same conclusions.
- Confidence: high that older players lose value and that our own preseason model does not beat the experts. Medium on the size of the swap gain, the time of year
  and the rookies. Low on momentum as a reason to trade.
- Draft availability was left to workstream G, which has real picks.

## All season-level models, ranked

| Rank | Model | Decision value | Feasibility | Data | Upkeep |
|---|---|---|---|---|---|
| 1 | Value change by position, age group and time of year | High: trades, all 7 years, real trades agree | A table | Birth dates, dated consensus | Once a year |
| 2 | Rookies: buy from May to August | High, uneven | A flag and a hint to buy several | Rookie year, consensus | Once a year |
| 3 | Chance of being useful in 1 to 3 years (regression) | High for rebuilds and roster cuts | Eleven coefficients per position | Box scores, draft picks | Once a year |
| 4 | Season-so-far weights, games / (games + k) | High every week | Four constants | Box scores, expected points | Every few years |
| 5 | Multiplier for own opinions (0.15 to 0.25) | High as a brake | One constant | None | Every few years |
| 6 | Season-so-far mix averaged with the experts' list | Small, plausible | Easy | Weekly rest-of-season list | Weekly download |
| 7 | Momentum over 1 to 3 months | Small, timing only | Easy | Own archive of weekly pages | Weekly download |
| 8 | Share of a role jump that stays | Useful for claims, not tested against their cost | Three numbers | Box scores | Every few years |
| 9 | Base rates for breakouts and collapses | Information only | A table | Consensus | Once a year |
| 10 | Dynasty value: linear with everything | Nothing beyond 1 and 7 | Medium | Everything | Refit monthly |
| 11 | Dynasty value: boosted trees | Nothing beyond 1 and 7 | Heavy | Everything | Refit monthly |
| 12 | Preseason blend with our own model | None that a drafter would notice | Medium | Everything | Refit yearly |
| 13 | Breakout and collapse candidate lists | None | Medium | Everything | Refit yearly |
| 14 | Touchdown-luck alerts | None, already priced | Easy | Expected points | Weekly |
| 15 | Games-played forecast | None | Easy | Box scores | Yearly |
| 16 | Own preseason model alone | Negative | Medium | Everything | Refit yearly |

## Capability table

| Capability | Class | Why |
|---|---|---|
| Value-change table by position, age group and time of year | Ready for production integration review | all 7 league years on two pages, second program agrees, real trades agree |
| Chance of being useful in 1, 2, 3 years | Ready for production integration review | 15 of 15 seasons, plain regression |
| Season-so-far weights | Ready for production integration review | as good as the experts' list, constants are stable |
| Multiplier for our own disagreement with the consensus | Ready for production integration review | 6 of 6 seasons, stops false steals |
| Breakout and collapse base rates, as information | Ready for production integration review | honest odds, no list of names |
| Swap helper, older for younger at the same price | Requires an owner decision | how much value is one point this season worth to you? |
| Buy rookies from May to August | Promising but requires further validation | seven draft classes, found after looking |
| Momentum as a timing hint | Promising but requires further validation | clear for 3 to 6 months, not for 12 |
| Average of season-so-far mix and the experts' list | Promising but requires further validation | 4 of 5 seasons, small |
| Role-jump rule | Promising but requires further validation | not tested against the price of a claim |
| Trade values from real trades after 2021 | Blocked by data availability | no open source found |
| Breakout and collapse candidate lists | Not recommended | no better than rank, no gain in price |
| Preseason rankings or blend from our own model | Not recommended | consensus is as good or better in every season |
| Touchdown-luck and regression alerts | Not recommended | the experts already price it |
| Games-played forecast | Not recommended | correlation 0.14 |
| Boosted trees for any season-level task | Not recommended | never clearly better than the simple model |

**For the integration:** `results/season_params.json` holds every constant recommended above (value table, survival coefficients, weights k, multipliers, base rates),
with synthetic examples and the answers the formula must give.

## Reproduce
From the repository root, raw data in `$FFCC_DATA` (10 to 20 minutes in total, one process):

```bash
export OMP_NUM_THREADS=1 PY="/home/user/ffcc-venv/bin/python -W ignore"
cd research/ffcc-2027/e-models/season
$PY extract_archive_2019.py            # once: the 2019 preseason pages, see its header for the source
for s in s1_panel s1_rules s1_models s1_realtrades s1_robust s5_preseason s3_breakouts s4_blend s6_survival s7_rookies s8_selection check_raw export_params; do $PY $s.py; done
$PY -m pytest -q test_season.py        # leakage, metric and export tests, 13 tests, 10 seconds
```
Intermediate files with player rows go to `$FFCC_SEASON_TMP` (default `/tmp/season`), never into the repository. Sources: nflverse (CC-BY-4.0), ffverse ffopportunity,
DynastyProcess archive of FantasyPros consensus pages, dynastyprocess/data-mfl_public (CC0).
