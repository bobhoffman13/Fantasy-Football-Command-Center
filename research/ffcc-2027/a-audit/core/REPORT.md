# A1 Audit of the core: season change, lineup, rankings, name matching, playoffs

Labels: **REAL** = measured on real NFL results, real rankings or real Sleeper answers. **SYNTHETIC** = invented leagues, rosters or names. Intervals are 95% and resample whole seasons.

## The short answer

- The lineup itself is right. For every normal slot mix it equals the best possible lineup for the numbers it is given.
- The damage is done before and after that step: settings that get lost, players the rankings do not know, and pages that say nothing about it.
- Three things to fix before the 2027 offseason: **A1-01** (settings lost at the season change), **A1-03/A1-02** (starters without a projection or ranking are benched without a clear warning), **A1-04** (missing rookies hand their rank to a stranger).
- All 17 verified defects have a test. One patch (`fixes.patch`) corrects them on a copy of the app: all 38 tests here then show the expected behaviour, and the app's own 213 tests pass (`results/fixes_proof.json`). In that patch one of the app's tests is changed, because it pins the old playoff constant.

## What was asked and how it was checked

Asked: is the core correct (season change, lineup, choice of ranking, scoring, imports, stale data, playoff maths), and where can the advice be wrong without a warning?

- Every file in scope was read line by line. Then each claim was run, not only read.
- Pages are rendered by the app's real code in Node with invented players (`harness.mjs`). The season change goes through the real `js/main.js`.
- Lineups are scored with real points, 2020 to 2026. Rosters are drafted by a program from dated public rankings.
- Names are checked against the public id file (6,434 players with a Sleeper id).
- Shapes of Sleeper's answers come from 427 public test files on GitHub. Only counts are stored.

## Findings, by harm

Details, code lines and corrections: `findings.json`.

| Id | Harm | What happens to you |
|---|---|---|
| A1-01 | high | Leagues renewed later than the first one lose type, ranking, alert limit and tiebreaker, without a message. Same if you type the season in Setup or one request fails. |
| A1-03 | high | Superflex without the quarterback file: "sit" your second quarterback for an 8-point receiver. |
| A1-02 | medium | A starter whose name is spelled differently is benched; the page shows a green "91% matched". |
| A1-04 | medium | A rookie Sleeper does not list yet gives his rank to a veteran with a similar name. |
| A1-05 | medium | Setup promises that bye-week players are never started. The app cannot know byes. |
| A1-07 | medium | A league without any ranking still gets START and SIT orders. |
| A1-13 | medium | After the switch, push alerts keep watching last season's leagues. The card says alerts "come along". |
| A1-15 | medium | Early playoff odds are too sure: "96%" came true 88% of the time. |
| A1-18 | medium | Missing: the app does not know which games have started. |
| A1-21 | medium | Three test files need replacing. A proven replacement is ready: `invented-fixtures.mjs`. Why is in the owner's private notes. |
| A1-06, 08, 09, 10, 11, 12, 14, 16, 17, 19, 20 | low | Odd START/SIT pairs, "0.0 more points" swaps, TE premium lost, wrong week unmentioned, narrow flex slots, accents, late or odd leagues, divisions on Home, co-managers, other scoring rules, recreated leagues. |

## The eight questions

### 1. Season change (SYNTHETIC leagues, real app code)

| Situation | Result today |
|---|---|
| All leagues renewed, then one tap on "Switch" | Right. Every setting comes along, last season stays intact. |
| One league renewed first, the others later | Later leagues lose everything, no card, no warning (A1-01). |
| Season typed in Setup | Nothing is carried, and the offer never returns (A1-01). |
| Last season's request fails at launch | "3 new leagues to set up"; nothing is carried (A1-01). |
| Same league names | Right: matched by id, never by name. |
| Two leagues renewed from one | Only the last one inherits. Fixed by the patch. |
| League recreated from scratch, or a season skipped | Treated as new (A1-20). |
| Nothing renewed yet (January on) | Right: no card, no change. Sleeper already names 2027 as the next season from week 13 on, so the app asks once per start. |

