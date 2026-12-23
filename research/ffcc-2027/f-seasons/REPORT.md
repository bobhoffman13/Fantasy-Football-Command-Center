# F. Several seasons ahead: which plan wins titles, and how far can anybody see?

Every number carries one of three labels. **REAL**: measured on real leagues or real seasons, by this lab. **SYNTHETIC**: from the simulated league in this directory; that is never proof. **ASSUMED**: nobody has measured it, a range is given and tested.
"Title points" are percentage points of title chance, added up over the seasons named. An average team collects 8.3 a season, 25 in three, 42 in five.

## 1. Answers

1. **The best plan depends on how many seasons you count.** (SYNTHETIC, chart in section 4)
   - *Three seasons:* turn depth into elite players, or go for it now. That holds from a strong, a middling and a weak start. The two are a coin flip.
   - *Five seasons:* a strong team keeps going for it. A weak team does better with a rebuild of two years **and a fixed end**. In the middle it is a coin flip.
   - *Eight seasons:* patience wins in all five versions of the market that I tried. No real data can check that.
2. **Honest sight is short.** Real leagues confirm the simulator for one year ahead (REAL). Nothing beyond that has been measured. In the simulation the lead of a strong over a weak team shrinks from 12.6 points of title chance in season 1 to 1.8 in season 5.
3. **Selling one older starter for a younger player of equal price does not pay back in titles within three seasons, whatever your title chance is today.** (SYNTHETIC) Youth only wins titles when you later trade it back into points.
4. **At the deadline a team in a playoff place may pay next year's first for an older producer.** It gains about 3 points this season and keeps 2 to 3 over three seasons. After five seasons nothing is left of it. Teams outside the playoff places should not do it. (SYNTHETIC)
5. **The middle is not the worst place to be. The bottom is.** But one more point of strength is worth more the better you already are. (SYNTHETIC)
6. **Three assumptions decide the five-season winner:** how much young players and rookies gain after you bought them, how much less the market pays for next year's points, and the price of next year's first.
7. **The app does not need this simulator.** A two-line rule did as well as a simulation made for one team. (SYNTHETIC)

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
| Share of luck in the differences in wins | 48% | 50% | fits |
| Share of the day-one roster in the differences in wins | 17% | 24% | **too high** |
| Preseason line-up strength, this year against next year | 0.51 [0.48, 0.54] | 0.68 | **too steady** |
| Spread between teams, share of the average score | 9.0% and 9.9% | 10.6% | slightly wide |
| First half against second half of a season (all-play) | 0.52 and 0.65 | 0.48 | slightly loose |
| Trades per league and year | 17.7 to 19.8 | 19.5 | tuned |

**Verdict: good enough for one year ahead.** Results persist as in real leagues. Rosters persist too well, so the simulator is a little too sure about next year's line-up strength.
For two years and more there is no real measurement. In the simulation the carry-over of true strength is 0.48 after one year, 0.29 after two, 0.16 after three and 0.07 after four.
A champion repeats in 14% of the simulated leagues (chance: 8%). The real archive has no champions, so this could not be checked.

The player world against real players and prices:

| What | REAL | SYNTHETIC |
|---|---|---|
| Price kept after a year: under 23 / 25 to 26 / 27 to 28 / 29 and older | 1.16 / 0.82 / 0.63 / 0.60 | 1.16 / 0.84 / 0.76 / 0.70 |
| Same price, 3 or more years older: extra points this season | 12 [6, 17] | 15 (tuned) |
| ... and how much more the younger one is worth after a year | 32% [26, 38] | 27% (tuned) |
| Typical gap between two equally priced players after 1 / 2 years | 2.1 / 3.4 times | 2.1 / 2.7 times |
| Pick 1.01: elite / starter / useful / bust | 54 / 34 / 7 / 6% | 53 / 38 / 7 / 2% |
| Pick 1.12: elite / starter / useful / bust | 21 / 40 / 17 / 22% | 26 / 46 / 19 / 10% |
| Next year's first, one year after the trade | 1.34 times the price | bought 1.74, sold 1.59 |
| Older players sold, one year after the trade | 0.62 to 0.64 | 0.73 |

