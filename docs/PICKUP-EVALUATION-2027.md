# Measuring pickup advice in 2027 (method, not switched on)

Status: a plan. The owner decided (2026-12-26) to keep today's production pickup rule, ship neither threshold, and measure the free-agent
opportunity gap on real 2027 data before any new rule. Nothing here collects data yet; each capture below needs the owner's yes, and
Sleeper's terms question (docs/HISTORY.md on `lead/history`) applies to anything automated.

## Questions
1. **The gap:** how many points does the best free agent the app would add score, compared with the bench player it would drop, over the
   following weeks? The simulation's main result (eager adding, about +2.6 points a decision) depends on this gap; it shrinks to about 0 if free
   agents are 4 points a week worse than the simulation assumed (`docs/PICKUP-INTELLIGENCE.md`).
2. **Quality of the advice:** when the app says "add X, drop Y", how often did that help (true positive), hurt (false positive), and what did
   the owner miss (opportunity cost)?
3. **Calibration:** is the projected gain the app shows about the realised gain on average, by position and by week of the season?

## Design: shadow comparison on the same snapshot
At each moment the app computes a pickup recommendation, it also computes the alternatives from the **same** data, without showing them:
today's production rule (shown), "eager add" (the simulation's candidate), and "do nothing". Only production advice is shown, so the owner's
experience does not change. Afterwards each alternative is scored with the same real points: a paired comparison that removes week-to-week
noise. The counterfactual lineup is rebuilt with the app's own lineup optimiser over actual points (labelled as a counterfactual: real
managers do not always follow advice).

## What must be preserved, and what can be rebuilt later
| Item | Needed for | Rebuildable later? | How it would be kept |
|---|---|---|---|
| Recommendation record: time, league, add, drop, start/sit change, projected gain, deadline, rule version, the shadow alternatives | 1, 2, 3 | **No**: it depends on the data of that moment | written by the app on the phone, synced to the private data repo (needs an app release) |
| Free-agent pool at that time (top candidates by position with projections) | 1 (the gap), 2 (opportunity cost) | **No**: Sleeper has no "who was free on Tuesday" history; transactions give only a rough reconstruction | part of the record (top 5 per position, ids and projections only) |
| The rankings/projection file used | 3 | Yes: the data repo's git history dates every file | nothing new; store its file date in the record |
| Rosters and starters at that time | 1, 2 | Mostly: Sleeper's matchups give weekly starters; mid-week rosters only through transactions | starters and bench ids in the record |
| What the owner actually did (claimed, dropped, started) | 2 (followed or not) | Yes: Sleeper transactions and matchups | rebuild after the season |
| Weekly actual points of every player involved | 1, 2, 3 | Yes, from a public box-score source or Sleeper stats | a one-off download after the season (owner's yes; new download) |
| Waiver order / FAAB at that time | cost of a claim | Partly (transactions show bids, not budgets at every moment) | budget and priority in the record |

Privacy: records hold ids, numbers and league ids, never league, team or manager names in public places; they live in the private data repo.

## Measures (all paired per decision, clustered by league-week)
- **Gap:** actual points of the added player minus the dropped player, over the weeks the drop would have been on the bench or in the lineup (1, 2 and 4-week horizons; the main read is the lineup points actually gained).
- **Realised gain per rule:** lineup points with the rule's moves minus "do nothing", same weeks.
- **False positive:** advice with a realised gain below 0 over the main horizon. **Opportunity cost:** hindsight-best available move minus the advised move (an upper bound, never a target).
- **Calibration:** mean realised gain against projected gain, in bins; report bias and its interval.
- Intervals: bootstrap over league-weeks; decisions in the same week share injuries and byes, so they are not independent.

## How much data that is (assumption, check after week 4)
Two redraft leagues and roughly 1-3 pickup decisions a league-week give about 50-100 decisions in a regular season. With a spread of about 8
points per decision (ASSUMPTION, to be measured), the standard error of the mean gain is about 1 point: enough to tell +2.6 from 0 roughly
at the end of the season, not after a few weeks. Dynasty leagues are excluded (keeper value changes the question).

## Rules fixed before looking (pre-registration)
- Freeze this file and the scoring script's commit before week 1. Read the results once after week 9 (interim, no change made on it unless
  harm is clear: realised gain of the shown rule below -2 points a decision with its interval below 0) and once after week 17.
- A new rule becomes a release candidate only if eager add beats production by at least 1 point a decision with the interval above 0, and
  its false-positive rate is not higher than production's by more than 5 points of share. Otherwise production stays.

## Not possible from this plan
- Contested waiver claims: who else would have claimed is unknown; the measure treats a claim as won only when it actually was.
- The value of a bench spot for next week's pickup (the simulation assumed none) is measured only roughly, through later add/drop pairs.
