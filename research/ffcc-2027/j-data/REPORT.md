# J. Data sources and PlayerProfiler

All pages were checked on **2026-12-23**. **REAL** = measured on public data. **SYNTHETIC** = made-up data. **ASSUMED** = my assumption.
**Claim** = a company says so about itself. "Excerpt" = the cloud session could not open the page and I read it only as a search excerpt.

## In short

1. **Keep PlayerProfiler as your reference list, but give it no extra weight yet.** Nobody outside can test its lists. Your own dated files can. The
   test is written and needs about 13 weeks (section 2).
2. **Keep the hand import on the phone working.** It is the only way that works with the PC off. How the files may be loaded and kept is in the
   owner's private notes.
3. **Sunday morning needs a player's status, not a better ranking.** Best allowed source: Sleeper's own list, loaded at 8:35 Pacific instead of at
   any time of the day. First line of defence: Sleeper's AutoSubs, set on Saturday; they work with app, phone and PC off. Nobody has shown how early Sleeper marks an absent player. That takes about four to eight Sundays to find out (section 3).
4. **If that check fails, the app must say "not checked".** Even a good check only proves what Sleeper lists. So the sentence is "Sleeper lists none of your starters as out (8:36)", never "everybody plays".
5. **The free weekly expert list belongs to FantasyPros.** Fine for private research. Do not build a published feature on it. It is also too late:
   in 2026 only 2 of 15 Sundays had a new copy between 6:00 and 12:54 New York time.
6. **Two free price sources from real Sleeper trades are new to us.** Dynasty Dealer fits your format (Superflex, TE premium). Stats Guy says it
   gives the price on a past date. That would be the only free dated price history we found.
7. **FantasyCalc already sends you a season price for every player, and the app ignores it.** Two other findings of the lab need exactly that number.
8. **If this week's list is missing, use this week's season list.** It costs 0.3 to 0.4 points a week. Last week's list as it is costs 5 to 6.
9. **Your private data repository already is the archive.** Never squash it. Store its commit number with every decision. A season needs about 7 MB.
10. **Buy nothing.** Own weekly models and college data did not improve a decision in the lab's tests. So betting lines and weather, which only feed such models, are not needed.

## 1. Which source improves which decision

| Decision | What it is worth (REAL, other reports of the lab) | Source | Fresh when | PC off | Extra cost |
|---|---|---|---|---|---|
| Trades at equal price | the season favourite scored more in 62% (B), 58% in my separate check | FantasyCalc: dynasty price and season price | weekly | yes | $0 |
| Age in trades | younger player gained 32 to 47% on an older one of equal price in a year (B, E) | FantasyCalc and birth dates from Sleeper | weekly | yes | $0 |
| When to buy picks | next year's firsts 50% and 85% dearer in January and February than from June to early October (R1) | FantasyCalc today; Stats Guy for past dates, if its claim holds | weekly | yes | $0 |
| Rookies | NFL draft position; college metrics add nothing (C) | nflverse draft file, market price | after the NFL Draft | yes | $0 |
| Absent starters | +0.10 wins a season [0.08, 0.12] (R2), +0.5 points a week (E) | Sleeper status, then AutoSubs | Sunday 8:35 Pacific | yes | $0 |
| Redraft draft | "will he last until my next pick": the error grows by half with an expert list instead of real draft positions (G) | draft positions (Fantasy Football Calculator), then your season list | August, weekly | yes | $0 |
| Waivers on Tuesday night | big bids pay in weeks 1 to 3 (R1) | season list; PlayerProfiler's weekly file arrives only on Wednesday | Tuesday | partly | $0 |
| Weekly line-ups | 0.00 wins [-0.10, +0.09] over what managers do anyway (R2) | PlayerProfiler weekly file | Thursday, Sunday | by hand | $0 |

The complete inventory. Machine-readable, with fields, coverage, licences, problems and links: `sources.json`.

