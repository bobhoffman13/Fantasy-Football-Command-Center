# J. Data sources, PlayerProfiler strategy, and what to save now

Checked on 2026-12-22. REAL = measured on real files. SYNTHETIC = invented rows. ASSUMED = my judgement. `sources.json` has every field for all 31 sources.

## 1. What should change what we build

1. **Injury news is worth more than a fresher ranking file, and the app can be a day late with it.** Acting on the final injury report is worth 1.2 to 1.3 points
   per team-week, and the inactive list on game day another 0.9 (REAL). Having this week's expert file instead of a current season-long list is worth 0.1 to 0.6.
   The app keeps Sleeper's player map, which carries injury status, for 24 hours, and nothing forces a refresh (`js/api/sleeper.js:168-185`, `PLAYERS_CACHE_MS`).
2. **An old weekly file is the worst fallback, and it is what the app uses.** On a week mismatch the app warns but still ranks with the old file, with
   unlisted players last (`js/lib/lineup.js:43-46`, `js/views/lineupview.js:127-138`). That costs 5.0 to 6.0 points per team-week, mostly because players
   missing from the old file (back from a bye or an injury) get benched. Filling the gaps from a season list cuts the loss to 1.1 to 1.4.
3. **The app cannot tell "unchanged" from "not checked".** The sync manifest changes only when content changes, so a dead download job looks like quiet rankings.
4. **FantasyCalc has published terms (effective 2026-10-10).** Free below 1,000 monthly users, with a visible credit and link, and at most one refresh per
   three hours. The app has no link, and its cache lives in memory only, so every restart downloads again. Both are small fixes.
5. **KeepTradeCut data is off limits for the app.** Its FAQ rules out scraping and using its full values in tools. Look at it by hand.
6. **Sleeper documents no bye week.** The app reads `bye_week` (`js/lib/players.js:89`), so bye detection cannot work from Sleeper. The free schedule file
   gives it: 32 of 32 teams have exactly one bye in 2026 (REAL).
7. **Free college data is good enough for rookie work, with one trap.** 91 to 98% of drafted skill players since 2019 link by id. Targets for 2021 to 2024 are incomplete.
8. **Most league history can be rebuilt from Sleeper later. Your own opinions, offers and reasons cannot.** Section 7 sets the order.

## 2. PlayerProfiler: products, terms, risk

**Products (public pages).** Rankings: dynasty, rookie, seasonal and weekly projections. Data Analysis: more than 300 metric categories with a report builder and
one-click export to Excel, Python or R; the page credits SportsDataIO and FTN Data as partners. No API or feed is mentioned anywhere I read, and no archive of past
rankings. Prices are unclear: search snippets show the all-in plan at both $40 (through 31 January 2027) and $135 (2026 season). I did not open account or checkout pages.

**Terms of Use** (page states 18 September 2023; read today; lay reading, not legal advice):

| Clause | Meaning for us |
|---|---|
| (ii), (iv) | No copying or capturing content, and no scraping or anything like it to collect or reuse it. No exception is written for personal use or for the site's own downloads |
| (iii), (v) | No separate content service, no republishing, no sharing. Anything shown to others needs a credit and, in practice, permission |
| (vi) | Do not expose the login |
| (vii) | Annual plans renew on 1 February, no refund |

**Risk of the existing downloader, plainly.** It signs in with a script and presses the site's download button. The files are the owner's own and stay private, but the
terms contain no exception that covers this. The provider could treat it as a breach and close the account without a refund. The owner approved it knowing this. Recommendations:
- Do not extend it: no new pages, no higher frequency, no second account, no run in the cloud.
- **Ask for permission or a feed.** Draft, for the owner to send through the site's contact page (the terms page names no address):
  > I am a paying subscriber and use your rankings in a private tool for my own leagues. May I download my own weekly and dynasty ranking files automatically,
  > about once a day in season, for personal use only and never shared? If you offer a feed or an official export for this, I would rather use that.
