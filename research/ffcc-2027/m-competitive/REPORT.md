# M. Competitors, and what only this app can do

Checked on 2026-12-22 from public pages. "Page" = I read the product's own page. "Excerpt" = seen only in search results, so treat details as likely, not certain.
No product was installed, no account created. Nothing here copies a design or a formula.

## 1. The uncomfortable finding

**Knowing the owner's five leagues is not an advantage any more.** Sleeper's API is public, and by the end of 2026 at least eight products sync every league and give AI advice.
Several ideas that look original are already on sale:

| Idea | Already offered by (2026-12-22) |
|---|---|
| One list of today's moves for all leagues; every lineup on one screen; bids per league with win odds | Gameday GM (excerpt) |
| Behaviour profiles of every manager | Dynasty HQ, MyDynastyLedger (excerpts) |
| Trade finder that writes the message | LeagueLogs (excerpt) |
| Players as a portfolio with cost basis and profit | MyDynastyLedger (excerpt) |
| Advice graded against results | footballagent.tech for lineups; FantasyPros rates every manager in five skills (excerpts) |
| Reading and answering Sleeper trade offers | Dynasty Nerds (excerpt) |
| AI chat that knows your league | FantasyPros Coach, LeagueLogs, Dynasty HQ, Gameday GM, RotoBot, SleeperManAI (excerpts) |

So the app should not spend its effort on being a better general assistant. Section 4 lists what remains open.

## 2. The products

| Product | Price seen | Worth learning | Weakness | Looks good, adds little |
|---|---|---|---|---|
| **PlayerProfiler** | All-in plan $40 (through 31 Jan 2027) or $135 (2026 season): two excerpts disagree | One value per player across a career; saved reports; one-click export (page) | No league sync, feed or history mentioned | Hundreds of metrics per player |
| **FantasyPros** | $3.99, $5.99, $8.99 a month billed yearly; $11.99, $16.99, $22.99 monthly. Five leagues need the middle plan (excerpts) | Showing how much experts disagree; a rating per skill; a licensed API | Consensus moves slowly after news (section 3); betting add-ons on the same page | Overall manager rating |
| **Dynasty Daddy** | Calculator free; premium price not verified (excerpt) | One trade priced by several markets side by side | Many numbers, no decision | Averaging all calculators |
| **KeepTradeCut** | Free (page) | A liquidity score separate from value; a trade gap expressed as the player needed to close it; control questions against careless votes | Its FAQ says power rankings ignore scoring and starters and treat future picks as mid-round. No API, no reuse | Daily value ticks |
| **Dynasty Nerds** | Free for one league; premium price not visible (excerpt) | Offers and answers inside the tool | Full use only in the paid plan | Trade browser without context |
| **FantasyCalc** | Free (excerpts) | Values from about 8.9 million real trades, recent ones count more, odd ones dropped; a documented API | FAQ names quarterbacks, teams and PPR for the league analyzer, not TE premium | AI trade verdicts |
| **Draft Sharks** | About $6, $8 or $16 a month billed yearly; dynasty tools from the middle tier (read from a garbled excerpt) | Draft room that adapts to live picks | Dynasty costs extra | Personal advice tier |
| **Establish The Run** | Draft Kit Pro $54.99 a year, in-season $274.99, both $304.99 (excerpts) | Publishes its analysts' accuracy record | Mostly for daily fantasy and betting; no sync seen | Ownership projections for season-long play |
| **Footballguys** | Pro $59.99, Elite $89.99 a year since July 2026 (own forum post; the landing page excerpt still shows old prices) | Projections recalculated for each league's scoring | Dynasty only in Elite | Very large article library |

**Newer entrants (all excerpts):** Gameday GM ($9.99 a month or $29.99 a year), Dynasty HQ (free tier; price not seen), LeagueLogs, MyDynastyLedger (free; Pro $5.99 a month),
footballagent.tech ($10 per league and month, August to December, so $250 a season for five), RotoBot, SleeperManAI, Flock Fantasy, and the trade-value sites RosterAudit, TradeGauge and Stats Guy Fantasy.

**Useful methods to reuse as ideas, not code:** values from completed trades with recency weights; separate runs for 1QB and Superflex; liquidity next to value; expert disagreement as uncertainty;
stating what would even a trade instead of a grade.

**Common gaps.** Exact league rules (TE premium, taxi, roster limits) are often approximated. Results are graded, not decisions. Nobody seen shows how old an opinion is.
Nobody seen says "do nothing this week". Several earn money from betting offers or from more use, so silence does not suit them (my inference).

