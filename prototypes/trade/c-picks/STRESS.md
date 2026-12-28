# Stress test of the pick slot forecast

Written 2026-12-27. Script: `experiments/stress.mjs` (seeded, about 7 s). Checks: `test/pick-stress.test.mjs`.

**Every number in this file is SYNTHETIC.** It comes from invented seasons, not from real leagues. There is no historical test yet (last section).

## Why this test exists

The numbers in PICK-VALUATION.md section 4 come from a simulated world. That world was tuned so that the forecast's own correlation is right.
So the forecast was scored in the world it was tuned for. That is in-sample by construction.

Here the forecast is scored in worlds that break those assumptions. Nothing is retuned. The lab does not know which world it is in.

## How it is scored

- **Forecast:** exactly the lab's. Strength = record after 3 games, roster as tie-break. Correlation r from picks.json for the weeks played (or seasons ahead), always the reverse-standings r.
  Slot chances from `picks.mjs`. Prices from `valuation.mjs` on FantasyCalc's 2027 1st rows (2026-12-26).
- **Target:** the tier price of the slot the pick became, on today's rows. Same as simulate.mjs.
- **1,000 leagues per scenario.** Same seed, same numbers.
- **Same definitions as simulate.mjs:** value RMSE, and RMSE with each method's league-wide shift removed.
  The shift is an identity: A sits 914 below the equal mix of tiers in every season. Without removing it, B "beats" A almost always for that reason alone.
- **New definitions** (simulate.mjs has none):
  - Slot error of A = distance to the middle slot. Of B = distance to B's expected slot. Of C = expected slot of c x B's chances + (1 - c) x a random slot.
    D is a price rule, not a slot forecast, so it has no slot error.
  - B's 80% range = from the first slot where B's own cumulative chance reaches 10% to the first where it reaches 90%.
    Slots are whole numbers, so this range really holds more than 80% by B's own chances. "Stated" is that amount. Calibrated means held = stated.
  - B beats A in a season = B's summed absolute value error over all teams of that league is below A's, with A's constant shift removed.

## Synthetic accuracy (simulated seasons)

All values below are SYNTHETIC. Value errors are in FantasyCalc points (2027 1st: Early 5,347, Mid 3,520, Late 2,772, plain 2,966).
S1 is the proposal below. The full table with more columns: `node prototypes/trade/c-picks/experiments/stress.mjs`.