- **Permitted alternative that works today: a reminder plus the site's own download button.** Two taps on the phone, then *Setup, Weekly rankings*. Because the season
  list is almost as good (section 5), a missed reminder costs little if injuries are handled.
- **No provider export belongs in a public repository, test fixtures included.** The smoke test already generates synthetic files with the same columns. (Current state reported to the PI directly.)
- Before 1 February: export by hand whatever you want to keep. Access may end with the subscription.

## 3. Sleeper: what it gives and what it does not

Official documentation read today: 18 read-only endpoints, no login, free for non-commercial use, under 1,000 calls a minute, full player map (about 5 MB) at most once a day.

| Question | Answer | Basis |
|---|---|---|
| Failed waiver claims | Visible after processing, with bid and a reason note. The open-source client ffscrapr turns them into rows | docs comment + client source; not re-tested live |
| Who proposed and who accepted a trade | `creator`, `consenter_ids` on completed trades | docs |
| Pending or rejected trades | Not mentioned | docs |
| Bye weeks, ADP, projections, stats | Not mentioned. Stats and projections were documented once and are gone | docs, client changelog |
| Past injury status, settings, taxi and IR use | Only the current state exists | docs |

Suspected defect for the audit: `js/views/overview.js:52-61` lists a transaction's adds without checking `status`, so failed claims may be shown as if they happened. Needs one live response to confirm.

## 4. Source inventory

| Source | Use for | Real coverage | Licence | Verdict |
|---|---|---|---|---|
| PlayerProfiler rankings | the owner's opinion | private copies since Dec 2026 | subscription, see section 2 | primary |
| Sleeper API | league facts, injury status | live | non-commercial | primary |
| nflverse stats | backtests | 1999 to 2026 week 15 | CC BY 4.0 | primary |
| nflverse schedule and lines | byes, implied totals | 7,548 games; spread and total complete since 1999; last line only | CC BY 4.0 | primary |
| nflverse draft picks | rookie value | 12,927 picks, 1980 to 2026 | CC BY 4.0 | primary |
| DynastyProcess id map | joining sources | Sleeper id for 98% of skill players since 2018 | GPL-3 repository | primary |
| Snap counts | role | 2013 to 2026 (the 2012 file is empty) | CC BY 4.0 | use |
| Depth charts | role, own news wire | weekly 2001 to 2024, dated daily since Aug 2025 | CC BY 4.0 | use |
| ffopportunity | free projection fallback | 2006 to 2026 week 15 | GPL-3+ package | use |
| College production (SportsDataverse) | rookies | 2004 on; 2017 to 2026 checked | CC BY 4.0, private research free | use |
| FantasyCalc | market price | live, every 3 hours | own terms: credit, link, 3-hour cache | use after two fixes |
| Injury reports | injury models | 2009 to 2026, one row per week | CC BY 4.0 | with care |
| Participation | off-season research | 2016 to 2025, after the season only | CC BY-SA 4.0 | with care |
| Combine | rookies | since 2000, thinning out | CC BY 4.0 | with care |
| DynastyProcess values | dated value history | 351 versions since 2019 | GPL-3 repository, FantasyPros content | with care |
| FantasyPros consensus archive | backtests | 378 dates since 2019 | FantasyPros' terms apply | research only |
| FTN charting, Next Gen Stats, contracts | detail | 2022 on; 2016 on; 54,343 contracts | CC BY-SA 4.0; CC BY 4.0 | optional |
| ADP: MyFantasyLeague, Fantasy Football Calculator | draft rooms | year is a parameter in both; not called | not checked | check terms first |
| FantasyPros API | licensed consensus and news | not called | personal key from $8.99 a month, billed yearly | owner decision, above $5 |
| KeepTradeCut | manual look | crowd votes, plus trades since May 2026 | no API, no scraping, no reuse | avoid |