**Buy or build?** Gameday GM's yearly price is $2.50 a month, inside the budget. Before building a weekly cockpit for five leagues, the owner should compare our plan with its free tier in August 2027.
If it handles lineups and bids well, this project should build only what section 4 lists. That needs an account, so it is the owner's choice.

## 3. A test: does our own news wire beat the experts? (REAL, first look)

Idea: compare each day's free depth chart with the day before and act before experts do. Events: 243 new starters in 2025 and 2026 (QB1, RB1, TE1, top-3 WR), found with same-day information only.
Table: the 125 players experts already ranked. Intervals resample players. Only two seasons exist.

| Question | Result |
|---|---|
| First version: points in the next 4 games against players of similar rest-of-season rank | +1.4 a game [0.6, 2.2] |
| Same, but the comparison players must be healthy | +0.9 [0.1, 1.8] |
| Points above what the **weekly** expert rank implies, next game | +1.2 [0.2, 2.3] |
| The same over the next 4 games | +0.4 [-0.2, 1.1]; all 228 events with a weekly rank: 0.0 [-0.4, 0.4] |
| Do experts keep moving him up after their first update? | Yes, another 11% in rank [5, 16] over the following three weeks |

**Reading.** Most of the first result came from injured players in the comparison group. What is left: weekly rankings catch up after about one game, season-long rankings take a few weeks.
There is no proven points edge. The wire is worth building for two other reasons: it is quiet (15 of 587 listed players move on a typical day, one or two become starters), and it shows when a saved
opinion is out of date. For running backs, 62% move up five or more places at the next expert update (34 events); at other positions 29 to 43%.

## 4. What this app can do that they cannot, or will not

Three things are really ours: the owner's paid PlayerProfiler opinion (others may not build on it), the private side of each decision (reasons, limits, refused offers), and a dated memory of both.
A fourth is freedom from selling anything.

Ranked by expected value, then evidence, cost and effort. Running cost is $0 for all.

| # | Capability | Expected value | Evidence | Effort | Only us? | Class |
|---|---|---|---|---|---|---|
| 1 | **Game-day injury sweep** over all five lineups, with the replacement ready | +0.9 points per team-week over knowing the final injury report; +2.1 to 2.2 in all | REAL (`../j-data`) | low | no | Ready for production integration review |
| 2 | **Quiet mode.** "Nothing to do" is a full answer, with what was checked. Only decisions above a set gain are shown | Time: about 65 of 85 team-weeks need no ranking work | REAL: 75 to 81% of team-weeks change by under 1 projected point; close calls are 52.5% coin flips (`../n-accountability`) | low | mostly | Ready for production integration review |
| 3 | **Opinion clock.** Each PlayerProfiler opinion shows its age against the news: role, team or injury changed after he was last ranked | Avoids trades and bids on dead opinions; catches openings while others use old lists | REAL but small: 62% of promoted backs move 5+ places | low, needs the archive | yes | Promising but requires further validation |
| 4 | **Offer memory.** One tap per offer: accepted, declined, countered, plus the owner's own limit | The only way to learn what each manager refuses. The API shows completed trades only | none yet; starts with the first offer | low | yes | Blocked by data availability |
| 5 | **Does PlayerProfiler lead the market?** Weekly snapshots of both; test by position whether the market follows | Tells the owner which gaps to trade on. Could also show there is no lead, which saves many bad trades | none; needs a year of snapshots | medium | yes | Blocked by data availability |
| 6 | **Thesis tracker.** A trade or stash stores its reason as one to three checkable facts with a date ("over 60% of snaps by week 6"). Free data checks them | Judges the reason early, because results cannot: after one month the leading side of an even trade is right 55% of the time (`../n-accountability`) | indirect | medium | yes | Promising but requires further validation |
| 7 | **One opinion, five actions.** A changed opinion shows what it means in each league: sell, buy, bid, hold, ignore | Time, and no league forgotten | logic only; Gameday GM does it for waivers | medium | partly | Promising but requires further validation |
| 8 | **Rule-change alarm.** A daily fingerprint of league settings; if scoring or roster rules change, values are recomputed and the owner is told | Rare, but every number would be wrong without it | none on how often it happens | very low | not seen elsewhere | Ready for production integration review |

**Order of work:** 1, 2 and 8 now. Start collecting for 3, 4 and 5 now, because a season not recorded is lost. 6 and 7 after the archive exists.

## 5. Popular ideas to resist