<!-- sources:start -->
| | Source | Decision it helps | Fresh when | Allowed for this private use | PC off | Cost | Verdict |
|---|---|---|---|---|---|---|---|
| 1 | Sleeper public API (documented part) | Everything about the leagues: rosters, match-ups, trades, picks, drafts; player status on Sunday | live; Tuesday night, Thursday, Sunday | yes, with a platform risk | yes | $0 | core source, keep |
| 2 | FantasyCalc current values | Trades: dynasty price and season price of the same player | weekly is enough; daily near the NFL Draft | yes, if the link is shown, at most one request in three hours for the same settings, and not as a substitute for its calculator | yes | $0 | core source; use redraftValue and tep, fix the credit, keep the answer on the phone for three hours |
| 3 | PlayerProfiler, files of the owner’s own membership | Owner’s reference list: line-ups, dynasty, redraft; second opinion in trades | Thursday and Sunday 90 minutes before kickoff; dynasty weekly | see the private notes | by hand on the phone yes; automatic no | paid by the owner already (page: $40 a season, another official page: $135 a year) | keep as the reference list, no extra weight before the dated test |
| 4 | Sleeper AutoSubs and push messages | No absent player in the line-up, even if app, phone and PC are off | set on Saturday, works until kickoff | yes, a feature of the platform | yes | $0 | use as the second line of defence |
| 5 | Stats Guy Fantasy API | Trades and picks: prices from real trades with a date | weekly | yes, for own apps and analyses; wholesale copies no | probably (phone access not checked) | $0 | most interesting new source; one-minute check first |
| 6 | Dynasty Dealer values | Trades: second price from real Sleeper trades in the owner’s format | weekly | yes with the visible link; its terms page could not be read | yes (a project reports that browsers may read it) | $0 | good second price; no history offered |
| 7 | nflverse data files | After-game review, models, NFL draft position of rookies, dated depth charts | day after the games | yes | only through a scheduled job; phones cannot load the files (no CORS header) | $0 | core source for research and review |
| 8 | The owner’s private data repository | What was known when a decision was made; test of PlayerProfiler | every change | yes, private | readable yes; grows only with the PC on | $0 | already an archive; never squash it |
| 9 | Fantasy Football Calculator ADP | Redraft drafts: price of a player in mock drafts | weekly in August | yes with credit | yes | $0 | first choice for draft position |
| 10 | FantasyPros official API and assistant connection | The clean way to the expert consensus: weekly, season, injuries, ADP | Thursday, Sunday | free key: personal, non-commercial, not for production | yes | $0, or $8.99 a month (paid yearly) for a personal app | owner decision only if the free list must be inside the app |
| 11 | DynastyProcess files (expert lists, values, player ids) | Research; player ids; stand-in for a missing dynasty list | Friday | ids and own tables yes; the expert ranks inside are FantasyPros property | yes (raw.githubusercontent.com can be read by a phone app) | $0 | research and ids yes, no published feature on the ranks |
| 12 | Sleeper addresses without documentation | Small status check of own players; projections and ADP | Sunday | unclear | yes | $0 | optional extra that may fail quietly |
| 13 | ESPN addresses without documentation | Official inactive list per game | Sunday 90 minutes before kickoff | no permission found | unknown | $0 | not in the app |
| 14 | Free weekly expert list (part of DynastyProcess) | Line-ups, as a substitute for PlayerProfiler | Thursday yes, Sunday no | personal research copy: low risk; publishing: no | yes | $0 | research only |
| 15 | NFL schedule, spreads and totals (nfldata games.csv) | Byes, kickoff times, expected scoring | Thursday | yes (nflverse; licence of this file not checked) | yes | $0 | keep |
| 16 | Dynasty Dealer trade counts | When do leagues trade | weekly | yes, non-commercial with credit | yes | $0 | nice to have |
| 17 | data-mfl_public (real leagues 2019 to 2021) | Research on trades, picks and bids | research | yes | yes | $0 | done: the lab’s market study rests on it |
| 18 | Underdog best-ball draft files | Research on drafts: every pick with the draft position of that moment | research | aggregates; no licence text found | yes | $0 | research only |
| 19 | MyFantasyLeague API | Real drafts and ADP of other leagues | research | yes, official developer API; detailed terms not read | yes | $0 | later, if the market study is to be renewed |
| 20 | KeepTradeCut | Crowd opinion on dynasty value | none | no program access | by hand | $0 | not used |
| 21 | The Odds API | Live betting lines | Thursday | yes, own key | yes | $0 for 500 credits a month; from $30 | not needed |
| 22 | US National Weather Service, Open-Meteo | Wind on game day | Sunday | yes | yes | $0 | not needed now |
| 23 | College data (CollegeFootballData, sportsdataverse) and combine | Rookies | April | yes | yes | $0 for 1,000 calls a month | not needed |
| 24 | ffverse packages (ffscrapr, ffopportunity, ffsimulator) | Expected points for explanations | research | yes | yes | $0 | optional |
<!-- sources:end -->

