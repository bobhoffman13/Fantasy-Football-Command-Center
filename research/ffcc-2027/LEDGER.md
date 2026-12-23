# Research ledger

One entry per hypothesis that was actually tested. Newest entries at the bottom of each workstream.
Fields: hypothesis, method, evidence type, result, limits, confidence, next action.

## 0. Foundation (PI)
| Hypothesis | Method | Evidence | Result | Confidence | Next |
|---|---|---|---|---|---|
| Public point-in-time data is good enough for honest backtests | Cloned DynastyProcess history (2,644 commits), nflverse releases | REAL | Yes: weekly dated dynasty values and pick values since Apr 2020, daily expert consensus since Dec 2019, stats to 2026 week 15 | High | Used by B, C, E, G |
| Our scoring function matches nflverse | Recomputed PPR points for every 2025 player-week | REAL | Matches except return touchdowns (0.3% of rows) | High | None |
| The app's assumed 0.5 receptions per projected TE point is right | Preseason-ranked TEs 2020-2025, half-PPR | REAL | 0.49 measured | High | Keep it |
| Slot-independent greedy with matching is exact for any flex mix | Compared with brute force on 400 random rosters | Proof + test | Exact | High | Offer to the app |
