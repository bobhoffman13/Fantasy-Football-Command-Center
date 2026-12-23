# Behaviour: where wins come from, and what line-up help is worth

Workstream R2. Asked: how much do real managers lose with their line-ups, what separates good teams from bad ones, does it last,
and what do active managers do that wins? Data: every weekly line-up of 12-team leagues in the public DynastyProcess MFL archive
(CC0), 2019 and 2020; FantasyPros expert ranks via DynastyProcess; nflverse. All numbers are REAL unless marked. Intervals are 95%.
They resample whole leagues and whole NFL weeks, unless a table says otherwise, and are widened because 13 weeks are few (in made-up data
they hold the truth 96% of the time, plain ones 92%).

## Short answer
1. **Following expert ranks every week would have won the average manager nothing.** +0.06 points a week [-0.80, +0.84], 0.00 wins
   a season [-0.10, +0.09] (7,032 managers, 586 leagues, 2020). They already did about as well as Thursday's experts.
2. **The ceiling is about a fifth of a win.** With Sunday-morning ranks and the official inactives it is +0.22 wins a season for a typical manager
   and +0.15 for a good one. That is worth about 1 percentage point of title chance for an average team and 1.5 to 2.5 for a strong one (SYNTHETIC season).
3. **One line-up job pays for sure: never start a player who sits out.** +0.10 wins [+0.08, +0.12]. The whole gain from Thursday's ranks sits in the 6% of team-weeks with a starter known to be out.
4. **Rosters and luck decide seasons.** This is 2020 alone; the statistics review gets 56% luck for 2019, and the intervals below compare leagues of one season, so they are too narrow. In 2020 rosters explain 42% of the difference in wins between teams (17% visible on day 1, 24% what the players turned into), luck 48%, in-season moves 6%, line-up choices 5%.
5. **Strength lasts, but half of it is gone after a year.** A bottom-four team is in the bottom four again 45% of the time and in the top four 22%.
   Right before a season the roster tells twice as much about it as last year's results.
6. **Being active wins a little.** Managers who picked up 2.3 times as many players last year win about 0.15 more games this year, after controls. In-season trades show no gain.

## 1. Line-ups: what following the experts is worth
Method: for every team and week I rebuilt the starting rules, then let dated expert ranks pick the line-up from the same roster in the league's
own scoring. The ranks are the Thursday-evening ones. Players of the Thursday game stay as the manager had them. The points behind each
rank were learned on 2021 to 2025, not on 2020. Wins are all-play wins per 14 games: only this one team changes, the others keep their real scores.

| Line-up rule (2020, 13 weeks) | Points a week | Wins per 14 games | Managers who gain over half a win / nothing or lose, that season |
|---|---|---|---|
| Thursday ranks only | -2.05 [-3.70, -0.65] | -0.26 [-0.45, -0.10] | 7% / 69% |
| **Main: ranks, final injury report, byes, reserve lists** | +0.06 [-0.80, +0.84] | 0.00 [-0.10, +0.09] | 15% / 51% |
| the same plus official inactives, 90 minutes before kickoff | +1.03 [+0.44, +1.59] | +0.13 [+0.05, +0.20] | 21% / 42% |
| manager's own line-up, known absences replaced (Sunday morning) | +0.47 [+0.36, +0.57] | +0.06 [+0.04, +0.07] | 2% / 79% |
| manager's own line-up, official inactives replaced too | +0.81 [+0.65, +0.97] | +0.10 [+0.08, +0.12] | 5% / 67% |
| no experts: preseason rank and own average | -6.46 [-7.75, -5.23] | -0.83 [-0.98, -0.68] | 4% / 84% |
| perfect hindsight | +26.54 [+24.16, +28.88] | +3.20 [+2.98, +3.41] | 100% / 0% |

Ranks from Sunday morning instead of Thursday add +0.84 points a week [+0.65, +1.05], in 5 of 5 seasons; with the inactives +1.60 [+1.38, +1.84]
(2021 to 2025, 79 weeks, same roster shapes, weeks resampled). This gives the last column below. It ASSUMES the same step for every manager.