**What the market values really are.** DynastyProcess is a fixed curve over expert ranks: value = 10376 x exp(-0.02343 x rank), R2 0.998 (REAL). No trade is involved.
KeepTradeCut is crowd votes, and since 1 May 2026 also a trade-based set and a blend. FantasyCalc is built from about 8.9 million real trades.
One comparison on 3,003 trades judged by Reddit readers found FantasyCalc right in 82% of the calls it made and KeepTradeCut in 57%. A competitor ran it and
opinion was the yardstick, so it supports only a mild preference for trade-based values.

## 5. Traps found by measuring (REAL)

| Trap | Measured |
|---|---|
| Injury time stamps ended | The time column is gone since 2025, and there is one row per player and week. "What was known on Wednesday" cannot be rebuilt |
| Expert archive is thin at the edges | 17 of 122 regular weeks have no weekly consensus: week 1 in 5 of 7 seasons and every week 18 (2021 to 2025) |
| Value history has holes | 85, 35, 33, 21 and 62 days since 2021. The last one (27 Feb to 30 Apr 2026) covers the whole run-up to the NFL draft |
| College targets are incomplete | Receptions per target 0.66 to 0.68 up to 2020, then 0.74, 0.77, 0.79 and 0.88 in 2021 to 2024, 0.65 since. Do not use target share from those years |
| Combine is fading | 40 time for 99% of skill players in 2015, 63% in 2026; three-cone 71% to 14%. A public hand-made file with pro days reaches 78% and 38% of a somewhat longer list, but has no licence |
| No current participation | No 2026 file. The last update was 10 February 2026 |
| Next Gen Stats skip small roles | About 72 receivers a week, so breakouts are missing early |
| Lines have no history | One spread per game, overwritten. Two weeks ahead are filled |

## 6. PlayerProfiler first, with evidence for the fallbacks

The lab has no PlayerProfiler history, so FantasyPros consensus stands in for a good expert file. Rosters are dealt from real players in 82 real weeks (2021 to 2026),
lineups are QB, 2 RB, 3 WR, TE, FLEX, SUPERFLEX, half-PPR. Rank-to-points curves use earlier seasons only. Intervals resample the 6 seasons, so read them as rough.

One point per team-week is about one percentage point of win chance (ASSUMED, from a typical 35-point spread of margins). So all of this is small, and the order matters more than the decimals.

**Points lost per team-week against this week's file, everyone who did not play removed in every row (4,920 team-weeks per column):**

| Used instead | 22-man rosters | 15-man rosters |
|---|---|---|
| This week's season-long expert list | 0.6 [0.4, 0.8] | 0.1 [0.1, 0.2] |
| The same, blended with expected points | 0.6 [0.3, 0.8] | 0.2 [0.1, 0.3] |
| Last week's file, gaps filled from the season list | 1.4 [1.1, 1.8] | 1.1 [0.9, 1.3] |
| Expected points of the last 4 games (free data) | 2.1 [1.7, 2.5] | 1.4 [1.1, 1.7] |
| Expert dynasty list | 2.5 [2.0, 3.1] | 1.8 [1.6, 2.1] |
| **Last week's file as the app uses it now** | **6.0 [5.5, 6.5]** | **5.0 [4.4, 5.6]** |

Dealing rosters by past points instead of the expert list gives the same order (sensitivity run in `results/staleness.json`).
In 75 to 81% of team-weeks this week's file changes the lineup by less than one projected point; in 2 to 6% by three or more.

**Points gained per team-week by checking injuries** (same file, same rosters, 4,920 team-weeks per column):

| Step | 22-man rosters | 15-man rosters |
|---|---|---|
| Final injury report: drop Out, Doubtful and players off the active roster | +1.2 [0.9, 1.5] | +1.3 [1.1, 1.6] |
| Then the game-day inactive list | +0.9 [0.8, 1.1] | +0.9 [0.8, 1.0] |
| Then perfect knowledge of who records nothing (not achievable) | +0.6 [0.4, 0.8] | +0.4 [0.3, 0.6] |

