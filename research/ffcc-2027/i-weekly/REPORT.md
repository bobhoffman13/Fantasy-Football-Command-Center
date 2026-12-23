# Weekly decisions: which jobs are worth your minutes

Workstream I. Asked: which weekly jobs win games, how many, and which clever ideas do not work? Everything is measured against the simple rule
"start the highest projection, bid a sensible share, drop the least valuable player". REAL = real players, ranks, points, rosters or bids.
SYNTHETIC = the league around them is made up (rosters dealt from dated expert ranks). ASSUMED = my guess. Intervals are 95%. They resample seasons,
or leagues and NFL weeks where only 2020 exists. "Wins" are per league and season of 14 games. The ranks are expert consensus (FantasyPros through
DynastyProcess), points and betting lines are from nflverse, bids and rosters are from the public DynastyProcess MFL archive (CC0).
R1, R2, E1 and H are other reports of this lab: `r-real-leagues/markets`, `r-real-leagues/behaviour`, `e-models/weekly`, `h-opponents`.

## The short answer
1. **Redraft leagues: one job beats all others. On Sunday morning pick up a free player who would start for you this week.** Against a roster that is never
   touched it adds +0.64 wins [0.40, 0.88] (six seasons, SYNTHETIC leagues), and still +0.32 [0.14, 0.50] in a league where nobody good is ever left over.
   On top of one good claim every week it adds +0.20 [0.15, 0.26], in the hardest league +0.13 [-0.01, 0.28].
   **If you already make a claim every week, +0.20 is your number.** +0.64 is only for leagues you leave alone.
2. **Deep dynasty leagues: what is left over is worth little.** Review 7 found +0.08 wins [0.06, 0.11] in six invented seasons without free quarterbacks; the one real season says nothing. (REAL, 2020, 912 teams in 76 leagues) One pickup a week among players on none of the twelve rosters: -0.01 wins [-0.08, 0.06];
   on top of what the managers really did: +0.01 [-0.03, 0.04]. Only players that others also want have value. Winning every claim instead of none would
   add +0.25 [0.06, 0.49]. That is the most that all bidding skill can bring.
3. **Bids: no clever plan beat one line.** In a week in which a free player would start for you, bid a third of what you have left on the best one, less on two backups. Without such a player bid nothing: after four such bids a fifth of the money is left. An exact plan by dynamic
   programming did no better. The expensive mistakes are saving the money, bidding 1%, naming no backup and giving the backup the higher bid.
4. **Defence: take the one whose opponent is expected to score least (betting line).** +1.3 points a week [0.6, 2.1] over keeping a top-three defence, better in
   15 of 17 seasons (REAL), about 0.24 wins. It is gone if two others in your league do it faster. Picking a week ahead keeps +1.0 [0.2, 1.8].
5. **Set the line-ups on Sunday morning, not on Thursday.** A line-up left from Thursday loses 2.4 points a week in superflex and 1.3 in 1QB (E1), about 0.38 and 0.24 wins.
   One look at the inactives before the first games adds +0.06 and +0.04, later looks +0.04 and +0.02.
6. **Never refuse a questionable starter on principle.** The app's "Cautious" setting costs 1.8 points a week in superflex and 1.1 in 1QB, that is
   0.28 and 0.21 wins a season. It is the only line-up habit I found that clearly loses games.
7. **Worth nothing in every test:** line-ups by win probability, "ceiling" and "floor", planning for the play-off schedule, streaming kickers, handcuffs.

## All jobs, ranked by wins per hour of your time
Five leagues: three superflex dynasty, two 1QB redraft. **The minutes are ASSUMED**, with an app that already lists what to do. Rows overlap, do not add them.
A line per league: dynasty / redraft. Source: `results/jobs.json`.