| Wins per 14 games | Thursday ranks and injury report | plus inactives | plus Sunday ranks (ceiling) |
|---|---|---|---|
| Typical manager | 0.00 [-0.10, +0.09] | +0.13 | +0.22 |
| Good manager (strongest quarter of teams) | -0.08 [-0.21, +0.04] | +0.06 | +0.15 |
| Weakest quarter of teams | +0.12 [+0.02, +0.20] | +0.23 | +0.32 |
| Most careless tenth | +0.30 [+0.20, +0.38] | +0.43 | +0.52 |

This is the ceiling for advice that follows expert ranks. A forecast clearly better than the experts could add more; this study cannot say how much.
Groups were formed on the other half of the season, so the result is not circular. 2019 agrees where it can be tested: replacing known absences +0.51 points [+0.32, +0.74].

What this does to a season (SYNTHETIC: 150,000 simulated seasons with the REAL spreads; an average team wins 7.0 of 14 games, makes the playoffs
50% and wins the title 4.2% of the time; a strong team 8.8, 85% and 17.7%):

| Change | Points a week | Wins | Playoffs (percentage points) | Title (percentage points) | Title, strong team |
|---|---|---|---|---|---|
| Thursday ranks and injury report | +0.06 | +0.01 | +0.2 | 0.0 | +0.1 |
| Never start a player who sits out | +0.81 | +0.11 | +2.6 | +0.5 | +1.2 |
| Thursday ranks plus inactives | +1.03 | +0.15 | +3.4 | +0.6 | +1.5 |
| Sunday ranks plus inactives (ceiling) | +1.66 | +0.24 | +5.4 | +1.1 | +2.5 |
| A roster that is 5 points better | +5.00 | +0.70 | +16.1 | +3.8 | +7.7 |
| Perfect hindsight | +26.54 | +3.50 | +48.6 | +35.1 | +40.9 |

- **"Points left on the bench" is luck.** Perfect hindsight is worth 26.5 points a week. The dated ranks recover +0.06 of them. Apps that show this number show noise.
- **The ranks pay only where a starter was known to be out, on bye, or a slot was empty** (6% of team-weeks): +8.4 points [+7.0, +9.7] of 10.5 promised. In the other 94%
  they promised 3.2 and paid -0.5 [-1.4, +0.4]. Even promises above 12 points paid -1.4 [-5.6, +4.6] there. A good part of this is late news
  the manager had and the Thursday ranks did not: without the players declared inactive on Sunday the last number is +2.9. See `results/promise_vs_reality.png`.
- **Pure start/sit with Sunday's ranks** would be worth about +0.9 points a week. This is a difference of two estimates, not a measurement on real managers.
- **Over many seasons** only 2% of managers would gain more than half a win from the main rule (5% with inactives).

Starters who did not play: 1.4% of starts in 2019 and 1.3% in 2020, or 1.9 and 1.8 per team and 14 weeks. About half (51%, 50%)
were known on Sunday morning. Each known one costs 7.4 points. 64% of managers made no such mistake in 2020; the worst tenth made 58% of them.

## 2. What separates good teams from bad ones
Each team's points split exactly into five parts. A part's share is how much of the difference between teams of the same league moves with it.
2020, 6,792 dynasty teams, leagues resampled. Chart: `results/where_wins_come_from.png`.

| Source | Share of points | Share of wins | Repeats next year (correlation; 275 leagues, expectation without experts) |
|---|---|---|---|
| Day-1 roster by expert ranks | 26% | 17% [16, 18%] | 0.51 [+0.48, +0.54] |
| What the day-1 players turned into (breakouts, injuries) | 37% | 24% [23, 26%] | 0.27 [+0.24, +0.31] |
| In-season pick-ups and trades | 8% | 6% [5, 7%] | 0.04 [-0.01, +0.08] |
| Own line-up choices | 7% | 5% [4, 5%] | 0.04 [0.00, +0.08] |
| Scoring luck against the weekly ranks | 22% | 15% [14, 15%] | -0.01 [-0.05, +0.02] |
| Schedule luck: who you happened to face |  | 30% [29, 31%] |  |
| Points that changed no result |  | 3% [2, 3%] |  |

- **Line-up skill does not carry over.** Last year's line-up part says nothing about this year's (0.04). Weekly scoring luck does not repeat either (-0.01), as it should be.
- Part of "what the players turned into" repeats (0.27): depth or a good eye. This data cannot tell which.
- 2019, with a no-expert expectation, gives the same order: roster 42%, moves 4%, line-ups 3% of wins.