Way out today, tested: set Setup back to 2026, restart, take the offer again. Your old settings are never deleted.

The calendar guess is only used when Sleeper does not answer. It is often wrong; see A3-15.

### 2. Is the lineup the best one?

Slot by slot against an exact solver. 24,960 team-weeks on drafted rosters, valued by the points really scored (REAL points, SYNTHETIC rosters); 20,000 random rosters per slot mix (SYNTHETIC).

| Slots | Weeks not optimal, drafted rosters | Points lost per week | Random rosters: today | With "narrowest flex first" |
|---|---|---|---|---|
| FLEX | 0% | 0 | 0% | 0% |
| FLEX and SUPER_FLEX | 0% | 0 | 0% | 0% |
| Two QB slots and FLEX | 0% | 0 | not run | not run |
| FLEX and WRRB_FLEX | 11.6% | 0.23 | 4.6% | 0% |
| FLEX and REC_FLEX | 14.5% | 0.35 | 17.2% | 0% |
| All four flex types | not run | not run | 28.8% | 6.0% |

- 10 of 147 real leagues had FLEX plus a narrow flex slot (REAL, not a random sample). In all others there is nothing to gain.
- A player listed at two offensive positions would cost 0.03 to 0.08 points a week in normal leagues (SYNTHETIC). None of 421 real player objects had two.
- Taxi, IR, Out and Doubtful players are never suggested on the Lineup tab. An unknown slot type is reported as unfilled.
- Locked players: the app has no kick-off times (A1-18).

### 3. Which ranking decides, and what the wrong one costs (REAL points, SYNTHETIC rosters, 7 seasons, 24,960 team-weeks per format)

Order of choice: this week's file; players missing from it by season rank after everyone else; without a weekly file the league's season or dynasty ranking; without any ranking the roster order (A1-07).

| Points per week lost against this week's projections | Dynasty superflex | Dynasty 1 QB | Redraft 1 QB |
|---|---|---|---|
| Long-term rank decides | 9.9 (9.6 to 10.1) | 8.4 (8.0 to 8.8) | 6.3 (5.8 to 6.8) |
| of which only byes | 4.9 (4.6 to 5.2) | 4.6 (4.2 to 5.0) | 3.8 (3.5 to 4.2) |
| Last week's file decides | 11.1 (10.5 to 11.6) | 9.2 (8.5 to 9.9) | 6.5 (5.9 to 7.3) |
| Flex file without quarterback file | 8.4 (7.8 to 8.9) | 1.7 (1.4 to 2.0) | 1.1 (0.9 to 1.4) |

With automatic weekly files these losses only hit when a file is missing, old or incomplete. That is exactly when the page must speak up.

### 4. Scoring (REAL results, rebuilt projections, 24,960 team-weeks per row)

The app reads two scoring rules: points per reception (for market values) and the TE premium.

| League | Gain from perfectly matching the scoring, points a week |
|---|---|
| Full PPR with half-PPR files | +0.01 (-0.12 to 0.15) |
| No PPR with half-PPR files | +0.10 (0.02 to 0.20) |
| 6-point passing TDs, superflex | +0.03 (-0.03 to 0.09) |
| TE premium 0.5 | the app's premium is worth +0.19 (0.13 to 0.25); perfect scoring adds nothing |
| TE premium 1.0 | the app's premium is worth +0.64 (0.48 to 0.82); perfect scoring adds nothing |

### 5. Names (REAL names)

| Check | Right | Wrong player | Unmatched |
|---|---|---|---|
| Top 300 dynasty list, December 2026 (298 with a known id) | 297 | 0 | 1 |
| Top 300 weekly list, December 2026 (297 with a known id) | 297 | 0 | 0 |
| New rookies while the database does not have them (338, six classes) | 285 left out, as they should be | **53** | - |
| The same with the proposed rule | 331 left out | 7 | - |
| Legal instead of usual first name (61 players) | 36, proposed rule 37 | 5, proposed rule 2 | 20, proposed rule 22 |

