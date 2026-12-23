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

## Second look, after the corrections

EXECUTED with the engine as it stood from 15:31 to 16:08 UTC (only row 8 looks at the one before). `desk.mjs` and `trades.mjs` changed again at 16:08, after my last run: that version is not measured here. REAL points and prices, SYNTHETIC rosters. Leagues new to me: 24 in August, 24 in week 9, seasons 2021 to 2026, all teams, the first three proposals per goal, 3,021 in all. Picks count at the place their first owner really reached. Next-year prices end with season 2025. Points are points a week, brackets 95% ranges over seasons. Scripts: `2/second.mjs`, `2/pooled.mjs`.

| The page today | Promised | Arrived | Went wrong |
|---|---|---|---|
| August, win now | 5.0 points, -488 next year | 5.6 [4.7, 6.2], -356 [-621, -93] | 15% |
| August, more value | +721 next year | +805 [546, 1,059] | 30% |
| Week 9, win now | 5.9 points, -373 next year | 5.6 [5.2, 6.1], -43 [-153, 66] | 21% |
| Week 9, more value | +947 next year | +1,019 [829, 1,206] | 21% |

| | Claim | Verdict | Evidence | Smallest correction |
|---|---|---|---|---|
| 1 | A pick grows on the scale of its price | **confirmed** | Rounds 1 to 4 really grew 1.58, 1.38, 1.53, 1.50 times in a year, the page says 1.30, 1.44, 1.45, 1.38. Thirds and fourths come in in 62 of 1,580 value proposals, before in 80%. Whose pick it is counts too little: in week 9 firsts of the four strongest line-ups count 1,071 and became 716. | None. Counted in full (`FIX=3`) it helped neither goal. |
| 2 | The own list is an opinion | **confirmed** with the market's list | A receiver, 45th for the market, about 5th for the owner: 9.1 points for the owner, 8.6 for the partner. Without `app.crowd` 12.0 for both. | `gate.careful` should warn when `crowd` is missing. |
| 3 | At least 2 promised points | **confirmed**, by a little | Promises under 2 brought 2.1 and 2.4 points, but 30% and 36% went wrong, from 4 on 12% and 20%. | None |
| 4 | Never fewer than two starting quarterbacks | **confirmed** for the owner, missing for the partner | Owner: 0 of 3,021, also none in three-team trades and counter-offers. Partner: 92 proposals leave him fewer than two, 27 with "good reason to say yes", 13 leave none. | The same limit for him. Cost: 0.2 points in August [0.0, 0.4], none in week 9. |
| 5 | Middle teams pay less for a point late in the season | **wrong**, and it was my idea | Week 9, their win-now trades: with full limits 4.4 points instead of 3.1 (+1.3 [0.2, 2.4]), for 217 next year instead of 165. | Take the factor out (`desk.mjs:132`). |
| 6 | Untouchable players | **confirmed** | 0 of 486 proposals of all kinds | None |
| 7 | Sorting by surplus, wider search: no gain | **confirmed** | Surplus takes 0.3 and 0.4 points from the win-now list. In the value list only rebuilding teams change: fewer points lost, which they do not need, in August for 17% less value. Size 18: 0.0 points [-1.5, 1.6]. | None |
| 8 | Ageing trusted in full (15:31) | **confirmed**, on the same seasons | The reasoning is sound: 1 takes the age table at its word, the best fit would be 1.20. My own slope of real on promised price change is 1.13 and 0.94, with 0.65 it was 1.73 and 1.43. But the table, the lab's test and mine share the same seasons: no new season has tested it. The stated reason did not show in my leagues (with 0.65 August promised -475 and -512 arrived). | None |
| 9 | Texts: no sale of firsts in January | **confirmed** | `SUMMARY.md` was the last one and was corrected while I worked. | None |
| 10 | Bye weeks and third quarterback (my ideas) | byes **wrong**, third quarterback **confirmed** | Good against bad byes: 0.03 wins a season. The third quarterback is worth 2.2 and 2.3 points, the page counts 0.7 and 0.6. Win-now trades from three to two promised 5.5 and brought 4.2 (n 156). | Drop the byes. Warning: "worth about 2 points a week, mostly not in this number". |
| 11 | "The moment" (my idea) | **weaker than claimed** | REAL 2019 and 2020. The lab's test has two holes: such teams traded less before the injury too (the change is +1.1 percentage points [0.5, 1.8], not +0.2), and it sees no offers. But a bigger gap made no difference, 91% buy nobody and they pay no more. | No feature |