| scenario | lab r | slot MAE A / B / C | within 2 slots A / B / C % | B 80% range: stated / held % | value MAE A / B / C / D | value RMSE, shift removed, A / B / C / D | B beats A per season, shift removed % | S1 80% range: stated / held % | S1 RMSE |
|---|---|---|---|---|---|---|---|---|---|
| calibration world, week 0 | 0.44 | 3.00 / 2.61 / 2.87 | 33 / 41 / 34 | 90 / 90 | 1,043 / 859 / 960 / 945 | 1,082 / 989 / 1,046 / 1,031 | 86 | 91 / 92 | 994 |
| calibration world, week 8 | 0.80 | 3.00 / 1.70 / 1.89 | 33 / 66 / 61 | 91 / 90 | 1,043 / 562 / 629 / 618 | 1,082 / 740 / 783 / 771 | 99 | 89 / 93 | 757 |
| Student-t (3 df) weekly noise, same variance, week 0 | 0.44 | 3.00 / 2.58 / 2.86 | 33 / 42 / 34 | 90 / 91 | 1,043 / 853 / 957 / 941 | 1,082 / 981 / 1,044 / 1,027 | 89 | 91 / 93 | 986 |
| weekly variance 1.5x, week 0 | 0.44 | 3.00 / 2.62 / 2.87 | 33 / 41 / 35 | 90 / 90 | 1,043 / 859 / 960 / 946 | 1,082 / 991 / 1,045 / 1,030 | 87 | 91 / 92 | 995 |
| weekly variance 2x, week 0 | 0.44 | 3.00 / 2.69 / 2.89 | 33 / 40 / 34 | 90 / 89 | 1,043 / 876 / 964 / 951 | 1,082 / 1,010 / 1,053 / 1,040 | 82 | 91 / 91 | 1,011 |
| Student-t (3 df) and variance 2x, week 0 | 0.44 | 3.00 / 2.63 / 2.88 | 33 / 41 / 34 | 90 / 90 | 1,043 / 861 / 961 / 946 | 1,082 / 992 / 1,046 / 1,031 | 87 | 91 / 92 | 996 |
| weekly variance 1.5x, week 8 | 0.80 | 3.00 / 1.78 / 1.95 | 33 / 64 / 59 | 91 / 88 | 1,043 / 576 / 642 / 631 | 1,082 / 758 / 797 / 786 | 99 | 89 / 92 | 771 |
| Student-t (3 df) and variance 2x, week 8 | 0.80 | 3.00 / 1.68 / 1.88 | 33 / 67 / 61 | 91 / 90 | 1,043 / 554 / 625 / 614 | 1,082 / 729 / 776 / 764 | 100 | 89 / 94 | 748 |
| injury shocks: 3 random teams -1.0 sd at week 5, week 0 | 0.44 | 3.00 / 2.62 / 2.88 | 33 / 41 / 34 | 90 / 90 | 1,043 / 860 / 959 / 944 | 1,082 / 991 / 1,045 / 1,029 | 87 | 91 / 92 | 995 |
| rebuilders improve: 4 weakest +0.1 sd per week, week 0 | 0.44 | 3.00 / 2.73 / 2.90 | 33 / 39 / 34 | 90 / 88 | 1,043 / 895 / 967 / 956 | 1,082 / 1,032 / 1,057 / 1,047 | 78 | 91 / 91 | 1,029 |
| contender collapse: 2 strongest -2.0 sd at week 9, week 0 | 0.44 | 3.00 / 2.67 / 2.89 | 33 / 40 / 34 | 90 / 89 | 1,043 / 869 / 962 / 950 | 1,082 / 1,003 / 1,047 / 1,033 | 85 | 91 / 91 | 1,005 |
| contender collapse: 2 strongest -2.0 sd at week 9, week 8 | 0.80 | 3.00 / 1.86 / 2.00 | 33 / 62 / 58 | 91 / 87 | 1,043 / 595 / 652 / 643 | 1,082 / 780 / 809 / 800 | 99 | 89 / 91 | 789 |
| random walk: every team +0.25 sd x N(0,1) per week, week 0 | 0.44 | 3.00 / 2.67 / 2.88 | 33 / 41 / 34 | 90 / 90 | 1,043 / 870 / 962 / 949 | 1,082 / 1,003 / 1,048 / 1,034 | 86 | 91 / 92 | 1,005 |
| random walk: every team +0.25 sd x N(0,1) per week, week 8 | 0.80 | 3.00 / 1.73 / 1.91 | 33 / 65 / 60 | 91 / 90 | 1,043 / 570 / 637 / 626 | 1,082 / 749 / 791 / 780 | 99 | 89 / 93 | 764 |
| noisier rating: roster error 1.6 (calibrated 1.15), week 0 | 0.44 | 3.00 / 2.72 / 2.90 | 33 / 39 / 34 | 90 / 88 | 1,043 / 885 / 963 / 952 | 1,082 / 1,020 / 1,053 / 1,041 | 81 | 91 / 91 | 1,019 |
| much noisier rating: roster error 2.3, week 0 | 0.44 | 3.00 / 2.83 / 2.92 | 33 / 38 / 34 | 90 / 86 | 1,043 / 916 / 972 / 965 | 1,082 / 1,059 / 1,064 / 1,057 | 70 | 91 / 89 | 1,052 |
| value overrates old rosters (bias +1 x age, age uncorrelated with strength), week 0 | 0.44 | 3.00 / 2.71 / 2.90 | 33 / 39 / 34 | 90 / 89 | 1,043 / 884 / 964 / 952 | 1,082 / 1,019 / 1,053 / 1,041 | 80 | 91 / 91 | 1,018 |
| value overrates old rosters, old rosters are the strong ones (age corr 0.5), week 0 | 0.44 | 3.00 / 2.56 / 2.86 | 33 / 42 / 34 | 90 / 92 | 1,043 / 843 / 956 / 939 | 1,082 / 971 / 1,040 / 1,022 | 90 | 91 / 93 | 978 |
| value underrates old contenders (bias -1 x age, age corr 0.5 with strength), week 0 | 0.44 | 3.00 / 2.90 / 2.94 | 33 / 36 / 34 | 90 / 85 | 1,043 / 934 / 974 / 969 | 1,082 / 1,076 / 1,068 / 1,064 | 66 | 91 / 88 | 1,067 |
| tanking: 4 worst by record from week 10 play 1.5 sd weaker, week 0 | 0.44 | 3.00 / 2.60 / 2.87 | 33 / 41 / 34 | 90 / 91 | 1,043 / 858 / 959 / 943 | 1,082 / 987 / 1,047 / 1,031 | 88 | 91 / 93 | 991 |
| tanking: 4 worst by record from week 10 play 1.5 sd weaker, week 8 | 0.80 | 3.00 / 1.57 / 1.81 | 33 / 70 / 63 | 91 / 92 | 1,043 / 513 / 597 / 583 | 1,082 / 668 / 734 / 717 | 100 | 89 / 95 | 702 |
| opposite: 4 worst play +0.5 sd harder, 2 best coast -0.5 sd from week 10, week 8 | 0.80 | 3.00 / 1.78 / 1.95 | 33 / 64 / 60 | 91 / 89 | 1,043 / 586 / 647 / 637 | 1,082 / 770 / 804 / 795 | 99 | 89 / 92 | 780 |
| non-playoff teams by reverse max PF, week 0 | 0.44 | 3.00 / 2.59 / 2.87 | 33 / 40 / 34 | 90 / 91 | 1,043 / 842 / 959 / 944 | 1,082 / 972 / 1,040 / 1,022 | 91 | 91 / 93 | 979 |
| non-playoff teams by reverse max PF, week 8 | 0.80 | 3.00 / 1.83 / 1.97 | 33 / 62 / 59 | 91 / 88 | 1,043 / 611 / 663 / 653 | 1,082 / 803 / 832 / 824 | 99 | 89 / 91 | 806 |
| lottery among non-playoff teams, worst most tickets, week 0 | 0.44 | 3.00 / 2.62 / 2.87 | 33 / 42 / 35 | 90 / 89 | 1,043 / 875 / 959 / 945 | 1,082 / 1,004 / 1,052 / 1,038 | 85 | 91 / 91 | 1,006 |
| lottery among non-playoff teams, worst most tickets, week 8 | 0.80 | 3.00 / 1.87 / 1.99 | 33 / 60 / 59 | 91 / 86 | 1,043 / 618 / 671 / 662 | 1,082 / 809 / 840 / 832 | 99 | 89 / 91 | 812 |
| lottery among non-playoff teams, equal odds, week 8 | 0.80 | 3.00 / 2.05 / 2.13 | 33 / 56 / 56 | 91 / 82 | 1,043 / 688 / 729 / 722 | 1,082 / 889 / 912 / 908 | 97 | 89 / 87 | 878 |
| playoff teams by record instead of playoff finish, week 8 | 0.80 | 3.00 / 1.58 / 1.84 | 33 / 69 / 61 | 91 / 93 | 1,043 / 540 / 609 / 596 | 1,082 / 713 / 769 / 756 | 100 | 89 / 96 | 735 |
| consolation bracket decides (winner picks first), week 0 | 0.44 | 3.00 / 2.67 / 2.87 | 33 / 41 / 35 | 90 / 88 | 1,043 / 903 / 960 / 946 | 1,082 / 1,033 / 1,061 / 1,050 | 76 | 91 / 90 | 1,030 |
| consolation bracket decides (winner picks first), week 8 | 0.80 | 3.00 / 2.04 / 2.12 | 33 / 56 / 56 | 91 / 83 | 1,043 / 683 / 725 / 718 | 1,082 / 886 / 909 / 905 | 97 | 89 / 88 | 875 |
| 8 teams, 4 playoff teams, week 0 | 0.44 | 2.00 / 1.75 / 1.92 | 50 / 64 / 50 | 93 / 93 | 876 / 760 / 817 / 797 | 1,007 / 924 / 974 / 957 | 90 | 92 / 93 | 928 |
| 10 teams, 4 playoff teams, week 0 | 0.44 | 2.50 / 2.19 / 2.40 | 40 / 48 / 42 | 92 / 92 | 958 / 847 / 898 / 878 | 1,079 / 992 / 1,045 / 1,028 | 89 | 91 / 92 | 996 |
| 14 teams, 6 playoff teams, week 0 | 0.44 | 3.50 / 3.03 / 3.34 | 29 / 34 / 29 | 88 / 89 | 947 / 800 / 874 / 857 | 1,043 / 949 / 1,006 / 989 | 95 | 88 / 90 | 954 |
| 12 teams, 4 playoff teams (assumed 6), week 0 | 0.44 | 3.00 / 2.62 / 2.87 | 33 / 41 / 35 | 90 / 90 | 1,043 / 860 / 960 / 945 | 1,082 / 991 / 1,047 / 1,031 | 87 | 91 / 92 | 995 |
| 12 teams, 4 playoff teams (assumed 6), week 8 | 0.80 | 3.00 / 1.65 / 1.86 | 33 / 66 / 62 | 91 / 91 | 1,043 / 542 / 612 / 600 | 1,082 / 716 / 771 / 758 | 100 | 89 / 94 | 738 |
| 10 teams, 6 playoff teams (assumed 4), week 8 | 0.80 | 2.50 / 1.51 / 1.65 | 40 / 73 / 69 | 90 / 88 | 958 / 565 / 615 / 601 | 1,079 / 758 / 792 / 781 | 99 | 90 / 94 | 771 |
| calibration world, week 4 | 0.69 | 3.00 / 2.12 / 2.37 | 33 / 55 / 47 | 90 / 88 | 1,043 / 694 / 780 / 765 | 1,082 / 861 / 914 / 899 | 97 | 90 / 92 | 868 |
| calibration world, week 12 | 0.92 | 3.00 / 1.26 / 1.31 | 33 / 80 / 80 | 89 / 80 | 1,043 / 389 / 423 / 417 | 1,082 / 582 / 589 / 586 | 100 | 90 / 95 | 614 |
| offseason, next year's draft decided a season later (1 ahead), year-to-year strength corr 0.65 | 0.30 | 3.00 / 2.84 / 2.97 | 33 / 36 / 33 | 91 / 90 | 1,043 / 926 / 1,013 / 1,005 | 1,082 / 1,047 / 1,074 / 1,065 | 76 | 89 / 89 | 1,048 |
| offseason, 2 seasons ahead, year-to-year strength corr 0.65 | 0.15 | 3.00 / 2.94 / 3.00 | 33 / 34 / 33 | 89 / 90 | 1,043 / 958 / 1,036 / 1,033 | 1,082 / 1,066 / 1,081 / 1,077 | 70 | 87 / 88 | 1,067 |
| offseason, 1 ahead, fast turnover: year-to-year corr 0.35 | 0.30 | 3.00 / 2.93 / 2.98 | 33 / 35 / 33 | 91 / 89 | 1,043 / 947 / 1,016 / 1,010 | 1,082 / 1,072 / 1,078 / 1,073 | 66 | 89 / 87 | 1,069 |
| offseason, 2 ahead, fast turnover: year-to-year corr 0.35 | 0.15 | 3.00 / 3.00 / 3.00 | 33 / 34 / 33 | 89 / 88 | 1,043 / 973 / 1,037 / 1,036 | 1,082 / 1,085 / 1,082 / 1,081 | 53 | 87 / 87 | 1,083 |
| preseason strength corr 0.2 with the season, week 0 | 0.44 | 3.00 / 3.02 / 2.97 | 33 / 35 / 34 | 90 / 82 | 1,043 / 963 / 981 / 980 | 1,082 / 1,112 / 1,076 / 1,077 | 55 | 91 / 86 | 1,098 |
| preseason strength corr 0.2 with the season, week 4 | 0.69 | 3.00 / 2.29 / 2.46 | 33 / 51 / 45 | 90 / 85 | 1,043 / 741 / 806 / 794 | 1,082 / 918 / 946 / 936 | 94 | 90 / 89 | 916 |
| preseason strength corr 0.2 with the season, week 8 | 0.80 | 3.00 / 1.77 / 1.94 | 33 / 64 / 59 | 91 / 88 | 1,043 / 579 / 643 / 632 | 1,082 / 762 / 799 / 789 | 100 | 89 / 92 | 775 |

