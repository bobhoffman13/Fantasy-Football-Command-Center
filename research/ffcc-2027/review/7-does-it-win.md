# Review 7: Does it win?

Reviewer 7, December 23. Own code in `review/7/`: whole seasons replayed with and without the product, same teams, same schedules, same luck.
REAL: players, dated expert lists and prices, points of 2021 to 2026. SYNTHETIC: rosters and schedules (360 dynasty, 576 redraft team-seasons). ASSUMED: that a trade is accepted.
Brackets are 95% ranges with the season as the unit. "Serious manager" = Sunday's list, a claim every week, no empty slot, nobody started who is known to be out.

**Short answer.** Win more: yes, but only through trades that somebody accepts and that you would not have made yourself. Without them, about half a win a year over all five leagues. Save time: no.

## 1. Findings

| # | Claim, where | Verdict | Evidence | Matters | Smallest correction |
|---|---|---|---|---|---|
| 1 | "This is the only feature here that moves several points a week." SUMMARY.md, edge 1 | weaker than claimed | An extra accepted August trade: +4.1 points a week [2.7, 5.4]. In place of a trade you make yourself: +0.9 [-0.9, 2.7]; on real rosters +1.2 [0.1, 2.1] (d-trades) | Very much: nearly the whole gain | "...for every extra trade that is accepted, about one point if it replaces yours" |
| 2 | "Managers who bought points on the same day got 3.9 from their own trades." SUMMARY.md, discovery 3 | weaker than claimed | Stands beside 4.7, the average of all 520 leagues. On the same 244 teams: 5.1 against 3.9, and d-trades/REPORT.md says "Do not lean on it" | Much: reads as proof that the engine beats you | Add "same teams: +1.2 [0.1, 2.1]; theirs had a partner who said yes" |
| 3 | "Trades, picks and one honest list on Sunday carry nearly all of the value." SUMMARY.md, "Where I would contradict" | wrong for picks and list | List, for a serious manager: +0.04 wins [0.03, 0.05] in dynasty, +0.01 [-0.00, 0.02] in redraft. Picks: no win measured; a first-round rookie for nothing brings +0.30 [-0.10, 0.70] next year, +0.02 the year after | Much: decides what gets built. Dropping the September page is right; edge 4, "In which order" and ROADMAP step 9 still announce it | "Accepted trades in dynasty and the free player on Sunday in redraft carry nearly all of the value" |
| 4 | "In deep dynasty leagues the leftovers are worth nothing." SUMMARY.md, discovery 9 | cannot be checked | One real season: -0.01 [-0.08, 0.06]. My six, no free quarterbacks, busy rivals: +0.08 [0.06, 0.11] | Little | "...worth little" |
| 5 | "All five leagues": +1.62 wins (line-ups), +1.30 (pickup). i-weekly/REPORT.md | weaker than claimed, for you | Against teams nobody touches. For a serious manager +0.13 and +0.42 | Some: the jobs are ranked by it | Say so in the column title |
| 6 | "The first ten hours are the most valuable." SUMMARY.md, "In which order" | cannot be checked | No win for a manager who sets line-ups from expert lists. But a season of following the app without its quarterback file costs more than two trades bring (8.4 points a week, a-audit/core) | Some | "They stop wrong advice and save history" |
| 7 | Redraft pickup +0.20 and +0.64 (discovery 9); absent starters +0.10; five points a week = +0.7 wins, +16 play-offs (ROADMAP.md) | confirmed | +0.21 [0.03, 0.40] and +0.62 [0.42, 0.82]; +0.10 [0.09, 0.11], typical manager; +0.8 wins, +13 play-offs, +5 title | - | None |

## 2. The honest total
A serious manager, per league and season of 14 games, against the same season without the product:

| | Wins | Play-offs, points | Title, points |
|---|---|---|---|
| **Dynasty**, without help | 7.2 | 53% | 10% |
| no trade accepted | +0.04 [0.03, 0.05] | +1 [0, 1] | +0.3 [0.0, 0.5] |
| **one accepted** (August) | **+0.68 [0.49, 0.88]** | **+11 [9, 14]** | **+5.0 [2.9, 7.2]** |
| two accepted (August, before week 9) | +1.01 [0.79, 1.23] | +16 [13, 19] | +10.3 [7.0, 13.5] |
| one accepted, but you make one yourself anyway | +0.15 [-0.14, 0.43] | +1 [-3, 5] | +1.9 [-0.3, 4.0] |
| **Redraft**, without help | 7.5 | 60% | 10% |
| **everything**, no trades | **+0.22 [0.05, 0.40]** | **+5 [1, 8]** | **+1.7 [-0.1, 3.4]** |

