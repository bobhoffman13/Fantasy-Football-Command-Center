# F. Several seasons ahead: which plan wins titles, and how far can anybody see?

Every number carries one of three labels. **REAL**: measured on real leagues or real seasons, by this lab. **SYNTHETIC**: from the simulated league in this directory; that is never proof. **ASSUMED**: nobody has measured it, a range is given and tested.
"Title points" are percentage points of title chance, added up over the seasons named. An average team collects 8.3 a season, 25 in three, 42 in five.

## 1. Answers

1. **The best plan depends on how many seasons you count.** (SYNTHETIC, chart in section 4)
   - *Three seasons:* turn depth into elite players, or go for it now. That holds from a strong, a middling and a weak start. Which of the two leads depends on the version of the market.
   - *Five seasons:* a strong team keeps going. A middling or weak team does better if it sells for one or two years **and then buys**. For the middling team that lead is gone as soon as next year's firsts are dearer or three rivals do the same.
   - *Eight seasons:* the rebuild leads in four of the five versions of the market that I tried, in one of them only narrowly. In the fifth, strong and middling teams do as well by going for it. No real data can check that.
2. **A rebuild needs an end.** Selling and then only waiting brings less than half of the gain. Selling without an end brings nothing, and a strong team loses by it. One year of selling did about as well as two. (SYNTHETIC)
3. **Honest sight is short.** Real leagues let me check one year ahead. There the simulated league forgets as fast as real ones, partly because I set it up that way. Nothing beyond one year has been measured. In the simulation the lead of a strong over a weak team shrinks from 12.6 points of title chance in season 1 to 1.8 in season 5.
4. **Selling one older starter for a younger player of equal price does not pay back in titles within three seasons, whatever your title chance is today.** Over five seasons it is about level. (SYNTHETIC)
5. **At the deadline a team in a playoff place may pay next year's first for an older producer.** It gains about 3 points this season, and after three seasons about 3 are still there. After five nothing is left. Outside the playoff places it brings little over three seasons and costs over five. (SYNTHETIC)
6. **The middle is not the worst place to be. The bottom is.** But one more point of strength is worth more the better you already are. (SYNTHETIC)
7. **Three assumptions move the five-season result most:** how much rookies gain after you bought them, how much less the market pays for next year's points, and the price of next year's first.
8. **The app does not need this simulator.** A two-line rule did as well as a simulation made for one team. (SYNTHETIC)

**For your three teams:** take the rank of each team's line-up strength in its league in May, decide how many seasons count for you, and use the rule in section 9. A simulation of that one team would tell you nothing reliable beyond that.

## 2. Does the simulated league behave like real ones?

This test came first. A league in which nobody follows a special plan must forget as fast as real leagues do. 700 simulated leagues against the lab's measurements on 275 real ones (R2, 2019 to 2020):

| What | REAL [95%] | SYNTHETIC | Verdict |
|---|---|---|---|
| All-play record, this year against next year (correlation) | 0.38 [0.35, 0.41] | 0.39 | fits (tuned) |
| Points scored, this year against next year | 0.39 [0.36, 0.42] | 0.41 | fits |
| Wins, this year against next year | 0.24 [0.21, 0.27] | 0.26 | fits |
| Bottom four stay in the bottom four | 45% [42, 47] | 45% | fits |
| Bottom four reach the top four | 22% [19, 24] | 23% | fits |
| Bottom four reach the top six | 37% | 38% | fits |
| Top four stay in the top four / fall to the bottom four | 46% / 23% | 45% / 22% | fits |
| After week 9: bottom four finish there / top four make the top six | 74% / 88% | 71% / 88% | fits |
| True distance from the average that disappears in a year | 48% | 52% | fits |
| Share of luck in the differences in wins | 48% (2020; a review of 2019 gets 56%) | 50% | fits (tuned) |
| Share of the day-one roster in the differences in wins | 17% | 24% | **too high**, although tuned |
| Preseason line-up strength, this year against next year | 0.51 [0.48, 0.54] | 0.68 | **too steady** |
| Spread between teams, share of the average score (Superflex, TE premium) | 10.2% [9.7, 10.7] in 2019, 10.8% [10.6, 11.1] in 2020 | 10.6% | fits |
| First half against second half of a season (all-play) | 0.52 and 0.65 | 0.48 | slightly loose |
| Trades per league and year | 17.7 to 19.8 | 19.5 | tuned |