**How fast dynasty opinion ages** (top 200 superflex, share that moved 12 or more places, 7 seasons):

| File age | 7 days | 14 | 28 | 56 | 91 | 182 |
|---|---|---|---|---|---|---|
| Moved a full round | 11% | 16% | 24% | 34% | 45% | 65% |

After 28 days: 33% in season, 30% in January and February, 29% from March to mid-April, 34% around the NFL draft (wide interval, 19 to 58%), but only 6% from June to August.

**Rules**

1. PlayerProfiler is the opinion. A fallback never overwrites it and is never blended in silently.
2. Weekly order: this week's file; else the owner's current season-long PlayerProfiler list; else last week's file with gaps filled; else the free estimate from
   expected points; else the dynasty list. The third step is what the app should do instead of its present behaviour.
3. Dynasty: fresh up to 14 days, ageing to 42, old after that. Double both limits from June to August.
4. Two clocks on every source: "checked" and "changed". Only "checked" decides whether a source is alive. This needs one extra field in the sync manifest and no extra download.
5. Labels say what it is: `PlayerProfiler, Sunday 8:15`, `PlayerProfiler, 9 days old`, `Estimate from public stats, not PlayerProfiler`.
6. Injury sweep first: take the one allowed player-map download when it matters. On game days that is after the inactive lists, about 90 minutes before kickoff (general knowledge, not checked).
7. Flag an opinion that is older than the news. When a running back becomes a listed starter, experts move him up five or more places at their next update in 62% of cases
   (34 events, `../m-competitive/REPORT.md`). At other positions it is 29 to 43%, so flag running backs first.
8. Showing a fallback on PlayerProfiler's value scale needs a rank-to-value mapping from the last overlap. Untested here, because no such file is available to the lab.

## 7. Save now

"Rebuild?" says whether it can be recovered later. Sizes are measured on a SYNTHETIC season with ASSUMED, high activity.

| Order | What | Why | How often | Rebuild? | Size a season |
|---|---|---|---|---|---|
| 1 | Advice given, options, inputs used, what the owner did and why | Nothing else can show whether the app helps | every decision, shown or not | no | 0.24 MB |
| 1 | Trade offers sent, received and declined, and the owner's limit price | Sleeper's API does not expose them. One tap: accepted, declined, countered | every offer | no | under 0.05 MB (ASSUMED) |
| 1 | PlayerProfiler files with check time | No public archive. The private data repository already keeps every changed weekly and dynasty file; never squash or force-push it. Add season-long and rookie lists by hand | on change | no | 1.5 MB |
| 2 | Injury, practice and depth status of about 700 players | The public record keeps one row a week without a time | daily, three times on Sunday if allowed, else once at the right hour | no | 0.7 MB |
| 2 | League settings, taxi, IR, FAAB left, waiver order | Sleeper shows only today's state. Also catches a mid-season rule change | daily check, stored on change | no | 1.2 MB with rosters |
| 2 | Market values on the day | Needed to test whether PlayerProfiler moves before the market | weekly, for 3 formats | partly (DynastyProcess has holes) | 0.25 MB |
| 3 | Lines, totals, weather at decision time | Public file keeps the last line only | Thursday and Sunday | no | 0.01 MB |
| 3 | Transactions with failed claims and bids, pick ownership | Cheap insurance. Sleeper still serves past weeks, but has withdrawn endpoints before | daily | yes, today | 1.0 MB |

Two warnings. Storing FantasyCalc history is not covered by the terms text I could see: read the page or ask first. And opponents are real people: store roster numbers, keep names in one separate record that can be deleted.

**Do not bother saving:** stats, snaps, depth charts (nflverse has kept daily versions since August 2025), rosters, contracts, FTN, Next Gen Stats, draft picks, the expert archive. All can be downloaded again.

## 8. Archive design