**What is inside row 7, nflverse** (read from the files themselves on 2026-12-23; free, CC BY 4.0, renewed the day after the games):

| File | Years | What the lab used | Limits |
|---|---|---|---|
| Player statistics per week | 1999 to 2026 | points in any scoring, targets, carries, passes | return touchdowns are missing from the standard points |
| Snap counts (participation) | 2012 to 2026 | who really played; share of snaps | other player ids than the statistics; no routes run |
| Injury reports with practice days | 2009 to 2026 | chance to play: full 94%, limited 76%, none 53% | the inactives of Sunday morning are not in it |
| Weekly rosters and player status | 2002 to 2026 | who is on which team, reserve lists | week 1 is the first, nothing from the summer |
| Depth charts | 2001 to 2026; per week until 2024, since August 2025 nearly every day with a time stamp | who is next in line | the format changed in 2025 |
| Draft picks; combine | 1980 to 2026; 2000 to 2026 | rookies | |
| Schedule, scores, kickoff times, betting lines | 1999 to 2026 | byes, defences | |
| Contracts | deals signed 1983 to 2026 | "last year of a contract" as a hint for dynasty value | the hint added nothing (E) |

**Transactions of the NFL** (signings, cuts, trades with a date) have no free, dated and licensed file that we found. The weekly roster shows the result a few days later; so does Sleeper's player list.
**Transactions of your leagues** come from Sleeper, finished ones only.

**Draft positions of past years**, legally: Fantasy Football Calculator (free with credit, back to 2007 by its own claim), the MyFantasyLeague interface (real drafts), and Underdog's own
download files. Not KeepTradeCut copies. **Contracts** come with nflverse; the last year of a contract said nothing about a player's value (E). **Declined offers, trade notes and past injury status** exist nowhere.

## 2. PlayerProfiler