**Three misfits matter.** Players from 27 on lose too little value; that flatters going for it. Picks gain too much; that flatters collecting picks and rebuilding. Late firsts bust too rarely. Section 3 therefore repeats everything with dearer picks.

*Tuned* means: I chose six ASSUMED values (start-up spread, rival behaviour, manager skill, trade attempts, market discount, rookie growth) while looking at these lines. All other lines are checks.
No real number was changed. Points, spreads, ageing, prices, pick prices and rookie classes come from the lab's current files at run time.

## 3. Seven plans from three starting positions

580 simulated leagues. Every plan plays in the same leagues with the same players and the same luck, so differences are not luck. Every trade costs the market price plus 10% (ASSUMED); because pieces never fit exactly, our team really paid 13 to 20% more than it received. The partner must want the deal from his own point of view. Rivals trade, draft, use waivers and decide each year whether they go for it.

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
| Hold itself | 38 | 21 | 11 | 56 | 35 | 24 |
| Balanced | +16.1 ± 1.0 | +12.7 ± 1.0 | +9.6 ± 0.8 | +22.2 ± 1.5 | +17.3 ± 1.4 | +12.7 ± 1.3 |
| Go for it now | +26.6 ± 1.2 | +21.8 ± 1.1 | +18.7 ± 1.0 | +30.6 ± 1.8 | +24.0 ± 1.6 | +19.1 ± 1.5 |
| Retool | +16.9 ± 1.1 | +15.3 ± 1.0 | +14.1 ± 0.9 | +25.0 ± 1.6 | +22.2 ± 1.5 | +19.8 ± 1.4 |
| Rebuild, then buy | -10.4 ± 1.4 | +3.1 ± 1.2 | +7.9 ± 0.9 | +29.7 ± 2.3 | +44.0 ± 2.1 | +43.6 ± 1.8 |
| Collect picks | -30.3 ± 1.2 | -15.2 ± 1.0 | -7.6 ± 0.7 | +6.4 ± 2.1 | +20.6 ± 1.9 | +22.1 ± 1.6 |
| Consolidate | +27.7 ± 1.1 | +23.6 ± 1.1 | +18.9 ± 1.0 | +34.8 ± 1.7 | +30.7 ± 1.6 | +23.8 ± 1.6 |

What else changes over five seasons (SYNTHETIC):

| Plan | playoff seasons, strong / middle / weak | playoff chance in the worst season | assets after five seasons (league average = 1) |
|---|---|---|---|
| Hold | 3.0 / 2.4 / 1.9 | 29% / 18% / 10% | 1.00 / 1.01 / 1.03 |
| Balanced | 3.5 / 2.9 / 2.4 | 38% / 26% / 17% | 0.74 / 0.74 / 0.76 |
| Go for it now | 3.5 / 3.0 / 2.6 | 38% / 27% / 20% | 0.52 / 0.51 / 0.50 |
| Retool | 3.6 / 3.2 / 2.8 | 43% / 33% / 23% | 0.81 / 0.78 / 0.76 |
| Rebuild, then buy | 3.1 / 2.9 / 2.7 | 14% / 8% / 5% | 0.99 / 0.97 / 0.93 |
| Collect picks | 2.4 / 2.1 / 1.9 | 7% / 3% / 2% | 1.57 / 1.49 / 1.43 |
| Consolidate | 3.6 / 3.2 / 2.8 | 41% / 33% / 22% | 0.63 / 0.62 / 0.61 |

The best plan in other versions of the market, with title points over hold, strong / middle / weak start. "Or" names plans that cannot be told apart from it (SYNTHETIC):