The calibration world reproduces simulate.mjs: RMSE with the shift removed A 1,082, B 989 (simulate.mjs: 1,082 / 987).

### What holds up

- **Noise does not break B.** Heavy tails (Student-t, 3 df) and twice the weekly variance change B's error by 2.5% at most. B still beats A in 82% to 100% of seasons.
- **Strength that moves during the season hurts a little.** Injuries, collapses and random walks add 0% to 5.5% to B's error. Rebuilders who improve are worst: 1,032 against 989.
- **Tanking helps B.** The weak teams it predicts finish even weaker. Max PF order and a weighted lottery barely matter.
- **League and playoff size do not matter.** 8, 10 and 14 teams; 4 or 6 playoff teams: B beats A in 87% to 100% of seasons.
- **From week 4 on, B beats A in at least 94% of seasons in every world tested.** The record overrides a wrong roster rating.

### Break points

1. **B is no better than A, and slightly worse, when preseason strength says little** (season corr 0.2, week 0).
   B 1,112 against A 1,082. Slot error 3.02 against 3.00. B beats A in only 55% of seasons. C (1,076) and D (1,077) beat B here.
2. **B ties A when the rating is biased in a way tied to true strength** (dynasty value underrates old contenders, week 0).
   B 1,076 against A 1,082; D 1,064 is better than B. B beats A in 66% of seasons. With a much noisier rating (error 2.3) B 1,059 against D 1,057.
