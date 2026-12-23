# C. Draft picks and rookies

What is a rookie pick worth, what does it cost, when should you buy or sell, and which numbers help you choose?

**REAL** = history. **ASSUMED** = my assumption. **SYNTHETIC** = made-up demo. "Value" is the lab's player scale (top player about 10,100),
built from expert rankings. It is not a trade price. Ranges in brackets are 95% intervals; the unit is always a whole draft class.

## The short answer

1. **Rookies were clearly too cheap in May, and that edge is mostly gone.** Classes 2019 to 2023 returned 1.5 to 2 times what veterans of the same
   price returned. The class of 2025 returned 1.16 times. For 2027, believe about **1.1 (0.8 to 1.6)**, not the old 1.5.
2. **When your rookie ranking and the NFL Draft disagree, side with the NFL.** Rookies drafted earlier than their rookie rank suggests returned
   1.5 to 1.7 times as much as those drafted later than theirs. This held in every class and both formats.
3. **PlayerProfiler-style college and athletic numbers add nothing once the draft pick is known.** Tested on 1,282 players and 16 classes.
4. **The jump in value at the NFL Draft is real but half as big as it looks.** Before the draft, some experts have not ranked the class yet, which
   pushes every rookie down. Corrected, slots gain about 25 to 65%. In 2026 they gained nothing.
5. **There are no fixed tier breaks.** "The drop after 1.06" is a story about one class, not a rule.
6. **You usually cannot wait for your player.** A player ranked 4 to 6 is still there three picks later in 16% of real drafts.
7. **Next year's pick from a bad team is less certain than it feels.** It lands in the top four 54% of the time.

## 1. NFL draft position and later results (REAL)

1,995 drafted quarterbacks, running backs, receivers and tight ends, classes 1999 to 2023. A "starter" had at least one season in his first three
as QB 1-24, RB 1-32, WR 1-44 or TE 1-16 by points per game (8 or more games).

| NFL pick | QB | RB | WR | TE |
|---|---|---|---|---|
| 1-10 | 80% (67-89, n 46) | 95% (75-99, n 19) | 77% (61-88, n 35) | 5 of 5 |
| 11-20 | 87% (62-96, n 15) | 80% (49-94, n 10) | 77% (58-89, n 26) | 5 of 5 |
| 21-32 | 50% (27-73, n 14) | 81% (62-91, n 26) | 60% (44-73, n 42) | 88% (64-97, n 16) |
| 33-64 | 29% (15-49, n 24) | 55% (43-67, n 65) | 41% (33-51, n 111) | 42% (29-57, n 45) |
| 65-105 | 12% (5-25, n 42) | 45% (35-57, n 75) | 25% (18-33, n 137) | 23% (15-35, n 65) |
| 106-150 | 10% (4-23, n 40) | 16% (10-24, n 105) | 15% (10-22, n 120) | 13% (7-23, n 70) |
| 151-262 | 4% (2-9, n 125) | 8% (5-13, n 212) | 4% (2-6, n 338) | 4% (2-8, n 162) |

Undrafted players on a season roster: 2.3% (1.7 to 3.2, 40 of 1,710). The true rate is lower, because most undrafted players never reach that list.
On unseen classes (2007 to 2023) a smooth curve per position beats a table by round: log loss 0.412 against 0.436, gain 0.024 (0.012 to 0.036).

## 2. Rookie slots (REAL)

### What became of them (classes 2016 to 2023)

| Slot | Players | Superflex: starter | elite | bust | 1QB: starter | elite | bust |
|---|---|---|---|---|---|---|---|
| 1 | 8 | 100% (68-100) | 75% | 0% | 100% (68-100) | 63% | 0% |
| 2-3 | 16 / 15 | 75% (51-90) | 25% | 19% | 73% (48-89) | 47% | 20% |
| 4-6 | 24 | 75% (55-88) | 42% | 8% | 88% (69-96) | 21% | 0% |
| 7-9 | 24 / 23 | 79% (60-91) | 17% | 8% | 74% (54-87) | 26% | 13% |
| 10-12 | 24 | 63% (43-79) | 29% | 21% | 58% (39-76) | 13% | 33% |
| 13-18 | 48 | 52% (38-66) | 13% | 31% | 48% (34-62) | 10% | 31% |
| 19-24 | 47 / 48 | 45% (31-59) | 11% | 34% | 38% (25-52) | 17% | 40% |
| 25-36 | 94 / 90 | 26% (18-35) | 7% | 59% | 24% (17-34) | 9% | 67% |
| 37-48 | 81 / 76 | 12% (7-21) | 6% | 77% | 17% (10-27) | 7% | 76% |

