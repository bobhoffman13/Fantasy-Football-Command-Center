# Review 2: Football. Would an excellent dynasty player follow this advice?

**Answer.** The "win now" half of the trade page: mostly yes. The "more value for next year" half: no, it gives good players away for third and fourth round picks. That is one
error of scale, found and tested below. The owner's own list is also believed completely, although the summary says it is not. "Sell firsts in January" is wrong.

**How I tested.** Twelve-team Superflex leagues with TE premium and REAL players, dated expert ranks, points and prices: start-up draft two years earlier, two rookie drafts, three
teams that play for now, three that love youth, one owner whose own list is far from the market. Rosters are SYNTHETIC. Seasons 2023 to 2026, three leagues each, all twelve teams in turn, in August
and before week 9, through `adapter/` and `d-trades/`. Then I followed the proposals through the real season and to the prices of the next August. Ranges are 95% over three or four seasons only.
First `python -I review/2/world.py 2026 /tmp/rev2` (one call per season, writes real names to /tmp), then the scripts named below, all in `review/2/`.
"The app's path" means the way the app will call the engines: through the adapter, with the order of a price list.

## Findings
| | Claim, where | Verdict | Evidence | Matters | Smallest correction |
|---|---|---|---|---|---|
| 1 | Next-year numbers are honest, "98% arrives" (D 1.3, SUMMARY 4) | **wrong** on the app's path | EXECUTED: a fourth of the next draft costs 148 and is counted as 806 for next year, a first as 821. Before week 9 80% of the "later" proposals bring in a third or fourth, and these supply 72% of the promise. In the lab's own invented leagues 73% and 63% (`late_picks.mjs`, `late_picks.mjs invented`). REAL prices: in August 900 were promised and -34 [-385, 318] arrived, in week 9 1,032 and 448 [-573, 1,469] (`arrived.mjs august`, `week9`) | Very much: it is half of the page | Price comes from the flat rank curve, growth from the steep consensus scale. Take both from the curve. Tested with `FIX=2`: +506 [294, 718] in August, +434 [202, 666] in week 9, better in all six cells |
| 2 | Own opinions count 24% and 15% (SUMMARY 3, D 1.2) | **wrong** on the app's path | EXECUTED: a receiver the market ranks 45th and the owner 5th goes from 8.6 to 14.8 points, not to 9.5, and the partner is judged with 14.8 too. Nobody fills `views`. Eight own lists, each rank moved by about a third: 24 trades promise 4.1 points, the market's list sees 2.9 (`own_list_and_drops.mjs`) | Much: the main protection is not connected | Points of all players from the market's season order; the owner's list only as `views.points` |
| 3 | Sell firsts in January (SUMMARY 7, C 6) | **wrong** | REAL, the lab's own `pick_prices.json`: a Superflex first brought 1,502 in January and February, 1,863 after the NFL Draft; known slots cost 1.20 times as much [1.16, 1.26]. May has four times as many trades (`rules.mjs`, R1). In 2026 expert values did not rise at the draft, so the lead may shrink | Much, every year | "Sell when the pick is on the clock." The buying half may stay |
| 4 | 6% of the trades leave you worse off (SUMMARY, edge 1) | weaker than claimed | REAL points: the average holds, 4.6 promised, 4.4 [2.6, 6.2] arrived in August (n 420), 5.6 and 5.2 [3.1, 7.4] in week 9 (n 415). But 28% and 24% of these win-now trades made the line-up worse | He will judge the page by its first failures | Say "one in four goes wrong, the average is good" |
| 5 | Under two points is a coin flip (adapter) | confirmed, not applied | REAL points: worse off in 44 to 50% under 2 points, 35 to 39% from 2 to 4, 14 to 22% above. Yet 97 of 835 win-now proposals promise less than 2, because `minPoints` is 0.5 | Some | `minPoints` 2 |
| 6 | Superflex is covered | weaker than claimed | 40 win-now proposals leave fewer than two starting quarterbacks (top 26). They promised 4.3 points, 1.4 arrived, 42% went wrong | Much for these teams | Warn below three, never go below two unasked |
| 7 | Limits per point (`perPoint`, `spend`) | weaker than claimed | EXECUTED: a point may cost the same in week 2 (16 weeks left) and in week 12 (6 left) (`rules.mjs`) | Some, at the deadline | Middle teams: times the share of weeks left |
| 8 | Three seasons: go for it from any position (F 9) | confirmed, as far as it can be | I tried to break it. 36 weak teams took the three best win-now deals in August: from place 7.9 to 3.0 by REAL points, first in 15 cases instead of 3, for 14% of the team's value a year later (`go_for_it.mjs`). Everybody said yes; nobody can check that | Much | Add: "only if two of three deals are done before week 3" |
| 9 | Half of a paper gain disappears | confirmed | REAL prices, win-now trades in August: cost promised 545, real 514 | | None |