3. **B ties A two seasons ahead with fast roster turnover** (year-to-year corr 0.35). B 1,085 against A 1,082; beats A in 53% of seasons.
   With slower turnover (0.65) B still beats A: 1,066 against 1,082, 70% of seasons.
4. **B's ranges are too narrow** (80% range held at least 5 points less than stated):
   - equal-odds lottery, week 8: held 82% of a stated 91%; 50% range held 52% of 64%;
   - consolation bracket decides, week 8: 83% of 91%;
   - end of the regular season, week 12, **even in the calibration world**: 80% of 89%. The lab's r 0.92 is above the 0.88 that fits (PICK-VALUATION.md 4.1 saw this at week 14);
   - the adversarial world at week 0: 82% of 90%.
   Slightly narrow (3 to 5 points): biased or noisy ratings, contender collapse at week 8, weighted lottery at week 8.
5. **Under reasons 1 to 3 the shrunk methods C and D are as good as B or better.** B is best only when the forecast's r is about right.

### Proposal (not applied; valuation.mjs and picks.mjs are unchanged)

**S1: widen the ranges by using r x 0.85 for the range, while the league's draft rule is not confirmed as reverse standings.**
Why 0.85: PICK-VALUATION.md 4.3 found best-fit r 0.68 to 0.73 under other order rules after 9 games, against the lab's 0.82. That is 0.83 to 0.89. It was not fitted here.