- 28 of the 53 landed on a player at another position. 43 veterans got a better rank than their own.
- The new class appears in public top-300 lists between February and April. We do not know on which day Sleeper lists it.
- The page hides a bad match: a wrong match counts as "matched".
- Accents (docs/STATUS.md): confirmed. The accent is replaced by a space, so the name breaks (A1-12).

### 6. Missing or old data

- Missing from the season ranking: benched, not named (A1-02). Missing from the weekly file: named, but in a grey box (A1-03).
- Last week's file: warned about as soon as Sleeper displays the new week, but not on Tuesday (A1-10). In 20 of 60 real in-season samples Sleeper's `week` was one ahead of `display_week`. Four samples carry a capture time: both from a Tuesday differ, both from a Monday do not (`results/week_clock.json`).
- File without a week column: never questioned (A1-10).
- Two weeks mixed in one set: reported. Right.

### 7. Playoff maths

- Clinch, elimination, "win and in" and "loss = out" calls equal a brute-force count of every possible finish: 450 random leagues without divisions (byes included) and 640 with two divisions (SYNTHETIC, `playoffs.test.mjs`, `playoffs-edge.test.mjs`).
- With a weekly median game no call is ever invented, but some come late. The page says so.
- Ties were checked for points scored. Head-to-head and points-against ties were not brute-forced here.
- Two-week playoff rounds do not matter here: the page ends with the regular season.
- Late start or odd number of teams: weeks are miscounted (A1-14).

Are the odds honest? (REAL points, SYNTHETIC rosters, 6 seasons, 2,880 team odds per row)

| Teams shown at 90% or more | Shown | Happened | Too sure by | With the patch: shown, happened |
|---|---|---|---|---|
| after 4 of 13 weeks (533) | 96% | 88% | 4.3 to 12.5 points | 95%, 92% (316) |
| after 7 weeks (669) | 97% | 93% | 2.8 to 5.6 points | 97%, 95% (565) |
| after 10 weeks (877) | 98% | 97% | 0.4 to 1.2 points | 98%, 98% (832) |

Long shots are the mirror image: shown at 4% after 4 weeks, happened 12% of the time (494).

### 8. The suspicions in docs/STATUS.md

| Suspicion | Verdict | Cause |
|---|---|---|
| START/SIT pairs look odd | Confirmed, lineup itself right | Pairs are made by position, then "the worst one left". Hits 844 of 13,410 weeks with two or more changes (6.3%). Following the slots: 0. |
| "Estimé" does not match | Confirmed | Accents become spaces. |
| A position flagged as a need when nobody has a value there | Confirmed | Ties count against you in `genPositionalWeakness`. Test: A2-07. |

## What is right, or better than expected

- The lineup is optimal for FLEX, SUPER_FLEX, two QB slots and IDP (test with 6,000 random rosters, 0 misses).
- On complete lists 594 of 595 names land on the right player and none on a wrong one.
- The TE-premium estimate (half a reception per half-PPR point) is right: measured 0.496 (`exp_scoring.py`). The premium earns points.
- Half-PPR files are good enough for full PPR and for 6-point passing TDs.
- Clinch and elimination calls are exact, also with divisions: 0 differences in 1,090 random leagues. From week 10 the odds are honest too.
- The season switch never deletes old settings. That is why the way out works.
- Corrected weekly files replace their rows instead of doubling them.

## What did not help

- **A PPR or 6-point converter.** No measurable gain. Do not build it.
- **An exact solver inside the app.** "Narrowest flex first" is one line and gives the same result for every slot mix with at most one narrow slot.
- **One change alone for the playoff odds.** A longer prior alone leaves a gap of 6 points at the top after 4 weeks, drawing uncertain strength alone also 6. Both together leave 3.
- **Single-game win chances.** Hardly better than a coin: Brier score 0.236 against 0.250 (14,400 games). Do not read much into "57% to win".
- **A strict first-name rule.** It left only 5 wrong rookies instead of 7, but broke an existing app test (the team may settle a doubt). The looser rule is in the patch.