Starter includes elite. The smooth version in `picks.json` predicts unseen classes better than one rate for every slot, in both formats.

### Price against worth

*Worth* is the price of the established player that returned the same over the next year: his value a year later plus the points he scored.
*Edge* is worth divided by price, slots 1 to 24, bought in mid May.

| Class | 2019 | 2020 | 2021 | 2022 | 2023 | 2024 | 2025 | Average |
|---|---|---|---|---|---|---|---|---|
| Superflex | - | - | 1.82 | 1.57 | 1.50 | 1.47 | 1.24 | **1.51 (1.27-1.79)** |
| 1QB | 2.00 | 1.71 | 1.97 | 1.62 | 1.61 | 1.25 | 1.10 | **1.58 (1.28-1.94)** |
| Superflex, on the curve real trades followed | - | - | 1.83 | 1.38 | 1.44 | 1.62 | 1.12 | 1.46 (1.16-1.83) |
| 1QB, on the curve real trades followed | 1.41 | 1.72 | 2.42 | 1.56 | 1.25 | 1.23 | 1.06 | 1.47 (1.14-1.90) |

- **The average edge is robust.** It holds against second- to fourth-year players (1.39 and 1.42), over two and three years, with June or August
  prices, and on every value scale tried. A flatter scale makes it smaller (1.20 to 1.23), a steeper one bigger (1.64 to 1.72). Two different ways of
  matching veterans agree (1.51 and 1.50 Superflex, 1.58 and 1.57 1QB).
- **The decline is likely, not proven.** On the lab's scale it is about 8 to 9% a year (p 0.01 and 0.005). On the trade curve it has the same size
  but p is 0.13 to 0.18. On every scale 2025 was the smallest edge of all.
- **What to believe next.** On unseen classes, "last class again" and "the line through past classes" missed by about a third of what "price is right"
  missed, and by less than "the average of the past" (3 tests in Superflex, 5 in 1QB). Their mean gives 1.11 for 2027 (0.76 to 1.61).
- **2026 so far** (May to mid December): 1.03 Superflex, 1.11 1QB. In line with a small edge.
- **No slot is special.** The edge is 1.4 to 1.7 in every group from 1 to 24. For slots 25 to 36 (1.15 and 1.29) it cannot be told from none (0.6 to 3.0).

### Where the return comes from

- In the first year **92% is price movement and 8% is points**. Over three years points are 34 to 35%. You buy a rookie to own him, not to win now.
- **The average hides the typical case.** The average rookie of slots 1 to 24 was worth 1.41 (Superflex) and 1.46 (1QB) times his price a year
  later, the median one 1.03 and 1.08. A tenth of them held a third of the final value. One rookie is a lottery ticket, ten are an investment.
- Second- to fourth-year players of the same price: average 0.89 to 0.91, median 0.71 to 0.75.

### No fixed tier breaks

A smooth curve predicts an unseen class better than any set of 1 to 6 steps, in both formats. No drop in price after a given slot stands out once you
allow for having looked at 24 of them (adjusted p at least 0.47). Tiers exist inside one class. Read them from that year's players.
The price of the actual player on the clock was not better than a generic slot chart either (gain 1 to 4%, interval includes zero).

## 3. NFL draft position against rookie rank (REAL)

For slots 4 to 36 I compared where the NFL took a player with where rookie rankings had him two weeks later, within his position.

| | Superflex (5 classes, 165 players) | 1QB (7 classes, 231 players) |
|---|---|---|
| Best third against worst third, one-year return per price | 1.54 (1.23-1.93), 5 of 5 classes | 1.73 (1.27-2.34), 7 of 7 classes |
| Beat their price: best third / worst third | 58% / 35% | 57% / 42% |
| Rank correlation, mid-May price | 0.26 (0.19-0.34) | 0.23 (0.11-0.36) |
| with the June price | 0.25 (0.10-0.40) | 0.24 (0.09-0.39) |
| with the late-August price | 0.24 (0.06-0.42) | 0.20 (0.03-0.37) |