| Version | leagues | three seasons | five seasons |
|---|---|---|---|
| Main case | 580 | consolidate +28 (or go for it now) / consolidate +24 (or go for it now) / consolidate +19 (or go for it now) | consolidate +35 (or rebuild, then buy) / rebuild, then buy +44 / rebuild, then buy +44 |
| Rivals do not trade with each other | 310 | consolidate +26 / consolidate +25 (or go for it now) / consolidate +20 (or go for it now) | consolidate +35 / rebuild, then buy +42 / rebuild, then buy +46 |
| Three rivals follow the same plan, 15% friction | 280 | consolidate +12 (or go for it now) / consolidate +13 (or go for it now) / consolidate +10 (or go for it now) | consolidate +13 (or balanced, go for it now, retool) / consolidate +17 (or go for it now, rebuild, then buy) / rebuild, then buy +17 (or balanced, consolidate) |
| Next year's first at 0.70 instead of 0.54 of a known first | 320 | go for it now +31 (or consolidate) / go for it now +31 / go for it now +25 | consolidate +44 (or go for it now) / rebuild, then buy +44 (or go for it now, consolidate) / rebuild, then buy +50 |
| Next year's first at 0.80 | 160 | go for it now +34 / go for it now +33 / go for it now +28 (or consolidate) | go for it now +49 (or consolidate) / rebuild, then buy +41 (or go for it now, consolidate) / rebuild, then buy +48 (or go for it now) |
| Rookies gain as in 2019 to 2021 (1.5 times) | 300 | consolidate +22 (or go for it now) / consolidate +23 (or go for it now) / consolidate +19 (or go for it now) | rebuild, then buy +40 / rebuild, then buy +46 (or collect picks) / rebuild, then buy +47 (or collect picks) |
| Our trader takes any fitting deal, not the best one | 300 | consolidate +19 (or go for it now) / consolidate +19 / consolidate +14 | consolidate +24 (or retool) / rebuild, then buy +27 (or consolidate) / rebuild, then buy +29 |

**Robust in every version:** for three seasons consolidating or going for it is best and collecting picks is worst. For five seasons a weak team does best with the rebuild.
**Coin flips:** consolidate against go for it. For five seasons every choice of a middling team between those two and the rebuild. For a strong team the rebuild is level with going on in the main case and behind when picks are dearer.
**Do not trust the size of the lead over hold.** The simulated trader looks through eleven rosters and takes the best deal. If he takes any deal that fits, the leads shrink to about 66% for the two best three-season plans. In real leagues in-season trades showed no gain at all (REAL, R2). When three rivals follow the same plan, about half of the lead is gone.

## 4. What is left when the plan ends

![Title chance by season](results/plans_by_season.png)

490 other leagues, plan for five seasons, then three seasons without trades (SYNTHETIC). Title points over hold:

| Plan | seasons 1 to 5: strong / middle / weak | seasons 6 to 8 | all eight |
|---|---|---|---|
| Balanced | +22 / +17 / +17 | -10 / -12 / -10 | +12 / +5 / +6 |
| Go for it now | +34 / +26 / +23 | -14 / -17 / -17 | +19 / +9 / +6 |
| Retool | +30 / +26 / +21 | -4 / -6 / -9 | +26 / +20 / +12 |
| Rebuild, then buy | +39 / +43 / +48 | +18 / +12 / +10 | +57 / +55 / +58 |
| Collect picks | +11 / +18 / +23 | +68 / +58 / +58 | +79 / +77 / +82 |
| Consolidate | +36 / +32 / +27 | -13 / -15 / -14 | +24 / +16 / +12 |

**Going for it now is a loan.** About half of the extra titles are paid back in seasons 6 to 8, and by then the team is empty. If you go all-in for one year only and trade in a balanced way afterwards, a middling team gains 7.8 points in the first season and has given all but about 2 back by the fifth.
**When is patience worth it?** Over eight seasons the rebuild beats consolidating if a title next year is worth at least 0.85 of a title this year for a strong team, 0.78 for a middling and 0.67 for a weak one. That is a question of taste, not of data.
Over eight seasons the rebuild beat consolidating and going for it in all five market versions (`long.json`, `long_Lowrookie.json`, `long_Patient.json`, `long_Dearpicks.json`, `long_Fairmarket.json`); in the version that is least kind to youth only by a hair. Collecting picks won clearly in the main case and fell to last place in that least kind version. It rests on one price.

## 5. How far ahead can anybody see?