| Idea | Why |
|---|---|
| AI chat as the main feature | Six products have it. Use a language model to explain a computed answer or to read a pasted offer, not to choose |
| Letter grades for trades | The early leader is a coin flip after one month; two equally priced players typically differ by a factor of two after a year (`../n-accountability`) |
| Win-loss record of the advice | Proving a real 1-point edge needs about 760 decisions, 4 to 5 seasons |
| Averaging every calculator | DynastyProcess is expert opinion, KeepTradeCut is votes plus trades, FantasyCalc is trades. An average answers no question. Keep one opinion and one market |
| KeepTradeCut inside the app | Not allowed by its terms |
| Exposure dashboard | One line at the moment of a decision is enough; league success comes first |
| Generic buy-low and sell-high lists | The same list reaches the leaguemates |
| Playoff odds with decimals, live value tickers | False precision; they create checking, not decisions |
| News aggregator | A fact feed limited to the owner's players covers what matters (section 3) |
| Newsletters and roasts | Fun for a commissioner, no effect on decisions |

## 6. What failed, limits, confidence

- The news-wire edge shrank to nothing over four games once the comparison was fair. That is the main negative result.
- FantasyCalc's pages need JavaScript; I read excerpts. Prices of Dynasty Nerds, Dynasty Daddy, Dynasty HQ and LeagueLogs are not verified. PlayerProfiler's is contradictory. Draft Sharks' is approximate.
- Claims of competitors are their own words. Quality was not tested. "Not seen" means not seen in 16 searches and pages, not proof of absence.
- Confidence: high that multi-league AI tools are now common; medium on single features; high on the ranking of ideas 1 and 2; low on the size of 3 to 7.

## 7. Reproduce

```bash
python3 -W ignore research/ffcc-2027/m-competitive/wire_vs_experts.py     # results/wire_vs_experts.json, about 60 s
python3 research/ffcc-2027/m-competitive/test_events.py                    # 7 tests, synthetic charts
```
The first row of the table in section 3 comes from an earlier version of the script and is kept only to show the correction.

## Sources

All checked 2026-12-22.

- PlayerProfiler: https://www.playerprofiler.com/fantasy-football-stats/ (page), https://www.playerprofiler.com/membership-account/membership-levels/ (excerpt)
- FantasyPros plans, Coach, rating, API (excerpts): https://www.fantasypros.com/premium/plans/ , https://www.fantasypros.com/coach/ , https://www.fantasypros.com/profile/ , https://www.fantasypros.com/api-data/
- Dynasty Daddy (excerpt): https://dynasty-daddy.com/trade-calculator
- KeepTradeCut FAQ (page): https://keeptradecut.com/frequently-asked-questions
- Dynasty Nerds (excerpts): https://www.dynastynerds.com/plans-and-pricing/ , https://apps.apple.com/us/app/dynasty-nerds/id1570526998
- FantasyCalc (excerpts): https://fantasycalc.com/frequently-asked-questions , https://fantasycalc.com/api-docs , https://fantasycalc.com/league/import
- Draft Sharks (excerpt): https://www.draftsharks.com/fantasy-advice/dynasty/draft-strategy-guides
- Establish The Run (excerpts): https://establishtherun.com/etr-nfl-product-overview/ , https://establishtherun.com/subscribe/ , https://subscribe.establishtherun.com/nflbundle/
- Footballguys (excerpts): https://forums.footballguys.com/threads/to-our-footballguys-paid-subscribers-were-giving-you-more-and-changing-our-rates.820853/ , https://premium.footballguys.com/
- Gameday GM (excerpt): https://play.google.com/store/apps/details?id=com.gamedaygm.app
- Dynasty HQ (excerpt): https://apps.apple.com/us/app/dynasty-hq-fantasy-football/id6770052133
- LeagueLogs (excerpts): https://leaguelogs.com/ , https://apps.apple.com/us/app/leaguelogs-fantasy-football-ai/id6761667938
- MyDynastyLedger (excerpt): https://www.mydynastyledger.com/
- footballagent.tech (excerpt): https://footballagent.tech/
- RotoBot, SleeperManAI, Flock Fantasy (excerpts): https://rotobot.ai/ , https://www.sleepermanai.com/ , https://apps.apple.com/us/app/flock-fantasy/id6799588005
- TradeGauge (excerpt): https://tradegaugehq.com/keeptradecut-alternative/ ; Stats Guy Fantasy comparison (page): https://statsguyfantasy.com/methodology/comparing-trade-calculators
- Depth charts and expert archive used in section 3: https://github.com/nflverse/nflverse-data , https://github.com/dynastyprocess/data
