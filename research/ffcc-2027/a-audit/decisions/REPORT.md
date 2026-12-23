# A2 Decisions: where the app gives plausible advice that is wrong, and what following it costs

## Short answer

The app calculates better than it advises. Pick ownership on the Draft tab, the query for public values, the tight-end premium, the Lineup tab and the safety rules of the cut list are right. The pages that must decide **what matters** go wrong:

1. **Home never tells you that a starter cannot play.** It named 0 of 436 such starters. In real leagues 84% of teams have at least one every week, and a line-up left alone costs 19 points a week.
2. **Home puts trade ideas above points for this week.** For a team "on the bubble" no line-up change can ever stand first.
3. **Home gives up living seasons.** 13% of the teams told "This year is gone" made the play-offs; of those level on wins with the last play-off place, 33%.
4. **In redraft leagues two false alarms stand at the top of every plan** when the season list has no Lifetime Value.
5. **The trade pages know nothing about draft picks, roster spots, line-ups or the other side.** 81% of real accepted dynasty trades contain picks. The Trade Finder could have shown 4% of all accepted trades.

The register has 53 verified defects (1 critical, 23 high; A2-57 to A2-59 were added later, by the rehearsal with untidy leagues in `combined/states.sh`), 2 suspected risks and 4 missing functions: `findings.json`. Every verified defect has a test that shows it today and becomes the regression test after the repair.

**43 of the 50 are repaired in `fixes.patch`**, proven on a throwaway copy of the app. In the same synthetic weeks, following Home then leaves 1.0 point a week on the bench instead of 21.8. The other seven need a design or your decision.

## What was asked and how it was checked

Read line by line: the trade, plan, draft, roster and waiver code and its pages. Every claim was then **executed** through the app's real pages in a fake browser with synthetic Sleeper data (`world.mjs` on top of `../core/harness.mjs`). The damage was measured in three ways:

- `exp-advice.mjs`, **SYNTHETIC**: five league formats, 20 leagues, 224 team-weeks. Every manager in turn is "me"; last week's line-up is still set; byes and injuries follow the lab's shared parameters; my own values are market values with 20% noise (**ASSUMED**).
- `exp_real.py` and `exp-real.mjs`, **REAL**: weekly line-ups of 905 league seasons and scores of 834 league seasons (2019, 2020), and 27,597 accepted two-team dynasty trades. These are public leagues of one operator with paying members, full PPR, 12 teams. Expert consensus of the day stands in for the managers' values.
- `exp-draft.mjs`, **SYNTHETIC**: 48 drafts in four formats, every seat, three ways of picking.

Square brackets are 95% intervals; they come from resampling whole leagues or drafts (trades: single trades).

## What the wrong advice costs

| Situation | What the app does | Cost or frequency | Label |
|---|---|---|---|
| A starter is out or on bye | Home says nothing; the Lineup tab is right | 23.2 points in such a week [21.9, 24.6], n = 206 team-weeks | SYNTHETIC |
| Same, how often in real life | last week's line-up left alone | 84% of 129,610 team-weeks have an idle starter; 19.3 points a week [19.1, 19.5] less than the line-ups managers really set | REAL |
| Line-up change worth 5 points or more | a trade idea stands above it | 21 of 40 plans | SYNTHETIC |
| A slot nobody on the roster can fill | not mentioned on Home | 25 of 49 team-weeks | SYNTHETIC |
| Outside the play-off places from week 8 on | "This year is gone" for 99% of these teams | 13.0% [12.7, 13.2] still got in; level on wins with the last place 32.6% [32.1, 33.1] | REAL scores, random schedules |
| Redraft league without Lifetime Value | "ranks last by Lifetime Value (0)" | 88 of 88 teams; 47% of all plan lines | SYNTHETIC |
| All moves of Roster Rank made in one week | this week's best line-up changes by | dynasty -0.4 points [-0.7, 0.0]; redraft -9.4 [-12.3, -6.8] | SYNTHETIC |
| Roster Rank in Superflex | cuts below two quarterbacks | 11 of 136 teams | SYNTHETIC |
| Home's "Win now" pickups | player cannot play this week | 39% of 119; 78% add nothing this week | SYNTHETIC |
| First suggestion of the Trade Finder | promises a median gain of 22% | 5% at market prices; weakens my own line-up in 45% of 124 cases | SYNTHETIC |
| Buy-low and sell-high tips | sorted by places, not by value | median player worth 669 points (best player 10,136); 30% of the best available gap captured | SYNTHETIC |

