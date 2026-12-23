# H. Your rivals, and the same player on several of your teams

Labels: **REAL** = historical data. **SYNTHETIC** = invented leagues with a known truth. **ASSUMED** = a choice, not a measurement. Square brackets are 95% intervals; whole leagues are resampled.
The real rivals come from public dynasty leagues of one operator with paying members (12 teams, full PPR, 2019 to May 2021). Your leagues may behave differently.
This directory holds totals only: no league, no team, no name.

**Asked:** What can you know about a rival from what Sleeper shows? Which of it repeats, after how many events, and does it change what you do? And what does it mean that you own the same player in several leagues?

## 1. The short version

1. **Few habits of a rival repeat.** (REAL) How often managers trade, how often they pick up players, how high their winning bids are, and how often they start somebody who does not play.
   Which positions they buy or sell in trades is noise. A "favourite partner" tells you nothing that activity alone does not.
2. **A raw trade count is worse than knowing nothing.** (REAL) If you predict a manager's trades from his plain count, you are 32% [25, 39] further off than if you call everybody average.
   Pulled toward the average, the same count is 9% [8, 11] closer. A manager with two trades looks average on our card, and that is right.
3. **Ask the most active trader first.** (REAL, finished module) The first name on our list made a trade within four weeks in 31% [30, 32] of the cases,
   an average manager in 19%, the last three in 13%. This says who trades. It does not say who accepts your offer.
4. **For your bid, watch the league, not the rival.** (REAL) What your league has paid so far makes the price forecast better; the money left helped in one of two tests. Adding every rival's own habit makes it 3% worse.
5. **Lost waiver claims are visible on Sleeper, with the bid.** (REAL) 3,362 of 9,701 recorded claims had failed, 84% of them show the amount. Rejected trade offers are not visible anywhere. Our plan had claimed both are hidden.
6. **A new manager starts from zero.** (REAL) Behaviour does not reveal the change (AUC .55, a coin flip is .50). Sleeper's `owner_id` does. The card drops everything the old manager did.
7. **Play every league for itself.** (SYNTHETIC, with REAL correlations) Giving up value to spread your players costs titles. It even costs the chance of *at least one* title: 53.6% when you ignore exposure, 50.1% when you never own a player twice.
   Only between two players who are worth the same is "take the one you own less" free.
8. **The same names on all your teams are a warning about your list, not about your spread.** (SYNTHETIC, the size of your disagreements is ASSUMED) Drafting from your raw own ranking gives two teams 4.6 common starters and 0.44 titles a year over five leagues.
   With your opinion at the weight it has earned (24%, workstream D) it is 1.8 common starters and 0.76 titles.

## 2. What Sleeper shows about a rival

| You want to know | Where | Can you rely on it? |
|---|---|---|
| Trades: who, which players, picks, waiver money | `transactions/<week>`, type `trade` | Yes. Finished trades only |
| Who proposed it, who agreed | `creator`, `consenter_ids` | Yes. `creator` was filled in 99.97% of the recorded moves |
| Pick-ups and winning bids | types `waiver` and `free_agent`, `settings.waiver_bid` | Yes |
| **Lost claims and their bids** | type `waiver`, `status` = `failed`, reason in `metadata.notes` | Yes in the recordings. One live call should confirm it for your leagues |
| Waiver money left | `rosters`, `settings.waiver_budget_used` | Yes |
| Past line-ups | `matchups/<week>`, `starters` | Yes. Whether a starter really played needs a second source (snap counts) |
| Who manages the team | `rosters`, `owner_id` and `co_owners` | Yes. Names change, `owner_id` stays |
| Traded future picks | `traded_picks` | Yes |
| Earlier seasons | follow `previous_league_id` | Yes, if the league was continued |
| **Rejected, open or withdrawn offers** | nowhere | No. All 1,068 recorded trades were finished ones |
| Chats, trade block, when a line-up was set | nowhere in the public API | No |

Source (REAL): public copies of Sleeper's own API text and 22,969 recorded moves from 684 saved answers in 41 public code repositories, 2018 to 2026. That is a chance collection, not a sample. Only totals were kept.
Two facts from it for bidding: in 1,033 contested claims the winner paid 10 (median) and the runner-up had bid 3; 47% paid more than twice the runner-up's bid. And 61% of the uncontested wins still cost money.