| Job | Dynasty, wins | Redraft, wins | All five leagues, against teams nobody touches | Minutes a season | Wins per hour |
|---|---|---|---|---|---|
| Fill holes: a free player when a slot would stay empty | +0.01 [0.00, 0.02] | +0.22 [0.14, 0.30] | +0.46 [0.26, 0.66] | 14 | 2.0 |
| Set every line-up from Sunday morning's expert list instead of leaving Thursday's (E1) | +0.38 [0.29, 0.47] | +0.24 [0.14, 0.33] | +1.62 [1.17, 2.06] | 70 | 1.4 |
| Defence by betting line, if you are first (one league) | | +0.24 [0.10, 0.38] | +0.24 [0.10, 0.38] | 14 | 1.0 |
| Win every fight for a claim instead of none (upper limit of all bidding) | +0.25 [0.06, 0.49] | +0.23 [-0.08, 0.54] | +1.20 [0.03, 2.54] | 70 | 1.0 |
| Sunday pickup of a player who would start | +0.01 [-0.03, 0.04] | +0.64 [0.40, 0.88] | +1.30 [0.70, 1.89] | 105 | 0.7 |
| Inactives before the first Sunday games | +0.06 [0.06, 0.07] | +0.04 [0.02, 0.06] | +0.27 [0.21, 0.33] | 28 | 0.6 |
| Inactives again before the late games, Sunday and Monday night | +0.04 [0.02, 0.06] | +0.02 [0.02, 0.03] | +0.17 [0.11, 0.23] | 42 | 0.2 |
| Defence by betting line, if two others are faster (one league) | | +0.06 [-0.12, 0.24] | +0.06 [-0.12, 0.24] | 14 | 0.2 |
| Kicker by betting line (one league) | | +0.03 [-0.05, 0.12] | +0.03 [-0.05, 0.12] | 14 | 0.1 |
| Claims in midweek on top of the Sunday pickup | not measured | +0.10 [-0.02, 0.22] | +0.21 [-0.03, 0.45] | 112 | 0.1 |
| Latest kickoff into the flex | 0.00 [0.00, 0.01] | 0.00 [0.00, 0.00] | +0.02 [0.00, 0.03] | 35 | 0.0 |
| "Ceiling" when behind, "floor" when ahead | 0.00 [-0.01, 0.01] | 0.00 [-0.01, 0.00] | -0.01 [-0.06, 0.03] | 140 | 0.0 |
| Line-up by win probability | 0.00 [-0.01, 0.01] | 0.00 [0.00, 0.00] | -0.01 [-0.04, 0.02] | 70 | 0.0 |
| Never start a questionable player | -0.28 [-0.35, -0.22] | -0.21 [-0.27, -0.14] | -1.26 [-1.58, -0.94] | 0 | loses |

Dynasty numbers for claims and pickups come from REAL rosters, those for inactives and line-ups from REAL players on dealt rosters. R2 measured the inactives on REAL
line-ups: +0.10 wins [0.08, 0.12] for never starting anybody who sits, 0.06 of it already known on Sunday morning. Real managers already mend most of Thursday's line-up, so for them
Sunday ranks and inactives together are worth 0.22 wins, not more. Holes and Sunday pickups are measured against a redraft roster that is never touched.
**If you already read Sunday's list, make a claim every week and start nobody who is out, the third column shrinks:** the line-up rows together to +0.13 and the pickup to +0.42 over all five leagues (review 7, own code).

**So a good week looks like this:** in midweek one claim with two backups per league; on Sunday morning, about an hour before the first games, one list for all
five leagues: who is out, which slot is empty, who is free and would start. Everything else can be left to the app or left out.

## 1. Line-ups: most points or best chance to win?
I compared the line-up with the most projected points with the one that has the best chance to beat this opponent (exact search over legal line-ups, links between
quarterback and receivers included). REAL points of every week.

| | Matchups | Line-ups differ in | Promised gain | Real gain, percentage points |
|---|---|---|---|---|
| Superflex, dealt rosters, 7 seasons | 40,320 | 1.4% | +0.001 | -0.020 [-0.085, +0.044] |
| 1QB, dealt rosters, 7 seasons | 40,290 | 0.7% | +0.001 | -0.003 [-0.027, +0.022] |
| REAL leagues, 2020 | 70,422 | 3.4% | +0.004 | -0.003 [-0.045, +0.039] |

Even 30 points behind, the two line-ups differ in only 5 to 10% of matchups. The reason: a bench player who is close enough in points is hardly ever wilder by enough.
**"Start your ceilings when you are the underdog"** (best and worst expert rank as ceiling and floor, applied from 10 points up or down): -0.002 wins a season
[-0.014, +0.010] in superflex, -0.003 [-0.006, +0.001] in 1QB, and it gives up points.

## 2. Late news: looking again, seats, questionable players
REAL weeks 2021 to 2026, dealt rosters, 6,912 team-weeks in superflex and 11,513 in 1QB. Points a week against a line-up set on Sunday morning and never touched.