**The one change: row 5.** The only switch with more points at no clear price (next year -48, over leagues [-305, 231]). It held in four of six seasons and I tried about a dozen switches: likely, not proved. A price floor, fewer pieces, injured reserve as 30% of the weeks, a number for the third quarterback and whose first it is brought nothing. After rows 5 and 4 nothing in the engine is worth changing.

**The ten worst today**, taken from 288 pages as a player would, before the games. All ten say "good reason to say yes". Only one is a value trade: that list has lost its old fault.

| | Team | Gives | Gets | The page says | Came | Cause |
|---|---|---|---|---|---|---|
| 1 | Week 9, 7-1, title 18% | WR, 24, overall 7, injured reserve (6,030) + RB, 22 (511) | WR, 29, overall 26 (2,235) + RB, 28, overall 36 (1,706) + a late first (1,099) | +12.4, -1,794 next year | +6.0, -1,641 | A, B |
| 2 | Week 9, 5-3, title 16% | QB, 23, overall 3 (8,263) | WR, 23 (1,969) + WR, 23, questionable (2,312) + TE, 24 (2,163) | +12.0, -1,519 | +16.2, -2,237 | A, D |
| 3 | Week 9, 5-3, title 15% | QB, 23, overall 6 (6,480) + RB, 27 (315) | WR, 23, overall 15 (3,775) + RB, 25 (758) + TE, 22 (770) | +9.9, -1,188 | +0.9, -1,805 | A, D |
| 4 | Week 9, 6-2, title 26% | RB, 23, overall 12 (4,416) + WR, 22 (535) | RB, 26, overall 22 (2,776) + QB, 28, overall 59 (1,002) | +9.0, -987 | -1.2, -2,564 | A, C |
| 5 | August, title 22% | QB, 23, overall 42 (1,462) + QB, 24, overall 58 (1,060) | WR, 30 (793) + QB, 45 (668) + RB, 27 (967) | +8.1, -1,312 | -2.3, -3,592 | D |
| 6 | August, title 24% | RB, 22, overall 14 (3,775) | RB, 28 (1,362) + the partner's only starting QB, 34 (1,536) | +5.8, -1,573 | +8.1, +91 | A, C |
| 7 | Week 9, 4-4, title 15% | QB, 22, overall 17 (3,432) | RB, 28, overall 76 (747) + QB, 24, overall 30, doubtful (1,911) | +8.5, -1,201 | -4.0, -7,239 | A |
| 8 | August, title 22%, more value | own first of 2025 (598) | backup QB, 25 (267) + a late second (302) | +100, first on the list | -265 | E |
| 9 | Week 9, 5-3, title 8% | WR, 25, overall 10 (4,959) + a first (1,020) | RB, 22, overall 13 (4,182) + the partner's only starting QB, 30 (1,498) + WR, 25 (136) | +6.5, -189 | +13.1, +510 | C |
| 10 | Week 9, 2-6, title 0% | own firsts of 2027 and 2028 (1,191, 772) | RB, 22, overall 193 (239) + another first of 2027 (1,143) + TE, 25 (265) | +5.3, +3 | -0.9 | F |

Causes, counted in all 3,021 proposals. **A.** A young star leaves far under his price (67 of 1,441 win-now proposals under 87%): right as the last step of a negotiation, wrong as the first offer. One sentence is enough: "Open at the full price." **B.** From week 9 on injured reserve counts as out for the year. REAL: 42% of 83 such players in the top 200 played again in weeks 14 to 17 (`2/reserve.mjs`). Say so beside the trade. **C.** The partner keeps one quarterback or none (row 4). **D.** The third quarterback leaves, mostly uncounted (row 10). **E.** A first for crumbs: do not show a gain under 150 (22 proposals). **F.** A team without a chance pays with its own early first (7 proposals). Style: 76% have five pieces, of real trades only 30% have five or more. At most three would cost 1.5 points: show the smallest version that still works beside it.