**One call to make on the desktop:** open `https://api.sleeper.app/v1/league/<league id>/transactions/<week>` for one past week of a league with waiver money and look for `"status": "failed"` next to a `waiver_bid`. This lab cannot reach Sleeper.
**A trap for the app:** a failed claim is not a pick-up. The current activity feed counts it as one (defect A2-38).

## 3. Which habits repeat

**The test.** For every habit we asked how much of one event belongs to the person and how much is chance. That gives the number of events after which a manager's own record counts as much as the league average ("half weight").
All constants come from 2019. All results below come from the later year. The pass rule was written into the code before the first run: the pulled record must beat "everybody is average", and a normal manager must show enough events in one season for a weight of one third.

| Habit (unit) | Belongs to the person | Half weight after | Normal manager per season | Closer than "average" | Raw record instead | Same team next year, r | Verdict |
|---|---|---|---|---|---|---|---|
| Size of winning bids against the league (weeks) | 18% | 6 | 3 | 12.7% [10.9, 14.4] | 6% | 0.22 | **Repeats** |
| The same, for the same player as elsewhere (weeks) | 20% | 5 | 3 | 10.9% [9.2, 12.5] | 5% | 0.20 | Repeats, but the app cannot compute it |
| Starts somebody who does not play (weeks) | 13% | 7 | 13 | 7.5% [6.9, 8.1] | 3% | 0.27 | **Repeats** |
| Picks up one position more than others (4 habits, weeks) | 5 to 9% | 12 to 13 | 6 | 1.1 to 3.6% | -16 to -9% | 0.09 to 0.19 | Weak. It is the roster speaking (section 7) |
| Takes picks rather than gives them (trades) | 9% | 13 | 2 | 1.9% [1.3, 2.6] | -13% | 0.11 | Real, far too slow |
| Buys older or younger players (trades) | 13% | 13 | 1 | 2.7% [1.7, 3.8] | -13% | 0.01 | Real, far too slow |
| Bundles or splits (trades) | 5% | 21 | 3 | 0.8% [0.4, 1.3] | -18% | 0.04 | Real, far too slow |
| Reaches in rookie drafts (picks) | 3% | 25 | 4 | 1.6% [1.0, 2.2] | -63% | 0.10 | Real, far too slow |
| Buys or sells one position in trades (8 habits) | -2 to 2% | never | 2 | -0.2 to 0.0% | -25 to -22% | 0.01 to 0.04 | **Noise** |

**Risk appetite** cannot be read from a league. Nothing in the data measures it directly, and the habits that come closest (reaching in drafts, buying older or younger players, bundling) are real but show
only after 13 to 25 events. A card that calls a rival "bold" or "careful" would be invented.

The later year has 532 to 559 leagues and 4,514 to 6,696 managers, depending on the habit. "Closer" means less squared error for all later events, once three events are known.

**How often somebody acts** is the strongest habit of all:

| | Trades | Pick-ups |
|---|---|---|
| Half weight after | 2 trades of an average rival | 1.5 pick-ups of an average rival |
| Old events lose | 10% every 4 weeks | 15% every week |
| Card closer than "average" | 9% [8, 11] | 22% [21, 24] |
| Raw count closer than "average" | -32% [-39, -25] | 5% [2, 8] |
| First half of a season against the second, r | 0.46 | 0.78 |

**How soon can you say something?** Trades are rare: 3.1 a year for an average manager.

| Trades an average rival has made so far | under 1 | 1 to 2 | 2 to 4 | over 4 |
|---|---|---|---|---|
| Card closer than "average" | 4% | 7% | 11% | 16% |
| Raw count closer than "average" | -160% | -17% | 2% | 11% |

**Two trades.** In 1,482 cases a manager had two trades and the average rival at most one. The raw record said "2.2 times the average". The card said 1.3. The truth afterwards was 1.4 [1.3, 1.5].

## 4. Does it change a decision?