| | Superflex | 1QB |
|---|---|---|
| Look before the first Sunday games | +0.39 [0.34, 0.44] | +0.21 [0.11, 0.31] |
| Look before every kickoff window | +0.64 [0.49, 0.79] | +0.33 [0.19, 0.46] |
| the same with the latest kickoffs in the flex | +0.67 [0.50, 0.84] | +0.34 [0.21, 0.47] |
| only the seat, best against plain | +0.03 [0.00, 0.06] | +0.01 [0.00, 0.02] |
| Never start a questionable player | -1.76 [-2.15, -1.37] | -1.11 [-1.46, -0.76] |
| Projection times his chance to play | -0.08 [-0.21, 0.06] | +0.06 [-0.01, 0.13] |

The flex trick is right and tiny: it changes a score about once in eleven seasons in superflex and once in forty in 1QB. Let the app do it without asking.
**When you cannot wait for the inactives** (he plays late, nobody can replace him then): start him unless the bench player projects above this share of his points:
90% after a full practice on Friday, 78% after a limited one, 66% after none (REAL chances from E1, minus 0.8 points because hurt players score less).
As a rule for every week even this is worth only +0.05 [0.03, 0.07] and +0.05 points [0.02, 0.09].

## 3. Pickups: what a claim is worth
**Redraft** (REAL players, ranks, points and public roster shares 2021 to 2026; SYNTHETIC 12-team 1QB leagues with 14 such spots, 216 team-seasons). Every version
starts its best line-up on Sunday. A player is free in a league as often as he was free in public leagues, scaled so that the leagues are full.

