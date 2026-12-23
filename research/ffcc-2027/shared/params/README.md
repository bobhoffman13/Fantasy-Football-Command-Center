# The four parameter files, and how to renew them once a year

The engines read four small files. They hold totals only, no player and no league. All of them are measured, with the source and the seasons in `_meta`.

| File | What it says | Read by | Measured on | When it is worth a look |
|---|---|---|---|---|
| `base.json` | points per game by preseason rank and position, spread, games missed | adapter, valuation, fixtures | seasons 2020 to 2025 | June |
| `aging.json` | how fast production and dynasty prices fall with age | valuation, trades | production 1999 to 2025, prices 2020 to 2026 | June |
| `weekly_dist.json` | spread of a week, chance to play by injury mark, links between players | adapter, weekly, draft | 2020 to 2026, week 15 | February |
| `picks.json` | what draft slots cost and became, strength of the coming classes | picks, trades | classes 2016 to 2026 | June, after the NFL Draft |

**For 2027 they are frozen.** They describe slow things. A season more changes a player's price a lot and these files little. If nobody ever refreshes them, the engines keep working; they
only get a little staler each year. Refresh when Claude has an hour, not because a date has come.

```bash
bash research/ffcc-2027/shared/py/fetch_data.sh             # public data into $FFCC_DATA, about 3 minutes, 1.5 GB; not stored in the repository
sh research/ffcc-2027/shared/params/refresh.sh              # everything on a copy, about 10 minutes; or: refresh.sh base | aging | weekly | picks
```
The script never replaces a file. It prints how many numbers moved by more than 5% and the largest changes. Copy a file over only after reading that list, then run the tests.
With unchanged data and seasons it gives back the present files (checked on 2026-12-23).

**Adding a season.** The years stand in the scripts, on purpose: a half-played season must not slip in. For season 2026 finished and class 2027 drafted, raise by one:
- `shared/py/fetch_data.sh` (all `seq` lines), `shared/py/ffdata.py` (`last=` three times)
- base: `shared/py/build_base_params.py` lines 14 to 18, 37 and 56
- aging: `b-valuation/py/common.py` `LAST_FULL`, `LAST_SEEN`, `ecr(last=)`; `panel.py` (each 2026 and 2027); `aging.py` lines 155 and 156
- weekly: `e-models/weekly/build_panel.py` `LAST`; `e3_correlations.py` line 26; the names with `_2026` in `e5_availability.py` and `make_params.py`
- picks: `c-picks/lib.py` date of the NFL Draft, `LAST_COMPLETE_SEASON`, `last=`; `slots.py` lines 35 and 75; `04_part4_slots.py` line 217

`compare.py <old folder> <new folder>` can be used alone. The shares by which opinions and paper gains count (24%, 15%, 47%, 65%, 50%) are not in here: they come from
real trades of 2019 to 2021 and cannot be renewed until somebody publishes newer leagues (`r-real-leagues`, `d-trades/PARAMS`).