**Whom to ask first about a trade** (REAL, 6,006 league-months, February 2020 to May 2021):

| Order the rivals by | First one trades within 4 weeks | First three | Last three | AUC |
|---|---|---|---|---|
| Nothing (chance) | 20% [19, 21] | 20% | 21% | 0.49 |
| Pick-ups | 26% [25, 28] | 25% | 16% | 0.58 |
| Who traded last | 27% [26, 28] | 26% | 14% | 0.61 |
| All trades so far | 33% [32, 35] | 28% | 14% | 0.64 |
| **All trades, older ones fade** | 34% [33, 36] | 29% | 14% | 0.64 |
| All four signals in one model | 34% [32, 35] | 30% | 13% | 0.65 |

AUC says how often the order puts somebody who trades above somebody who does not; 0.50 is a coin flip. Counting trades is enough. The model adds nothing you would notice.
Workstream D finds the trades. This order says where to start asking.

**Favourite partners.** (REAL, n 44,595) Two managers trade again with each other a little more often than their activity explains: 15.7% instead of 13.7%. Using it never made a forecast better. Not shown.

**How much to bid.** (REAL) Error removed from the forecast of the winning price, step by step:

| Known so far | Any player, n 11,773 | Same player in the same week elsewhere, n 20,811 |
|---|---|---|
| Price level of your league so far | 3.7% [2.2, 5.3] | 10.8% [8.9, 12.8] |
| Money the rivals have left | 4.5% [2.8, 6.2] | 0.0% [-0.1, 0.2] |
| Every rival's own bidding habit | -2.8% [-4.3, -1.4] | -0.1% [-0.1, 0.0] |

If you knew beforehand *who* wins the player, that manager's own record would help (6% [5, 7]). You do not know that.

**A new manager.** (REAL) 22% and 15% of the teams had a new name after a year. For trades, last year's record then removed 6% [-2, 13] and -12% [-22, -1] of the error.
Under the same name it was 21% and 12%. A new name is often the same person, so a real change costs more than this.

**The same person in your other leagues.** (REAL, 337 people) After half a season it adds nothing: 42% of the differences explained without it, 42% with it. It is also a private matter. Not built.

## 5. The scouting card: `opponents.mjs`

`scoutLeague({league, rosters, transactions, ...})` returns for each rival: the positions where the roster is thin, spare starters, whether the team plays for now or later, the habits that passed, lost claims as a fact, and sentences. For example (SYNTHETIC, `node demo.mjs`):

```text
Trades: 6 seen, the average rival has 1.5. Counts as 2.1 times the average (range 1.0 to 3.4).
Trades: 2 seen, the average rival has 1.8. About average (range 0.3 to 1.7).
Size of winning bids: won something in 2 weeks. Not enough evidence, treat as average.
```

**The finished module on 559 real leagues** (REAL, a card every four weeks, March 2020 to March 2021). 1 = average rival. "Afterwards" is the next 24 weeks for trades and the rest of the season for pick-ups.

| The card says | Trades: card | afterwards | cards | Pick-ups: card | afterwards | cards |
|---|---|---|---|---|---|---|
| more | 2.24 | 2.12 [2.01, 2.22] | 3,553 | 2.77 | 3.12 [2.95, 3.27] | 2,130 |
| about average | 0.98 | 0.97 [0.96, 0.98] | 40,525 | 0.98 | 0.98 [0.97, 0.99] | 18,642 |
| not enough evidence | 1.01 | 1.01 [1.00, 1.01] | 16,659 | 1.16 | 1.09 [1.06, 1.13] | 1,146 |
| less | 0.44 | 0.53 [0.50, 0.56] | 5,467 | 0.35 | 0.29 [0.27, 0.30] | 4,914 |

**Attacks it survives** (`opponents.test.mjs`): two loud one-sided trades for running backs with the same partner in one week still look average, and the card says nothing about running backs or partners. Of 943 invented managers with two trades, 0 were called special (SYNTHETIC).
When it does call somebody special it is right in 99% of 1,768 cases, and the 80% range holds the truth in 91% (trades) and 93% (pick-ups), so it is on the careful side. Also tested: new manager, co-manager, team without manager, missing weeks, failed claims, commissioner moves, doubled entries.
**Never returned:** a chance that somebody accepts, anything about offers that were turned down, positions, partners. `NOT_LEARNABLE` lists them with the reason, so the app can say why.
Bid size and line-up care are real habits, but we found no decision they improve. Show them small or leave them out.

