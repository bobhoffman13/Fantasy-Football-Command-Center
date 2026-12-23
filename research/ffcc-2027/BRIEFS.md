# Workstream briefs

Written by the PI so that any session can relaunch a workstream. Every brief assumes `CONTRACTS.md` has been read first.
"Done" always means: runnable code, tests, `results/*.json`, and a `REPORT.md` that ends with the capability table and a
Reproduce section. Product context: a personal, mobile-first general manager for three dynasty and two redraft Sleeper
leagues (Superflex, half-PPR, TE premium in the mix; settings must stay configurable). It prepares actions, the owner
approves them. Target cost $0 a month. PlayerProfiler is the owner's preferred reference. The goal is to win more leagues
with less effort, so the test of any idea is: does it change a decision, and is the changed decision better?

## A. Audit of the existing app (three independent auditors)
Read the code, not the documentation. For each material finding: id, severity (critical / high / medium / low), status
(verified defect / suspected risk / missing function), user consequence in one sentence, `file:line` evidence, reproduction,
expected behaviour, recommended correction (smallest sensible one), confidence. Reproduce verified defects with
`a-audit/defect.mjs` tests against the real app modules (import from `js/`), synthetic data only. Also record what is
right and better than expected, with the check that shows it. Hunt for plausible-looking wrong advice: a crash is
visible, a wrong recommendation is not. Quantify the damage with real or synthetic experiments where that is cheap.
Write `findings.json` (array of the fields above) and `REPORT.md`. Never change the app.
- **A1 core** (`a-audit/core/`): season rollover and renewed-league matching, lineup optimiser and flex eligibility, weekly
  projections and TE premium, half-PPR and other scoring, CSV import, name and identity matching, missing and stale rankings,
  playoff maths, simulation calibration. Experiments and results already exist there without a report.
- **A2 decisions** (`a-audit/decisions/`): draft pick ownership and later transfers, dynasty versus redraft logic, Superflex
  and TE-premium valuation (double counting), trade finder and market values, action-plan priorities, waiver and free-agent
  advice, targets, roster rank, draft assistant, commissioner tools.
- **A3 platform** (`a-audit/platform/`): store, cache and refresh behaviour, service worker, storage loss on iOS, races, offline,
  privacy and secrets (backup export, tokens, public repository, workflow logs, alert config), HTML injection from imported
  names, companion alerts, downloader, phone usability at iPhone sizes (tap size, contrast, overflow, one-handed reach),
  performance with a full player database and a throttled CPU.

## B. Dynasty valuation (`b-valuation/`)
Four quantities that are never added: market price, production, team-specific title utility, long-term value. An engine,
parameters and backtests exist without a report. Finish and stress-test them. Questions to answer with evidence:
1. Which simple or complex approach best predicts later price and later points out of sample, and by how much? Include
   consensus alone, points above replacement with age curves, discounted surplus, and blends.
2. Is one universal trade score mathematically appropriate? Give a counterexample and measure how often a scalar disagrees
   with what a team really gains.
3. Consolidation: what must the side giving the star receive? Compare formulas in use (flat tax, power law, roster-spot cost).
4. Adversarial cases as executable tests: many mediocre players for one star, spare quarterbacks in Superflex, double-counted
   TE premium, contender versus rebuilder, ageing veterans, unknown future picks, shallow versus deep rosters, packages that
   force valuable cuts.
5. Which calculations look sophisticated but do not improve a decision? Name them.

## C. Picks and rookies (`c-picks/`)
Panel, draft-capital and slot analyses exist without a report. Finish: value by slot with uncertainty, tiers, future-year discount,
early/middle/late as a distribution, class strength, value before and after the NFL Draft, trade-up and trade-down prices, and a
test of whether PlayerProfiler-style prospect metrics (dominator, breakout age, athletic scores, built from public college and combine
data) add anything once draft capital and consensus are known. Build `picks.mjs`: known slots, unknown slots, future seasons,
uncertainty, any league size, Superflex or 1QB. Separate historical findings from demonstrations.

## D. Trade intelligence (`d-trades/`)
Build trade discovery and evaluation on top of B's engine and C's picks. Candidate generation without brute force (needs, surpluses,
timelines, price bands), players and picks, packages, consolidation, three-team cycles, dependent sequences that stay conditional.
Both sides must have a plausible reason. Legal rosters, single ownership, cuts included. Negotiation: opening offer, target, walk-away,
counter-offers. Acceptance: no invented probabilities; show what evidence would be needed before a number is honest.
Measure: recall against exhaustive search on small leagues, speed, memory, false positives against hidden truth, and above all the
winner's curse (the best-looking trades are selected valuation errors): how much of the promised gain is real, and what shrinkage fixes it?

## E. Predictive models (`e-models/`)
Harnesses, panels and some results exist without a report. Everything out of sample, simple baselines first, intervals by season.
- **E1 weekly** (`e-models/weekly/`): weekly point distributions and their calibration, start/sit against Sunday consensus, usage and
  opportunity signals, expected-points regression candidates, rest-of-season, waiver relevance, injuries and returns, game scripts.
- **E2 season** (`e-models/season/`): preseason and dynasty-value forecasts, breakouts, appreciation and depreciation, regression, ageing,
  rookies, blends of consensus with own signals, draft availability. Rank all candidate models by decision value, feasibility, data and upkeep.