`archive/archive.mjs` (core, runs in the browser and in Node), `fs-backend.mjs` (files), `archive.test.mjs` (14 tests), `demo.mjs`, `season_size.mjs`.

**Rules.** Append only. Content is stored once under its SHA-256. `at` is the moment we saw the data and is the only time used for "what did we know then".
Data saved afterwards is marked `late` and stays invisible to that question unless it carries dated proof (such as a git commit date) and the caller asks for it.
Each device writes its own log, so the PC and the phone never conflict. Entries are chained, so edits and gaps are detected.

```
log/<device>/<YYYY-MM>.jsonl     blobs/<ab>/<sha256>.json.gz
{ v, writer, n, stream, key, at, hash, bytes, source, licence, effective?, late?, published?, proof?, clock?, prev, self }
```

| Stream | Key | Payload |
|---|---|---|
| `rank.pp.weekly`, `rank.pp.dynasty` | file and week; format | rows as downloaded |
| `market.values` | format | [player id, value] |
| `nfl.status`, `nfl.lines` | `tracked`; week | [id, status, injury, depth, practice]; [game, spread, total, weather] |
| `sleeper.settings`, `.rosters`, `.picks` | league alias | rule values; players, starters, taxi, IR, FAAB; owner per pick |
| `sleeper.transactions` | league / week | type, status, bid, adds, drops, picks |
| `decision` | id | `{ inputs: [hash], options, pick, alt, engine, shown }`, the record of `../n-accountability/ledger.mjs`; settling adds a version |
| `offer` | id | assets each way, who proposed, answer, the owner's limit |
| `people` | league alias | roster number to name. The only place with names; purge removes it |

**Retention.** Forever: decisions, offers, settings, transactions, picks, dynasty versions. After 60 days, status, rosters, market and weekly files shrink to the last version of each week, except
versions a decision used. The log is never rewritten. A purge deletes content and records why.

**Size (SYNTHETIC).** Five leagues, one year, 5,194 observations: 7.0 MB on disk, 4.9 MB after thinning. Ten seasons fit in under 100 MB, so any free private store is enough.

**Backtests it allows.** Replay a decision on the exact bytes it used. Run a new engine on old inputs. Check calibration. Measure whether PlayerProfiler moves before the market.
`demo.mjs` shows why the time rule matters: a synthetic provider scores 59.8% with the version known at kickoff and 79.9% with "the file for that week" as it stands later. The gap is pure hindsight.

**Where.** The existing private data repository, or any private store. The file backend refuses to write inside a git repository that lacks a `.private-archive` marker, so it cannot fill this public one by accident.
If the PC is off, injury states of that day are lost for good. A second small writer in the private repository (scheduled job, Sleeper only, no login) would close that gap. PlayerProfiler must never run there.

## 9. What failed or did not help

- Blending expected points into the season list gained nothing (between -0.08 and +0.01 points).
- My first estimate of the injury check was 2.7 to 3.2 points. It assumed perfect knowledge. Split into steps a person can really take, it is 2.1 to 2.2.
- FantasyCalc's own pages need JavaScript, so I saw their terms only as search excerpts. Read them in a browser before relying on details.
- A TE premium parameter in the FantasyCalc API is not verified. The site has the switch; the app still estimates the effect.
- News feeds of publishers, ADP terms and the limits of free storage were not checked. All 16 web calls were used.

## 10. Confidence

High: file coverage, terms summaries of PlayerProfiler, Sleeper and KeepTradeCut, the order of the fallbacks, the archive rules. Medium: sizes of the losses (proxy expert, 6 seasons, synthetic rosters of real players).
Low: anything about how PlayerProfiler itself ages, since no history was available.

## 11. Capabilities

