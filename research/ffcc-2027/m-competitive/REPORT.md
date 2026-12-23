# M. Competitors and our own ideas

All pages were checked on **2026-12-23**. Almost all of them could only be read as search excerpts, so what follows about other products are **claims** of their makers, not
tests. **REAL** = measured on public data by this lab. Letters in brackets name the workstream.

## In short

1. **The obvious features are taken, mostly for free.** Several leagues in one place, trade calculators, trade suggestions, opponent profiles, AI chat,
   even own rankings for connected leagues (Fantasy Life): all exist.
2. **Most of the market sells the part that is worth least.** Weekly ranks bring 0.00 wins [-0.10, +0.09] over what managers do anyway (REAL, R2).
3. **Your advantage is not a better model.** It is five leagues, your own list and your own decisions in one place, with an honest record. I found no
   product that joins all three.
4. **Six ideas follow from the lab's real findings** (section 4). First: never start an absent player, planned on Saturday and checked on Sunday.
5. **Do not build** power rankings, trade grades on the day of the trade, a second projection, a chat window or opponent psychology.
6. **The depth-chart wire is a weak hint, not an edge.** I corrected the earlier study. Only first-time starters show something, and only for one game.

## 1. The market

| Product | Price seen | What it claims | Better than our app | Not for you, because |
|---|---|---|---|---|
| [Sleeper](https://support.sleeper.com/en/articles/9731991-how-does-player-autosubs-work) | free | AutoSubs, injury messages ([2022 post](https://sleeper.com/blog/22-new-features-in-2022/)) | works with every device off | one league at a time, no advice from your list |
| [FantasyPros](https://www.fantasypros.com/premium/plans/) | $3.99 to $15.99 a month, paid yearly | consensus of many experts, accuracy contest, API, assistant connection, AI coach | the best weekly consensus; public accuracy table | own ranks can be imported [for draft sheets only](https://support.fantasypros.com/hc/en-us/articles/115003381847) |
| [PlayerProfiler](https://www.playerprofiler.com/membership-account/membership-levels/) | $40 a season or $135 a year (pages disagree) | rankings, metrics, league connection, trade finder | your preferred list, half PPR, Superflex | does not know what you did and why |
| [FantasyCalc](https://fantasycalc.com/) | free | prices from about 9 million trades, league connection, AI analysis | trade data | market price only |
| [Dynasty Dealer](https://www.dynastydealer.com/) | free | prices from real Sleeper trades, free interface | your format, new every 12 hours or daily (pages differ) | price only |
| [KeepTradeCut](https://keeptradecut.com/) | free | values from the votes of its users | large crowd | votes, no program access |
| [Dynasty Daddy](https://dynasty-daddy.com/) | free, club $6 a month | one connection for all your teams: trade values, start/sit help, power rankings, playoff odds, portfolio | breadth, seven league sites | generic values |
| [DynastyGPT](https://www.dynastygpt.com/how-it-works) | not found | owner profiles, trades graded again later, 7 million trades | second grade after months | no weekly side, no own list |
| [My Fantasy Analyzer](https://myfantasyanalyzer.com/) | not found | Sleeper partner, grades then and later, partner habits | same | same |
| [LeagueLogs](https://leaguelogs.com/) | free for 10 questions a week; $6.99 a month on one page, $11.99 on another | AI answers with league data | ready to use | no own list, no record of you |
| [League Loom](https://leagueloom.com/) | free | connects leagues to AI assistants, read only | exists, so do not build it | talk, not a record |
| [DynastyEdge](https://dynastyedgeai.com/) | free, Pro $2.25 a week | opponent types, negotiation tips | same | habits explain only 6% (D) |
| [Fourth & AI](https://fourthandai.com/) | $12 a month for five leagues, dynasty $24 | AI co-pilot | polish | price; generic advice |
| [Dynasty Dealmaker](https://www.dynastydealmaker.com/) | $8.99 a month | trade generator | same | your trade engine (D) uses your rosters and list |
| [Dynasty Nerds](https://www.dynastynerds.com/register/dynasty-gm-yearly/) | $9.99 a month, $69.99 a year (another page $79.99) | DynastyGM with league connection, film room, mock drafts against your leagues | rookie film | price |
| [Draft Sharks](https://www.draftsharks.com/subscribe) | from $6 a month, dynasty $8, paid half-yearly | Draft War Room, free-agent finder, sit-start guide, trade navigator | live draft connection | the app's own assistant already beat the plain list in seven of seven seasons (G) |
| [Footballguys](https://www.footballguys.com/plans) | $59.99, dynasty $89.99, all $199.99 a year | Draft Dominator, league tools, one price for all formats | depth | price |
| [Establish The Run](https://establishtherun.com/subscribe/) | draft kit $54.99, season $279.99 (pages differ) | weekly projections, match-up texts, daily-fantasy content | authors | weekly projections bring nothing over the consensus (E) |
| [Fantasy Life](https://www.fantasylife.com/pricing) | $39.99 or $99.99 a year | own rankings and connected leagues in one place, waiver assistant, utilization data | your own list per league: the closest to our idea | price; no record of your decisions seen |

Also seen: [Fantasy Assist](https://fantasyassistai.com/) $4.99 a month, [NFL Fantasy Edge](https://nflfantasyedge.com/) free or $8, [FantasyBot](https://www.fantasybot.ai/best-ai-fantasy-football),
[StatPick](https://www.statpick.ai/start-sit), [Dynasty Data Lab](https://dynastydatalab.com/trades/user/). Nothing in them changes the picture.

## 2. What they do better, and where they are weak

**Better than we will ever be:** number of trades, number of experts, polish, a team that repairs things on Sunday. So take prices and consensus from them, and do not compete.

**Common weaknesses**
- They grade a trade on the day it is made. Of a paper gain only 47 of 100 points [29, 61] are left after a year (REAL, R1).
- They sell weekly advice as the main course. It is worth almost nothing to somebody who already looks at a list.
- They judge themselves. [StatPick](https://www.statpick.ai/start-sit) counts a "start" as right if the player beats a replacement player and does not grade its toss-ups.
  [Stats Guy](https://statsguyfantasy.com/methodology/comparing-trade-calculators) finds that its own calculator wins. Both are claims without a neutral referee.
- They use their list, not yours. Exception: [Fantasy Life](https://www.fantasylife.com/pricing) claims own rankings with connected leagues.
- I found none that says when its data is old or missing.

**What nobody does, as far as I found.** This is weak evidence: I read excerpts, not the products.
- Plan the AutoSubs on Saturday and say on Sunday when the check failed.
- Show the season price next to the dynasty price at equal cost, with a contender switch.
- Weight a source by its own record inside your app.
- Tell the price of a substitute source in points.
- Keep the exact files behind a decision and compare you with a team that did nothing. One [open project](https://github.com/hhavynn/fantasy/pull/301) proposes a part of this for line-ups.
- Join your list, your leagues and your decision history.

## 3. Looks good, adds little

| Feature | Why not (REAL unless marked) |
|---|---|
| Weekly projections of our own, line-up optimizer | 0.00 wins [-0.10, +0.09] from Thursday ranks; +0.22 wins is the ceiling (R2); no own model beat the experts (E) |
| Prospect scores | -0.003 [-0.017, 0.012] beyond NFL draft position (C) |
| Trade grade on the day of the trade | half of the gain disappears (R1); no verdict before 12 months (N) |
| Opponent psychology | habits explain 6% [4, 9] (D) |
| A new draft engine | no better than today's assistant (G) |
| Average of recent games as a tie-breaker | right in 49.9% [49.1, 50.6] (J) |
| Generic AI chat | exists for free; no measured gain anywhere (not tested by us) |
| Power rankings, playoff odds | entertainment; odds need calibration first (not tested by us) |

## 4. Six ideas that follow from our findings

All sixteen ideas with every field are in `innovations.json`.

| | Idea | Evidence | Cheapest test | Stop if | Why it could fail |
|---|---|---|---|---|---|
| 1 | **Sit-out guard in two lines.** Saturday: which AutoSub to set. Sunday 8:35 Pacific: check, or say "not checked" | +0.10 wins a season [0.08, 0.12] (R2); +0.51 points a week [0.29, 0.74] (E) | count absent starters in your own 2026 line-ups, ten minutes | fewer than two in five leagues | you already look yourself; Sleeper may mark healthy players left out late or never |
| 2 | **Two prices and a switch.** At equal dynasty price show who scores more now and who gains value | season favourite scored more in 62% (B) and 58.4% [55.4, 61.2] (J); younger gained more value in 57.4% [54.4, 61.6] (J) | compare FantasyCalc's season price with an expert season list, one call | rank correlation under 0.85 | league mates price it in; the player must start to help |
| 3 | **Pick calendar: whose pick, and when.** | buy: firsts 50% and 85% dearer in January and February than June to early October; sell: another 1.20 times dearer after the NFL Draft; the best team's first only 10% cheaper than the worst's from March to August (R1) | save prices now and in July | rise under 20% | trades of 2019 to 2021; the market may have learned |
| 4 | **What is left after a year.** Trade screen shows the lasting half, less for older players | 47 of 100 [29, 61] after a year, 34 after two; 37 to 39 after two years from age 27 (R1) | replay the lab's trades: does it order offers better than the raw gain? | no better order; then one sentence is enough | if all gains shrink alike, no decision changes |
| 5 | **Earned weight.** PlayerProfiler, experts and your own feeling count as much as their record says | own opinion 24% [17, 28] (D); recent form 0; three days of news 54.3% [53.8, 54.7] (J) | `j-data/pp_test.py` after 13 weeks of 2027 | lower limit not above 50% | the likely answer is "no difference" |
| 6 | **Decision record with a team that did nothing.** | moves explain 6% of win differences, luck 48% (R2); 750 decisions for an edge of one point (N) | replay your 2026 season without adds and trades, one evening | difference under 10 points a season | honest, but no source of wins; may stay unread |

Next in line: quiet weeks (this week's list promises under 1 point over the season list in 78% to 81% of team-weeks), the price tag on substitutes (ready), an offer clock
(six times as many trades in the week of the NFL Draft as at the end of June), a gap watch between trade prices and experts (small, one season).

### All original ideas of the lab in one ranking (added at the end, with the results of the other workstreams)
Every idea costs $0 a month. Hours are for a supervised session, after the bridge from Sleeper to the engines exists (about 25 hours for all of them together).

| Rank | Idea nobody offers in this form | Expected value | Evidence | Complexity | Hours |
|---|---|---|---|---|---|
| 1 | **Sunday morning:** who is out, which slot is empty, which free player would start. As a page for five leagues only 0.01 to 0.04 wins a league for a careful manager (review 7); the free player is worth it and is now a line on Home | +0.20 wins per redraft league and season [0.15, 0.26] on top of a weekly claim (+0.64 [0.40, 0.88] if nobody touches the roster), +0.10 per dynasty league | REAL points, SYNTHETIC rosters (I, R2, review 7) | low: a patch, built and tested | 2 |
| 2 | **A trade page that does not believe its best idea:** own opinion at its earned weight, both sides, picks and cuts | 4.7 points a week [4.5, 5.0] arrived per win-now proposal, about two thirds of a win, if the partner says yes; one in five made the line-up worse | REAL rosters, players and points of 2020, 520 leagues (D). Every extra accepted trade in August: +0.65 wins [0.45, 0.85] (review 7) | high; as text from a script already built | 22 |
| 3 | **Pick calendar with the original owner** | a first costs 0.56 and is worth about 0.8 right after the draft; offered ones a tenth less | REAL, three classes (R1, C) | low | 2 |
| 4 | **One line per dynasty team: which seasons count** | up to +28 to +44 title points over three or five seasons against sitting still; two thirds of it if any fitting trade is taken | SYNTHETIC, checked for one year (F) | low: two lines of rules | 2 |
| 5 | **Dated forecasts: does my list beat the market?** | nothing in 2027, and more than four seasons until it can be answered; dropped from the plan | method tested, no own data yet (N) | low, but only if saved from now on | 5 |
| 6 | **Two prices per player** | 62% right at equal price, 72% if the forecasts differ by two points | REAL (B) | part of 2 | - |
| 7 | **What is left after a year** beside every gain | keeps you out of bad trades; 47 [29, 61] of 100 | REAL (R1) | part of 2 | - |
| 8 | **"Not checked" instead of silence** | trust; no wins of its own | EXECUTED (A, J) | low | 1 |

**My own doubts.** Ideas 5, 6 and the quiet weeks will not win games by themselves. They stop you from spending effort where nothing is to be gained. Ideas 1 to 4 can win
something, but in tenths of a win. My rough conversion for idea 2: 21 points a season are 1.2 a week, and by workstream E's table (2.4 points a week equal 2.7% win probability) that
is about 0.2 wins in 14 weeks, if the player starts. One lucky week is worth five times as much.

## 5. The depth-chart wire, corrected

Question: when a player is listed as first string, do experts and points follow? REAL, dated depth charts from August 2025 to December 2026, two seasons, weekly expert lists.
Fixed: the first version chose its comparison players with knowledge of the future (no event in the next 21 days). Now only the past counts. New: first-time and returning starters apart.

| Players the experts already ranked | First time first string (55 cases) | Returning (67 cases) |
|---|---|---|
| Expert rank before the change, against similar players | 15% better already | 6% better already |
| Next expert update | 13% better [9, 17] | 12% better [7, 16] |
| Points in the next game over the expert rank | **+1.7 [0.05, 3.4]** | +0.8 [-0.7, 2.3] |
| Points a game over the expert rank, next four games | +0.6 [-0.4, 1.6] | +0.3 [-0.4, 1.1] |
| Points a game over similar players, next four games | +1.3 [-0.1, 2.7] | +0.3 [-0.7, 1.4] |

What it means: the experts know before the chart does. A small gain is left for one game after a first promotion. It is one of several groups I looked at, and its limit nearly touches
zero. Use it as a line in the Tuesday list ("first time listed first"), not as a reason to bid.

## 6. What failed or could not be checked
- Hardly any product page opened from here. No product was tried, and no trial account was made. Prices change; open the page before you decide anything.
- Several products show different prices on their own pages (PlayerProfiler, LeagueLogs, Dynasty Nerds, Establish The Run, Footballguys). DynastyGPT and My Fantasy Analyzer: no price found.
- "Nobody does this" rests on a search, not on proof.
- Independent accuracy tests of the AI products: none found.
- The wire study has weekly lists only. How fast experts react inside a week stays unknown.

## 7. Confidence
High: that weekly advice is the crowded and least useful part. Medium: the gaps in the market, ideas 1 to 4. Low: the wire, ideas 9 to 16.

## 8. Capabilities

| Capability | Class | Why |
|---|---|---|
| Sit-out guard with AutoSub plan and the state "not checked" | Promising but requires further validation | value REAL, speed of the source unknown |
| Two prices with a contender switch | Promising but requires further validation | effect found twice; FantasyCalc's season price not tested |
| Pick calendar with original owner | Promising but requires further validation | strong effect, data from 2019 to 2021 |
| Trade screen with the lasting half | Promising but requires further validation | average is known, effect on decisions is not |
| Earned weight for sources | Blocked by data availability | needs the owner's dated files |
| Decision record with a do-nothing team | Promising but requires further validation | replay of 2026 is the first test |
| Quiet-week screen | Promising but requires further validation | line-ups measured, adds and trades not |
| Substitute label with its price | Ready for production integration review | `j-data/ladder.mjs`, tested |
| Offer clock and gap watch | Promising but requires further validation | one season of counts and prices |
| First-start wire | Promising but requires further validation | 55 cases, one game |
| Own AI chat, power rankings, trade grades on the day | Not recommended | exist elsewhere, no gain shown |
| Opponent profiles, radar for sleepy opponents | Not recommended | habits explain 6% |
| Any paid competitor product | Not recommended | none improves a decision that matters for up to $5 a month |

## 9. Reproduce
```bash
python3 -W ignore research/ffcc-2027/m-competitive/wire_vs_experts.py     # results/wire_vs_experts.json
python3 research/ffcc-2027/j-data/sources_table.py --check                # checks innovations.json too
```