**Verdict: good enough for one year ahead.** Results persist as in real leagues. The first line is tuned and the lines on points, wins and ranks are its close relatives, so they are friendly checks, not independent ones. Rosters persist too well, so the simulator is a little too sure about next year's line-up strength.
For two years and more there is no real measurement. In the simulation the carry-over of true strength is 0.48 after one year, 0.29 after two, 0.16 after three and 0.07 after four.
A bottom-four team makes the top six after one, two and three years in 38, 43 and 46% of the cases (chance: 50%); only the first number can be compared (REAL: 37%).
A champion repeats in 14% of the simulated leagues (chance: 8%). The real archive has no champions, so this could not be checked.

The player world against real players and prices:

| What | REAL | SYNTHETIC |
|---|---|---|
| Price kept after a year: under 23 / 25 to 26 / 27 to 28 / 29 and older | 1.16 / 0.82 / 0.63 [0.49, 0.77] / 0.60 [0.44, 0.78] | 1.16 / 0.84 / 0.76 / 0.70 |
| Same price, 3 or more years older: extra points above replacement this season | 12 [6, 17] | 15 (tuned) |
| ... and how much more the younger one is worth after a year | 32% [26, 38] | 27% (tuned) |
| Typical gap between two equally priced players after 1 / 2 years | 2.1 / 3.4 times | 2.1 / 2.7 times |
| Pick 1.01: elite / starter / useful / bust | 54 / 34 / 7 / 6% | 53 / 38 / 7 / 2% |
| Pick 1.12: elite / starter / useful / bust | 21 / 40 / 17 / 22% | 26 / 46 / 19 / 10% |
| Next year's first, one year after the trade | 1.34 times the price (expert value 1.22 [1.11, 1.75]; few classes) | bought 1.74, sold 1.59 |
| Older players sold, one year after the trade | 0.62 to 0.64 | 0.73 |

**Three misfits matter.** Players from 27 on lose a little too little value: inside the real intervals, but at their upper end. That flatters going for it. Next year's firsts gain too much. That flatters collecting picks and rebuilding. Late firsts bust too rarely. Section 3 therefore repeats everything with dearer picks, section 8 with faster and slower ageing.