## 6. The same player on several of your teams

**How strongly do two teams move together?** (REAL, 150 leagues a year, 9.9 starters per team, each score measured against its own league that week)

| Starters in common | 0 | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|---|
| Correlation of one week, 2019 | -0.07 | 0.04 | 0.15 | 0.26 | 0.37 | 0.48 |
| Correlation of one week, 2020 | -0.07 | 0.04 | 0.16 | 0.28 | 0.42 | 0.52 |
| Other team best of its league if this one is, 2019 | 6% | 9% | 12% | 16% | 16% |  |
| Other team best of its league if this one is, 2020 | 6% | 9% | 13% | 17% | 19% |  |

The last two rows count common starters in week 1, before anything has happened. By chance alone it would be 8.3%. Without a common starter the number is lower, because your player is then somebody else's in the other league.
Real people with several teams share 1.3 starters per pair of teams, strangers 0.6 (119 and 128 people).
Best ball shows the same (REAL, 18-man rosters, half PPR, correlation of season points by common players): none -0.08, two 0.04, four or five 0.17, six or seven 0.30 in 2021; -0.09, 0.04, 0.18 and 0.36 in 2022.

**Bye weeks and injuries.** (REAL, same team in its other weeks, same week of the same league) A regular starts in at least 70% of the weeks in which he plays.

| Regulars missing | 1 | 2 | 3 | 4 or more |
|---|---|---|---|---|
| Bye, points a week, 2019 | -4.4 | -11.1 | -17.5 | -24.2 |
| Bye, points a week, 2020 | -6.3 | -11.6 | -16.8 | -21.0 |
| Injury, points a week, 2019 | -4.1 | -9.3 | -15.0 | -19.6 |
| Injury, points a week, 2020 | -4.7 | -9.8 | -14.3 | -22.9 |
| Bye, chance to win in percentage points, 2020 | -7 | -12 | -18 | -22 |

**Bye pile-ups.** Three byes in one week against three weeks with one bye each, difference in points over the season: -4.3 [-7.3, -1.4] in 2019 and +2.1 [-1.1, +5.0] in 2020. In wins: -0.05 [-0.08, -0.01] and +0.02 [-0.01, +0.06].
In 2019 the pile-up cost a little more, in 2020 it did not. Even the bad year is worth only a twentieth of a win. **Do not pay for spreading byes.**
**One injury on several teams.** One regular less costs about 4 points and 4 percentage points of winning in each league where he starts for you. It feels worse than it is.

**What does spreading buy, and what does it cost?** (SYNTHETIC, 16,200 seasons with five leagues each; the same NFL season for all five; in brackets the difference to the first row)

| Rule in the draft | Common starters per pair | Points a week | Titles a year | At least one title | No playoffs anywhere |
|---|---|---|---|---|---|
| Best value in each league, exposure ignored | 1.8 | 118.40 | 0.76 | 53.6% | 1.9% |
| Tie-break: up to 3% less value | 1.6 | 118.38 (-0.02 [-0.04, -0.00]) | 0.76 (+0.00 [-0.01, +0.01]) | 54.2% (+0.6 [-0.0, +1.2]) | 1.8% (-0.1 [-0.3, +0.1]) |
| Up to 10% less value | 1.0 | 118.16 (-0.24 [-0.27, -0.21]) | 0.75 (-0.01 [-0.02, +0.00]) | 54.7% (+1.0 [+0.1, +1.9]) | 1.3% (-0.6 [-0.9, -0.4]) |
| Up to 30% less value | 0.2 | 117.13 (-1.27 [-1.31, -1.23]) | 0.66 (-0.11 [-0.12, -0.09]) | 51.6% (-2.0 [-3.0, -1.1]) | 0.9% (-1.0 [-1.3, -0.8]) |
| Never own a player twice | 0.0 | 116.79 (-1.61 [-1.65, -1.57]) | 0.62 (-0.14 [-0.16, -0.13]) | 50.1% (-3.6 [-4.5, -2.5]) | 1.0% (-1.0 [-1.2, -0.7]) |
| The opposite: prefer players you already own (10%) | 2.8 | 118.01 (-0.39 [-0.41, -0.36]) | 0.73 (-0.03 [-0.05, -0.02]) | 50.3% (-3.4 [-4.2, -2.5]) | 3.1% (+1.2 [+0.9, +1.5]) |