- **Confirmed by real leagues: one year.** (REAL) Beyond it only the player side is partly checked (prices after two years).
- **The starting position fades.** Lead of a strong over a weak team that both hold: 12.6, 9.3, 5.1, 3.0, 1.8 points in seasons 1 to 5 (± 0.7). After four to five seasons today's strength says almost nothing. (SYNTHETIC)
- **In one single league the better plan is often not better.** For all pairs of the seven plans, the one that is better on average has the better title chance in 71, 70, 65, 64, 68% of the leagues in seasons 1 to 5. Among the four similar plans (balanced, go for it, retool, consolidate) it is 60, 57, 54, 53, 54%. A coin gives 50%. (SYNTHETIC)
- **The "best" plan is best in 21 to 40% of single leagues.** Pure guessing among seven gives 14%. (SYNTHETIC)
- **Across 30 plausible sets of assumptions** the ranking of all seven plans, counted up to season 1, 2, 3, 4, 5, agrees with the main case at 0.97, 0.97, 0.94, 0.84, 0.76 (rank correlation; repeating the main case with as few leagues gives 0.97, 0.97, 0.97, 0.93, 0.91). The coarse order survives. The winner over five seasons does not: it is the same as in the main case in 27% (strong), 53% (middle) and 73% (weak) of them.

**My answer:** to choose between similar plans you can see **two seasons**. The coarse question "sell everything or go for it" can be discussed for up to five, as a tendency without numbers. Everything beyond is story-telling.

## 6. The exchange rate: a title chance now against later

![One trade](results/exchange_rate.png)

620 leagues. Every team makes **one** trade at market price plus 10% and then holds; the same league without the trade is the comparison. Title points (SYNTHETIC):

| May: sell an old starter for a younger player | title chance before | this season | three seasons | five seasons |
|---|---|---|---|---|
| Strength rank 1 | 21% | -3.8 ± 0.6 | -6.8 ± 1.3 | -5.0 ± 1.9 |
| Strength rank 2 | 14% | -2.8 ± 0.5 | -3.1 ± 1.1 | -0.2 ± 1.7 |
| Strength rank 3 | 11% | -1.9 ± 0.5 | -2.2 ± 1.0 | +0.5 ± 1.7 |
| Strength rank 4 to 5 | 9% | -2.0 ± 0.3 | -2.9 ± 0.6 | -1.3 ± 0.9 |
| Strength rank 6 to 7 | 7% | -1.2 ± 0.2 | -1.7 ± 0.6 | +0.9 ± 0.9 |
| Strength rank 8 to 9 | 5% | -1.3 ± 0.2 | -1.6 ± 0.6 | -0.1 ± 0.9 |
| Strength rank 10 to 12 | 3% | -0.6 ± 0.1 | -0.6 ± 0.3 | +0.6 ± 0.7 |

- **There is no title chance below which the trade pays back within three seasons.** The weaker the team, the smaller the loss. Over five seasons it is level for everybody but the strongest team.
- The same picture without any friction and with the rookie gains of the past (`exchange_no_friction.json`, `exchange_past_rookie_gains.json`).
- Why, if the younger player gains 27 to 32% in price? Because price does not win titles. The rebuild earns its titles by selling youth again when it is dear. Holding it does not.

| Deadline: pay next year's first for an older producer | title chance before | this season | three seasons | five seasons |
|---|---|---|---|---|
| Place 1 to 2, strong line-up | 27% | +3.6 ± 0.3 | +3.4 ± 0.7 | +1.0 ± 1.1 |
| Place 3 to 4, strong line-up | 17% | +3.4 ± 0.3 | +2.7 ± 0.7 | -1.2 ± 1.2 |
| Place 3 to 4, average line-up | 9% | +3.5 ± 0.4 | +3.2 ± 0.9 | -0.9 ± 1.4 |
| Place 5 to 6, average line-up | 6% | +2.8 ± 0.3 | +2.2 ± 0.8 | +0.3 ± 1.2 |
| Place 7 to 8, average line-up | 3% | +1.6 ± 0.2 | +0.5 ± 0.9 | -2.1 ± 1.4 |
| Place 9 to 12, average line-up | under 1% | +0.4 ± 0.1 | -0.9 ± 0.6 | -2.2 ± 1.2 |
| Place 9 to 12, weak line-up | under 1% | +0.2 ± 0.0 | -0.6 ± 0.4 | -4.2 ± 0.7 |

