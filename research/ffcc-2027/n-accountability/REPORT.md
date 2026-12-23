# Accountability: what your own results can and cannot prove

Added by the PI because the brief asks for recommendation accountability and no other workstream tests it. All numbers REAL unless marked.

## Findings
1. **Close start/sit calls are almost coin flips.** When two active players sit within 3 spots of each other in Sunday-morning expert
   consensus, the higher-ranked one wins 52.7% of the time (95% interval 52.5 to 52.9) and gains 0.61 points on average, against a spread of
   9.8 points (34,720 pairs, 2021 to 2026 week 15). At 4 to 8 spots it is 56.7%, at 9 to 15 spots 61.6%, at 16+ spots 69.8%.
   Thursday-evening ranks (52.5%) and full-PPR scoring (52.9%) give the same picture.
2. **Your record cannot prove a normal edge.** Showing a real 1-point edge needs about 750 decisions; a half-point edge about 3,000.
   Five leagues with two close calls a week give 170 a season, so 4.4 and 18 seasons.
3. **A "fair" dynasty trade is far wider than any trade score suggests.** Two players priced within 5% of each other differ by a typical 12% after
   one month, 51% after six months, a factor of 2.1 after a year and 3.4 after two years (4,415 pairs, 21 start dates, Nov 2020 to Nov 2025).
4. **Trades cannot be judged early.** The side that is ahead after one month is the side ahead after 24 months only 57% of the time; after 6 months 69%, after 12 months 78%.

## What to build
- **Ledger** (`ledger.mjs`, tested): append-only record of the advice, the alternative, the inputs version and the later result. It answers
  "too early to tell" until the data says otherwise. In simulation it falsely claims success in under 12% of runs with no real edge.
- **Shadow calls.** Log every opinion the engine has in every league, not only the ones shown or followed. Evidence then grows by the
  hundred per week instead of ten, though calls in the same week share luck and must be grouped (the module does this).
- **Test the rule, not the owner.** New rules should pass a historical backtest over thousands of player-weeks before they are shown at all.
- **Show closeness.** Label calls inside 3 rank spots "coin flip" and stop spending attention on them. That is the largest time saving found here.

## What not to build
- A win-loss record of followed advice as a headline number. It is noise for years and will mislead.
- Any "trade won/lost" grade before 12 months.

## Limits
Pairs in a week overlap, so intervals resample whole seasons (only 6 or 7). The expert ranks are for full PPR. Pairs where one player was inactive are excluded, so this measures ranking skill
between active players. Dynasty values are expert consensus, not trade prices. The first version used a series that changes method in May 2021 and lost
players whose ids changed at their draft; both were fixed and the conclusions did not move. Games already played when the ranks were captured are removed.

| Capability | Class |
|---|---|
| Recommendation ledger with honest verdicts | Ready for production integration review |
| Shadow calls | Promising but requires further validation (storage and grouping in real use) |
| Coin-flip label on close calls | Ready for production integration review |
| Win-loss scoreboard of followed advice | Not recommended |

## Reproduce
```bash
python3 -W ignore research/ffcc-2027/e-models/weekly/extract_weekly_history.py   # once, writes to /tmp/weekly
python3 -W ignore research/ffcc-2027/n-accountability/power.py --sunday          # also: no flag (Thursday ranks), --ppr
python3 -W ignore research/ffcc-2027/n-accountability/trades_power.py
node --test research/ffcc-2027/n-accountability/ledger.test.mjs
```