- The invented owner drafts better than the rivals: 15% titles per league and year, an average team has 9%.
- Up to 3%: free. It gains next to nothing.
- Up to 10%: about one percentage point more often at least one title, for 1.5% fewer titles (not distinguishable from zero). A matter of taste.
- Beyond that, you lose twice: fewer titles, and less often at least one. The weaker line-ups cost more than the spread brings.
- The answer does not depend on how bold your opinions are. With half the boldness, "never twice" costs 0.07 titles, with much bolder opinions 0.29. "At least one title" changed by -1.1 and -6.6 percentage points.
- The invented seasons make common players matter a little more than real ones do (0.18 a week at 1.8 common starters; real about 0.15 at two). So they are, if anything, too kind to spreading.

**What if you trust your own ranking fully?** (SYNTHETIC, 5,400 seasons)

| Rule in the draft | Common starters per pair | Points a week | Titles a year | At least one title | No playoffs anywhere |
|---|---|---|---|---|---|
| Best value in each league, exposure ignored | 4.6 | 113.50 | 0.44 | 30.4% | 16.9% |
| Up to 30% less value | 1.9 | 114.87 (+1.37 [+1.22, +1.53]) | 0.52 (+0.08 [+0.06, +0.10]) | 39.7% (+9.3 [+7.9, +10.9]) | 6.7% (-10.2 [-11.3, -9.2]) |

Here spreading helps, because it forces you away from your own mistakes. But the better cure is the honest weight: 0.76 titles instead of 0.44. With the raw list, 17% of the years bring no playoffs in any of the five leagues.

**The same with real numbers only.** (REAL chances, calculated) Take a good team that finishes first in 12.7% of the seasons. Five such teams bring at least one first place in 52% of the years without common starters, 48% with one, 46% with two, 43% with three.
To get from two to none you could afford to lose 1.9 percentage points per league (an average team 1.0, a very strong one 3.0). In the invented seasons, never owning a player twice cost 2.8 per league. So the price is higher than the gain. Only a very strong owner who counts first places and not titles would break even. For titles the gain is smaller still, because play-off luck weakens the link.

**The rule** (`portfolio.mjs`)
1. Take the best player for *this* league. Always.
2. If two are worth the same (within 3%), take the one you own less. `tieBreak` cannot be set wider than that.
3. Show exposure as information: who is on how many teams, which starters you share this week, one injury that hits several teams, who has byes.
4. If two of your teams share more than about three starters, look at your ranking first. (SYNTHETIC: honest lists gave 1.2 to 2.8, the raw list 4.6.)

## 7. What failed, and what we changed after seeing results

- **Positions on the waiver wire passed our own rule, narrowly, and we still left them out.** The habit is as strong under a new manager's name as under the old one. So it describes the roster, not the person. The card shows roster needs instead. This was decided after seeing the numbers.
- **Bids per rival** looked like the obvious use of the bid habit. It made the forecast worse.
- **Recognising a new manager from behaviour** does not work, after 4, 8 or 13 weeks.
- **The first fit pulled quiet managers too little.** It minimised squared error. It was redone with a count model, still on 2019 only.
- **The first range check was wrong.** It compared the range with one noisy later stretch and made it look far too wide. The new check removes that luck. It shows the opposite: plain counting luck is too narrow. The ranges in the module are widened by the measured amount (variance times 1.26 for trades, 2.12 for pick-ups, 1.42 for line-ups).
- **"Did not play" was first counted too often**, because players without a statistic were taken as absent. Snap counts fixed it.
- **The first bid model learned too little** (1% of the error). A simpler one with one row per player and week removes 7%.
- **The first bye comparison was unfair.** It forgot that rivals have byes in the same week. Now week and team are both held fixed.
- **Common starters over a whole season exaggerate the link**, because players who stay healthy stay in both line-ups. The calculation now uses week 1.
- The best-ball file for 2022 carries no "advanced" marks, so advancing is only measured for 2021. Best-ball files carry no user, so one person's exposure cannot be measured there.