A simpler play-off rule works far better on the same real scores: say it only when the team is behind the last play-off place by at least two games **and** by at least half of the games left. Then 1.2% [1.1, 1.2] of the teams told so still get in.

## Proof of the corrections

`prove-fixes.mjs` applies `fixes.patch` to a copy, runs both test suites and repeats the experiment on the same 224 team-weeks (**SYNTHETIC**, `results/advice_fixed.json`):

| Measure | Today | With the patch |
|---|---|---|
| Points left on the bench per week if you follow Home | 21.8 [20.4, 23.2] | 1.0 [0.6, 1.4] |
| Idle starters named by Home | 0 of 436 | 380 of 436 |
| Line-up change of 5 points or more listed below a trade idea | 21 of 40 | 0 of 210 |
| A slot nobody can fill is missing on Home | 25 of 49 | 0 of 49 |
| Home's pickups who cannot play this week | 39% of 119 | 0% of 38 |
| False "ranks last (0)" in redraft leagues | 88 of 88 teams | 0 of 88 |
| Superflex teams cut below two quarterbacks | 11 of 136 | 0 of 136 |
| This week's best line-up after all moves of Roster Rank, dynasty | -0.4 [-0.7, 0.0] | +0.3 [0.1, 0.5] |
| The same in redraft | -9.4 [-12.3, -6.8] | +2.1 [1.0, 3.4] |
| Dynasty teams told "This year is gone" | 54 of 136 | 23 of 136 |

- All 60 tests of this audit and all 213 tests of the app pass on the copy. Six of the app's tests had to change, because they assert the old behaviour on purpose: distance to the leader (3), unranked players cut first (2), Superflex not counted (1). Whoever merges this should agree with those three reversals.
- The tests of the other two audits were run against the copy as a regression check: 110 of 115 pass. The five that fail assert defects this patch repairs too (A1-17, A3-30, A3-32, A3-38, A3-39). So five defects were found independently by two audits.
- `../core/fixes.patch` can be applied after this one except in two files: `js/lib/league.js` (the same co-owner repair) and `js/views/setup.js` (neighbouring lines).
- What the patch relies on: this week's projection file. A player who is missing from it is called "out, on bye or missing from your file". If a name in the file is misspelled, Home will want to bench him; the text says why. Name matching is workstream A1's subject.

## The eight questions

**1. Pick ownership.** On the Draft tab it is right: 60 random drafts with more than 800 pick trades (traded twice, traded back, 3 to 5 rounds, linear and snake) gave exactly the same picks as a brute-force count. It fails around that core: trades made while the board is open never arrive (A2-25), a pick you traded away still puts its player on your roster (A2-23), third-round reversal is ignored (A2-40). A startup draft and a rookie draft in the same season may be mixed up (A2-50, suspected). Everywhere else the app does not know picks at all; Home still advises paying "a future 1st" to a team that has none (A2-29).

**2. Dynasty or redraft.** The type you see in Setup is only painted until you tap it; the pages then work as redraft (A2-06).

| Page | Order by | In a redraft league |
|---|---|---|
| Lineup | weekly projections, else the assigned ranking | right |
| Home, start and sit | the same | right, except the defects above |
| Home, pickups | assigned ranking, labelled "Win now" | wrong label in dynasty (A2-18) |
| Home "Upgrade at", Trade Finder, Targets | Lifetime Value | a dynasty number for a one-year question (A2-07, A2-08) |
| Buy and sell tips | my rank against FantasyCalc's rank (dynasty or redraft value, by the app's type) | right only if the type is set |
| Roster Rank, Free Agents, Draft, alerts | assigned ranking | right if the season list is assigned; a dynasty list gets no warning |