## 3. Does it last? 2019 to 2020
3,300 team pairs in 275 dynasty leagues, leagues resampled. Rows: this year's place by record. Columns: next year.

| This year | Top 4 next year | Middle 4 | Bottom 4 | Top 6 next year |
|---|---|---|---|---|
| top 4 | 46% [43, 48%] | 32% [29, 34%] | 23% [21, 25%] | 62% |
| middle 4 | 33% [30, 35%] | 35% [32, 37%] | 33% [30, 35%] | 51% |
| bottom 4 | 22% [19, 24%] | 34% [31, 36%] | 45% [42, 47%] | 37% |

- **How long a rebuild takes:** about 48% of a team's true distance from the league average disappears in a year. A bottom-four team makes the top six 38% of the
  time next year, about 44% after two years and 47% after three (years two and three ASSUMED: the same fading again). 50% would be pure chance.
- **Pick that depends on the coming season: use the current roster.** Right before a season the roster by expert ranks explains 28% of the differences in all-play, last year's results 14%, both together 29%.
- **Pick one season further out: use this year's results.** They explain 14%, this year's preseason roster 8%, both 15%. Weight them about 3 to 1 (standardised).
- In these leagues draft slots 1 to 6 follow the best possible line-up of the season, not the record (53% of slots match that rule, 22% the record; most others were traded).
- Correlation 2019 to 2020: all-play 0.38 [0.35, 0.41], wins 0.24 [0.20, 0.27], roster strength 0.51 [0.48, 0.54], pick-ups 0.55 [0.49, 0.60],
  known holes 0.24 [0.19, 0.28], in-season trades 0.26 [0.19, 0.33].
- Strength sits in the roster, not in the person: all-play carries over as much for the 22% of teams with a new name (0.40) as for the others (0.36).
- The table settles early. A team in the bottom four after six weeks finishes there 69% of the time and makes the top six 14%.

## 4. What active managers do
Where started points came from (2020, dynasty leagues with a 2019 record): startup draft 33%, held since before the archive 20%, off-season trades 22%,
rookie drafts 11%, off-season pick-ups 5%, in-season trades 4%, in-season pick-ups 4%.
Over all dynasty leagues the best quarter of teams got 14% from off-season trades (worst quarter 12%) and 3% from in-season pick-ups (worst 5%).

| Effect on wins per 14 games of one standard deviation more | Wins |
|---|---|
| Last year's pick-ups (about 2.3 times as many) | +0.15 [+0.07, +0.23] |
| Last year's off-season trades | +0.08 [0.00, +0.15] |
| Last year's in-season trades | -0.01 [-0.09, +0.06] |
| Last year's starts of players known to be out | -0.11 [-0.19, -0.04] |
| Preseason roster strength (for scale) | +1.13 [+1.05, +1.22] |
| Pick-ups in weeks 1 to 4, effect on weeks 5 to 13 | +0.08 [+0.03, +0.13] |

The first five rows come from one model with last year's all-play as a further control (3,540 teams, leagues resampled as clusters). The last row controls for the results so far and for
roster strength before the season and after week 4 (6,792 teams).

- **In deep dynasty leagues in-season moves add +0.76 points a week** [+0.36, +1.21] against a frozen day-1 roster. The least active quarter gets +0.52, the most active +0.84. More is not much better.
- **In keeper leagues with 16-man rosters they add +4.1** [+2.4, +5.9], and +6.3 in weeks 10 to 13 (only 20 leagues). The waiver wire matters where benches are short.
- Teams with three or more in-season trades gained -0.06 from their moves. Many of them were selling for next year, so this is no proof that trading hurts.
- **What stays uncertain:** nobody assigned activity at random. Managers who pick up players may simply know more. The controls lower this risk; they do not remove it.

## Checks
- My rebuilt best line-up equals the archive's own in 99.7% (2019) and 98.5% (2020) of team-weeks, so rules and scoring are right. Three team-weeks were checked by hand.
- No league type drives the main result: 16-man rosters, 1QB -0.28, standard, 1QB -0.06, standard, superflex -0.17, tight-end premium, superflex +0.20 points a week.
- With the experts' own cross-position pages instead of my rank-to-points curves: +0.12 against -0.18 on the same 27,960 team-weeks. Both are zero for practical purposes.
- The split into sources recovers known shares in simulated leagues (`test_behaviour.py`).