*Tuned* means: I set seven ASSUMED values while looking at real numbers (spread in the start-up draft, how rivals price the present, manager skill, trade attempts, the market's discount for later points, the worth of each position, rookie growth). The lines marked *tuned* were the targets. All other lines are checks.
No real number was changed. Points, spreads, ageing, prices, pick prices and rookie classes come from the lab's current files at run time.

## 3. Seven plans from three starting positions

580 simulated leagues. Every plan plays in the same leagues with the same players and the same luck, so differences are not luck. Every trade costs the market price plus 10% (ASSUMED; 0 to 25% tested in section 8); because pieces never fit exactly, our team really paid 13 to 20% more than it received. The partner must want the deal from his own point of view. Rivals trade, draft, use waivers and decide each year whether they go for it.

| Plan | What it does |
|---|---|
| Hold | no trades at all; drafts, cuts and uses waivers like everybody |
| Balanced | two small trades a year, points and youth weighed at market rates |
| Go for it now | every year: picks and young bench players for producers |
| Retool | old starters into younger ones, but the line-up must stay good |
| Rebuild, then buy | two years of selling everything older for youth and picks, then go for it |
| Collect picks | three years of turning players into future firsts and seconds, then balanced |
| Consolidate | two or three good players for one top-24 asset |

Title points **more than hold**, ± one standard error (SYNTHETIC):

| Plan | strong, 3 seasons | middle, 3 | weak, 3 | strong, 5 seasons | middle, 5 | weak, 5 |
|---|---|---|---|---|---|---|
| Hold itself (its own total) | 38 | 21 | 11 | 56 | 35 | 24 |
| Balanced | +16.1 ± 1.0 | +12.7 ± 1.0 | +9.6 ± 0.8 | +22.2 ± 1.5 | +17.3 ± 1.4 | +12.7 ± 1.3 |
| Go for it now | +26.6 ± 1.2 | +21.8 ± 1.1 | +18.7 ± 1.0 | +30.6 ± 1.8 | +24.0 ± 1.6 | +19.1 ± 1.5 |
| Retool | +16.9 ± 1.1 | +15.3 ± 1.0 | +14.1 ± 0.9 | +25.0 ± 1.6 | +22.2 ± 1.5 | +19.8 ± 1.4 |
| Rebuild, then buy | -10.4 ± 1.4 | +3.1 ± 1.2 | +7.9 ± 0.9 | +29.7 ± 2.3 | +44.0 ± 2.1 | +43.6 ± 1.8 |
| Collect picks | -30.3 ± 1.2 | -15.2 ± 1.0 | -7.6 ± 0.7 | +6.4 ± 2.1 | +20.6 ± 1.9 | +22.1 ± 1.6 |
| Consolidate | +27.7 ± 1.1 | +23.6 ± 1.1 | +18.9 ± 1.0 | +34.8 ± 1.7 | +30.7 ± 1.6 | +23.8 ± 1.6 |

What else changes over five seasons (SYNTHETIC):

| Plan | playoff seasons, strong / middle / weak | playoff chance in the worst season | assets after five seasons (league average = 1) | trades it starts, middle |
|---|---|---|---|---|
| Hold | 3.0 / 2.4 / 1.9 | 29% / 18% / 10% | 1.00 / 1.01 / 1.03 | 0 |
| Balanced | 3.5 / 2.9 / 2.4 | 38% / 26% / 17% | 0.74 / 0.74 / 0.76 | 11 |
| Go for it now | 3.5 / 3.0 / 2.6 | 38% / 27% / 20% | 0.52 / 0.51 / 0.50 | 23 |
| Retool | 3.6 / 3.2 / 2.8 | 43% / 33% / 23% | 0.81 / 0.78 / 0.76 | 16 |
| Rebuild, then buy | 3.1 / 2.9 / 2.7 | 14% / 8% / 5% | 0.99 / 0.97 / 0.93 | 28 |
| Collect picks | 2.4 / 2.1 / 1.9 | 7% / 3% / 2% | 1.57 / 1.49 / 1.43 | 26 |
| Consolidate | 3.6 / 3.2 / 2.8 | 41% / 33% / 22% | 0.63 / 0.62 / 0.61 | 17 |

The best plan in other versions of the market, with title points over hold, strong / middle / weak start. "Or" names plans that cannot be told apart from it (SYNTHETIC):

| Version | leagues | three seasons | five seasons |
|---|---|---|---|
| Main case | 580 | consolidate +28 (or go for it now) / consolidate +24 (or go for it now) / consolidate +19 (or go for it now) | consolidate +35 (or rebuild, then buy) / rebuild, then buy +44 / rebuild, then buy +44 |
| Rivals do not trade with each other | 300 | consolidate +26 / consolidate +25 (or go for it now) / consolidate +20 (or go for it now) | consolidate +35 / rebuild, then buy +42 / rebuild, then buy +46 |
| Three rivals follow the same plan, 15% friction | 280 | consolidate +12 (or go for it now) / consolidate +13 (or go for it now) / consolidate +10 (or go for it now) | consolidate +13 (or balanced, go for it now, retool) / consolidate +17 (or go for it now, rebuild, then buy) / rebuild, then buy +17 (or balanced, consolidate) |
| Next year's first at 0.70 instead of 0.54 of a known first | 300 | go for it now +32 (or consolidate) / go for it now +31 / go for it now +25 | consolidate +42 (or go for it now) / rebuild, then buy +44 (or go for it now, consolidate) / rebuild, then buy +49 |
| Next year's first at 0.80 | 160 | go for it now +34 / go for it now +33 / go for it now +28 (or consolidate) | go for it now +49 (or consolidate) / rebuild, then buy +41 (or go for it now, consolidate) / rebuild, then buy +48 (or go for it now) |
| Rookies gain as in 2019 to 2021 (1.5 times) | 300 | consolidate +22 (or go for it now) / consolidate +23 (or go for it now) / consolidate +19 (or go for it now) | rebuild, then buy +40 / rebuild, then buy +46 (or collect picks) / rebuild, then buy +47 (or collect picks) |
| Our trader takes any fitting deal, not the best one | 300 | consolidate +19 (or go for it now) / consolidate +19 / consolidate +14 | consolidate +24 (or retool) / rebuild, then buy +27 (or consolidate) / rebuild, then buy +29 |

**Robust in every version**
- Over three seasons the leader is always consolidate or go for it now, from every start. Collecting picks is always last.
- Over five seasons the rebuild is best, or level with the best, for middling and weak teams.
- Retool was ahead of balanced in six of the seven versions and level in one. It also leaves more assets than going for it or consolidating.

**Depends on the version**
- Which of consolidate and go for it leads. With dearer picks it is go for it, otherwise consolidate or neither.
- How safe the rebuild's lead is for a middling team. With dearer picks, with three copycats, or if our trader takes any fitting deal, it cannot be told apart from going on.
- A strong team over five seasons: going on leads in five versions. The rebuild is level in the main case and leads only if rookies gain as much as in 2019 to 2021.

**Do not trust the size of the lead over hold**
- Our simulated trader looks through eleven rosters and takes the best deal. If he takes any deal that fits, 66% of the lead is left for the two best three-season plans.
- He starts 11 to 29 trades in five seasons. A real team makes about 3 a year, so 15 in five seasons (REAL, R1). Going for it and rebuilding need far more deals than usual.
- In real leagues in-season trades showed no gain at all (REAL, R2).
- When three rivals follow the same plan and trades cost 15%, 49% of the five-season lead is left for those two plans and 31% for the rebuild.

## 4. What is left when the plan ends

![Title chance by season](results/plans_by_season.png)

490 leagues, plan for five seasons, then three seasons without trades (SYNTHETIC). Title points over hold:

| Plan | seasons 1 to 5: strong / middle / weak | seasons 6 to 8 | all eight |
|---|---|---|---|
| Balanced | +22 / +17 / +17 | -10 / -12 / -10 | +12 / +5 / +6 |
| Go for it now | +34 / +26 / +23 | -14 / -17 / -17 | +19 / +9 / +6 |
| Retool | +30 / +26 / +21 | -4 / -6 / -9 | +26 / +20 / +12 |
| Rebuild, then buy | +39 / +43 / +48 | +18 / +12 / +10 | +57 / +55 / +58 |
| Collect picks | +11 / +18 / +23 | +68 / +58 / +58 | +79 / +77 / +82 |
| Consolidate | +36 / +32 / +27 | -13 / -15 / -14 | +24 / +16 / +12 |

**Going for it now is partly a loan.** In seasons 6 to 8 the two plans that win now give back 35 to 73% of what they had gained. Their title chance in season 8 is about 1%.
If you go all-in for one year only and trade in a balanced way afterwards, little is left after five seasons: +1.3 ± 2.4 from a strong, +3.4 ± 2.2 from a middling and -1.9 ± 1.9 from a weak start, compared with a team that waits for that one year and then trades in the same way.

**When is patience worth it?** Over eight seasons the rebuild beats consolidating if a title next year is worth at least 0.85 of a title this year for a strong team, 0.78 for a middling and 0.67 for a weak one. In the four other versions below these numbers are 0.89 to 0.93, 0.76 to 0.93 and 0.76 to 0.82. How much a later title is worth to you is a question of taste, not of data.

All eight seasons, title points over hold, strong / middle / weak (SYNTHETIC; 80 to 140 leagues in the last four lines, ± 4 to 10):

| Version | go for it now | retool | consolidate | rebuild, then buy | collect picks |
|---|---|---|---|---|---|
| Main case | +19 / +9 / +6 | +26 / +20 / +12 | +24 / +16 / +12 | +57 / +55 / +58 | +79 / +77 / +82 |
| Small rookie gains (0.76) | +22 / +21 / +13 | +30 / +27 / +32 | +29 / +24 / +13 | +55 / +48 / +47 | +54 / +58 / +60 |
| Patient market (0.8) | +41 / +31 / +27 | +50 / +33 / +31 | +38 / +38 / +33 | +56 / +69 / +63 | +54 / +56 / +72 |
| Next year's first at 0.80 | +39 / +33 / +15 | +34 / +37 / +19 | +36 / +31 / +19 | +57 / +74 / +52 | +46 / +63 / +54 |
| All three at once | +58 / +53 / +60 | +59 / +63 / +57 | +38 / +48 / +49 | +61 / +61 / +78 | -2 / +14 / +14 |

The rebuild leads clearly in three versions and for a strong team only narrowly in the patient market. When all three assumptions turn against youth, going for it and retooling are as good for strong and middling teams; a weak team still does best with the rebuild. Collecting picks wins clearly only in the main case and is last when everything turns against it. It rests on one price.

**A rebuild needs an end.** The same rebuild with other endings, 340 leagues. Title points over hold after five seasons; in brackets with next year's first at 0.70, 160 leagues (SYNTHETIC):

| Ending | strong | middle | weak | assets after five seasons, middle |
|---|---|---|---|---|
| Sell one year, then buy | +32.4 ± 3.0 (+42) | +46.1 ± 2.6 (+47) | +36.3 ± 2.5 (+46) | 0.75 |
| Sell two years, then buy (the plan in section 3) | +29.0 ± 3.0 (+36) | +47.8 ± 2.9 (+43) | +42.4 ± 2.4 (+52) | 0.98 |
| Sell three years, then buy | +21.7 ± 2.9 (+15) | +35.2 ± 2.6 (+33) | +32.7 ± 2.0 (+36) | 1.23 |
| Sell two years, then wait | +5.3 ± 3.0 (-2) | +21.9 ± 2.5 (+15) | +16.2 ± 2.0 (+17) | 1.40 |
| Never stop selling | -19.6 ± 2.7 (-28) | -2.4 ± 2.3 (-7) | -3.7 ± 1.8 (-3) | 1.72 |

- More than half of the gain comes from buying producers afterwards. Youth alone wins few titles in five seasons.
- One year of selling is about as good as two, and only one season is lost. For a weak team two years were better by 6 ± 3 points (6 ± 4 with dearer picks).
- The team that never stops selling owns the most assets and wins the least.

## 5. How far ahead can anybody see?

- **Checked against real leagues: one year.** (REAL) Beyond it only the player side is partly checked (prices after two years).
- **The starting position fades.** Lead of a strong over a weak team that both hold: 12.6, 9.3, 5.1, 3.0, 1.8 points in seasons 1 to 5 (± 0.7). After four to five seasons today's strength says almost nothing. (SYNTHETIC)
- **In one single league the better plan is often not better.** For all pairs of the seven plans, the one that is better on average has the better title chance in 71, 70, 65, 64, 68% of the leagues in seasons 1 to 5. Among the four similar plans (balanced, go for it, retool, consolidate) it is 60, 57, 54, 53, 54%. A coin gives 50%. (SYNTHETIC)
- **The "best" plan is best in 21 to 40% of single leagues.** Pure guessing among seven gives 14%. (SYNTHETIC)
- **Across 30 plausible sets of assumptions** the ranking of all seven plans, counted up to season 1, 2, 3, 4, 5, agrees with the main case at 0.97, 0.97, 0.94, 0.84, 0.76 (rank correlation; repeating the main case with as few leagues gives 0.97, 0.97, 0.97, 0.93, 0.91). The coarse order survives. The winner over five seasons does not: it is the same as in the main case in 27% (strong), 53% (middle) and 73% (weak) of them.

**My answer:** to choose between similar plans you can see **two seasons**. The coarse question "sell everything or go for it" can be discussed for up to five, as a tendency without numbers. Everything beyond is story-telling.

## 6. The exchange rate: a title chance now against later

![One trade](results/exchange_rate.png)

620 leagues. A team makes **one** trade at market price plus 10% and then holds; the same league without the trade is the comparison. 4,051 of 7,440 teams found such a deal in May, 4,244 at the deadline. Title points (SYNTHETIC):

| May: sell an old starter for a younger player | title chance before | this season | three seasons | five seasons |
|---|---|---|---|---|
| Strength rank 1 | 21% | -3.8 ± 0.6 | -6.7 ± 1.3 | -5.0 ± 1.9 |
| Strength rank 2 | 14% | -2.9 ± 0.5 | -3.1 ± 1.1 | -0.3 ± 1.7 |
| Strength rank 3 | 11% | -2.0 ± 0.4 | -2.5 ± 1.0 | -0.0 ± 1.6 |
| Strength rank 4 to 5 | 9% | -1.9 ± 0.3 | -3.0 ± 0.6 | -1.4 ± 0.9 |
| Strength rank 6 to 7 | 7% | -1.2 ± 0.2 | -1.6 ± 0.5 | +0.8 ± 0.9 |
| Strength rank 8 to 9 | 5% | -1.3 ± 0.2 | -1.7 ± 0.6 | -0.2 ± 0.9 |
| Strength rank 10 to 12 | 3% | -0.6 ± 0.1 | -0.7 ± 0.3 | +0.6 ± 0.7 |

- **There is no title chance below which the trade pays back within three seasons.** The weaker the team, the smaller the loss. Over five seasons it is level for everybody but the strongest team.
- No group gains within three seasons either when trades cost nothing extra, or with the rookie gains of the past (`exchange_no_friction.json`, `exchange_past_rookie_gains.json`).
- Why, if the younger player gains 27 to 32% in price? Because price does not win titles. Buying with it later does (section 4).

| Deadline: pay next year's first for an older producer | title chance before | this season | three seasons | five seasons |
|---|---|---|---|---|
| Place 1 to 2, strong line-up | 28% | +3.5 ± 0.3 | +3.3 ± 0.6 | +0.7 ± 1.0 |
| Place 3 to 4, strong line-up | 17% | +3.3 ± 0.3 | +2.5 ± 0.7 | -1.4 ± 1.2 |
| Place 3 to 4, average line-up | 9% | +3.5 ± 0.4 | +3.1 ± 0.9 | -0.9 ± 1.4 |
| Place 5 to 6, average line-up | 6% | +2.8 ± 0.3 | +2.2 ± 0.8 | +0.3 ± 1.2 |
| Place 7 to 8, average line-up | 3% | +1.6 ± 0.2 | +0.3 ± 0.8 | -2.5 ± 1.4 |
| Place 9 to 12, average line-up | under 1% | +0.3 ± 0.1 | -0.9 ± 0.6 | -2.3 ± 1.2 |
| Place 9 to 12, weak line-up | under 1% | +0.2 ± 0.0 | -0.5 ± 0.3 | -4.0 ± 0.7 |

**Rule to remember: in a playoff place after week 11, next year's first may go for an older producer. Outside, keep it.**
Average per team and year (SYNTHETIC): the rule gains +0.82 ± 0.09 title points over three seasons. A table with 15 cells, fitted on other leagues, gains +0.84 ± 0.11. So the simple rule loses nothing. Over five seasons the rule is level (-0.08 ± 0.14) and buying in any position loses (-0.94 ± 0.19).
**Selling at the deadline:** a team in places 9 to 12 with a weak line-up that sells an old starter for a first loses 0.1 points this season and is -0.5 ± 0.6 after three and +1.9 ± 1.0 after five seasons. It costs nothing now and brings little unless the pick is turned into points later.

## 7. "The middle is the worst place to be"

Title chance by line-up strength on day one (SYNTHETIC; strength in spreads between teams, 0 = average):

| Strength | -2 | -1.5 | -1 | -0.5 | +0 | +0.5 | +1 | +1.5 | +2 |
|---|---|---|---|---|---|---|---|---|---|
| Title | 0.6% | 1.4% | 2.5% | 4.0% | 6.5% | 10% | 15% | 21% | 27% |
| Playoffs | 13% | 19% | 27% | 37% | 50% | 63% | 72% | 81% | 88% |

- The claim is wrong as it stands. Holding for five seasons brings 56 title points from a strong, 35 from a middling and 24 from a weak start. With the best plan it is 91, 79 and 68.
- What is true: the curve bends upwards. The same step of strength is worth 1.8 times as much at +1 as in the middle, and 6 times as much as near the bottom. Points added to a good team win more titles than points added to a middling one.
- What follows: a middling team should choose a direction. A little of everything (balanced) brings it 17 title points over hold in five seasons, going up (consolidate) 31, selling first and then buying 44. The order of the last two is not safe (section 3).
- In real leagues a middle team ends next year in the top, middle and bottom third equally often: 33 / 35 / 33% (REAL, R2).

## 8. What would change the answer?

Each assumption at the low and the high end of its range, 60 leagues each. Shown is rebuild minus consolidate over five seasons, average of the three starts; main case +9. Differences between two cells under about 10 points are noise. (SYNTHETIC)

| Assumption | low end | high end | collect picks minus hold, low / high |
|---|---|---|---|
| Gain of rookies after the purchase, against veterans of the same price: 0.76 to 1.61 times (C, 95% interval; main case 1.11) | +0 | +22 | -1 / +43 |
| What the market pays for a point next year: 0.5 to 0.8 of a point now (ASSUMED; 0.6) | +10 | -8 | +22 / +1 |
| Price of next year's first: 0.46 to 0.85 of a known first (REAL classes 0.46 to 0.67; 0.54) | +19 | +3 | +21 / +1 |
| Extra price in every trade: 0 to 25% (10%) | +14 | +0 | +24 / +8 |
| Ageing as fast (low) or as slow (high) as its 95% intervals allow | +14 | +1 | +18 / +7 |
| How differently rivals value the present | +18 | +7 | +16 / +22 |
| Share of his roster a rival will discuss: 20 to 80% (40%) | +3 | +14 | +12 / +18 |

- **The first three move the result most.** Extra price and ageing follow closely and cannot be told apart from the third. With small rookie gains, dear picks, dear trades or slow ageing, rebuilding and consolidating are level over five seasons.
- **Only one end turns the order around:** the patient market (0.8). Old producers are cheap there, so going for it wins. Real trades speak against it: at 0.8 the older of two equally priced players would bring 23 points more this season, at 0.6 15, at 0.5 11. In real data it is 12 [6, 17] (REAL, B).
- All assumptions drawn at random, 30 plausible worlds, best plan over five seasons: strong start go for it now 43%, consolidate 27%, rebuild, then buy 23%, collect picks 7%; middle rebuild, then buy 53%, consolidate 27%, go for it now 17%, collect picks 3%; weak rebuild, then buy 73%, consolidate 13%, collect picks 7%, go for it now 7%. With 60 leagues a set, part of this is noise: the main case split into nine blocks of 60 names another winner in 22, 11 and 0% of the blocks.
- Over three seasons the winner was "go for it" or "consolidate" in 93 to 100% of the plausible worlds.

## 9. Is the full simulator worth it in the app?

**No.** I took 192 teams, simulated ten futures for each, chose with five of them and judged with the other five (SYNTHETIC, title points over hold):

| How the plan is chosen | three seasons | five seasons |
|---|---|---|
| Always the same plan | +26.4 ± 0.7 (consolidate) | +43.6 ± 1.4 (rebuild) |
| **Two-line rule** (below) | +26.4 ± 0.7 | +43.8 ± 1.3 |
| Simulation for exactly this team, five futures | +23.8 ± 0.9 | +40.3 ± 1.5 |
| The same, 30% own simulation and 70% average of similar teams | +26.2 ± 0.8 | +44.1 ± 1.3 |
| Most that perfect knowledge could add when choosing between the two best plans | +0.9 | +2.3 |

> **The rule.** If the next three seasons count: turn depth into elites or go for it, from any position. If five seasons count: top four in line-up strength go on; everybody else may sell for one or two years, but must then buy. (Tested with two years.)
> **One condition, from the football review.** A weak team goes for it only if two of its three deals are done before week 3. Otherwise it is neither strong nor rebuilding.

The review tried to break the first half of the rule with real players: 36 weak teams of 2023 to 2026 took their three best win-now deals in August. By REAL points they climbed from place 7.9 to 3.0 and were first in 15 cases instead of 3,
for 14% of the team's value a year later (rosters SYNTHETIC, `review/2/go_for_it.mjs`). Every partner said yes in that test. Real ones will not, and nobody can check that in advance. Hence the condition; it is JUDGEMENT, not a measurement.

A perfect simulation would add 1 to 2 title points over three to five years, and it would have to be right about things nobody knows. The rule is enough.

## 10. Numbers the app must never show

| Never | Why | Show instead |
|---|---|---|
| A title chance for season 3 or later ("2029: 14.2%") | the starting position has almost faded | "too far away to say" |
| Any decimal of a title chance, even for this season | the assumptions move it by whole points | steps: under 5, about 5 to 10, 10 to 20, over 20% |
| A gap between two plans under 5 title points in three seasons | go for it and consolidate differ by 2 | "coin flip" |
| "Best plan, 87% sure" | the best plan is best in 21 to 40% of single leagues | "tends to win more often" |
| The gain over doing nothing as a promise | it measures how good the simulated trader is | nothing |
| The value of a roster in three or five years | the price of equal players differs by a factor of 2 after one year (REAL, N) | an arrow: rising, steady, falling |
| A break-even day or year for a rebuild | it moves with several unmeasured assumptions | "the seasons in which you sell are lost; decide again every May" |

## 11. Cost

- Intel(R) Xeon(R) Processor @ 2.10GHz, one core: 15 ms for a player world, 1.3 to 2.6 ms for one league season with one plan, about 75 MB of memory.
- To see a difference of 5 title points with 80% certainty, 160 to 1,010 matched leagues are needed. With unmatched leagues and counted titles it takes 1,695 to 4,018.
- Seven plans for one team with 480 leagues: 42 seconds here, about 3 minutes on a phone that is four times slower. That does not belong on a phone. The rule needs no computing. If the tables of section 3 are wanted, ship them precomputed and in words. Nothing has to be simulated live.
- Title chances are averages of 24 replays of the season's luck. They agree with counted titles in all ten groups (`title_model.json`; top group 34.8% against 35.4%).

## 12. What failed, and limits

- **The day-one misfit stayed.** I found no setting in which the preseason roster matters as little as in real leagues (17% of the differences in wins) and results still persist as they should. Noise in the real measurement of preseason strength could explain it. I have not tested that.
- **Next year's first gains too much** (1.74 and 1.59 against 1.34 real). The real number itself rests on very few classes. The two real numbers also say something about the picks that change hands: bought at 0.54 and worth 1.34 times as much a year later makes 0.72 of an average known first. So real traded firsts turn out late. **Measured afterwards** (`r-real-leagues/markets/late_firsts.py`): sold in summer they became slot 7.2 [7.0, 7.4] and were worth 0.89 of an average first, and 0.72 / 0.89 = 0.81, which is the 0.8 of workstream C. My simulated ones land at slot 7 to 8, like the real ones. I kept the real price as main case and show dearer picks beside it. Those are the fairer versions for rebuilding and collecting picks.
- **The first version overstated trading.** It let us pick from every player of every rival. Rivals now discuss 40% of their roster (ASSUMED), and a casual trader is reported too.
- **A fitted title formula was too simple.** It was replaced by replays of the luck.
- Not modelled: injured reserve, trades during the draft, FAAB, veto, kickers and defences, price reactions inside a league, line-up skill of the owner, trades of more than three for one, changed rules.
- The other versions of the market have only 80 to 300 leagues. Differences under 5 points mean nothing there.
- No plan was tested on real leagues. Nobody has followed real dynasty teams by plan over several seasons.
- One format is reported (12 teams, Superflex, TE premium). The code also runs the deep Superflex and the ten-team 1QB preset.

## 13. Capabilities

| Capability | Class | Why |
|---|---|---|
| Two-line plan rule as a sentence in the app (strength rank, seasons that count, a rebuild must end) | Promising but requires further validation | as good as a simulation for one team, but SYNTHETIC only |
| Deadline rule: next year's first for an older producer only from a playoff place | Promising but requires further validation | loses nothing against a 15-cell table; no real test |
| Warning next to every plan: "measured one year ahead, everything after that is a guess" | Ready for production integration review | rests on 275 real leagues over two seasons (R2); needs no number |
| Choice of the owner: do three, five or eight seasons count? | Requires an owner decision | it decides the plan more than any data |
| Multi-season simulation for one team inside the app | Not recommended | no gain over the rule, minutes on a phone |
| Title chances for the third season and later | Not recommended | false precision |
| Collecting picks as a plan of its own | Not recommended | no titles for three seasons; later gain rests on one price of 2019 to 2021 |
| Simulator as a laboratory tool (matched worlds, strategy tests) | Promising but requires further validation | one-year behaviour fits real leagues, longer behaviour unchecked |
| Check of the plans on real teams over several seasons; how often champions repeat | Blocked by data availability | the archive holds two linked seasons and no champions |

## 14. Reproduce

```bash
cd research/ffcc-2027/f-seasons
bash run_all.sh quick   # tests, credibility test, player world: about 2 minutes
bash run_all.sh         # everything, two processes, 20 to 30 minutes
```

The whole script ran once from scratch with the lab's final parameter files. Apart from run times, every result came out identical to the first run, except where the script uses 300 instead of 310 to 320 leagues.

`model.mjs` (parameters, all ASSUMED values with ranges), `world.mjs` (players), `league.mjs` (league and trades), `policies.mjs` (the plans) run in a browser too. `strategies.mjs`, `exchange.mjs`, `long.mjs`, `sensitivity.mjs`, `rule_runs.mjs`, `rebuild_ends.mjs` are the experiments; `analyse.mjs`, `aggregate.mjs`, `exchange_table.mjs`, `audit.mjs`, `check_world.mjs`, `credibility.mjs`, `title_model.mjs`, `cost.mjs`, `spread_real.py` (needs the real league archive), `charts.py` write `results/`.
Tests: one owner per player and pick, legal rosters, exact line-ups, same seed same result, matched worlds, equal teams win one title in twelve, no trade below market price plus friction, infinite friction equals hold.