**3. Superflex and tight-end premium.** Both reach every number correctly. The query to FantasyCalc was right for all five league kinds. The premium is applied exactly once: public value times 1.2 at half a point per catch, weekly projection plus half a point per catch, never on your own Lifetime Value. No double counting was found. The gap is the format of the **file**: the one dynasty file the app fetches itself is Superflex; in a 1QB league it makes quarterbacks look like bargains, without a warning (A2-21).

**4. Trade Finder.** "Fair" means: up to 50% better than what you give, by your own values, largest gain first (A2-26). Five bench players buy a superstar (A2-19); of 1,775 accepted player-only trades, 6 gave four or more players for one. It offers your only two quarterbacks (A2-20). Compared with accepted Superflex trades of players only, it would have listed 37% [34, 40] of the deals for a single player; among players both worth at least 1,000 points, 44% of the one-for-one deals lie beyond its limit. In accepted two-for-one trades the single player was worth more than both others together in 64% [58, 69], so the app's idea that packages must overpay is not what these managers did. Players without Lifetime Value are left out silently.

**5. Action plan.** The order does not follow the size of the benefit (A2-03). A slot whose only player is on bye is not reported (A2-56). Contradictions exist (A2-14, A2-32). Snoozing a slot three times silences it for the season (A2-33). New weekly projections do not reach an open plan (A2-15), a file for another week is used without a word (A2-16), and Refresh keeps old injuries (A2-30). After the trade deadline it still proposes trades (A2-34); in January it still thinks the season is on (A2-42).

**6. Waivers and rosters.** The cut list never touches taxi, injured reserve or your last player at a position (300 random rosters). It does cut a star whose name does not match the file (A2-11), the second quarterback in Superflex (A2-13), this week's starters (A2-14) and, before the rookie draft, up to ten players for rookies nobody can add yet (A2-09). "FAAB" appears in leagues without bidding: 27 of 89 public leagues would show it (A2-35).

**7. Draft assistant.** Better than expected. Following its first suggestion built stronger line-ups than taking the best player left (with sensible limits per position) in all four formats:

| Format | Best available | Assistant minus best available, points per week |
|---|---|---|
| Dynasty Superflex startup | 127.8 | +3.7 [2.6, 4.9] |
| Dynasty 1QB startup | 107.4 | +0.9 [0.0, 1.7] |
| Redraft half PPR | 91.8 | +1.7 [1.1, 2.2] |
| Redraft Superflex | 112.6 | +1.5 [1.0, 2.0] |

(SYNTHETIC, 12 drafts per format, all seats.) What it lacks: it does not stop collecting a position (7.5 quarterbacks in a 24-round 1QB draft), it recommends veterans in rookies-only drafts (A2-24), and while you wait 1.8 of its three names are gone by your turn, in 35% of turns all three.

**8. Messages.** Four mistakes that would embarrass you: the old league's name (A2-39), last year's date (A2-48), a reminder for $0 (A2-49), and a feed that shows failed claims as pickups (A2-38).

## Right, and better than expected

| What | Check |
|---|---|
| Which picks you hold in a draft | `draft.test.mjs`, 60 random drafts against brute force |
| FantasyCalc query for five formats | `formats.test.mjs` |
| Tight-end premium exactly once | `formats.test.mjs`, every player of a league |
| Lineup tab equals the true optimum | `results/advice.json`: 0.0 points lost in 224 team-weeks |
| Targets finds the cheapest offer inside its own band | `trades.test.mjs`, 400 random rosters against brute force |
| Safety rules of the cut list | `rosters.test.mjs`, 300 random rosters, more than 1,000 swaps |
| Buy and sell tips do not depend on the scale of either list | `right.test.mjs` |
| Without FantasyCalc nothing breaks and nothing is invented | `right.test.mjs` |
| Alert script in the app equals the one in `companion/` | `right.test.mjs` |
| Following Roster Rank does not hurt a healthy dynasty line-up | `results/advice.json`: 0.0 points a week over the season; 5% of its moves lose market value |

## What failed or did not help