| Capability | Class |
|---|---|
| Fill gaps instead of ranking unlisted players last when the weekly file is old | Ready for production integration review |
| Refresh injury status on game day, within Sleeper's once-a-day guidance | Ready for production integration review |
| Bye weeks from the free schedule file | Ready for production integration review |
| FantasyCalc credit, link and stored 3-hour cache | Ready for production integration review |
| "Checked" and "changed" clocks, source labels | Ready for production integration review |
| Point-in-time archive | Ready for production integration review |
| Free projection fallback from expected points | Promising but requires further validation |
| Fallback shown on PlayerProfiler's value scale | Blocked by data availability |
| Asking PlayerProfiler for permission; manual reminders | Requires an owner decision |
| FantasyPros API as licensed fallback ($8.99 a month) | Requires an owner decision |
| Second writer in the cloud for Sleeper snapshots | Requires an owner decision |
| KeepTradeCut data in the app; undocumented Sleeper endpoints; a wider downloader | Not recommended |

## 12. Reproduce

```bash
bash research/ffcc-2027/shared/py/fetch_data.sh                                  # raw files, outside the repository
python3 -W ignore research/ffcc-2027/j-data/coverage_check.py --fetch            # results/coverage.json, about 20 s
python3 -W ignore research/ffcc-2027/j-data/staleness.py                         # results/staleness.json, about 70 s
node --test research/ffcc-2027/j-data/archive/archive.test.mjs                   # 14 tests
node research/ffcc-2027/j-data/archive/demo.mjs
node research/ffcc-2027/j-data/archive/season_size.mjs                           # results/season_size.json, about 30 s
```

## Sources

All checked 2026-12-22. "Excerpt" = seen only in search results.

- PlayerProfiler Terms of Use: https://www.playerprofiler.com/terms-of-use/
- PlayerProfiler Data Analysis: https://www.playerprofiler.com/fantasy-football-stats/
- PlayerProfiler rankings and plans (excerpts): https://www.playerprofiler.com/fantasy-football-rankings/ , https://www.playerprofiler.com/membership-account/membership-levels/
- Sleeper API documentation: https://docs.sleeper.com
- ffscrapr source and changelog: https://raw.githubusercontent.com/ffverse/ffscrapr/main/R/sleeper_transactions.R , https://raw.githubusercontent.com/ffverse/ffscrapr/main/NEWS.md
- nflverse data and licence: https://github.com/nflverse/nflverse-data , update notes: https://raw.githubusercontent.com/nflverse/nflreadr/main/vignettes/articles/nflverse_data_schedule.Rmd
- Participation and FTN licences: https://raw.githubusercontent.com/nflverse/nflreadr/main/R/load_participation.R , https://raw.githubusercontent.com/nflverse/nflreadr/main/R/load_ftn_charting.R
- ffopportunity: https://raw.githubusercontent.com/ffverse/ffopportunity/main/README.md
- DynastyProcess data: https://github.com/dynastyprocess/data , FantasyPros ownership note: https://raw.githubusercontent.com/ffverse/ffpros/main/README.md
- FantasyCalc API, terms, FAQ (excerpts): https://fantasycalc.com/api-docs , https://fantasycalc.com/terms-of-usage , https://fantasycalc.com/frequently-asked-questions
- KeepTradeCut FAQ: https://keeptradecut.com/frequently-asked-questions
- Trade calculator comparison by Stats Guy Fantasy: https://statsguyfantasy.com/methodology/comparing-trade-calculators
- FantasyPros API (excerpt): https://www.fantasypros.com/api-data/
- SportsDataverse data use and datasets: https://raw.githubusercontent.com/sportsdataverse/sportsdataverse-data/main/DATA-USE.md , https://raw.githubusercontent.com/sportsdataverse/cfbfastR-cfb-data/main/README.md
- Combine and pro day file: https://raw.githubusercontent.com/array-carpenter/nfl-draft-data/master/README.md
- ADP endpoints in client source: https://raw.githubusercontent.com/FantasyFootballAnalytics/ffanalytics/master/R/adp_functions.R
- Best Ball Mania data: https://raw.githubusercontent.com/fantasydatapros/best-ball-data-bowl/master/data/README.md