## 8. Limits

- Two seasons and a spring. 2020 was the Covid season. One operator, paying members, full PPR, 12 teams. In a quieter home league there are fewer trades, so the card will say "not enough evidence" more often. That is right.
- **No redraft league is in the data.** For redraft leagues the constants are borrowed from dynasty.
- A new team name is a weak sign of a new manager. Only 17 to 21 changes were certain.
- The archive has winning bids only. What losing bids are worth for a forecast could not be tested. Save them every week, then it can be.
- The simulation has drafts, injuries and weekly line-ups, but no trades and no pick-ups. The size of your disagreements with the experts is ASSUMED.
- "First place" in the real numbers is the best record against everybody, not the title. Playoffs add luck, so titles are linked even less.

## 9. How sure are we

- **Sure:** raw counts mislead; activity repeats; positions in trades and favourite partners do not; giving up real value to spread players is a mistake.
- **Fairly sure:** the order in which to ask, also in your dynasty leagues; dropping the record of a former manager; failed claims visible on Sleeper.
- **Not sure:** size of the effects in home leagues and in redraft; use of bid size and line-up care.

## 10. Capability table

| Capability | Class | Remark |
|---|---|---|
| Trades and pick-ups of a rival against the average rival (`opponents.mjs`) | Ready for production integration review | checked on 559 real leagues |
| Order in which to ask rivals about a trade (`approachOrder`) | Ready for production integration review | 31% against 19% within four weeks |
| Thin positions and spare starters of a rival | Ready for production integration review | arithmetic on rosters; needs the values of workstream B |
| Dropping a former manager's record (`owner_id`, `creator`) | Ready for production integration review | needs `previous_league_id` |
| Exposure, shared starters, byes and injuries this week (`portfolio.mjs`) | Ready for production integration review | information only |
| Tie-break by exposure within 3% (`tieBreak`) | Ready for production integration review | free, small gain |
| Lost claims with bids | Promising but requires further validation | one live call; then save them weekly |
| Price level of the league and money left for a bid (`leagueBids`) | Promising but requires further validation | belongs into workstream I's bid |
| Bid size and line-up care of a rival | Promising but requires further validation | repeat, but improved no decision; line-up care needs snap counts |
| Rejected and open trade offers | Blocked by data availability | Sleeper does not show them |
| Up to 10% less value for a slightly better chance of at least one title | Requires an owner decision | plus one point of chance, about 1.5% fewer titles |
| Rival's favourite positions, partners, taste for picks, youth or bundles, rookie reaches | Not recommended | noise, or 7 to 35 events needed |
| A rival's own habit as input for your bid | Not recommended | makes the forecast worse |
| Looking up a rival's other leagues | Not recommended | no gain, private |
| Giving up value to spread players, or a cap on teams per player | Not recommended | fewer titles, and less often at least one |
| Paying to spread bye weeks | Not recommended | three byes in one week cost at most 0.05 wins more than three weeks with one |

## 11. Reproduce
```bash
node --test "research/ffcc-2027/h-opponents/*.test.mjs"             # 2 seconds
node research/ffcc-2027/h-opponents/demo.mjs                        # three example cards
bash research/ffcc-2027/h-opponents/run_all.sh synthetic            # about 15 minutes: known-truth check and all invented seasons
bash research/ffcc-2027/h-opponents/run_all.sh real                 # about 5 minutes: needs the lab data (CONTRACTS.md)
```
`results/sleeper_schema.json` comes from `python3 -I py/sleeper_schema.py <folder> <output>` on recorded API answers. They are not kept here. They were found with GitHub's code search for `"status_updated" "waiver_bid" "consenter_ids"` and `"This player was claimed by another owner"`.