- **Repairing the assistant's look ahead brings nothing measurable.** With the right distance to the next pick the four formats gave +4.2, +0.9, +1.7 and +1.4 points a week instead of +3.7, +0.9, +1.7 and +1.5. Fix the sentence, not the formula (A2-43).
- **Two suspicions were wrong.** The premium for tight ends is not counted twice, and values for draft picks are not lost on loading (all 162 pick entries in public FantasyCalc files carry an id); they are simply never used.
- **Roster Rank is less harmful than feared** for dynasty teams in season; the harm sits in the special cases above.
- **Keepers entered in advance** could not be tested: all 98 public pick lists were complete.
- The Sleeper documentation was not reachable. Facts about its data come from public test files on GitHub (`results/payload_facts.json`), a convenience sample.

## Limits and confidence

- Whether a defect exists: high confidence, each one is executed. How much it costs: high for idle starters and the play-off rule (real scores), medium for the rest.
- The real play-off check uses real scores with **random** schedules, because the archive has none, and two seasons only.
- The free agents of the synthetic leagues include more injured good players than real life. That inflates the redraft figure for Roster Rank and the share of pickups who cannot play.
- "Would have listed" is not "would have been accepted". Rejected offers are not in the archive, and consensus is not what these managers believed.
- All real leagues belong to one operator. Do not carry the trade figures over to casual leagues.

## Capability table

| Capability | Class | Why |
|---|---|---|
| Home: idle starters, empty slots and points for this week first (A2-01 to A2-04, A2-56) | Ready for production integration review | largest measured loss; patch and tests exist |
| Play-off aware "season is gone" (A2-05) | Ready for production integration review | checked on 834 real league seasons |
| League type taken from Sleeper (A2-06) | Ready for production integration review | one helper; wrong type changes every value |
| Safe cut list: unmatched names, Superflex, this week's starters, rookies before the draft (A2-09 to A2-14) | Ready for production integration review | rules only, no model; reverses one deliberate rule (unranked players first) |
| Draft board repairs: own picks, rookies only, late start, trades during the draft, reversal (A2-22 to A2-25, A2-40) | Ready for production integration review | small changes, checked against synthetic drafts; try one mock draft on Sleeper first |
| Weekly data: rebuild, wrong week, injuries, deadline, bidding (A2-15, A2-16, A2-30, A2-34, A2-35) | Ready for production integration review | facts from Sleeper, no model |
| Trade pages with both sides, roster spots, line-ups and picks (A2-19, A2-20, A2-52, A2-53) | Promising but requires further validation | needs the valuation engine (B), pick values (C) and trade evidence (D) |
| Buy and sell tips ordered by value (A2-27) | Promising but requires further validation | captures more of the gap in synthetic leagues only |
| Startup and rookie draft in one season; keepers entered in advance (A2-50, A2-51) | Blocked by data availability | needs one real Sleeper example of each |
| Which value redraft leagues use (A2-08) and what "fair" may promise (A2-54) | Requires an owner decision | season ranking, FantasyCalc's redraft value, or no trade page in redraft leagues |
| Offers of four or more players for one star | Not recommended | 6 of 1,775 accepted trades look like that |
| A cleverer look ahead in the draft assistant (A2-43) | Not recommended | no measurable gain in the simulation |

## Reproduce

From the repository root:

```bash
node --test "research/ffcc-2027/a-audit/decisions/*.test.mjs"                     # all tests, about 15 seconds
node research/ffcc-2027/a-audit/decisions/exp-advice.mjs                          # results/advice.json, about 1 minute
node research/ffcc-2027/a-audit/decisions/exp-draft.mjs                           # results/draft.json, about 30 seconds
python -W ignore research/ffcc-2027/a-audit/decisions/exp_real.py                 # lab Python environment; exports the public archive to a temporary folder, about 1 minute
node research/ffcc-2027/a-audit/decisions/exp-real.mjs                            # results/real.json, about 1 minute
node research/ffcc-2027/a-audit/decisions/payload-facts.mjs                       # results/payload_facts.json, needs the gh tool, about 3 minutes
node research/ffcc-2027/a-audit/decisions/prove-fixes.mjs                         # fixes.patch on a copy: both suites, results/fixes_proof.json and advice_fixed.json, about 1 minute
FFCC_EXPECT_FIXED=A2-01 node --test "research/ffcc-2027/a-audit/decisions/*.test.mjs"   # after repairing A2-01
```