**Rule to remember: in a playoff place after week 11, next year's first may go for an older producer. Outside, keep it.**
Average per team and year (SYNTHETIC): the rule gains +0.82 ± 0.09 title points over three seasons. A table with 15 cells, fitted on other leagues, gains +0.82 ± 0.10. So the simple rule loses nothing. Over five seasons the rule is level (-0.08 ± 0.14) and buying in any position loses (-0.94 ± 0.19).
**Selling at the deadline:** a team in last places with a weak line-up that sells an old starter for a first loses 0.1 points this season and is -0.5 ± 0.6 after three and +1.9 ± 1.0 after five seasons. It costs nothing now and brings little unless the pick is turned into points later.

## 7. "The middle is the worst place to be"

Title chance by line-up strength on day one (SYNTHETIC; strength in spreads between teams, 0 = average):

| Strength | -2 | -1.5 | -1 | -0.5 | +0 | +0.5 | +1 | +1.5 | +2 |
|---|---|---|---|---|---|---|---|---|---|
| Title | 0.6% | 1.4% | 2.5% | 4.0% | 6.5% | 10% | 15% | 21% | 27% |
| Playoffs | 13% | 19% | 27% | 37% | 50% | 63% | 72% | 81% | 88% |

- The claim is wrong as it stands. Holding for five seasons brings 56 title points from a strong, 35 from a middling and 24 from a weak start. With the best plan it is 91, 79 and 68.
- What is true: the curve bends upwards. The same step of strength is worth about twice as much at +1 as in the middle and five times as much as at the bottom. Points added to a good team win more titles than points added to a middling one.
- What follows: the middle should choose a direction. Which one is a coin flip over five seasons and depends on how long you want to wait.
- In real leagues a middle team ends next year in the top, middle and bottom third equally often: 33 / 35 / 33% (REAL, R2).

## 8. What would change the answer?

Each assumption at the low and the high end of its range, 60 leagues each. Shown is rebuild minus consolidate over five seasons, average of the three starts; main case +9. Differences between two cells under about 10 points are noise. (SYNTHETIC)

| Assumption | low end | high end | collect picks minus hold, low / high |
|---|---|---|---|
| Gain of rookies after the purchase, against veterans of the same price: 0.76 to 1.61 times (C, 95% interval; main case 1.11) | +0 | +22 | -1 / +43 |
| What the market pays for a point next year: 0.5 to 0.8 of a point now (ASSUMED; 0.6) | +10 | -8 | +22 / +1 |
| Price of next year's first: 0.46 to 0.85 of a known first (REAL classes 0.46 to 0.67; 0.54) | +19 | +3 | +21 / +1 |
| Extra price in every trade: 0 to 25% (10%) | +14 | +0 | +24 / +8 |
| Ageing curves at the low or high end of their intervals | +14 | +1 | +18 / +7 |
| How differently rivals value the present | +18 | +7 | +16 / +22 |
| Share of his roster a rival will discuss: 20 to 80% (40%) | +3 | +14 | +12 / +18 |

- **The first three decide.** With small rookie gains or dear picks, rebuilding and consolidating are level over five seasons. In a patient market (0.8) going for it wins, because old producers are cheap there.
- All assumptions drawn at random, 30 plausible worlds, best plan over five seasons: strong start go for it now 43%, consolidate 27%, rebuild, then buy 23%, collect picks 7%; middle rebuild, then buy 53%, consolidate 27%, go for it now 17%, collect picks 3%; weak rebuild, then buy 73%, consolidate 13%, collect picks 7%, go for it now 7%. With 60 leagues a set, part of this is noise: the main case repeated in blocks of 60 names another winner in 22, 11 and 0% of the blocks.
- Over three seasons the winner was "go for it" or "consolidate" in 93 to 100% of the plausible worlds.