Measured effect (SYNTHETIC):
- Where B's 80% range was too narrow, S1 holds 86% to 95% of a stated 89% to 91%. Lottery 87 of 89, toilet 88 of 89, week 12 95 of 90, adversarial 86 of 91.
- In every scenario S1's 80% range holds within 6 points of what it states.
- Cost: in the calibration world S1 is too wide in season (50% range at week 8 holds 73% of a stated 64%). If S1 were also used as the value, its RMSE rises 0.5% at week 0, 2% at week 8, 5.5% at week 12.
  So use S1 for the range only, and keep B's own value as the number.

**S2: also fall back to A (no projection) from two seasons ahead. Not recommended.** B at r 0.15 is already almost A.
Where strength persists (0.65 a year) S2 loses: 1,082 against B's 1,066, and B beats A in 70% of seasons. With fast turnover it gains 3 points, which is nothing.

**Not proposed:** a blend toward A for weak-signal cases. C and D do help in break points 1 and 2, but the lab cannot tell from inside that it is in such a world.
That is a design decision for the lead, not a measured fix.

### Bugs found

None in valuation.mjs or picks.mjs. The forecast behaves as its code says; the weak spots are in its assumptions.

## Historical out-of-sample accuracy (real seasons)

**None. There is no historical out-of-sample test at all.**

