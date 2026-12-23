# Review 5: data reliability and privacy

Checked on 2026-12-23: both lab branches with their whole history up to commit e4010db; the attacks R 1, 2, 3, 5 and 10 were repeated on e778827 (second round of repairs) with the same result, the others ran on the version before. J = `j-data`, L = `l-architecture`, A3 = `a-audit/platform`.
This file is public. Findings that concern only the owner were moved to the owner's private notes; the numbers of the rows stay.

**Commands** (from `research/ffcc-2027`, Python = `/home/user/ffcc-venv/bin/python`):
**H** `python -I review/5/history_scan.py` (`--main` = the app's part). **B** `python -I review/5/binaries.py <folder outside>`. **T** `python -I review/5/tables.py`. **S** `python -I review/5/small_cells.py`.
**Q** `python review/5/sunday_test_power.py` (REAL). **M** `node review/5/attack-lab.mjs` (lab modules). **R** `node review/5/attack-app.mjs` (repaired app in Chromium; `SCENES=1,5` picks, `WORKTREE=1` takes the patches on disk). M and R are SYNTHETIC. The code after a letter is the case.

| No. | Claim or place | Verdict | Evidence | Weight | Smallest correction |
|---|---|---|---|---|---|
| | **What is public** | | | | |
| 1 | Texts for the owner alone in public lab files | **found and removed** | Moved to the private notes on 2026-12-23. The branch was then published again without the older versions | high | Done. Rule for later: such notes never go through this repository |
| 2 | "No private rankings, provider files, league, team or manager names" (`HANDOFF.md:52`), lab files | **confirmed** | H: 1,716 file versions, 34 commits: no secret, address, real player number or provider row, no league or team name of the real archive. B: 56 pictures, no hidden data, invented names, no video. The owner's own league names are unknown to me | | |
| 3 | A3-24: three test files need replacing | **confirmed** | Private notes | high | A small release of its own, first. `a-audit/core/invented-fixtures.mjs` does it; its edit list still carries about six values to replace |
| 4 | What A3-24 leaves to the owner | **weaker than claimed** | Private notes: each way has a trap | high | Third way in the private notes |
| 5 | A3-25 | **confirmed** | Private notes | low | As proposed |
| 6 | `verify.sh` protects every push (`HANDOFF.md:10`, `RESUME.md:40`) | **weaker than claimed** | `FFCC_DATA=/nonexistent python review/public_safety_scan.py`: "name list 0" and still a pass. So on the desktop no player name is checked until the raw data are rebuilt. It reads today's files only: no old versions, commit messages, pictures, texts. 13 lab commits are autosaves | medium | Empty name list = stop. Scan before autosaves too. Run H once before the merge |
| | **Licences** | | | | |
| 7 | Published tables rebuild no protected list | **confirmed** | T: no player name or number in any table of 20 rows or more. S: 11 cells rest on 3 or fewer cases, all are test bins or shares. Long tables (by rank, slot, age, also `g-draft/params/curves.json` by season) are smooth curves over several seasons | | |
| 8 | Credit for nflverse | **wrong**: missing | Its licence is CC BY 4.0 (`LICENSE.md` read on GitHub): name, licence, link, note of changes. `README.md`, `HANDOFF.md`, `CAPABILITIES.md`: 0 lines. Only `j-data/sources.json:227` names the licence | medium | One paragraph "Sources and licences" in the README, later in the app |
| | **Sources that lie: lab modules** | | | | |
| 9 | `sitOutState`: "clear" means checked (`j-data/REPORT.md:179`) | **wrong** | "Everybody in the next games plays" also when a starter is still questionable (29% of those sat out, Q), has no kickoff time, or has a status in long words ("Injured Reserve"). All kickoffs missing: "All games have started" although one is Out. M L1 to L6 | high | Unknown word or no kickoff = unknown. Name questionable starters. Say what was seen: "Sleeper lists none of your starters as out (8:36)" |
| 10 | `phone.mjs`: the same sentence with half a player list, or with Sleeper's 7:00 list delivered at 8:36 | **wrong** | M P1 (17 of 18 starters missing, one ruled out, no problem shown), P2 | high | Every own starter must be in the answer, and somebody in the whole list must have news younger than 8:30 |
| 11 | "Take what you have" (`j-data/REPORT.md:193`) | **wrong** in the code | M C1: this week's Wednesday file is refused on Sunday, Thursday's file on Monday: "No usable list". C2: week "16" as text is refused. C3: week unknown on both sides: "this week, today" | high | First the right week, then the age. This week's list is good until the last game |
| 12 | Age of a list (`freshness.mjs`, `phone.mjs`) | **wrong** | M P8, F1: a season list of 60 days counts as "today", because one `updatedAt` stands for all files | medium | Use the file's own `savedAt` |
| 13 | `layoutProblem` notices a changed file | **weaker than claimed** | M F2, P9: all zeros, ranks instead of points, one player 200 times pass. Row numbers as points give eight swaps with "high confidence" | medium | Compare the order with the last good list; the limit must be measured |
| 14 | Notes arrive "each exactly once" (`l-architecture/REPORT.md:39`) | **wrong** | M V1: every refusal with code 422 counts as sent, the note is lost in silence. V3: a late older answer replaces the newer. P7: two bad answers replace both good copies | medium | Read a note back before it counts. Never replace a good copy by a much smaller one |
| 15 | "It never leads to a false 'checked'" (`l-architecture/REPORT.md:231, 248`, `CAPABILITIES.md:150`) | **wrong** | M P6: clock two hours ahead and only the app's own web server silent: "everybody plays", no problem shown | low, rare | No server time = unknown |
| 16 | "One Sunday settles it" (`j-data/REPORT.md:182`) | **wrong** | Q, 2021 to 2025: 63 inactive QB, RB, WR, TE and K a week. 60% have no game status, 28% were out or doubtful on Friday, 12% are the late ones that matter, about 7 a week. The 95% rule fails if Sleeper skips healthy reserves, and hides the 7. Seven of seven right still allows a true share of 65% | high | Count only players who were questionable on Friday. Eight Sundays give about 60. Until then AutoSub comes first |
| | **Sources that lie: the repaired app** | | | | |
| 17 | Sleeper sends an empty or half player list | **wrong** | R 1, 2: "Fill your empty QB slot" and more, with "NFL data loaded 0s ago". Unchanged three hours after Sleeper works again; the code keeps it up to 24 hours (`js/api/sleeper.js:182`). R 6, 7: `[]` or `null` reads as "0 Leagues" and "No team found here for your account" | high | Refuse a list much smaller than the last one or without the own starters. Say "Sleeper gave no answer" |
| 18 | A weekly file arrives with 60 of 230 rows | **wrong** | R 5: "Rankings updated", then "Fill your empty WR slot". The full file an hour later is ignored: "already up to date". The manifest names rows and checksum, nobody compares them (`js/rankingsync.js:85`). The PC accepts 60 rows as well (`targets.json`) | high | Compare the checksum before saving. Warn when a file has far fewer rows than the last |
| 19 | FantasyCalc renames a field or turns the order around | **wrong** | R 3, 4: "Public consensus loaded" and six "sell-high" names instead of one | medium | Too few values above zero, or an order unlike the last: "prices look wrong", no tags |
| | **Plan for private data** | | | | |
| 20 | A3-50 | **confirmed** | Private notes | medium | An address of its own for the app |
| 21 | Lost phone: "new keys" (`l-architecture/REPORT.md`) | **weaker than claimed** | No drill covered a lost PC, and nothing said that old keys must be deleted | medium | "Lost phone: first delete the old keys at GitHub" (now in the table). The PC is in the private notes |
| | **Terms** | | | | |
| 22 | FantasyCalc: allowed "yes, if the link is shown" (`j-data/REPORT.md:43`) | **weaker than claimed** | Its terms of 2026-10-10 (excerpt) also say: one request in three hours for the same settings, no substitute for their calculator. J knows both (`sources.json:60-61`), the report does not say them. R 10: four starts in ten minutes, four requests; the copy lives in memory only (`js/api/fantasycalc.js:15`). Whether the real server lets the browser reuse its answer was not seen. J is right that the link is missing | medium | Keep the answer on the phone for three hours. Add the link. Ask once about a private trade page |
| 23 | J on the owner's reference list | **weaker than claimed** | Private notes | high | Not discussed in public |
| | **Nobody asked** | | | | |
| 24 | How old is the content of Sleeper's answer? | missing | `news_updated` is saved by `sunday_check.mjs:11` and used by nobody. Every screen shows the age of the load | high | See 10 |
| 25 | Who can read this repository? | missing | Everybody: the values and rules in it show rivals how the owner's tool judges a trade | high | Owner decision, see private notes |

## Licences
What the lab publishes are totals and fitted curves. I found no table that gives back a ranking list. The archive of real leagues is CC0 (file read). DynastyProcess' data repository is GPL-3.0
(file read); no row of it is in the branch. The rankings inside it belong to FantasyPros; only totals by rank are published. The two Underdog sources have no licence text; only fitted
numbers of them appear. The four fonts have their licence beside them. `before-after.jpg` shows real players with invented injuries: say so in the caption.

## Four rules that would have stopped most failures
1. An answer that is much smaller than the last one, or lacks your own starters, is no answer. Keep the old copy and say so.
2. Compare before you book: checksum for lists, read back for notes.
3. Show the date of the content, not the date of the load.
4. An unknown word is "unknown". A sentence says what Sleeper says, not what will happen on the field.

One more from the repaired app (R 9): at 9:40 on Sunday Home does not name a starter who is still questionable. The Lineup tab does.

## Private data for one person with a phone
**Sound:** a private repository for the lists, a key that can only read it, a phone that works from its own copy, a check that no secret enters the code.

**Careless:** no word about deleting old keys, no plan for a lost PC (private notes).

**Too much (my judgement):** a second repository, a writing key, once-only sending, double copies, a budget, switches and two formats for an assistant, for a few dozen notes a season.
The app already has a backup button (`js/views/setup.js:447`). Start with that and a monthly reminder; it is L's own second best. Build the rest when the notes have been useful for half a season.

**A third way that neither A3 nor L compared** is in the private notes: it settles rows 4, 20 and 25 at $0.

## Terms: read and assumed
| Source | Read today | Assumed | Is the lab fair? |
|---|---|---|---|
| nflverse, DynastyProcess | licence files, directly | | yes |
| FantasyCalc | excerpts of its terms | that a private trade page is no "substitute" | the source list yes, the report leaves two rules out |
| FantasyPros | excerpt: one copy for personal use, no republishing | that a scraped copy may be used in private | yes. The official key for private use exists; its pages disagree on whether it needs a paid membership |
| Sleeper | excerpts: free for non-commercial use; player list once a day is enough | the meaning of section 12.3 | perhaps too strict. The ban I saw concerns business use |

## The question nobody asked
The app and the prototypes know when they asked Sleeper. Nobody asks **how old the answer is**. A list that Sleeper made at 7:00 looks fresh at 8:36. The list itself carries the time of the latest news
of each player. One comparison answers it.

## Not checked
No provider page was opened in full, only search excerpts. A3-22: the job's log is not reachable; its arithmetic is right. Safari, the real GitHub Pages, other pages under the owner's address,
and Sleeper's real habits on a Sunday. A3's test with hostile names (no code ran on 15 screens) and the offline repair (A3-35) were read, not repeated. That a key which writes can also erase the notes' history is a suspicion.