In redraft it is the free player on Sunday: I took one a week from half a point on; the January patch shows one from one point on, so expect the same or a little less (JUDGEMENT).
Titles: play-off weeks drawn from week 10 on. The real play-off weeks (five seasons) agree: one trade +4.9 [1.7, 8.2].

**Five leagues, one year** (without help about 0.50 titles):
- No trade accepted: +0.57 wins [0.21, 0.93], +0.07 titles [-0.01, 0.15].
- One in each dynasty league: +2.50 wins [1.92, 3.08], +0.21 titles [0.12, 0.30], one more title in about five years. In only one of the three: +0.12 titles.
- One in each, but you make one yourself anyway: +0.89 wins [0.00, 1.78], +0.12 titles [0.04, 0.20].

Not counted: the dynasty pickup (finding 4), redraft trades, the draft assistant (you have it already). A typical manager gains more: +0.81 with one trade, +0.75 in redraft. Strong rosters gain most from a win-now trade: places 1 to 4 +0.93 wins, places 9 to 12 +0.36. 28% of the accepted August trades cost wins.

## 3. What you do already
- **Absent starters:** a serious manager starts 0.9 a season, all scratched late (typical: 2.2). Two alarms on Sunday (ROADMAP step 0) catch them without a product. **Free players:** a weekly claim and no empty slot bring about two thirds of the redraft gain.
- **Trades:** real managers make about three a year. Discovery 6 ("same price, the one who scores now") as a rule brings +0.54 wins [0.26, 0.82] if accepted, so 3 and 6 are one lever. The engine calls only one such swap in twelve fair for the partner. It finds a fair offer for 90% of the teams, the rule for 42%. That is its real advantage, if "fair" helps to get a yes; nobody has measured that.
- A desk trade on top of your own brings as much as the first (+0.72 [0.58, 0.86]). The page wins through more accepted trades, not better ones.

## 4. Rivals, the year after, hours
- **Rivals:** if the three strongest make such a trade first, yours leaves +1.2 title points [0.0, 2.4] instead of +4.2 [1.7, 6.7]. Most of the wins stay (+0.48 instead of +0.62).
- **The year after:** no loss that I can measure. One August trade: +0.53 wins next year [0.34, 0.73], +0.21 two years later [-0.14, 0.56]. The bill is the market value (lab: -472 a trade) and picks from the third year on, not counted.
- **Hours (ASSUMED, nobody has timed them):** about 77 to build, 6.5 a year of care (1.5 more than the app alone), perhaps 3 a season saved on Sundays. The trade page costs time: more offers, more messages, most without a yes. It has to pay in wins.

## 5. What changes nothing in the standings
- **Discoveries** 2, 4, 5, 7, 8 and 10 are reasons and warnings without a measured win; 1 is small. Only 3 and 6 (one lever) and 9 (redraft) move wins.
- **Edges** 1 and 2 are one lever. 3 (pick calendar) rests on few trades and no measured win. 4: see finding 3. 5 (own forecasts) decides nothing for at least a year.

**Not measurable here:** whether anybody says yes (accepted trades are an input, not a result), redraft trades, your own rankings, trading habits and real rosters, the pick calendar in wins, real minutes, what the errors of today's app cost you.

Reproduce from `research/ffcc-2027` (needs `/tmp/rev2/world_<year>.json` of reviewer 2; results stay in `/tmp/rev7`, they come from player-level lists):
```bash
/home/user/ffcc-venv/bin/python -B -W ignore review/7/weekly.py
node review/7/dynasty.mjs 2023 1 /tmp/rev7/v2_2023_1.json       # 2021 to 2026, leagues 1 to 5, about a minute each
node review/7/redraft.mjs 2023 1-8 /tmp/rev7/redfull_2023.json  # 2021 to 2026
node review/7/sum.mjs                                           # every table above
SKIP=QB BUSY=1 QUICK=1 node review/7/dynasty.mjs 2023 1 /tmp/rev7/pk_2023_1.json && node review/7/look.mjs "/tmp/rev7/pk_*.json" "none|serious" "none|serious|pickup"   # finding 4
```