It is not just slow experts: it is still there in August. It also points the same way against where real managers drafted these players in 2019 to
2021 (0.36, but only three classes, -0.07 to 0.79). Caution: I found it next to 25 other tests (adjusted p 0.08), and both formats share the
same players. It fits section 1, so I would use it, as a tie-breaker, and check it again with the class of 2026 in May 2027.

## 4. Prospect numbers of the PlayerProfiler kind (REAL)

Rebuilt from public data: age, weight, speed score, burst, agility, dominator (share of the team's yards and touchdowns), breakout age, yards per team
pass attempt, a running back's share of receiving, a quarterback's passing efficiency and rushing. College seasons 2004 to 2025.

| Question | Result |
|---|---|
| Do they predict a starter if you do **not** know the draft pick? | Yes. Gain 0.058 (0.033-0.083), 16 classes, 1,282 players |
| How good is the draft pick alone, on the same scale? | 0.161 (0.136-0.187) |
| Do they add anything **once the draft pick is known**? | **No. -0.003 (-0.017 to 0.012)** |
| Any single number, any position, after the draft? | None of 32 after allowing for the number of tests. Tight-end agility looked useful before that |
| Beyond draft pick **and** rookie rank (classes 2016-2023)? | None of 18 |
| Do they find rookies that beat their price in the next year? | None of 25 |
| Before the draft: who will be taken earlier than his rank? | Weak hints only, none survives the correction |

So the numbers are real, but the NFL has already used them. **After the draft, ignore them for rookies.**

**Before the draft** two hints are worth watching, not paying for. Players with a better speed score were drafted a little earlier than rookie
rankings expected (0.17, 0.07 to 0.27). Players with big college production were drafted **later** than expected (-0.22, -0.39 to -0.05): the fantasy
crowd already leans too much on production. What moves a rookie's value through the draft is where he is picked (correlation 0.72, all 8 classes).

**What this cannot say.** College target share could not be rebuilt: public data names the target on 70% of incompletions in 2019 but 21% in 2024.
Yards per route is not public. PlayerProfiler's own combined scores have no dated history, so nobody outside can test them. Looking at today's page
for past players would be cheating: those pages were changed after the outcome was known.

### Landing spot, look-alikes, types (REAL, added on 2026-12-23, `12_landing_spot.py`)
Question: once you know where a rookie was picked, does it help to know which team took him, or whom he resembles? 1,287 rookies, classes 2003 to 2023, one class left out at a time. The landing spot
got a small unfair advantage: it uses the roster of week 1, so it also knows the moves of the summer.

| Known besides pick and position | Starter within 3 years | Points in the first season | Return against his price |
|---|---|---|---|
| Work that left the team (share of last year's carries, targets or passes) | nothing | **a little:** correlation +0.13 [0.08, 0.19] beyond the rookie rank, 10 of 10 classes | nothing |
| Strength of the veteran in front of him | nothing | a little for running backs (-0.17 [-0.30, -0.05]), not safe after counting the tests | nothing |
| Volume, quality of the offence, another rookie at the position | nothing | nothing | nothing |
| All five together | 0.000 [-0.007, 0.008] | | |
| The 10, 25 or 60 most similar rookies of the past instead of the smooth curve | **worse** in all six versions (-0.003 to -0.037) | | |
| Four types per position (size, speed, production) | -0.003 [-0.009, 0.003] | | |

- **In a dynasty rookie draft ignore the landing spot.** It does not say who becomes a starter, and the price does not reward it either.
- The first season is worth 3.7 points more [1.3, 6.2] for the third with the most open work than for the third with the least. That is a whole season, not a week.
- "He reminds me of" is a story, not a method: look-alikes predict worse than the draft pick alone. The more traits are compared, the worse.
- 73 tests were run for this table; about four would look like discoveries by chance.

## 5. The calendar (REAL)

How much a slot's value changed, average over classes (corrected for experts who had not ranked the class).

| From - to | Superflex 1-3 | 4-12 | 13-24 | 1QB 1-3 | 4-12 | 13-24 |
|---|---|---|---|---|---|---|
| late February - week before the draft | 0.96 | 0.89 | 0.85 | 0.92 | 0.91 | 0.80 |
| **week before - mid May** | **1.25 (0.99-1.57)** | **1.35 (1.17-1.56)** | **1.35 (1.15-1.59)** | **1.40 (1.11-1.76)** | **1.64 (1.35-1.98)** | **1.58 (1.29-1.94)** |
| the same, as published | 1.48 | 1.68 | 1.61 | 1.88 | 2.28 | 2.13 |
| mid May - end of August | 1.11 | 1.08 | 1.13 | 1.16 | 1.13 | 1.15 |
| mid May - a year later, same players | 1.26 | 1.36 | 1.88 | 1.24 | 1.57 | 1.64 |

- **Pattern or story?** A pattern until 2025: slots 1 to 12 rose in every class. Superflex 2021 to 2026: 1.43, 1.60, 1.30, 1.25, 1.32, **1.00**. 1QB 2019 to
  2026: 2.18, 1.61, 1.42, 2.04, 1.47, 1.31, 1.34, **1.03**. It is getting smaller too.
- **In points:** Superflex 1.01 went from 5,250 to 6,270 to 6,940 (week before, mid May, end of August), 1.12 from 730 to 1,050 to 1,260. Classes differ by
  about 1,300 to 1,700 points at 1.01.
- **What to do.** If you want to sell a pick, do not sell in the month before the draft. If you want to buy, that month was the cheapest. The dip from
  February to April (4 to 20%) is not certain: only 1 or 2 of 5 or 6 classes rose, but every interval includes no change.
- These are expert values. Whether league mates' **prices** follow the same calendar is measured in `r-real-leagues/markets/`, not here.

## 6. Picks of future years

**Where will it land? (REAL for two drafts, one pair of seasons; ASSUMED later.)** Workstream R2 measured 3,300 real teams. I turned its numbers into slot chances.
A first-round pick, 12 teams, order by record, Superflex, before any discount for waiting:

| Original owner today | Draft | Early / middle / late | Worth | Range on draft day |
|---|---|---|---|---|
| Weakest team | next, before week 1 | 65 / 26 / 9% | 4,410 | 1,660-6,850 |
| Weakest team | next, after week 9 | 96 / 4 / 0% | 6,110 | 3,410-8,350 |
| Weakest team | the one after | 54 / 30 / 16% | 3,920 | 1,400-6,850 |
| Average team | the one after | 34 / 35 / 31% | 3,040 | 1,130-6,070 |
| Strongest team | the one after | 16 / 30 / 54% | 2,260 | 1,060-4,150 |

One year out, the weakest team's first is worth 1.7 times the strongest team's. It feels like more. If your league orders by potential points the
order is easier to predict (0.49 against 0.44 before the season, 0.39 against 0.30 a year ahead).

**How strong will the class be? (REAL.)** The best class was worth 1.8 (Superflex) to 2.4 (1QB) times the worst in slots 1 to 12, and 3.3 to 3.7 times in 13 to 24.
Nobody knows a class two years ahead, so future seconds are the vaguest asset you can own.

**What does waiting cost? (REAL, 2019 to 2021, three classes.)** Right after the NFL Draft a first of next year costs 0.56 of an average known first, a second 0.46, a third 0.57 (R1, on this
scale). Two years later it turned out to be worth about 0.8. The engine now keeps both numbers apart: `discount.charged` is what it costs, `discount.perYear` (0.8, before that 0.85 was assumed)
what it is worth. Picks more than 14 months ahead were never traded in the data, so they get no price.

**When to buy, and whose (REAL prices, our worth for 2028, Superflex; `calendar.mjs`).** Read it as a direction, not as a price list.

| Next year's first | Weakest team's: costs / worth | Average team's | Strongest team's |
|---|---|---|---|
| Right after the NFL Draft | 2,602 / 3,135 | 2,484 / 2,430 | 2,351 / 1,810 (dear) |
| June to 9 August | **2,118 / 4,414 (cheap)** | **2,022 / 3,023 (cheap)** | 1,913 / 1,951 |
| 10 August to 9 October | **2,346 / 4,414 (cheap)** | **2,089 / 3,023 (cheap)** | 1,818 / 1,951 |
| 10 October to November | **3,057 / 4,414 (cheap)** | 2,722 / 3,023 | 2,369 / 1,951 |
| January, February | 5,170 / 4,414 | 3,990 / 3,023 (dear) | 2,924 / 1,951 (dear) |

- In summer managers hardly care whose pick it is: the best team's first costs only 10% less than the worst team's, although it is worth less than half. **Buy firsts of weak rosters from June to early October.**
- In January the same picks cost more than they are worth to us, but the price goes on rising. **Sell a first in May, when it is on the clock, not in January.** (An earlier version said January; the football review
  corrected it.) From January to March a first with a known slot brings 1,502 on R1's price curve in Superflex, after the NFL Draft 1,863: 1.20 times as much slot by slot [1.16, 1.26] (REAL, 2019 to 2021). May also has four times as many trades as January.
  In 2026 expert values did not rise at the NFL Draft, and the January price rests on 25 trades in two winters. So look at FantasyCalc in January, in April and in May.
- **Offered firsts come later than they look:** about one slot later than their owner's record says, and in season worth 0.73 of an average first (REAL, [R1](../r-real-leagues/markets/REPORT.md), section 4). The engine does not take that off yet.
- "Weakest" means the weakest roster. Last year's record says much less (R2: 14% against 28% of next season).

## 7. Real rookie drafts: how far managers stray (REAL)

1,053 clean rookie drafts, 2019 to 2021, 12 teams, full PPR, one operator with paying members, held in the first week after the NFL Draft.
Chance that a player is still there some picks after his rank:

| His rank | Expert rank, 1QB: +1 / +3 / +6 picks | Usual draft position, 1QB | Usual draft position, Superflex |
|---|---|---|---|
| 1 | 35 / 0 / 0% | 35 / 0 / 0% | 25 / 5 / 0% |
| 2-3 | 45 / 6 / 0% | 36 / 3 / 0% | 42 / 8 / 0% |
| 4-6 | 39 / 16 / 2% | 42 / 11 / 2% | 36 / 7 / 1% |
| 7-9 | 55 / 31 / 11% | 47 / 20 / 4% | 44 / 12 / 2% |
| 10-12 | 70 / 48 / 23% | 49 / 25 / 6% | 42 / 13 / 3% |
| 13-18 | 42 / 25 / 11% | 48 / 24 / 6% | 48 / 20 / 4% |
| 19-24 | 50 / 35 / 21% | 49 / 28 / 11% | 48 / 27 / 8% |

- **Managers follow each other more than the experts.** In the top 24 a pick is typically 2 to 3 places off the expert rank and 1 to 2 off the usual draft position.
  A list of real drafts of the same format is therefore the better guide to who will be left.
- Expert ranks still help: a player goes before his expert rank 19 to 47% of the time in 1QB.
- **TE premium moves tight ends up 4 to 5 picks** (two classes). **Superflex moves quarterbacks up 14 to 17 picks** and everybody else down 2 to 3 (three classes).
- The small formula in the engine beats a fixed chance per distance in all test classes, by a little (Brier 0.153-0.191 against 0.158-0.200). Assuming
  the order is exact is much worse (0.230-0.312). The Superflex expert version rests on one class (2021).

## 8. Trading up and down

| Move (Superflex) | Costs about | Same as slot | He lasts anyway | Moving up is worth at most |
|---|---|---|---|---|
| 1.03 to 1.01 | 2,820 | 1.06 | 5% | 2,670 |
| 1.08 to 1.04 | 1,610 | 1.10 | 10% | 1,020 |
| 1.12 to 1.06 | 1,440 | 1.11 | 9% | 870 |
| 1.12 to 1.08 | 800 | 2.03 | 23% | 350 |
| 2.06 to 1.12 | 610 | 2.06 | 22% | 260 |
| 2.12 to 2.06 | 290 | 2.12 | 32% | 90 |

- **At consensus value moving up never pays.** You pay the full difference, but he might have lasted, and if not you still get somebody.
- **An own opinion does not change that.** Of the distance between own dynasty values and the market 0% came true (REAL, [D](../d-trades/REPORT.md)), so a player you value 50% higher is not worth 50% more.
  An earlier version said moving up then pays. The football review found that contradiction, and the measured number wins.
- Trading down is fair at these prices, since no slot is systematically cheaper. It costs a roster spot for every extra pick.
- Prices are my value differences (REAL history, forecast edge), not observed trades.

## 9. The engine: `picks.mjs`

Runs in the browser without files or network. `createPicks({ params, league, teams, nextDraft, prices, orderBy, weeksPlayed })` gives:

- `evaluate(pick)`: chances of every slot, early/middle/late, **worth** and **price as separate numbers**, the gap, ranges on draft day and a year later, starter
  and bust chances, and a list of everything that is assumed. A gap is called cheap or expensive only if it is larger than our own error.
- `equivalents(pick, players)`, `moveUp({ from, to, targetValue })`, `stillThere(rank, slot)`, and `capitalCheck(rookies)` for section 3.
- `pickValue`: plugs into B's `createEngine({ pickValue })`, with the price now and in 12 and 24 months. A used pick is worth nothing in both engines; a test keeps them within 5%.

Any league size, 1QB or Superflex, 5 or more rounds (slots after 48 are continued and flagged), used picks, picks whose original owner is bad.

**Live prices.** Without a price source the engine says "no trade price available". It never shows a formula as a price. `pricesFromNames()` reads the pick rows of a
value list such as FantasyCalc's, which the app already loads ("2027 1st", "2027 Early 1st", "2027 Pick 1.05"). `pricesFromTrades()` reads R1's real prices by time of year and original owner; `pricesFromTable()` takes any other table by slot, year and month.
Values must be on the same scale as the players you compare with. The name formats are written from general knowledge; FantasyCalc is blocked here, so check them once
against a real answer.

`demo.mjs` shows all this on a **SYNTHETIC** league with made-up prices. It proves the code runs, nothing else.

## 10. Tracking every class from 2027 on

**Capture** (private storage, never in the public repository): expert rank with spread, worst rank and number of experts; live values of players **and picks**; rookie drafts and
pick trades of your own leagues. **When:** end of February, every week from March to the draft, two weeks after it, mid June, end of August, mid December, next May.

**Judge**, with what I expect written down now:

| Question | Expected for 2027 | Checked |
|---|---|---|
| Edge of slots 1 to 24 over established players | 1.11, range 0.76 to 1.61 | May 2028 |
| NFL position against rookie rank, best third over worst third | above 1.0 (history 1.5 to 1.7) | 2026 class in May 2027, 2027 class in May 2028 |
| Rise from the week before the draft to mid May, slots 1 to 12 | between 1.0 and 1.35 | mid May 2027 |
| Better speed score is drafted earlier than ranked; big college production later | same signs as in section 4 | day after the draft |
| Expert rank 4 to 6 still there three picks later | about 1 in 6 | after your rookie drafts |

`rookie_window.py --class 2027 --draft-date <first night>` computes the window without code changes. If the edge is below 1.0 in both 2026 and 2027, set it to 1.0.

## 11. What did not work

- Prospect metrics after the draft, alone or together. Fixed tier breaks. A generic slot chart against live prices: no difference either way.
- My first model of slot uncertainty was far too sure (correlation 0.75). R2 measured 0.44 before the season. B's built-in version (a spread of 2.5 slots) fits the state
  after week 3: too sure before the season, not sure enough late in it. `pickValue` from this engine fixes that.
- The earlier "expected value" multiplied price by the past average return. It put the 1QB 1.01 at 10,028, the very top of the scale. Now 8,380.

## 12. Errors found in earlier work, and fixed

| Problem | Effect |
|---|---|
| Experts who had not ranked the class counted as if they had | Rise through the draft about twice too big; May prices 1 to 8% too low (25% in 2019) |
| Late slots flattered by comparing with their own price instead of same-priced veterans | Cheap players of every age gain on average. Late rookies looked special and were not |
| Average of the past used as a forecast | About 35 to 45% too optimistic for 2027 |
| A resample without any usable class | The slot script crashed |
| 2016 to 2018 lists: placeholder rank 100 used as a real rank | Slots after about 33 in arbitrary order |
| Namesakes joined (Frank Gore senior and junior); nine undrafted players listed in two classes | No effect on results |
| `valueOf` as an option name in JavaScript | Every object already has one, so the default was silently ignored. Found by a test |
| `ffdata.ecr()` needs `duckdb`, which was missing when I started | Own reader in `lib.py`, so these scripts run without it. The shared file is unchanged |

For others: Travis Hunter is listed as a cornerback in the stat files, so `ffdata.player_weeks()` drops him.

## 13. Limits

- 5 to 8 classes. Neighbouring slots and the two formats are not independent evidence. Outcomes for 2024 to 2026 are not complete and not used.
- Values are expert ranks turned into points. The real-league data is one operator, full PPR, 2019 to 2021.
- The correction for late experts is a model. It cuts week-to-week noise before the draft by 27 to 37% and moves May prices closer to August, but not all the way.
- Scoring is half PPR with a small tight-end bonus. In full PPR receivers would do somewhat better.
- Confidence: high that draft position dominates and that prospect numbers add nothing after it. Medium for the size of the 2027 edge. Low for anything beyond pick 36 or two years out.

## 14. What each part is ready for

| Capability | Class | Why |
|---|---|---|
| Value of known slots, with starter and bust chances | Ready for production integration review | REAL, 8 classes, beats a flat rate on unseen classes, 21 engine tests |
| Price and worth shown as two numbers, with "no price" when there is none | Ready for production integration review | Tested so that neither can change the other |
| Slot chances for unknown picks of the next two drafts | Ready for production integration review | REAL, 3,300 teams, but one pair of seasons |
| Rookie edge for 2027 (1.11) | Promising but requires further validation | Range 0.76 to 1.61; judge it in May 2028 |
| Draft-day check: NFL position against rookie rank | Promising but requires further validation | Every class agrees, but it was found among many tests |
| Chance that a player lasts to your slot | Promising but requires further validation | 1,053 real drafts, three classes, one operator; Superflex expert version one class |
| Trade-up helper | Promising but requires further validation | Sound logic on real chances; prices are not observed trades |
| Buying picks in the month before the NFL Draft | Promising but requires further validation | Clear in 7 of 8 classes, next to nothing in 2026; needs real pick prices |
| Cost and worth of future picks by time of year and original owner (`pricesFromTrades`) | Promising but requires further validation | REAL prices of 2019 to 2021 from one operator; the January price rests on 25 trades |
| Testing PlayerProfiler's own scores, target share, yards per route | Blocked by data availability | No dated history, or not public |
| How your leagues order rookie picks (record or potential points) | Requires an owner decision | It changes how early a bad team's pick can be trusted |
| College and athletic metrics for rookies after the draft | Not recommended | Add nothing to the draft pick, 16 classes |
| Landing spot, historical look-alikes, prospect types in rookie rankings | Not recommended | Nothing for three years, 3.7 points in the first season; look-alikes predict worse than the pick alone |
| Fixed tier breaks between slots | Not recommended | A smooth curve predicts better |
| DynastyProcess pick values as prices | Not recommended | A formula, not trades |

## 15. Reproduce

Raw data: `research/ffcc-2027/shared/py/fetch_data.sh`. Player-level tables stay in `/tmp/c-picks/cache`, never in the repository.

```bash
cd research/ffcc-2027/c-picks; PY="/home/user/ffcc-venv/bin/python -W ignore"
$PY 01_build_panel.py; $PY 02_fetch_archive.py; $PY 03_part1_capital.py      # section 1
$PY rookie_window.py; $PY 00_check_inputs.py; $PY 04_part4_slots.py          # classes, identities, slots (2 minutes)
$PY 07_worth.py; $PY 08_window.py; $PY 06_real_drafts.py                     # sections 2, 5, 7
$PY 05_fetch_college.py; $PY 09_prospects.py                                 # sections 3 and 4
$PY 10_params.py; node 11_trade_slots.mjs                                    # shared/params/picks.json, sections 6 and 8
$PY 12_landing_spot.py                                                       # section 4, landing spot, look-alikes, types (13 s, after 05)
$PY test_picks.py; node --test picks.test.mjs; node demo.mjs                 # 11 and 21 tests, synthetic demo
```

Sources: FantasyPros consensus through DynastyProcess, nflverse, cfbfastR-data / CollegeFootballData (CC BY 4.0), SafeLeagues through dynastyprocess/data-mfl_public (CC0).