What exists in the repository (searched test/, prototypes/, docs/, tools/):
- picks.json `slotOutlook`: correlations measured from 3,300 teams in 275 real leagues, 2019 to 2020 (source `r-real-leagues/.../persistence.json`, not in this repository).
  These are the values the forecast and the simulation were tuned to. They are in-sample, not a test.
- Smoke-test leagues and draft files under test/smoke/fixtures: made up by `make-fixtures.mjs`. Not real.
- No real past standings, brackets or draft orders anywhere.

### The smallest real dataset that would give one (specification only; fetching needs the owner's yes)

Sleeper public read-only endpoints, no sign-in:
- `GET /v1/league/{id}`: `previous_league_id` (to walk back season by season), `settings.playoff_teams`, `settings.num_teams`.
- `GET /v1/league/{id}/rosters`: `roster_id`, `settings.wins`, `fpts`, `ppts` (max PF) per team at season end.
- `GET /v1/league/{id}/matchups/{week}`: weekly points, to rebuild the record after 3, 6 and 9 games.
- `GET /v1/league/{id}/winners_bracket` and `/losers_bracket`: playoff and consolation results.
- `GET /v1/league/{next id}/drafts`, then `GET /v1/draft/{draft_id}`: `slot_to_roster_id` of the rookie draft that season decided.

What the test would compute, per league-season: the lab's forecast after 3, 6 and 9 games (record plus nothing else; a week-0 forecast needs a roster value
snapshot from that preseason, which Sleeper does not keep), the realised slot from `slot_to_roster_id`, and the same scores as here:
slot error, within 2 slots, held against stated for the ranges, value error on one fixed set of tier prices, and B beats A per season.
It would also record whether each league's order follows reverse standings, because break point 4 depends on it.

How many: league-seasons are the unit. In the calibration world B beats A in 86% of seasons at week 0.
- To tell 86% from 50% needs only about 15 league-seasons.
- A 95% interval of about plus or minus 5 points needs about 190 league-seasons (1.96^2 x 0.86 x 0.14 / 0.05^2).
- Seasons of one league are not independent. So aim for at least 40 different leagues with 3 to 5 seasons each (about 150 to 200 league-seasons),
  and bootstrap by league. Seasons from 2021 on are out of sample against the 2019 to 2020 tuning data.
- The owner's own leagues alone (a handful of league-seasons) give an interval of about plus or minus 20 points or more: a check, not evidence.