**Judged, not retested.** *Sunday pickup:* +0.64 wins is against a roster nobody touches; for this owner the +0.20 counts. Its drops are fine: one of 33 cost somebody worth keeping. *A third of the money every week:* harmless, a quarter and a half did as
well. But after four such weeks 20% is left. Bid only when somebody would start for you; for redraft this rests on 36 small leagues. *Never move up in rookie drafts:* right. But C says it pays
"if you value him 50% higher", and D measured that own dynasty values are worth 0%. One of the two must go. *Questionable starters, handcuffs, no spreading:* I play it the same way.

## The ten worst recommendations
Prices on the desk's scale. "Came" is REAL: points a week to week 15, and the December price of the players. Run `show.mjs 2026 august 2 2 3`, `show.mjs 2026 week9 1 "1,5,9" 5`, `show.mjs 2026 week9 3 "3,7" 3`; names appear on the screen only.

| | Team | Gives | Gets | The page says | Came | Cause |
|---|---|---|---|---|---|---|
| 1 | August, rebuilding | WR, 26, overall 5 (6,994) + RB, 23, overall 31 (1,969) | WR, 24, overall 6 (6,480) + a third + a fourth | +1,769 next year, "good reason to say yes" | +4.0, by luck | Finding 1: a top-ten back for two lottery tickets |
| 2 | 2-6 | RB, 27, season rank 10, 16 points (511) | contender's 2028 second, a third, a fourth (651) | +1,269 | -23.5 | Finding 1. The contender gains 7.8 points; at the lab's own median price he would pay more than twice that |
| 3 | 6-2 | 2029 first (598) | WR, 32, overall 269 (158) + a third + a fourth | +617, "good reason to say yes" | 0.0 | Finding 1 |
| 4 | 5-3 | rookie WR, 22, overall 107 (500) | QB, 36, overall 162 (301) + a third + a fourth | "more value for next year", +763 | +5.1 | Finding 1. Value for next year in a man of 36 |
| 5 | 5-3 | QB, 25, overall 43 (1,394) + a second | WR, 25, overall 65 (887) + 2028 first + a fourth | +325 | -6.2, price -1,491 | Findings 1 and 6: quarterbacks 18, 28 and 29 are left |
| 6 | 5-3, title chance 7% | TE, 23, best of his position, overall 23 (3,432) | QB, 32 (1,617) + RB, 28 (442) + 2029 first (662) | +6.6 points for 481 | +9.4 | 21% under price passes, because half of a loss is forgiven. In TE premium he is the last one I sell |
| 7 | 7-1 | WR, 26, overall 6 (6,480) + 2028 first | WR, 27, overall 13, questionable (4,182) + QB, 38 (618) + TE, 33 (625) | +8.8 | -2.0 | The list is sorted by points only. The same two veterans for a first, a third and a fourth stood second with +8.3 and kept the star |
| 8 | 5-3 | WR, 25, overall 36 (1,706) + a second | RB, 27 (511) + WR, 33, injured reserve (489) + 2028 first (799) | +4.8 | +12.4, price -624 | Price is rank only: a man of 33 on injured reserve still pays 489 |
| 9 | Any | his firsts, in January | the January price | "that is the time to sell" | 20% less than in May | Finding 3 |
| 10 | Any | what he likes less | WR, 45th on the market list, 5th on his own | 14.8 points for both sides | | Finding 2 |

With the correction of finding 1 numbers 1 to 4 no longer appear. The 2-6 team is then told to sell a back of 28 and an injured receiver for a first, a second and a young receiver. That is what I would ask for, too.
"Came" is hindsight: it shows luck as well as judgement.

## What an excellent player does and the tool does not know
1. **People.** "I never sell him", "he never sells him", "he wants a quarterback", "he refused this in May". The search knows no untouchable player at all. The owner far from the market got eight proposals;
   by his own list he received half of what he gave (SYNTHETIC, few cases). *Cheap:* a list of untouchables as a filter and two lines of notes per manager.
2. **Insurance.** A third quarterback, and bye weeks. The app has none. *Cheap:* a file with 32 bye weeks once a year, a warning from finding 6, and one when two starters of a position rest in the same week.
3. **The moment.** The best offer goes out on the Monday after a contender lost his starter, and to three contenders at once. *Cheap:* on Monday one line per rival: who is newly out, which hole that leaves, who on my bench
   fills it. The desk already computes that gain from the injury marks.

## Keep exactly as it is
- The win-now search with the market's list. Its average promise held in real seasons, and from four points on four of five proposals helped.
- No percentage for a yes, no single score, trade advice only for dynasty, and the rule check: 423 proposals, none illegal by my own check.
- At equal price the producer for a contender, the top of the rookie list, the two-line rule, half of a paper gain.

**Limits.** Three or four seasons, overlapping teams, expert order instead of FantasyCalc, accepted trades assumed. Not looked at: redraft trades, live drafts, the screens.