| Rule, one move a week | Points a week | Wins | Moves |
|---|---|---|---|
| Only fill holes | +1.22 [0.79, 1.65] | +0.22 [0.14, 0.30] | 1.2 |
| **Whoever lifts this week's line-up most, only players nobody claimed** | **+3.26 [2.04, 4.47]** | **+0.64 [0.40, 0.88]** | 8.5 |
| the same, and half of the fights won | +4.34 [3.19, 5.50] | +0.81 [0.57, 1.06] | 9.7 |
| My engine: worth to this roster over the season and this week, half of the fights | +3.92 [2.90, 4.94] | +0.73 [0.51, 0.95] | 12.8 |
| Better free player for the worst one at the same position, half of the fights | +3.09 [2.06, 4.12] | +0.58 [0.32, 0.84] | 13.9 |
| Whoever lifts the season line-up (the app's season view), half of the fights | +1.70 [0.67, 2.73] | +0.31 [0.12, 0.50] | 3.5 |
| Highest season value in, lowest out, half of the fights | -0.72 [-2.76, 1.33] | -0.16 [-0.51, 0.20] | 14.5 |
| Placebo: a random free player | -0.74 [-2.21, 0.73] | -0.13 [-0.41, 0.15] | 15.3 |

- **The clever engine did not beat the plain weekly rule.** Here it lost by 0.4 points a week [0.1, 0.8], in all six seasons. In the hardest version below it led by 0.6 [-0.4, 1.6],
  on the REAL rosters it trailed by 0.4 [-0.0, 0.8]. No proof in either direction, so it is not worth building.
- "Highest season value in, lowest out" is worth nothing. It collects names and drops the only backup quarterback or tight end.
- Three claims a week instead of one: +0.07 wins [0.00, 0.13].
- **From how many points on?** (288 team-seasons, only players nobody claimed, `results/season_home_line.json`) No limit: +0.66 wins with 8.4 moves a season. From one point: +0.64 [0.45, 0.83] with 6.0 moves.
  From two: +0.55. From three: +0.47. In the hardest version 0.33, 0.32, 0.23 and 0.21. So Home shows him from **one point** on: a quarter of the moves saved, no win lost. Two points look tidy and cost a sixth to a third of the gain.
- How sure? The leagues are made up. With 192 instead of 168 players held per league the weekly rule brings 3.4 points instead of 4.3. In the hardest version (the 168 most
  widely held players are gone in every league) it brings +1.7 points [0.8, 2.7] from unclaimed players alone and +3.1 [1.6, 4.5] if you win half of the fights. Filling holes
  then brings +0.10 wins instead of +0.22, and the midweek claims become more important (+0.34 [-0.03, 0.71] on top of the Sunday pickup).

**Deep dynasty leagues** (REAL rosters, 2020, weeks 2 to 13; the first row covers all 452 leagues, the others 912 teams in 76 of them;
points a week above the roster of week 1).

| | Points a week | Wins |
|---|---|---|
| What the managers really did (claims, drops, trades) | +0.66 [0.28, 1.02] | +0.10 [0.04, 0.16] |
| Weekly rule, players no other team got | +0.23 [-0.18, 0.72] | +0.03 [-0.04, 0.12] |
| Weekly rule, only players on none of the twelve rosters | -0.03 [-0.41, 0.37] | -0.01 [-0.08, 0.06] |
| My engine, players no other team got | -0.13 [-0.69, 0.42] | -0.03 [-0.11, 0.06] |
| My engine, first at every player | +1.37 [-0.12, 3.20] | +0.22 [-0.02, 0.50] |

**An error I made and caught.** My first version counted the manager's own later trades and claims as free players. It showed +0.28 wins for the weekly rule and "+0.16 wins
better than real managers". With the correct pool the rule is 0.08 wins *worse* than what the managers did [0.02, 0.15]. Beware of such claims elsewhere.

## 4. Bids
An extra manager enters each REAL league of 2020. To get a player this manager must beat the winning bid, which is exactly the price as long as nobody reacts. One roster spot a week.
The value of a player is the points he later scored above a free replacement. For 2021 to 2026 the prices are drawn from the 2020 bids (SYNTHETIC).

| How the money is spent | Deep leagues 2020 (277) | Smaller rosters 2020 (36) | 2021 to 2026, made-up leagues |
|---|---|---|---|
| **A third of what is left, every week** | **119 [111, 127]** | **58 [44, 73]** | **86 [53, 119]** |
| A quarter / a half | 118 / 119 | 59 / 60 | 85 / 86 |
| Three quarters | 111 | 44 | 89 |
| Exact plan (dynamic programming) | 118 [111, 126] | 64 [48, 78] | 87 [57, 116] |
| Money left divided by weeks left | 93 | 57 | 82 |
| A third of the budget in each of the first three weeks | 109 | 40 | 84 |
| The usual price of a player of his rank | 87 | 40 | 84 |
| 1% to week 8, then even ("save it") | 60 | 22 | 73 |
| Nothing but 1% bids | 52 | 11 | 73 |
| Half of what is left, no backup claims | 103 | 51 | 70 |
| Half of what is left, backup with the higher bid | 62 | 28 | 66 |

- **The points are for comparing rows, not for counting wins.** Most of them stay on your bench. In the line-up all fights together are worth at most 0.25 wins (section 3).
- The plan and the rule differ by -0.8 points [-5.1, 3.5] over six seasons. With expert ranks that are a week old the rule still brings 100 and 51 points, saving
  brings 57 and 30, and 1% bids 49 and 15.
- R1 found the same from the other side: big bids in weeks 1 to 3 brought 16 points above a free replacement, in weeks 4 to 9 seven or eight. Bids over 40% of the budget
  brought nothing in 47% of cases, and a third of the teams never spent half of their money.
- **You cannot know the price.** The rank of a player explains 16% of the winning bids. H found that your league's own price level improves the forecast and that habits
  of single rivals make it worse, so `typicalPrice` takes a league level and nothing about persons.
- **What the missing losing bids prevent:** nobody can say how much lower a winning bid could have been, or your true chance. `chance` gives the share of real leagues in which
  your bid beats the winner. That is a lower limit. H found that Sleeper shows most failed claims with their amount, so your own leagues can answer it once they are saved every week.

**Several claims for one roster spot.** Sleeper runs all claims from the highest bid down; only equal bids can be put in order by hand
([Sleeper: FAAB bidding](https://support.sleeper.com/en/articles/1876040-how-does-faab-bidding-work), [FAAB and waivers](https://support.sleeper.com/en/articles/9657110-how-do-faab-and-waivers-work);
read through search results, because the pages are blocked in this environment).
So the player you want most needs the highest bid. What happens to a second claim that drops the same player is not in Sleeper's help pages. I ASSUME it fails and the next one is tried
only after a failure, as users report. The exact plan was checked against trying out every set of bids and every order.

## 5. Bench spots: drops and stashes
REAL, 2020 to 2026. Points above a free replacement in later weeks in which the experts would have started him. 12-team leagues with normal benches.

| On the bench | from weeks 2 to 5 | from weeks 8 to 10 |
|---|---|---|
| Running back ranked 25 to 36 | 27.2 [18.1, 36.3] | 12.5 [8.7, 16.2] |
| **Injured starter whom the experts still rank as a starter** | **24.4 [12.4, 36.4]** | **17.9 [11.9, 23.8]** |
| Quarterback 13 to 18 | 16.0 [8.7, 23.3] | 7.0 [-1.2, 15.3] |
| Tight end 9 to 14 | 11.8 [8.4, 15.2] | 7.2 [2.2, 12.1] |
| Running back 37 to 60, not a handcuff | 11.7 [8.1, 15.2] | 4.5 [2.0, 7.0] |
| Receiver 37 to 48 | 11.0 [6.2, 15.8] | 7.6 [0.4, 14.7] |
| Running back 37 to 60 behind a top-24 back (handcuff) | 6.0 [0.5, 11.6] | 3.6 [1.1, 6.1] |
| Injured, ranked just below the starters | 2.7 [-1.1, 6.5] | 1.9 [0.6, 3.2] |
| Receiver 61 to 80 | 1.8 [-0.8, 4.4] | 1.0 [-0.8, 2.9] |

- From mid-season nothing on a bench was worth more than an injured starter the experts still believe in. Do not drop him for depth.
- **Handcuffs are not special.** The starter misses 14% of weeks [9, 20]. Then the backup scores 9.1 points [8.3, 9.9], otherwise 4.8. Among backs ranked 37 to 60 the others brought
  more (11.7 against 6.0), among backs ranked 61 to 80 the handcuffs did (5.1 [1.4, 8.9] against 2.7 [1.4, 4.1]).
- The rule for the drop matters little: my engine's drop against "lowest season value": +0.05 wins [-0.01, 0.12].

## 6. Streaming
REAL. Defences and kickers 2010 to 2026 (17 seasons, Sleeper default scoring), quarterbacks and tight ends 2021 to 2026 (free = held in under half of public leagues). Points a week.

| | Difference | Seasons better |
|---|---|---|
| Defence: best free one by betting line, against keeping a top-three one | +1.31 [0.56, 2.07] | 15 of 17 |
| the third best free one | +0.30 [-0.66, 1.27] | 7 of 17 |
| chosen a week early from the lines of earlier games | +1.03 [0.22, 1.84] | 13 of 17 |
| chosen by its own points so far | -1.65 [-2.61, -0.69] | 4 of 17 |
| Kicker: by betting line, against keeping one drafted fourth to eighth | +0.18 [-0.27, 0.62] | 11 of 17 |
| Quarterback: best free one against keeping the fifth to eighth | -1.62 [-3.93, 0.69] | 2 of 6 |
| Keep the ninth to twelfth, but switch when a free one is ranked three places higher | +0.67 [0.19, 1.15] | 6 of 6 |
| Tight end: best free one against keeping the fifth to eighth | -0.71 [-1.39, -0.02] | 1 of 6 |
| Keep the ninth to twelfth and switch in the same way | +0.21 [-0.01, 0.43] | 5 of 6 |

So stream defences, leave the kicker alone, and never drop a good quarterback or tight end to stream. The Sunday pickup already contains the useful switches.

## 7. Planning for weeks 15 to 17
REAL, 2009 to 2026. What a defence allowed to a position up to week 8, corrected for the opponents, carries over to weeks 15 to 17 by only 33% (quarterbacks), 24% (running backs), 22%
(receivers) and 11% (tight ends). The test that counts: two players with the same expert rank in week 9, take the one with the easier play-off schedule. He scored
+0.12 points a game more [-0.44, 0.67] (2,861 pairs, 7 seasons), with the largest third of schedule gaps +0.41 [-0.58, 1.40]. **Do not trade or claim for the schedule.**
Defences are the exception, but you do not need to plan: the eight easiest schedules seen in week 10 bring +1.45 points a week over an average defence [0.89, 2.01], the best free one
by the line of the week itself +2.4.

## 8. Taking a player only so that the opponent cannot
REAL players, dealt rosters. Taking the best pickup away leaves the opponent the second best. That costs the opponent about 0.26 projected points
on average (really scored: 0.35 [-0.27, 0.97] in 1QB, 0.63 [0.37, 0.88] in superflex), less than one percentage point of win chance. In 12 to 13% of weeks it is one point of win chance or more.
Even done every week it stays under 0.1 wins, and only if he would always have claimed the player and you did not need the move yourself.

## What failed or did not help
- Win-probability line-ups, ceiling and floor, a personal boom-or-bust label (E1), projection times chance to play: zero.
- My season-long roster engine (`exp/roster.mjs`) and my exact bid planner (`exp/planner.mjs`): correct, tested, and no better than one-line rules.
- Kicker streaming, handcuffs, play-off schedules for position players: zero.
- My first dynasty result was wrong (section 3) and is gone.

## Limits
- One season (2020) of real rosters and bids, dynasty leagues with 24 to 30 roster spots, one platform. Sleeper leagues may bid differently.
- No real redraft rosters exist in the data. The redraft numbers stand on made-up leagues with real availability. Your own two leagues can test them next season.
- Midweek claims use the expert list of the following Friday, two days too new. Only the rows "nobody claimed" are free of this.
- In dynasty leagues a drop also costs future value. I did not count that. Protect young stashes (`keep`).
- Lines are closing lines. On Sunday morning they are close to that, in midweek a little less so.
- Seven seasons at most for anything with expert ranks.

**Confidence.** High: line-ups by win probability, ceilings, seats, questionable players, the order of claims, the kicker. Good: defences by betting line, play-off schedule, dynasty
leftovers (one season, 76 leagues). Medium: the size of the redraft pickup, bids. Low: minutes per job, which are my guesses.

## For the app
- `weekly.mjs`: legal line-up with locked games (`bestLineup`), who must be replaced and why (`changes`), what to do if somebody is scratched and when to look (`scratchPlan`), seats
  (`assignSlots`), Sunday pickup with the drop (`pickups`). The slowest call takes 17 ms in Node with 28 players and 400 free agents, the others about 1 ms.
- `bids.mjs`: the weekly rule with its range (`weeklyBids`), a lower limit for the chance (`chance`), and what Sleeper will do with a list of claims (`processClaims`).
- `winprob.mjs`: chance to win a matchup, for display. Its line-up search is only there to prove the point.
- The app's own rule "who lifts the line-up of this week, drop the lowest season rank" (`findPickupUpgrades` with the weekly list) is the best one I found for redraft leagues. Sort it by
  projected points, not by rank difference. The same view with the season list is worth less than half.

## Capabilities
| Capability | Class | Why |
|---|---|---|
| Legal line-up with locked games and reasons (`bestLineup`, `changes`) | Ready for production integration review | Equal to brute force in 250 random cases with mixed flex slots; names every starter who cannot play |
| Plan for scratched starters by kickoff (`scratchPlan`) | Ready for production integration review | Looking before every window is worth 0.10 (superflex) and 0.06 wins (1QB) per league and season |
| Seat for late games (`assignSlots`) | Ready for production integration review | Never worse, worth almost nothing, needs no attention from the owner |
| Sunday pickup with drop (`pickups`) | Ready for production integration review | Largest gain in redraft leagues (SYNTHETIC leagues, real players), built for Home as `a-audit/combined/pickups.patch`; worth little in dynasty leagues |
| Bid rule and claim order (`weeklyBids`, `processClaims`) | Promising but requires further validation | As good as any plan on real 2020 bids; shared drops on Sleeper are not documented; save the owner's claims to check it |
| Defence by betting line, also one week early | Promising but requires further validation | 17 seasons, REAL; the app has no source for betting lines yet |
| True chance to win a bid | Blocked by data availability | Needs failed claims from the owner's own Sleeper leagues, saved every week |
| Minutes per job | Requires an owner decision | The ranking per hour rests on guessed minutes; time yourself for two weeks |
| "Cautious" setting (never start questionable players) | Not recommended | Costs 0.28 (superflex) and 0.21 wins (1QB) per league and season |
| Line-up by win probability, ceiling and floor modes | Not recommended | Differ in 0.7 to 3.4% of matchups, real gain zero |
| Season-long roster engine and exact bid planner | Not recommended | No better than one-line rules |
| Play-off schedule planning, kicker streaming, handcuffs, blocking | Not recommended | No gain that survives the test |

## Reproduce
From the repository root, with the Python of the lab and Node 22. Needs the panel of `e-models/weekly` in `/tmp/weekly/panel.parquet`.
```bash
bash research/ffcc-2027/i-weekly/run_all.sh                                   # everything, about 15 minutes, one process
node --test "research/ffcc-2027/i-weekly/*.test.mjs"                          # 21 tests, a few seconds
node research/ffcc-2027/i-weekly/exp/jobs.mjs                                 # the ranking from the saved results
```
Section 1: `exp/winprob_real.mjs`, `exp/pickup.mjs`. Section 2: `exp/lateswap.mjs`, `py/questionable.py`. Section 3: `exp/season.mjs`, `exp/real_rosters.mjs`. Section 4: `exp/bids.mjs`, `py/future.py`.
Section 5: `py/future.py`. Sections 6 and 7: `py/stream.py`. Section 8: `exp/pickup.mjs`. Every script writes one file in `results/`.