### What it offers
- Weekly, season, dynasty and rookie lists, a draft kit, a data table, dynasty tools with league connection (claims;
  [rankings](https://www.playerprofiler.com/fantasy-football-rankings/), [dynasty tools](https://www.playerprofiler.com/dynasty-league-rankings/), excerpts).
- "One-click spreadsheet downloads" of the rankings and exports of the data table (claims; same page and [stats](https://www.playerprofiler.com/fantasy-football-stats/), excerpts).
  I found no public programming interface.
- [Definitions](https://www.playerprofiler.com/terms-glossary/) (excerpt): Breakout Age = age at the first season with 20% of the team's receiving production for receivers, 15% for
  backs and tight ends. Speed Score = weight x 200 / 40-yard time to the fourth power. Lifetime Value = expected points above replacement for the rest of the
  career. So Lifetime Value already contains age and prospect data: do not add them again.
- **Prices disagree.** The [membership page](https://www.playerprofiler.com/membership-account/membership-levels/) says All-In $40 "per season, through January 31, 2027". The
  [checkout page](https://www.playerprofiler.com/membership-account/membership-checkout/) says $135 plus tax a year, renewed on **1 February**, no refunds (excerpts). Which plan the owner has is not discussed here.

### What it is good for here
| Use | Verdict | Evidence |
|---|---|---|
| Your reference list in one place, half-PPR, Superflex with TE premium | yes | already arrives; you know and like it |
| Finding trade candidates where it disagrees with the market | yes, as a reason to look | an own opinion deserves about 24% [17, 28] of the weight (REAL, D, measured on point projections) |
| Weekly line-ups | little | expert ranks were worth 0.00 wins over what managers do anyway (REAL, R2) |
| Rookie metrics | no | nothing beyond NFL draft position: -0.003 [-0.017, 0.012] (REAL, C; rebuilt metrics, not its own scores) |

**Not testable:** its own published lists and scores. I found no dated copies that may be used. Your own dated files can answer it later; the lab did not open them. Public accuracy tables are mixed: its experts were 28th and 94th in [FantasyPros' 2024 draft contest](https://www.fantasypros.com/nfl/accuracy/draft.php?year=2024), and one was
listed 83rd (draft 2025) and 5th (weekly 2026 to the end of September) by [LeagueLogs](https://leaguelogs.com/guides/fantasy-football-expert-accuracy-2026) (excerpts).

### Terms, and how to handle the files
That is between the owner and the provider. The lab's notes on it went to the owner directly. Two rules matter for this repository: no row of these files ever belongs here, on
the published site or in a picture, and nobody widens the existing job. Keep the hand import (Setup, file button) as the first substitute. It takes one file at a time today; let it take
several. An iPhone web app cannot receive files from the share menu ([web platform status](https://web-platform-dx.github.io/web-features-explorer/features/app-share-targets/)).

### The exact test on the desktop
```bash
node research/ffcc-2027/j-data/pp_dated.mjs <private rankings repository> /private/pp.csv     # every committed file with its date
python3 -W ignore research/ffcc-2027/j-data/pp_test.py --dated /private/pp.csv                # prints totals only
```
It asks two questions about active, startable players of one position (weekly), and two about players of one position within 5% of the same market price (dynasty).

| Question | Rule, fixed now |
|---|---|
| Tie-breaker: the free list has two players at most 3 places apart. Did PlayerProfiler's favourite score more? | Lower limit above 50%: it breaks ties in the app. Otherwise it is shown without weight |
| Dispute: the two lists disagree on the order. Who was right? | Upper limit below 50%: follow the free list |
| Dynasty: did its favourite gain more value in 6 months? | One start date is one observation. No verdict before several years |
| Dynasty: did its favourite score more in the next 12 months? | Same. The mark to beat is 58%, what the free season list reaches |

**The test works.** I ran it on opinions whose quality is known (REAL, 101 weeks 2021 to 2026, 30 start dates; intervals resample weeks or league years):

| Opinion | Judged against | Tie-breaker right | Dispute right | Weeks needed to see 53% |
|---|---|---|---|---|
| Last expert list before the Sunday games | Thursday list | **54.3% [53.8, 54.7]** | 58.0% [56.5, 59.4] | 6 |
| Average of the last 4 games | Sunday list | 49.9% [49.1, 50.6] | 40.5% [39.7, 41.4] | 13 |
| Random | Sunday list | 50.4% [49.8, 51.1] | 34.7% [33.9, 35.4] | 10 |

| At equal dynasty price, same position | More value after 6 months | More points in 12 months |
|---|---|---|
| Season favourite of the experts | 50.4% [45.6, 54.3] | **58.4% [55.4, 61.2]**, +21 points [15, 28] |
| Younger player | **57.4% [54.4, 61.6]** | 45.3% [42.9, 47.9], -13 points [-17, -8] |
| Random | 49.8% [47.9, 51.3] | 51.5% [48.3, 53.8] |

What this means:
- Three days of news make a list right in 54% of coin flips. That is the size of a real edge. Expect no more from any list.
- A sensible-looking opinion (recent form) is worth nothing as a tie-breaker. PlayerProfiler's could be too. That is why it has to earn its weight.
- My dynasty numbers confirm workstream B with separate code: the season favourite brings points, the younger player brings value.
- The whole path also ran on two made-up PlayerProfiler files for 2026 (SYNTHETIC): "adds something" for a good opinion, "no difference" for a useless one.
- Three weeks of real 2026 files only show whether names match. A verdict comes after the 2027 regular season.

## 3. Sunday morning

Facts:
- Teams name their inactive players about 90 minutes before kickoff: 8:30 Pacific for the early games ([Fantasy Alarm](https://www.fantasyalarm.com/nfl/inactives?season=42&week=13), excerpt; the league's own rule page was not found).
- No free official feed was found.
- The app loads Sleeper's player list at most once a day, so on Sunday it can show a status from the night before (defect A3-30).
- Of the times your lists arrive on Sunday, only the last one comes after the early inactive lists. Whether the provider has updated by then is unknown.
- What it is worth (REAL, workstream E, Superflex): one look before the early games +0.35 points a week [0.19, 0.52], a look before every window +0.51 [0.29, 0.74], with late
  games in the FLEX +0.53 [0.30, 0.76]. It matters in about one week in twelve, and then it brings 6.6 points.

| Step | Source | Allowed | If it fails |
|---|---|---|---|
| 1. Saturday evening | AutoSub in the [Sleeper app](https://support.sleeper.com/en/articles/9731991-how-does-player-autosubs-work) for every starter in doubt (excerpt). `scratchPlan` in `i-weekly/` names the substitute | yes; your league must have it turned on | step 2 |
| 2. 8:35 Pacific | Sleeper's player list: make this the one load of the day | yes, own advice is once a day | step 3 |
| 3. 8:35 Pacific | Sleeper's small address per player, for your own starters | not documented, may vanish | step 4 |
| 4. | The app says **"Not checked since the inactive lists came out. Look in Sleeper before kickoff."** and opens Sleeper | yes | AutoSub from step 1 |
| 5. Late games | a second load at noon Pacific, only if you have a starter left | more than Sleeper's advice; 2.6 MB | step 4 |

Who can do the check:

| | PC off | Phone closed | Weak point |
|---|---|---|---|
| AutoSub in Sleeper | works | works | league setting, set by hand |
| Alert job on GitHub (exists for waivers, switched off today) | works | works | **do not count on it:** of the starts planned for the old job one in ten happened, so a run falls between the lists and kickoff on about half of the Sundays (REAL, L) |
| The app | works | no | you must open it |
| PC job | no | works | brings a ranking file, not a status |

The rule is code: `sitOutState` in `ladder.mjs`. My first version was too trusting. The review of data reliability fooled it nine times (a starter still questionable, a long or unknown
status word, a missing kickoff time, half a player list, an answer from a cache, a wrong clock). Now good news needs all of this: the load came after the lists, the newest player news inside the
answer did too, every own starter is in it with a word the code knows, nobody is still questionable, and the time of day comes from a server. Everything else is "unknown" (tested).

**Open question: does Sleeper mark late absences in time?** One developer found in October 2026 that Sleeper never sets the status "Inactive"
([pull request](https://github.com/gtonic/nfl_mcp/pull/271), read directly). If that is right, injured players show "Out", but healthy players left out show nothing (my reading). I first wrote that one Sunday settles it. That was wrong: of about 63 absent
players a week 28% are out by Friday and 60% have no injury mark at all. Only about 7 a week are questionable on Friday and then sit out, and only those test the check (REAL, `review/5/sunday_test_power.py`). Run on the desktop on every game Sunday:
```bash
node research/ffcc-2027/j-data/sunday_check.mjs collect /private/sunday 08:15 08:36 08:50 09:10 09:30 09:50
node research/ffcc-2027/j-data/sunday_check.mjs report /private/sunday /private/inactives.csv
```
The script counts only players who were questionable before the lists came out. "In time" needs a share marked 45 minutes before kickoff that is at least 90% with 95% confidence: 29 cases without a miss,
about four Sundays, or about eight if a few are missed. Until then AutoSubs are the first line and the app only says what Sleeper lists.

**ESPN** has a list per game that was complete for all 30 teams of one week, but checked only after the games (same pull request). No permission was found and it is
undocumented. Not for the app.

**Rankings on Sunday.** Take what you have. The newest file you have, otherwise Thursday's file with absent players removed. The difference between
Thursday and Sunday morning decides few line-ups: this week's list promised less than 1 point over the season list in 78% [75, 80] of team-weeks (REAL).

## 4. The free weekly expert archive

- The rankings are FantasyPros'. Its [terms](https://www.fantasypros.com/about/legal/) (excerpt): "Except for a single copy made for personal use only, you may not copy, reproduce, modify, republish,
  upload, post, transmit, or distribute any documents or information from this site ... without prior written permission".
- [dynastyprocess/data](https://github.com/dynastyprocess/data) republishes them. I read its README and licence file directly: GPL-3.0, a job named "Scrape FantasyPros", no word about a permission.
  A licence for the repository cannot give away rights that belong to FantasyPros. Whether an agreement exists is unknown.
- **So:** a private copy for research is low risk. Publishing the ranks, or an app feature built on them, is not covered by anything we found. This repository holds only totals.
- The clean way is the [FantasyPros API](https://support.fantasypros.com/hc/en-us/articles/49749297704475-How-do-I-request-access-to-the-FantasyPros-API) (excerpt): a free key for personal, non-commercial,
  non-production use. A personal app in daily use needs the HOF plan, [$8.99 a month](https://www.fantasypros.com/premium/plans/) paid yearly. That is over your $5 limit and buys almost no wins.
- It ends on 31 December. The last two weeks of the 2026 season get no new list.

When does a new copy arrive on Sundays? (REAL, commit times, New York)

| Season | 2021 | 2022 | 2023 | 2024 | 2025 | 2026 |
|---|---|---|---|---|---|---|
| Sundays with a copy between 6:00 and 12:54 | 18 of 18 | 18 of 18 | 17 of 18 | 16 of 18 | 17 of 18 | **2 of 15** |
| Sundays with a copy after 11:30, when inactives are known | 0 | 0 | 0 | 0 | 0 | 0 |

The lab's "Sunday list" is therefore an 8 a.m. list without the inactive players, and in 2026 mostly a 4 a.m. list.

## 5. Prices from real trades

| | FantasyCalc | Dynasty Dealer | Stats Guy Fantasy | KeepTradeCut |
|---|---|---|---|---|
| Built from | real trades | real Sleeper trades of 30 days, votes up to 10% | real trades, recent ones count more (claim: 12.6 million) | votes |
| Your format | TE premium setting exists (`tep`) | Superflex, 0.5 TE premium | settings for TE premium | not checked |
| Season price | yes, `redraftValue` | yes | yes | not checked |
| Past dates | no, only a 30-day trend | none offered | **claim**: since August 2022 on one page, since 2025-09-01 on another | not checked |
| Terms | free with a visible link | free with a visible link; terms page not readable | free for own apps and analyses, no wholesale copies | no program access |
| Who runs it | not checked | one named person | operator not named | not checked |
| Sources | [terms](https://fantasycalc.com/terms-of-usage) (excerpt) | [issue by the operator](https://github.com/ebrown-32/LeaguePulse/issues/169) (direct) | [docs](https://statsguyfantasy.com/developers/docs), [terms](https://statsguyfantasy.com/terms) (excerpts) | [terms](https://keeptradecut.com/terms-and-conditions) (excerpt) |

**How good is Dynasty Dealer?** Another project stores a daily public copy. REAL, 111 days from 31 August to 22 December 2026, against the expert Superflex list:
- It is real and alive: 964 players, last value one day old. Top 200: rank correlation 0.92, top 100 overlap 94%.
- When the two disagree, the experts move 21% [14, 31] of the gap toward the trade price in four weeks. The trade price moves 11% [1, 21] toward the experts.
- With the gap measured a week earlier, which removes one-day slips, 11% [5, 18] and 8% [-3, 17] are left. So trade prices lead a little. One season, one source.
- It is calm: the median top-200 value moves 0.8% a day and 7.5% in 28 days.

**The app's use of FantasyCalc breaks its credit rule today.** It names FantasyCalc without a link. The terms want a visible link in the first HTML, without JavaScript.

**One minute on the desktop.** Open these addresses and look at the dates and values:
```
https://api.statsguyfantasy.com/api/v1/rankings?format=sf_dynasty&limit=5&date=2022-09-01
https://api.statsguyfantasy.com/api/v1/rankings?format=sf_dynasty&limit=5&date=2025-09-10
https://api.statsguyfantasy.com/api/v1/rankings?format=sf_dynasty&limit=5
https://www.dynastydealer.com/api/player-values
```
Different values on the first two dates prove the history. The header `access-control-allow-origin` tells whether the phone may read it. How sure I am: Dynasty Dealer
works as described, high. Stats Guy exists and answers with today's date, high (several public projects use it). Its history before September 2025, low.

**Newer licensed histories of single trades after 2021: none found.** Closest: [weekly trade counts](https://github.com/elliotpollaro/dynasty-trade-activity) without prices (CC BY-NC 4.0, 2.4 million trades since
March 2026, read directly), and Underdog's draft files for 2023 and 2025 to 2026 (no licence text found). Copied KeepTradeCut histories on GitHub must not be used.

## 6. A plan that keeps working without PlayerProfiler

`chooseList` in `ladder.mjs` picks the first usable list and writes the label. The label always names the substitute, the reason and the measured cost.

| Use | Order | Never |
|---|---|---|
| Line-ups | PlayerProfiler of this week, free list of this week (private use), season list with absent players and byes removed, last week's list with gaps filled, last four games | last week's list as it is |
| Dynasty value | PlayerProfiler within the limit below, FantasyCalc, second price from real trades | a list over the limit without its age |
| Rookies | NFL draft position and market price; PlayerProfiler only to break ties | college metrics as a reason of their own |
| Redraft draft | expert draft list of this week, PlayerProfiler season list, draft position | a list older than 7 days in August |

Example of a label: "season list, absent players and byes removed, 2 days old. Substitute: PlayerProfiler, this week is for week 4. Costs about 0.3 to 0.4 points a week."

**What a substitute costs in line-ups** (REAL, 82 weeks 2021 to 2026, 24,600 team-weeks per roster size, absent players removed, points per week lost against this week's list):

| List used | 22-player roster | 15-player roster |
|---|---|---|
| Season list of this week | 0.4 [0.3, 0.6] | 0.3 [0.2, 0.5] |
| Last week's list, gaps filled | 1.4 [1.2, 1.6] | 1.1 [1.0, 1.3] |
| Expected points, last four games | 2.0 [1.6, 2.4] | 1.5 [1.1, 1.8] |
| Dynasty list | 2.6 [2.0, 3.1] | 2.0 [1.6, 2.4] |
| Points, last four games | 2.7 [2.3, 3.1] | 1.7 [1.4, 2.1] |
| Last week's list as it is | **6.0 [5.5, 6.5]** | **5.0 [4.6, 5.5]** |

**How fast a dynasty list ages** (REAL, expert Superflex list 2020 to 2026; share of the top 200 that moved 12 or more places):

| Time of year | 7 days | 14 days | 28 days | 56 days | Limit in the app |
|---|---|---|---|---|---|
| September to December | 23% [17, 28] | 28% [24, 32] | 35% [32, 39] | 46% [42, 50] | 7 days |
| January, February | 22% [17, 28] | 30% [26, 33] | 38% [35, 41] | 51% [48, 54] | 7 days |
| March to mid-April | 9% [5, 17] | 16% [10, 24] | 27% [22, 34] | 42% [38, 46] | 14 days |
| Mid-April to May | 8% [5, 11] | 13% [10, 17] | 24% [22, 27] | 35% [32, 38] | 14 days; new list after the NFL Draft |
| June to August | 2% [1, 3] | 4% [2, 5] | 7% [5, 9] | 17% [15, 19] | 28 days |

The limits hold for PlayerProfiler only as long as its list moves like the experts' list. Your dated files will show that within months.

## 7. What to save now

| Cannot be rebuilt later | How to save it |
|---|---|
| PlayerProfiler files as they were on the day | your private repository does it already |
| What the app advised, what you did, and with which files | store commit number and checksums in the decision |
| Offers you sent and offers that were declined (Sleeper shows completed trades only) | one tap in the app |
| Prices by format and day | one small file a week: FantasyCalc with season price, Dynasty Dealer if its terms allow |
| Injured reserve and taxi squad, status on Sunday morning | with every league state |

Can be rebuilt: NFL statistics, expert lists, dated depth charts, completed trades and line-ups while Sleeper's interface stays open.

**Design.** The private repository is the archive: dated, checked by hash, without duplicates. "The file of 14 October" is one query, on the PC (`git-asof.mjs`) and on the phone
(GitHub's commit list with `until=`; tried on this repository). Rules: never squash, never force-push, keep everything.
`archive.mjs` is for the phone's own decision log and as a check: chained entries, one file per content, format number, repair from a copy.
**Size** (SYNTHETIC activity, ASSUMED rates, five leagues, one year): 5,194 entries, 7.0 MB, 6.2 MB as a git repository with 365 commits. Thinning saves 2 MB and is not worth it.

**Does it survive?** The earlier prototype failed all eleven cases. The new one passes them (29 tests):

| Case | Before | Now |
|---|---|---|
| Program killed while writing (12 kills at different moments) | crash, never repaired | no damage |
| Content half written or damaged | crash | reported, older version used, repaired by the next save or from a copy |
| One damaged log line | archive did not open | line set aside, the rest is read |
| Last line without line break | entry lost | completed |
| Duplicate lines, ten saves at once, two programs | up to 9 false or real errors | none |
| Newer or older format | crash | newer is refused with a reason, older is converted |
| Old data imported at once, then thinned | 19 of 20 versions deleted | kept by their own date |
| Clock one year ahead | later saves invisible | refused loudly, or the server's date is used |

## 8. What did not work or did not help
- Mixing the season list with recent form: +0.02 points [-0.14, 0.28]. Nothing.
- Recent form as a tie-breaker: 49.9%. Nothing.
- Counting on the free weekly list on Sunday morning: too late since 2026.
- Finding dated PlayerProfiler lists outside your files: none that may be used.
- Finding a public licensed trade history after 2021: none.

## 9. Corrected in this pass
- Ageing of dynasty lists used a series whose method changes in May 2021. Now the raw Superflex list. After 28 days 27% [23, 33] of the top 200 have moved, not 24%.
- The simulated rosters shared random numbers with other parts, so small costs moved between runs. Own stream and five times as many rosters now.
- The PlayerProfiler test first asked for a free list from Sunday morning. That exists on 2 Sundays of 2026 only, so the test would have starved. Now it takes the last list before kickoff.
- Weekly pages rank for full PPR, points are half PPR. This handicap is the same for all lists compared.

## 10. Could not be checked
- The pages of PlayerProfiler, Sleeper, FantasyPros, FantasyCalc, Stats Guy and ESPN could not be opened from here. Prices and terms rest on search excerpts. Open them once before you rely on them.
- How early Sleeper marks absent players. How often PlayerProfiler updates on Sunday. Whether phones may read Stats Guy.
- Sleeper's [general terms](https://support.sleeper.com/en/articles/5486620-general-terms-of-use), 12.3, forbid access without approval, while its [API page](https://docs.sleeper.com/) allows non-commercial use (excerpts). A small platform risk for the whole app. Saving league states is the answer.

## 11. Confidence
High: costs of substitutes, archive behaviour, the late free list, FantasyPros' ownership. Medium: age limits (experts stand in for PlayerProfiler), Dynasty Dealer (one season).
Low: anything about PlayerProfiler's quality, Stats Guy's history, Sleeper's speed on Sunday.

## 12. Capabilities

| Capability | Class | Why |
|---|---|---|
| Hand import of PlayerProfiler files on the phone, several at once | Ready for production integration review | exists for one file, works with the PC off |
| Automatic loading of the reference list | Requires an owner decision | see the private notes |
| Extra weight for PlayerProfiler in advice | Blocked by data availability | needs about 13 weeks of dated files |
| Test of PlayerProfiler with dated files (`pp_dated.mjs`, `pp_test.py`) | Promising but requires further validation | right on opinions of known quality, not yet run on a real file |
| Source order with label, age limit and cost (`chooseList`) | Ready for production integration review | tested; costs REAL with a stand-in |
| Sunday state that never says "clear" without a late check (`sitOutState`) | Ready for production integration review | tested; closes the silent part of defect A3-30 |
| Sleeper status as the Sunday trigger | Promising but requires further validation | speed unknown, one-Sunday check ready |
| Sunday check in the alert job on GitHub | Not recommended | one planned start in ten happened; AutoSubs and two alarms do the job |
| AutoSub plan on Saturday | Requires an owner decision | works with everything off, needs the league setting |
| FantasyCalc season price, TE premium setting and proper link | Ready for production integration review | free, same call as today |
| Second price from Dynasty Dealer | Promising but requires further validation | 111 days, small lead over the experts |
| Dated prices from Stats Guy | Promising but requires further validation | pages disagree, one-minute check |
| Private repository as archive, commit number in every decision | Ready for production integration review | exists, query tried |
| `archive.mjs` for the decision log on the phone | Promising but requires further validation | 29 tests in Node, not tried in the phone's storage |
| Daily save of league states and prices while the PC is off | Requires an owner decision | a scheduled job in the private repository; touches Sleeper's terms |
| FantasyPros API | Requires an owner decision | clean, but over the $5 limit for daily use |
| Free weekly expert list inside the app | Not recommended | terms, full PPR, late on Sundays |
| ESPN addresses without documentation | Not recommended | no permission found, timing unknown |
| Betting lines, weather, college data | Not recommended | own weekly models and college metrics added nothing in the lab's tests |

## 13. Reproduce
From the repository root, data from `shared/py/fetch_data.sh`:
```bash
node --test research/ffcc-2027/j-data/*.test.mjs research/ffcc-2027/j-data/archive/*.test.mjs
python3 research/ffcc-2027/j-data/test_pp_test.py
python3 -W ignore research/ffcc-2027/j-data/coverage_check.py
python3 -W ignore research/ffcc-2027/j-data/staleness.py
python3 -W ignore research/ffcc-2027/e-models/weekly/extract_weekly_history.py     # writes /tmp/weekly, outside the repository
python3 -W ignore research/ffcc-2027/j-data/pp_test.py --yardstick
python3 -W ignore research/ffcc-2027/j-data/free_list_timing.py
FFCC_DD=<clone> python3 -W ignore research/ffcc-2027/j-data/price_sources.py       # clone command in the file
node research/ffcc-2027/j-data/archive/season_size.mjs --git; node research/ffcc-2027/j-data/archive/demo.mjs
python3 research/ffcc-2027/j-data/sources_table.py --check
```