## Limits

- Rosters are drafted by a program and stay fixed. Real managers trade and use waivers. Losses in points are therefore estimates.
- Consensus rankings stand in for your own files. Your provider may spell names differently.
- Only 6 or 7 seasons, so intervals are wide where seasons differ.
- The GitHub samples are not a random sample of Sleeper leagues.
- docs.sleeper.com is not reachable from this session. "No bye field" rests on 421 real player objects, not on Sleeper's documentation.
- Nothing was tried against the live Sleeper service or on a phone.

Confidence: high for behaviour (every defect is run in the real code), medium for points per week, medium for the size of the playoff gap.

## Also confirmed here, reported by others

Home starts taxi and IR players (A2-17), misses empty slots (A2-02), keeps old advice after a new file (A2-15), gives advice from the wrong week (A2-16), treats an unmatched star as the worst player (A2-12). They were reproduced independently in this audit and are not counted again.

Two overlaps: A1-17 (co-managers) is the same defect as A2-47, count it once. A2-06 (Setup shows "Dynasty" although nothing is stored) makes A1-01 worse, because after the season change the lost type looks as if it were still set.

## Capabilities

| Capability | Class | Why |
|---|---|---|
| League settings inherited whenever a renewed league appears (A1-01, A1-13) | Ready for production integration review | Three failing situations fixed on a patched copy, app tests pass |
| Named warning for starters without ranking or projection (A1-02, A1-03) | Ready for production integration review | One line of text prevents the costliest wrong advice |
| Safer name matching, accents included (A1-04, A1-12) | Ready for production integration review | Wrong rookies 53 to 7, no correct match lost |
| START/SIT by slot, no swaps for nothing, no advice without a ranking (A1-06 to A1-08) | Ready for production integration review | Backwards pairs 844 to 0 |
| Narrowest flex first, week check, TE premium by file, late leagues, divisions, co-managers (A1-09 to A1-11, A1-14, A1-16, A1-17) | Ready for production integration review | Small, tested, rarely needed |
| Playoff odds with uncertain team strength (A1-15) | Promising but requires further validation | Clearly better early, but synthetic rosters and 6 seasons |
| Bye weeks and kick-off times from the public schedule (A1-05, A1-18) | Promising but requires further validation | Worth about 5 points a week when no weekly file applies; not built here |
| Day on which Sleeper lists a new rookie class | Blocked by data availability | Decides how many weeks A1-04 lasts; look once in February 2027 |
| First-down and per-carry scoring | Blocked by data availability | Weekly files do not contain these numbers |
| Replacing three test files (A1-21) | Requires an owner decision | Script proven on a copy (213 tests pass) |
| PPR and 6-point converter, exact solver in the app | Not recommended | No measurable gain |

## Reproduce

From the repository root:

```bash
A=research/ffcc-2027/a-audit/core
node --test "$A/*.test.mjs"                            # 38 tests: today's behaviour
node $A/prove-fixes.mjs                                # the same tests and the app's tests on a patched copy
/home/user/ffcc-venv/bin/pip install --no-deps --target /tmp/a-core/pylib duckdb
export OMP_NUM_THREADS=1 PYTHONPATH=/tmp/a-core/pylib
/home/user/ffcc-venv/bin/python -W ignore $A/exp_lineup_source.py && node $A/exp-lineup-source.mjs   # questions 2, 3, 8
/home/user/ffcc-venv/bin/python -W ignore $A/exp_scoring.py && node $A/exp-scoring.mjs               # question 4
/home/user/ffcc-venv/bin/python -W ignore $A/exp_matching.py && node $A/exp-matching.mjs             # question 5
node $A/exp-lineup-order.mjs                           # question 2, random rosters
node $A/exp-playoff-calibration.mjs                    # question 7 (after exp_lineup_source.py)
node $A/payload_facts.mjs && node $A/exp-week-clock.mjs # Sleeper's answers (needs gh, 3 minutes)
git apply --check $A/fixes.patch                       # does the patch still fit?
```