## 9. Is the full simulator worth it in the app?

**No.** I took 192 teams, simulated ten futures for each, chose with five of them and judged with the other five (SYNTHETIC, title points over hold):

| How the plan is chosen | three seasons | five seasons |
|---|---|---|
| Always the same plan | +26.4 ± 0.7 (consolidate) | +43.6 ± 1.4 (rebuild) |
| **Two-line rule** (below) | +26.4 ± 0.7 | +43.8 ± 1.3 |
| Simulation for exactly this team, five futures | +23.8 ± 0.9 | +40.3 ± 1.5 |
| The same, only 30% trusted | +26.2 ± 0.8 | +44.1 ± 1.3 |
| Most a perfect simulation could add to the best single plan | +0.9 | +2.3 |

> **The rule.** If the next three seasons count: turn depth into elites or go for it, from any position. If five seasons count: top four in line-up strength go on; everybody else may rebuild for two years with a fixed end.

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
| A break-even day or year for a rebuild | it moves with three unmeasured assumptions | "not before the third season" |

## 11. Cost

- Intel(R) Xeon(R) Processor @ 2.10GHz, one core: 24 ms for a player world, 1.6 to 6.3 ms for one league season with one plan, about 71 to 115 MB of memory.
- To see a difference of 5 title points with 80% certainty, 160 to 1,010 matched leagues are needed. With unmatched leagues and counted titles it takes 1,695 to 4,018.
- Seven plans for one team with 480 leagues: 81 seconds here, about 5 minutes on a phone that is four times slower. That does not belong on a phone. The rule needs no computing.
- Title chances are averages of 24 replays of the season's luck. They agree with counted titles in all ten groups (`title_model.json`; top group 34.8% against 35.4%).

## 12. What failed, and limits

- **The day-one misfit stayed.** No setting made the preseason roster matter as little as in real leagues (17% of the differences in wins) without breaking the persistence of results. Part of it may be noise in the real measurement of preseason strength.
- **Next year's first gains too much** (1.74 against 1.34 real). In real leagues the firsts that change hands turn out later. I kept the real price as main case and show dearer picks beside it. Those are the fairer versions for rebuilding and collecting picks.
- **The first version overstated trading.** It let us pick from every player of every rival. Rivals now discuss 40% of their roster (ASSUMED), and a casual trader is reported too.
- **A fitted title formula was too simple.** It was replaced by replays of the luck.
- Not modelled: injured reserve, trades during the draft, FAAB, veto, kickers and defences, price reactions inside a league, line-up skill of the owner, trades of more than three for one, changed rules.
- No plan was tested on real leagues. Nobody has followed real dynasty teams by plan over several seasons.
- One format is reported (12 teams, Superflex, TE premium). The code also runs the deep Superflex and the ten-team 1QB preset.

## 13. Capabilities

| Capability | Class | Why |
|---|---|---|
| Two-line plan rule as a sentence in the app (strength rank and seasons that count) | Promising but requires further validation | as good as a simulation for one team, but SYNTHETIC only |
| Deadline rule: next year's first for an older producer only from a playoff place | Promising but requires further validation | loses nothing against a 15-cell table; no real test |
| Words for the horizon: "one year is measured, two can be discussed, five is a tendency" | Ready for production integration review | rests on real persistence (R2); no number needed |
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
bash run_all.sh         # everything, two processes, about 40 minutes
```

`model.mjs` (parameters, all ASSUMED values with ranges), `world.mjs` (players), `league.mjs` (league and trades), `policies.mjs` (the plans) run in a browser too. `strategies.mjs`, `exchange.mjs`, `long.mjs`, `sensitivity.mjs`, `rule_runs.mjs` are the experiments; `analyse.mjs`, `aggregate.mjs`, `exchange_table.mjs`, `audit.mjs`, `check_world.mjs`, `credibility.mjs`, `title_model.mjs`, `cost.mjs`, `charts.py` write `results/`.
Tests: one owner per player and pick, legal rosters, exact line-ups, same seed same result, matched worlds, equal teams win one title in twelve, no trade below market price plus friction, infinite friction equals hold.
