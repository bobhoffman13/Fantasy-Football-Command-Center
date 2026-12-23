# The four parameter files, and how to renew them

The engines read four small files. They hold totals only, no player and no league. All of them are measured, with the source and the seasons in `_meta`.

| File | What it says | Read by | Measured on | Would be renewed in |
|---|---|---|---|---|
| `base.json` | points per game by preseason rank and position, spread, games missed | adapter, valuation, fixtures | seasons 2020 to 2025 | June |
| `aging.json` | how fast production and dynasty prices fall with age | valuation, trades | production 1999 to 2025, prices 2020 to 2026 | June |
| `weekly_dist.json` | spread of a week, chance to play by injury mark, links between players | adapter, weekly, draft | 2020 to 2026, week 15 | February |
| `picks.json` | what draft slots cost and became, strength of the coming classes | picks, trades | classes 2016 to 2026 | June, after the NFL Draft |

**You do not need to renew them, not for 2027 and not every year.** A forgotten year moves the projection of a player by about 0.15 points a game; the method itself misses by 1.8 to 2.8
(measured by the cost reviewer, `review/6/forgotten.sh`). So it is no step of the roadmap. If somebody wants to do it anyway:

```bash
bash research/ffcc-2027/shared/py/fetch_data.sh             # public data into $FFCC_DATA, about 3 minutes, 1.5 GB; not stored in the repository
sh research/ffcc-2027/shared/params/refresh.sh              # all four on a copy, about 10 minutes. There are no single parts any more: they put old files back
```
The script never replaces a file. It prints how many numbers moved by more than 5% and the largest changes. Copy a file over only after reading that list, then run the tests.
With unchanged data and seasons it gives back the present files (checked on 2026-12-23).

**Adding a season.** The years stand in the scripts, on purpose: a half-played season must not slip in. For season 2026 finished and class 2027 drafted, raise by one:
- `shared/py/fetch_data.sh` (all `seq` lines), `shared/py/ffdata.py` (`last=` three times)
- base: `shared/py/build_base_params.py` lines 14 to 18, 37 and 56
- aging: `b-valuation/py/common.py` `LAST_FULL`, `LAST_SEEN`, `ecr(last=)`; `panel.py` (each 2026 and 2027); `aging.py` lines 155 and 156
- weekly: `e-models/weekly/build_panel.py` `LAST`; `e3_correlations.py` line 26; the names with `_2026` in `e5_availability.py` and `make_params.py`
- picks: `c-picks/lib.py` date of the NFL Draft, `LAST_COMPLETE_SEASON`, `last=`; `slots.py` lines 35 and 75; `rookie_window.py` line 219; `04_part4_slots.py` lines 217 and 235; `07_worth.py` lines 74 and 147

`compare.py <old folder> <new folder>` can be used alone. The shares by which opinions and paper gains count (24%, 15%, 47%, 65%, 50%) are not in here: they come from
real trades of 2019 to 2021 and cannot be renewed until somebody publishes newer leagues (`r-real-leagues`, `d-trades/PARAMS`).