## What failed, and what I got wrong first
- Ranks without the injury report lose 2.05 points a week. A rule without experts loses 6.5 (2020) and 2.3 (2019).
- I looked for managers who reliably beat or trail the experts. One season cannot show it: the reliability of a manager's real gain is 0.27.
- I first called the leagues with 16-man rosters redraft leagues. 58% of their players stay from one year to the next, so they are keeper leagues. There is no redraft league in this study.
- I first wrote that big promises come from line-ups with a hole. Most do not. Checking this gave the clearest result of the study (promise against reality, above).
- First version of the split: expert ranks overstate the gaps between rosters by about two times, so the day-1 roster looked too important. Now scaled (0.46).
- First version of the inactives rule also removed active players who never got a snap. That is hindsight. Fixed; the gain is lower now.

## Limits
- Two seasons. Weekly ranks for the right year exist only for 2020, the Covid year: 13 weeks. The intervals cannot show how seasons differ.
- One operator's paying leagues: full PPR, 6 points per passing touchdown, mostly Superflex with tight-end premium, 9 or 10 starters. Casual leagues may make more mistakes.
- Many managers probably read the same experts (ASSUMED). This measures what advice adds to what they do today, not what the ranks are worth.
- Players on taxi squads and injured reserve are not in the data.

## Confidence
High that line-up advice from expert ranks is worth less than a third of a win a season for a normal manager in such leagues. High that rosters and luck dominate. Medium for the exact
yearly fading (one pair of seasons). Low for the causal effect of activity and for the waiver number in leagues with short benches.

## What this means for the app
- Spend the effort on rosters, trades and picks. A 5-point better roster is worth 0.7 wins and 3.8 percentage points of title chance; perfect use of the experts 0.2 and 1.1.
- On game day do one thing well: warn about starters who are out, on bye or inactive, up to each kickoff. Refresh the ranks on Sunday morning.
- Do not show promised points for start/sit calls between healthy players, and do not show points left on the bench.
- `results/behaviour_params.json` is for the pick, simulator and opponent modules. `finish_next_year`: 12 by 12 tables from this year's place, one to three years ahead.
  `finish_given_preseason_roster_rank`: the same from the roster rank. `points_to_results`: points to wins, playoffs, title. `lineup_decisions`, `reliability`, `activity_per_team`: how managers differ.

| Capability | Class |
|---|---|
| Warning for starters who are out, on bye or inactive, up to kickoff | Ready for production integration review |
| Next finish of another team from its roster rank and results (pick pricing) | Promising but requires further validation (one pair of seasons) |
| Ranks refreshed on Sunday morning instead of Thursday | Promising but requires further validation (measured on roster shapes, not on real managers) |
| Waiver help in leagues with short benches | Promising but requires further validation (20 leagues, one season) |
| Opponent habits (pick-ups, trades) as a trait for the opponent model | Promising but requires further validation |
| Repeat of the line-up test on seasons after 2020 | Blocked by data availability (no public line-ups after 2020 in this archive) |
| How much of the app's effort goes to line-ups and how much to rosters | Requires an owner decision |
| Promised points for start/sit calls between healthy players | Not recommended |
| Score for points left on the bench or line-up efficiency | Not recommended |

## Reproduce
From the repository root, with the shared data in place (see CONTRACTS.md). About 4 minutes on one core, under 1 GB of memory.
```bash
export PY="/home/user/ffcc-venv/bin/python -W ignore"
$PY research/ffcc-2027/e-models/weekly/extract_weekly_history.py     # weekly ranks 2020 to 2025 -> /tmp/weekly
$PY research/ffcc-2027/e-models/season/extract_archive_2019.py       # preseason ranks 2019 -> /tmp/season
research/ffcc-2027/r-real-leagues/behaviour/run_all.sh               # all results and charts; team-level files stay in /tmp/behaviour
cd research/ffcc-2027/r-real-leagues/behaviour && $PY -m unittest test_behaviour
```