**Would I follow it now?** JUDGEMENT: yes, both lists. Last time I refused the value list, now its promise arrived in each of five seasons. I would take the top three, strike out by hand what the table above shows, and open at the full price. No single proposal is a sure thing: in week 9 one win-now trade in five left the team worse off. Not checked: whether real managers say yes, FantasyCalc's own order (mine are expert lists), redraft, the screens, any season after these six.

## What was done with it (by the coordinator, after both looks)

| Proposal | Done | Result |
|---|---|---|
| Row 5, take out the lower limit late in the season | Yes | Same 24 leagues, before week 9: middle teams +1.0 points a week [0.1, 2.0], next-year value -30 [-119, 104] |
| Row 4, two quarterbacks for the partner as well | Yes, also in three-team trades, sequences and counter-offers | -0.2 points a week in August [-0.3, -0.1], nothing before week 9. The honest price of a deal the other side can live with |
| Row 2, say so when the market's list is missing | Yes, in `adapter/gate.mjs` | Test added |
| Row 10 and causes A, B, E, F: sentences | Yes: third quarterback, "open at the full price" under 87%, out until the end, paying with the own early first. Gains for later under 150 are not shown | Tests added |
| Style: a shorter version beside the long one | Yes, `simpler` in `d-trades/trades.mjs` | See section 3 of the trade report |
| Notes per manager | Not here. A small task on the roadmap | |

All tests of the trade engine were run again on this version (`d-trades/REPORT.md`, sections 4a and 8).

## Answers to offers

EXECUTED with `answer.mjs` of 16:36 UTC. REAL players, points and prices, SYNTHETIC rosters: 20 new leagues (2021 to 2025, August and week 9) and 3,775 offers, 2,399 from the rivals' own desks, the rest made up by me, mostly lowballs. I read 45 answers. "Came" as in the tables above. Scripts: `2/offers.mjs`, `2/offers_report.mjs`.

**What holds.** "No" is right on average: 2,564 refused offers would have cost 2.2 points a week and 894 next year. A counter improves the offer: to win now 4.1 points instead of 1.6 (ASSUMED: the rival agrees). The three worst answers:

1. "Take it: +5.2 points a week, -1,625." Week 9, 7-1, title 29%. I give WR, 24, overall 12 (4,416) + a first (608) for QB, 26, overall 29, injured reserve (1,969) + RB, 28 (1,706) + WR, 33 (250). That is 1.28 times what I get, and the answer does not say so. Came -7.1, -2,127.
2. A lowball puts my best player on the table. Week 9, 4-4, middle: a second + a third (539) for my first (1,039). Answer: send RB, 22, overall 5 (6,994) instead and get QB, 24, overall 6 (6,480) as well. 123 of 564 counters offer something dearer than the rival asked for.
3. "Say no. It costs you 17.0 points a week." Week 9, 3-5, title 0%, rebuilding: RB, 21, overall 17, injured reserve (3,280) for three backs of 24 to 27 (2,615). A rebuilding team says yes at once. Came -2.2, +2,091. 50 such offers (rebuilding, 1.1 times the price or more, refused only for points) would have brought 468 next year [269, 679].

**Is "take it" safe?** **Weaker than claimed.** 69% of the win-now takes give at least 15% more than they get. The page calls that "the last step of a negotiation, not the first offer". The answer says "take it" and drops this sentence on purpose (`w.code !== 'price'`). For 71% the own page has a trade with the same main piece, at least as many points and no worse a price.

**More doubt than for our own proposals?** Yes, in next-year value. REAL 2020 (the lab's files): of 100 promised 63 arrived in takes for later, 118 in own proposals. In my leagues 62 and 105, although no rival there knew more than I did: he sends what suits him. In points a week no clear difference (4.5 promised, 3.9 [2.4, 5.2] arrived).

**The one change: under `openAt` (0.87) never "take it".** Name the price, ask for the full price first, keep the offer as the last word. That concerns 337 of 647 takes. For 79% of them a version exists that still gives the rival a reason, mostly one piece away: +488 next-year value [374, 605] and +0.4 points [0.0, 0.7] against the offer (ASSUMED: he agrees; if not, the offer is still there). Tested by asking `answer` again with `maxRatio` at 1/0.87.

**Second, cheap:** a counter keeps the piece he asked for and adds nothing dearer. 187 of 564 counters become a "no", the others bring as much as before.