## F. Multi-season strategy simulator (`f-seasons/`)
Three to five seasons, matched scenarios (same luck for every strategy): compete now, balanced, retool, rebuild, collect picks,
consolidate into elites, hold. Weekly scoring, correlation, development, ageing, injuries, rookie drafts, replacement, playoffs, league
scoring, active opponents. Report title and playoff chances, competitive seasons, downside, end assets, sensitivity to assumptions,
convergence and cost. Validate the pieces against real history where possible, and find the horizon beyond which the ranking of
strategies is no better than chance. Name every number that would be false precision.

## G. Live draft engine (`g-draft/`)
Rookie and redraft: dynamic ranks, tiers, needs, opponents, tendencies, chance a player lasts to the next pick, runs, opportunity cost,
sequences, trade up and down. A simulator that replays whole drafts with manager types. Two tests matter: (1) REAL seasons 2020 to 2025:
opponents draft from dated preseason consensus with its real spread, rosters score what players really scored; does the engine beat
best-player-available and roster-need drafting, by how much, in how many seasons? (2) robustness: snake turns, runs, reaches, missing ADP,
traded picks, rapid picks, pauses, lost connection, stale ownership, a star who falls. It must update in well under a second on a phone.

## H. Opponents and portfolio (`h-opponents/`)
What can honestly be learned about a manager from visible activity, and after how many observations does it beat the league average?
Shrinkage, changing managers, missing data; rejected offers are not observable and must never be inferred. (Failed waiver claims are visible on Sleeper, H found.) Cross-league:
exposure, shared injuries, byes, correlated outcomes; each league's own success comes first. Measure what diversification really buys.

## I. Weekly decisions (`i-weekly/`)
Legal optimal lineups, floor versus ceiling, win-probability lineups, late swap, keeping flex slots open, injuries, FAAB bids, several
contingent claims, drop cost, streaming, stashing, playoff schedule, defensive moves. Test on REAL weeks where possible: how many wins a
season does each idea add over "start the highest projection"? Build adversarial examples where the two line-ups differ and say how rare they are.

## J. Data and PlayerProfiler (`j-data/`) and M. Competitors (`m-competitive/`)
Dated, sourced inventory (fields, history, cost, reliability, access, refresh, licence, limits, upkeep, added value), PlayerProfiler-first plan with
named fallbacks, what to start archiving now, versioned archive design. Competitors: verified current features, weaknesses, ideas worth learning
from, and original capabilities ranked by value, evidence, cost and complexity.

## K. Mobile design concepts (`k-ux/`)
Three materially different directions on the same synthetic data: `war-room/` (front-office draft board), `broadcast/` (sports television),
`desk/` (research terminal). Standalone, no network, phone first, dark and light. Each shows: cross-league home, next best action, team
overview, trade evaluation, live draft, player page, weekly lineup. Then independent critique, a revision, screenshots, a gallery.

## L. Architecture and model orchestration (`l-architecture/`)
Alternatives for hosting, calculation, private storage, history, simulation, language models, alerts, R2D2 and backup, at $0 a month. Where a language
model helps and where plain code is better. Failure drills: PC off, no internet, provider gone, credential expired, live draft, budget reached.

## R. What real leagues do (`r-real-leagues/`)
Real transactions of 1,838 dynasty league-seasons, joined to the expert consensus of the day (`shared/py/realleagues.py`). This is the only real
evidence the lab has about managers, prices and line-ups, so it outranks every synthetic result.
- **R1 markets** (`r-real-leagues/markets/`):
  1. What do 32,000 real trades imply an asset is worth? Fit the price curve by consensus rank that makes real trades balance; compare it with the
     DynastyProcess curve the lab uses. What does the side giving the single best asset really receive (2-for-1, 3-for-1, by star tier)?
  2. Pick prices: by slot, by month (is there a yearly cycle around the NFL Draft?), by years into the future, against dated player prices. Compare with
     `shared/params/picks.json` and the 0.8-a-year formula.
  3. Position and format: how much more does a tight end cost in TE-premium leagues, a quarterback in Superflex, a young or an old player?
  4. Base rates: trades per team and season, by month and week, shapes, share with picks, how unequal accepted trades are on consensus.
  5. Who wins? Value both sides again after 1, 6, 12 and 24 months (dated consensus) and by points really scored. Which facts known on the trade day
     predict the winner: buying youth, picks, risers, fallers, injured players, the best single asset, paying above consensus?
  6. The real winner's curse: of a paper gain on the trade day, how much is left later? Give the shrinkage factor the trade finder should use.
  7. Winning bids: size against the budget, when, for whom, and what the added players then produced. Is money better spent early?
- **R2 behaviour** (`r-real-leagues/behaviour/`):
  1. How many points a week do real managers lose against the line-up that dated weekly consensus would have set, in their league's own scoring? How many
     wins and what share of titles is that? Spread between managers. How often is a player started who does not play, and what does it cost?
     This is the ceiling for what line-up advice can win.
  2. What separates good teams from bad ones: roster strength, line-up decisions, waivers, luck? Decompose the variance.
  3. Persistence: does strength, line-up skill or activity carry over from 2019 to 2020? Transition table for good, middling and bad teams, for the future
     value of another team's picks and for how long a rebuild takes.
  4. How much of a team's points came from draft, trades, waivers and free agents? What do active managers do that wins, after controlling for last year?

## Reviews (`review/`)
Seven fresh reviewers who wrote none of the work: statistics, football sense, software, mobile design, data and privacy, cost and
complexity, and "does this win leagues or save time". Full instructions: `review/REVIEW-BRIEF.md`.
