# G. Live draft engine

Whom should you take now, who will still be there next time, and does any of this win more games?

**REAL** = real drafts or real NFL seasons. **SYNTHETIC** = an invented world. **ASSUMED** = my choice without data.
**Win rate** here means all-play: every week your team is compared with every other team, so one lucky opponent does not matter. 50% is average.
"+2.0" means 2 points of win rate, for example 55% instead of 53%. Ranges in brackets are 95% intervals. They count **seasons, not drafts**: a thousand
simulated drafts of one season are still one season.

## The short answer

1. **Keep the draft assistant the app has today.** In all seven seasons from 2020 to 2026 it beat "take the best player on the list": +2.0 (+0.8 to +3.2).
2. **The new engine does not beat it.** It also reached +2.0, but less reliably (-0.5 to +4.5, better in 5 of 7). In 2026, the season I kept untouched until
   the end, it was 0.2 points worse than the plain list. The app's assistant was 0.7 better.
3. **One simple rule gets most of the gain:** fill your starters first, then take the best player left. +1.5 (+0.8 to +2.2), better in all seven seasons.
4. **Classic value-based drafting failed.** "Value over replacement" was worse than the plain list: -1.7 (-4.9 to +1.5). The engine beat it by 4.1 points in the
   real seasons 2020 to 2025 (-1.3 to +9.4, 5 of 6) and by 4.2 with resampled players (+2.6 to +5.9, 6 of 6).
5. **No famous strategy is more than a lucky season or two.** Zero running back ran from -8.2 to +2.9, depending on the year. Waiting for both quarterback and
   tight end is the only one with a clear result, and it is bad: -3.0 (-5.6 to -0.5).
6. **"Will he last until my next pick" works, and is the part worth adding to the app.** On 280 real drafts it had never seen, players it gave 75% lasted 75% of the
   time. The usual rule ("his ADP is later than my pick") makes about twice the error.
7. **A real ADP matters more than any model.** With an expert list instead of the ADP, the error of the forecast grows by half.
8. **These parts did not help:** looking further ahead, planning the whole draft, learning the room live, position runs, manager profiles.
9. **Rookie drafts: take the top of your list.** Drafting for a need cost 18 to 25% of the value one year later. The engine was not better than the list.
10. **It is fast and works without a connection.** About 10 thousandths of a second per pick on a processor slowed four times, about 21 kB to download.

## 1. What was asked

Build a draft engine for the phone and a simulator to test it. Find out whether it beats simple drafting over the seasons 2020 to 2025, whether the chance that a
player lasts is honest on real drafts, whether famous strategies hold up, whether it helps in rookie drafts, and which parts should be dropped.

## 2. What was built

| File | What it does |
|---|---|
| `draft.mjs` | The engine. No other files needed, no network. Reads a draft in Sleeper's shape and gives advice with a one-sentence reason |
| `simulate.mjs`, `season.mjs`, `replay.mjs` | Simulated managers, real seasons, and the comparison of strategies |
| `realroom.mjs`, `offline.mjs`, `rookie.mjs`, `calibrate.mjs`, `bench.mjs` | One test each: real rooms, lost connection, rookie drafts, honesty of the simulator, speed |
| `show.mjs` | Replays one draft pick by pick in plain words |
| `py/` | Prepares the raw data and fits the forecast. The raw data stay outside the repository |

**How the engine thinks.** For every free player it asks how many points a week he adds to your starting line-up, over good and bad seasons and injuries. It adds what
you can still get with your next pick if you take him now. Half of the weight stays on your overall list, because going far down the list costs (section 8).

## 3. Method

- **Lists:** the dated FantasyPros preseason consensus (DynastyProcess archive), as it was before each season. Half-PPR scoring. 12 and 10 teams, 1QB and Superflex.
- **What a rank is worth** was learned from earlier seasons only. For 2021 the engine knew only 2019 and 2020.
- **The other teams** are simulated. They follow the same list with the scatter of real managed drafts. I fixed that setting before I saw any strategy result.
- **Scoring:** real points week by week, real injuries. Every team starts the players the experts of that week ranked best (the preseason order where no weekly list exists).
  Empty spots get an average free agent.
- **Same luck for everybody:** each strategy sits in the same seat, in the same room, with the same dice. 96 to 100 drafts per season, format and strategy.
- **Few seasons:** six for 1QB, five for Superflex (no Superflex list for 2020), plus 2026 (weeks 1 to 14) as a hold-out.
- **"Resampled players":** each player gets the real season of a similarly ranked player from another year. That removes some luck of single stars. It is still only
  six seasons.
- **What was tuned on the results:** how far the engine looks ahead and the half weight on the list were chosen on resampled seasons 2020 to 2025. So its numbers for
  those years flatter it a little. The app's assistant was not tuned on them. 2026 was run once, at the end.
- A shared table that turns weekly ranks into points was built on 2020 to 2026. It only decides who starts, and it is the same for all strategies.

## 4. Does the engine win more? (REAL seasons, simulated rooms)

<!-- table:seven -->
| Against best available, points of win rate | 2020 to 2025 | 2026 alone (hold-out) | All seven seasons | Better in | 2020 to 2025, resampled players |
| --- | --- | --- | --- | --- | --- |
| The app's assistant today | +2.2 (+0.9 to +3.5) | +0.7 | +2.0 (+0.8 to +3.2) | 7 of 7 | +1.8 (+1.3 to +2.2) |
| **This engine** (one pick ahead, half the weight on the list) | +2.3 (-0.6 to +5.2) | -0.2 | +2.0 (-0.5 to +4.5) | 5 of 7 | +2.7 (+0.3 to +5.0) |
| Value over next available | +1.1 (-0.1 to +2.4) | +4.8 | +1.7 (+0.1 to +3.3) | 6 of 7 | +1.4 (+0.1 to +2.6) |
| Fill the starters first, then best available | +1.7 (+0.9 to +2.4) | +0.7 | +1.5 (+0.8 to +2.2) | 7 of 7 | +1.3 (+0.3 to +2.2) |
| Running backs first (rounds 1 to 3) | -0.8 (-5.9 to +4.3) | +6.3 | +0.2 (-4.6 to +5.0) | 3 of 7 | -0.3 (-4.0 to +3.4) |
| Consensus plus one simple rule | +0.1 (0.0 to +0.3) | +0.5 | +0.2 (0.0 to +0.4) | 7 of 7 | +0.2 (-0.1 to +0.5) |
| Quarterback early | +0.2 (-1.4 to +1.8) | -1.4 | 0.0 (-1.4 to +1.4) | 3 of 7 | +0.6 (-1.0 to +2.1) |
| One early running back, the next in round 7 | -2.0 (-5.1 to +1.2) | +3.0 | -1.3 (-4.3 to +1.8) | 2 of 7 | -1.6 (-3.2 to 0.0) |
| Value over replacement | -1.8 (-5.7 to +2.2) | -1.1 | -1.7 (-4.9 to +1.5) | 3 of 7 | -1.6 (-4.0 to +0.8) |
| No running back before round 6 | -2.2 (-6.9 to +2.4) | -0.2 | -1.9 (-5.8 to +1.9) | 3 of 7 | -1.9 (-4.8 to +1.1) |
| Quarterback and tight end late | -3.8 (-5.9 to -1.7) | +1.7 | -3.0 (-5.6 to -0.5) | 2 of 7 | -3.0 (-4.7 to -1.3) |
<!-- /table -->

"Value over next available" is a small version of the engine: value over replacement plus the chance that a player lasts. It did well too, but much of its gain comes from
2026 alone.

The six seasons with more detail. "Titles" is the share of drafts that won the league. An average team wins 8% with 12 teams
and 10% with 10 teams.

<!-- table:main -->
| Strategy for your seat | All-play wins | Against best available, points of win rate | Better in | Without its best season | Against starters first | Points a week against best available | Titles |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Engine, no look-ahead, no weight on the list | 55.9% | +2.8 (-0.4 to +6.0) | 5 of 6 | +1.9 | +1.1 (-2.4 to +4.7) | +2.0 (-0.3 to +4.2) | 16.5% |
| Engine, two picks ahead, no weight on the list | 55.7% | +2.6 (-1.0 to +6.1) | 5 of 6 | +1.8 | +0.9 (-3.1 to +4.9) | +1.9 (-0.4 to +4.2) | 14.8% |
| Engine, one pick ahead, no weight on the list | 55.4% | +2.3 (-1.1 to +5.8) | 5 of 6 | +1.6 | +0.7 (-3.2 to +4.6) | +1.7 (-0.6 to +4.0) | 14.4% |
| **This engine** (one pick ahead, half the weight on the list) | 55.4% | +2.3 (-0.6 to +5.2) | 5 of 6 | +1.7 | +0.7 (-2.7 to +4.0) | +1.8 (-0.2 to +3.7) | 13.9% |
| The app's assistant today | 55.3% | +2.2 (+0.9 to +3.5) | 6 of 6 | +1.8 | +0.5 (-0.8 to +1.8) | +1.6 (+0.6 to +2.7) | 14.1% |
| Fill the starters first, then best available | 54.8% | +1.7 (+0.9 to +2.4) | 6 of 6 | +1.5 | 0 | +1.4 (+0.7 to +2.1) | 13.4% |
| Value over next available | 54.2% | +1.1 (-0.1 to +2.4) | 5 of 6 | +0.8 | -0.5 (-2.3 to +1.3) | +0.8 (+0.1 to +1.4) | 11.5% |
| Quarterback early | 53.3% | +0.2 (-1.4 to +1.8) | 3 of 6 | -0.1 | -1.5 (-3.0 to +0.1) | +0.2 (-1.0 to +1.3) | 12.6% |
| Consensus plus one simple rule | 53.2% | +0.1 (0.0 to +0.3) | 6 of 6 | +0.1 | -1.5 (-2.4 to -0.7) | +0.2 (+0.1 to +0.3) | 12.7% |
| Consensus, best player available | 53.1% | 0 |  |  | -1.7 (-2.4 to -0.9) | 0 | 12.5% |
| Running backs first (rounds 1 to 3) | 52.3% | -0.8 (-5.9 to +4.3) | 2 of 6 | -2.3 | -2.5 (-8.1 to +3.2) | -0.4 (-3.8 to +3.0) | 13.6% |
| Value over replacement | 51.3% | -1.8 (-5.7 to +2.2) | 3 of 6 | -2.5 | -3.4 (-8.0 to +1.1) | -1.3 (-4.2 to +1.6) | 9.7% |
| One early running back, the next in round 7 | 51.1% | -2.0 (-5.1 to +1.2) | 1 of 6 | -2.4 | -3.6 (-6.9 to -0.3) | -1.2 (-3.2 to +0.8) | 10.8% |
| No running back before round 6 | 50.8% | -2.2 (-6.9 to +2.4) | 3 of 6 | -3.3 | -3.9 (-8.4 to +0.6) | -1.3 (-4.4 to +1.7) | 10.0% |
| Quarterback and tight end late | 49.3% | -3.8 (-5.9 to -1.7) | 1 of 6 | -4.6 | -5.5 (-8.2 to -2.8) | -2.5 (-3.8 to -1.1) | 8.9% |
<!-- /table -->

Season by season. This is why the ranges are wide.

<!-- table:seasons -->
| Against best available | 2020 | 2021 | 2022 | 2023 | 2024 | 2025 |
| --- | --- | --- | --- | --- | --- | --- |
| **This engine** (one pick ahead, half the weight on the list) | +1.4 | +2.4 | -1.7 | +1.0 | +5.7 | +5.2 |
| The app's assistant today | +2.6 | +0.1 | +2.4 | +2.3 | +3.9 | +1.8 |
| Fill the starters first, then best available | +2.2 | +1.4 | +1.8 | +2.5 | +1.7 | +0.4 |
| No running back before round 6 | -8.2 | -2.0 | +2.9 | +0.5 | +0.3 | -7.0 |
| Quarterback and tight end late | -4.9 | -4.8 | -5.4 | -3.5 | -4.3 | +0.1 |
<!-- /table -->

The engine against each rival, seasons 2020 to 2025:

<!-- table:pairs -->
| Engine against | Real seasons | Better in | Resampled seasons | Better in |
| --- | --- | --- | --- | --- |
| Consensus, best player available | +2.3 (-0.6 to +5.2) | 5 of 6 | +2.7 (+0.3 to +5.0) | 5 of 6 |
| Consensus plus one simple rule | +2.2 (-0.6 to +4.9) | 5 of 6 | +2.5 (+0.1 to +4.9) | 5 of 6 |
| Fill the starters first, then best available | +0.7 (-2.7 to +4.0) | 3 of 6 | +1.4 (-0.5 to +3.3) | 5 of 6 |
| Value over replacement | +4.1 (-1.3 to +9.4) | 5 of 6 | +4.2 (+2.6 to +5.9) | 6 of 6 |
| The app's assistant today | +0.1 (-2.8 to +3.1) | 3 of 6 | +0.9 (-1.4 to +3.2) | 4 of 6 |
<!-- /table -->

By format:

<!-- table:cells -->
| Against best available | 12 teams, 1QB | 10 teams, 1QB | 12 teams, Superflex | 10 teams, Superflex |
| --- | --- | --- | --- | --- |
| **This engine** (one pick ahead, half the weight on the list) | +3.2 (-0.6 to +7.1) | +2.0 (+0.5 to +3.5) | +2.7 (-1.5 to +7.0) | +1.7 (-2.8 to +6.1) |
| The app's assistant today | +2.2 (+0.5 to +3.9) | +2.0 (+0.2 to +3.8) | +2.3 (-0.2 to +4.7) | +2.1 (-0.8 to +5.0) |
| Fill the starters first, then best available | +2.4 (+1.0 to +3.7) | +1.2 (-0.4 to +2.7) | +1.4 (-0.1 to +2.9) | +1.5 (0.0 to +3.0) |
| Value over replacement | -0.6 (-2.7 to +1.5) | -2.0 (-6.2 to +2.3) | -1.3 (-7.4 to +4.9) | -3.2 (-11.5 to +5.1) |
<!-- /table -->

By draft slot (thirds of the draft order, no ranges, so only a hint):

<!-- table:slots -->
| Against best available | Early slots | Middle slots | Late slots |
| --- | --- | --- | --- |
| **This engine** (one pick ahead, half the weight on the list) | +4.1 | +1.9 | +0.9 |
| The app's assistant today | +2.1 | +3.1 | +1.2 |
| Fill the starters first, then best available | +2.3 | +1.5 | +1.0 |
| Running backs first (rounds 1 to 3) | +0.2 | -1.1 | -1.6 |
| No running back before round 6 | -1.6 | -2.2 | -1.4 |
<!-- /table -->

### Other settings

The picture is similar in every setting. The engine is 2.1 to 3.9 points better than the plain list, the app's assistant 2.1 to 2.8, and starters first 1.6 to 2.3. With 12
teams the engine is usually a little ahead of the assistant, but these are the same seasons again, so this is not extra proof.

<!-- table:sensitivity -->
| Setting (12 teams, 1QB and Superflex) | Engine | Engine, no look-ahead | App's assistant | Starters first | Value over replacement | Late quarterback and tight end |
| --- | --- | --- | --- | --- | --- | --- |
| Main setting (same two formats) | +2.8 (-0.8 to +6.4) | +3.1 (-0.4 to +6.6) | +2.2 (+0.9 to +3.6) | +2.1 (+0.8 to +3.4) | -1.0 (-4.2 to +2.3) | -3.8 (-6.1 to -1.5) |
| Full PPR scoring (the format the expert list is made for) | +2.1 (-1.0 to +5.3) | +1.2 (-1.4 to +3.8) | +2.3 (+0.7 to +3.9) | +2.3 (+1.0 to +3.6) | +0.9 (-3.7 to +5.5) | -2.5 (-5.6 to +0.6) |
| Sharp room, spread like paid best-ball drafts | +3.5 (0.0 to +7.0) | +4.4 (+1.1 to +7.7) | +2.1 (-0.2 to +4.4) | +1.7 (+0.2 to +3.3) | +0.1 (-3.2 to +3.3) | -3.0 (-5.0 to -1.0) |
| Room with the ten invented manager types | +3.0 (+0.4 to +5.6) | +3.8 (+0.8 to +6.8) | +2.1 (+0.8 to +3.4) | +1.6 (+0.3 to +3.0) | -1.0 (-4.2 to +2.3) | -3.8 (-5.8 to -1.8) |
| Weak waiver wire (10th to 20th best free agent) | +3.9 (0.0 to +7.9) | +4.5 (+1.0 to +8.0) | +2.8 (+0.9 to +4.7) | +2.1 (+0.3 to +3.8) | -1.9 (-6.3 to +2.4) | -3.7 (-6.2 to -1.3) |
| Curves from every other season instead of earlier seasons only | +3.4 (+0.1 to +6.7) | +2.3 (-0.6 to +5.1) | +2.2 (+0.5 to +3.9) | +2.1 (+1.0 to +3.2) | -1.0 (-5.1 to +3.2) | -3.5 (-6.3 to -0.8) |
<!-- /table -->

### Do simulated rooms behave like real ones? (REAL rooms)

I replayed 600 real best-ball drafts from August 2021 and 2022. The other eleven teams made the picks they really made. One seat drafted by each strategy. Then the
same boards were drafted in simulated rooms. In brackets: 2021, 2022. The format differs from section 4: three receivers, and the real ADP as the list.

<!-- table:realroom -->
| Against best available (2021, 2022) | REAL rooms | Simulated, sharp | Simulated, main setting |
| --- | --- | --- | --- |
| Consensus plus one simple rule | +0.4 (+0.8, -0.1) | +0.2 (+0.5, -0.1) | 0.0 (+0.6, -0.6) |
| Fill the starters first, then best available | +1.6 (+3.5, -0.3) | +1.7 (+3.7, -0.3) | +1.5 (+3.3, -0.3) |
| The app's assistant today | +2.5 (+0.4, +4.5) | +3.2 (+1.5, +4.9) | +2.8 (+1.2, +4.5) |
| Value over replacement | -2.7 (-4.0, -1.4) | -3.5 (-5.1, -1.9) | -4.4 (-3.4, -5.4) |
| Value over next available | +2.1 (+1.1, +3.2) | +2.6 (+1.3, +3.9) | +0.5 (+1.6, -0.7) |
| Running backs first (rounds 1 to 3) | -2.4 (-1.4, -3.4) | -2.1 (-1.3, -2.9) | -2.1 (+0.1, -4.3) |
| No running back before round 6 | +2.4 (-2.2, +7.0) | +2.3 (-3.0, +7.6) | +2.6 (-1.2, +6.4) |
| Quarterback and tight end late | -2.3 (-1.6, -3.0) | -2.6 (-2.2, -2.9) | -2.1 (-0.6, -3.6) |
| **This engine** (one pick ahead, half the weight on the list) | -1.2 (-3.7, +1.4) | -1.1 (-3.9, +1.6) | -0.4 (-1.1, +0.2) |
| Engine, no look-ahead, no weight on the list | -3.3 (-7.6, +1.1) | -3.0 (-6.7, +0.7) | -2.5 (-5.4, +0.5) |
| **This engine** (one pick ahead, half the weight on the list), value curves from all other seasons | +2.2 (+1.1, +3.3) |  |  |
| Engine, no look-ahead, no weight on the list, value curves from all other seasons | -0.5 (-5.1, +4.0) |  |  |
<!-- /table -->

- **The simulator passes.** Averaged over both seasons, real rooms and simulated sharp rooms never differ by more than 0.8 points. (The other teams kept 75% of their real
  picks. The rest had to change, because your seat took somebody else than the real owner did.)
- **The engine did not pass here.** It was 1.2 points worse than the plain list. With value curves from all other seasons it was 2.2 better. So its gain depends on
  how many seasons stand behind the curves. In 2027 there will be eight, but I cannot promise that this solves it.

## 5. Your own rankings (ASSUMED owner, REAL seasons)

You draft with your own list, so I invented one. "As far from the consensus as one expert" uses the real spread between experts. The comparison is with the consensus
plus the simple rule.

<!-- table:own -->
| Your own list (ASSUMED) | Follow it strictly | Starters first | The app's assistant | This engine | Engine against the app's assistant |
| --- | --- | --- | --- | --- | --- |
| As far from the consensus as one expert, no extra knowledge; right direction in 50% of cases | -2.5 (-4.6 to -0.4) | -2.2 (-4.1 to -0.2) | -0.7 (-3.2 to +1.9) | +1.9 (-0.5 to +4.2) | +2.5 (-1.4 to +6.4), 5 of 6 |
| The same, but it knows 3% of what the market missed; right direction in 59% of cases | +6.9 (+3.4 to +10.4) | +7.1 (+4.2 to +9.9) | +8.9 (+5.8 to +12.0) | +9.1 (+6.3 to +12.0) | +0.2 (-3.6 to +4.0), 2 of 6 |
| Very far from the consensus, no extra knowledge; right direction in 50% of cases | -9.8 (-14.7 to -4.9) | -9.9 (-14.2 to -5.6) | -9.5 (-13.3 to -5.7) | -6.4 (-12.1 to -0.8) | +3.1 (-1.9 to +8.0), 5 of 6 |
| Very far, but it knows 15% of what the market missed; right direction in 65% of cases | +9.5 (+3.5 to +15.5) | +9.5 (+2.9 to +16.1) | +10.3 (+1.6 to +18.9) | +12.0 (+6.9 to +17.2) | +1.8 (-4.3 to +7.9), 3 of 6 |
<!-- /table -->

- If your list differs from the market without extra knowledge, following it strictly costs about 2.5 points. With the same list the engine stayed ahead of the consensus
  (+1.9, -0.5 to +4.2). This may be its real use, but the difference to the app's assistant is not proven (-1.4 to +6.4).
- If your list knows 3% of what the market missed, every method wins about 7 to 9 points. 3% sounds small, but it is a strong assumption: your disagreements must point the
  right way clearly more often than a coin. **Good opinions are worth far more than a clever engine**, so testing your rankings matters more than polishing this one.

## 6. Will he last until my next pick? (REAL drafts)

Best ball: fitted on 500 drafts of 2021, tested on 700 drafts of 2022. Managed Superflex (Scott Fish Bowl): fitted on 275 drafts of 2016 to 2019, tested on 280 of 2020 and
2021. The question was asked for the 24 best free players at every pick, 4.7 million cases in total. "Error" is the Brier score: 0 is perfect, 0.25 is a coin flip.
"Close calls" leaves out the obvious cases.

<!-- table:availability -->
| Forecast | Best ball 2022: error | close calls | against the bell curve | Managed 2020-21: error | close calls | against the bell curve |
| --- | --- | --- | --- | --- | --- | --- |
| Rule: ADP later than my next pick means he lasts | 0.239 | 0.291 | +0.0970 (+0.0958 to +0.0984) | 0.312 | 0.367 | +0.1504 (+0.1481 to +0.1528) |
| Bell curve around ADP | 0.161 | 0.192 | +0.0188 (+0.0182 to +0.0195) | 0.201 | 0.228 | +0.0394 (+0.0380 to +0.0406) |
| Bell curve, given that he is still there now | 0.142 | 0.169 | 0 | 0.161 | 0.183 | 0 |
| Choice model, ADP only | 0.138 | 0.167 | -0.0039 (-0.0043 to -0.0035) | 0.160 | 0.181 | -0.0015 (-0.0017 to -0.0014) |
| + rosters of the teams in between | 0.138 | 0.167 | -0.0039 (-0.0043 to -0.0035) | 0.158 | 0.180 | -0.0028 (-0.0031 to -0.0025) |
| + runs | 0.138 | 0.167 | -0.0040 (-0.0044 to -0.0036) | 0.158 | 0.180 | -0.0029 (-0.0032 to -0.0026) |
| + each team's habit of reaching | 0.138 | 0.166 | -0.0044 (-0.0048 to -0.0040) | 0.158 | 0.180 | -0.0031 (-0.0034 to -0.0028) |
| + learns the looseness of the room live | 0.139 | 0.167 | -0.0035 (-0.0040 to -0.0031) | 0.159 | 0.180 | -0.0025 (-0.0028 to -0.0021) |
| Boosted trees on all of it | 0.138 | 0.166 | -0.0040 (-0.0044 to -0.0037) | 0.159 | 0.181 | -0.0018 (-0.0021 to -0.0015) |
| Choice model, but with an expert list instead of the ADP | 0.212 | 0.249 | +0.0699 (+0.0687 to +0.0713) |  |  |  |
| the same, learns the room live | 0.205 | 0.239 | +0.0632 (+0.0621 to +0.0646) |  |  |  |
| Fitted on best ball, used here |  |  |  | 0.164 | 0.186 | +0.0025 (+0.0021 to +0.0030) |
<!-- /table -->

Are the percentages honest? Yes, almost exactly in managed drafts, and within four points in best ball.

<!-- table:reliability -->
| The engine says | 4% | 15% | 25% | 35% | 45% | 55% | 65% | 75% | 85% | 95% |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Happened, managed 2020-21 | 4% | 14% | 24% | 35% | 45% | 55% | 65% | 75% | 85% | 95% |
| Happened, best ball 2022 (its own model) | 4% | 17% | 27% | 36% | 44% | 52% | 61% | 71% | 83% | 95% |
<!-- /table -->

- **Most of the gain comes from two simple ideas:** use a curve instead of a yes or no, and use the fact that he is still there now. The engine's model improves on that by
  only 2 to 3%.
- The rosters of the teams between your picks help a little in managed drafts, not in best ball.
- Learning the room live helps only without a real ADP (0.212 to 0.205). With a real ADP switch it off.
- **What a real ADP would change:** in best ball the error falls from 0.212 with an expert list to 0.138 with the ADP on the screen. I had no ADP for your formats for
  2020 to 2027.

How honest is it if the room is different from what it expects? (SYNTHETIC)

<!-- table:simcal -->
| Error of the chance to last (12 teams, 1QB, simulated rooms) | Forecast built for sharp rooms | built for managed rooms | managed, learns live | Bell curve | ADP rule |
| --- | --- | --- | --- | --- | --- |
| True room: sharp | 0.125 | 0.132 | 0.128 | 0.131 | 0.201 |
| True room: sharp 1.6 times looser | 0.167 | 0.171 | 0.168 | 0.192 | 0.296 |
| True room: managed | 0.147 | 0.141 | 0.142 | 0.152 | 0.255 |
| True room: managed 1.6 times looser | 0.186 | 0.168 | 0.165 | 0.213 | 0.344 |
<!-- /table -->

In a room 1.6 times looser than expected the error grows from 0.141 to 0.168, but it stays better than the bell curve (0.213) and the ADP rule (0.344).

## 7. Which parts of the engine help?

Resampled seasons, 12 teams, 1QB and Superflex. The reference looks one pick ahead and puts no weight on the overall list.

<!-- table:ablation -->
| Change to the engine | Resampled seasons, against one pick ahead | Better in | Real seasons |
| --- | --- | --- | --- |
| No look-ahead | +0.1 (-0.7 to +1.0) | 3 of 6 |  |
| One pick ahead | 0 (reference) |  |  |
| Two picks ahead | 0.0 (-1.0 to +1.0) | 2 of 6 |  |
| Whole draft ahead | -1.1 (-2.5 to +0.3) | 2 of 6 |  |
| ignores rosters of others | 0.0 (-0.1 to +0.2) | 2 of 6 |  |
| no learning | 0.0 (-0.2 to +0.3) | 4 of 6 |  |
| one QB one TE | -0.2 (-0.6 to +0.2) | 2 of 6 |  |
| kicker any time | -0.2 (-2.0 to +1.6) | 4 of 6 |  |
| 30% of the weight on the overall list | +0.4 (-0.1 to +1.0) | 5 of 6 | -0.3 (-1.1 to +0.5) |
| 50% of the weight on the overall list | +0.4 (0.0 to +0.9) | 6 of 6 | +0.3 (-0.8 to +1.5) |
| 70% of the weight on the overall list | +0.3 (-0.7 to +1.3) | 3 of 6 | 0.0 (-1.9 to +1.8) |
| no look-ahead, 50% of the weight on the overall list | +0.1 (-0.4 to +0.6) | 3 of 6 | +0.6 (-0.7 to +2.0) |
<!-- /table -->

Nothing here is a clear gain. The half weight on the list is the best of a weak field. Planning the whole draft is the worst.

What if the engine believed something simpler about players?

<!-- table:inside -->
| What the engine believes about players (12 teams, 1QB) | One pick ahead, against the simple rule |
| --- | --- |
| Real spread and injuries | +1.7 (-0.6 to +3.9) |
| Nobody beats or misses his rank | +1.4 (-0.4 to +3.3) |
| Half the spread | +1.7 (-0.3 to +3.8) |
| Nobody gets hurt | +1.7 (-0.6 to +4.0) |
<!-- /table -->

## 8. Famous strategies, manager types and runs (REAL drafts)

Real managed teams, compared with the same draft slot in other leagues of the same year:

<!-- table:builds -->
| Way to build a team | Managed Superflex 2016 to 2020, win rate | Better in | Best ball 2021 and 2022, roster points |
| --- | --- | --- | --- |
| reaches often (1 of 5 picks from below the top twelve) | -4.3 (-5.4 to -3.2) | 0 of 5 | -1.2%, -1.6% |
| quarterback early | +0.3 (-4.6 to +5.3) | 2 of 5 | +0.4%, +2.8% |
| quarterback late | -0.3 (-3.9 to +3.2) | 3 of 5 | -2.0%, +1.3% |
| zero running back (at most one in five rounds) | -0.6 (-3.8 to +2.7) | 2 of 5 | +0.7%, +1.6% |
| running back heavy (three in four rounds) | +1.4 (-2.1 to +5.0) | 3 of 5 | -1.4%, -1.5% |
| one early running back, then none until round 7 | +1.8 (-2.6 to +6.2) | 4 of 5 | +1.7%, +0.7% |
| tight end early (first three rounds) | +0.8 (-3.1 to +4.7) | 3 of 5 | -0.3%, +0.5% |
| tight end late (round 9 or later) | 0.0 (-1.0 to +1.0) | 2 of 5 | -0.6%, +0.5% |
<!-- /table -->

**Only reaching has a clear result: managers who often go far down the list win 4.3 points less, in all five seasons.** This does not prove that reaching itself is the cause.
Careless managers may do other things wrong too.

Are there "zero running back people"? The table compares real managers with identical simulated ones.

<!-- table:kinds -->
| Kind of manager | best ball 2021: real / by chance | best ball 2022: real / by chance | managed superflex 2016-2021: real / by chance |
| --- | --- | --- | --- |
| follows the list (3 of 4 picks among the top three) | 4% / 0% | 4% / 0% | 0% / 0% |
| reaches often (1 of 5 picks from below the top twelve) | 31% / 33% | 28% / 33% | 67% / 75% |
| quarterback early | 34% / 31% | 40% / 36% | 15% / 17% |
| quarterback late | 22% / 32% | 12% / 26% | 35% / 39% |
| zero running back (at most one in five rounds) | 31% / 29% | 38% / 39% | 33% / 36% |
| running back heavy (three in four rounds) | 14% / 12% | 10% / 10% | 11% / 12% |
| one early running back, then none until round 7 | 13% / 13% | 14% / 15% | 9% / 11% |
| tight end early (first three rounds) | 25% / 24% | 24% / 23% | 28% / 27% |
| tight end late (round 9 or later) | 41% / 49% | 40% / 49% | 31% / 39% |
<!-- /table -->

- Position habits are about as common as chance. **The one lasting habit is how strictly somebody follows the list:** odd and even rounds of the same manager agree
  (correlation 0.56 and 0.54 in best ball, 0.44 managed; about 0 for identical managers).
- So the simulated managers in section 4 differ only in how strictly they follow the list. The ten types from the task (homer, autopick, careless and so on) are partly
  ASSUMED. A run with them gives the same order (section 4, other settings).

Are runs real?

<!-- table:runs -->
| After three in a row at | Best ball: next pick the same position / expected, ratio | Managed Superflex |
| --- | --- | --- |
| any position | 36% / 33%, 1.07 (1.05 to 1.08) | 34% / 31%, 1.10 (1.06 to 1.14) |
| QB | 9% / 7%, 1.33 (1.03 to 1.67) | 29% / 17%, 1.65 (1.44 to 1.89) |
| RB | 28% / 28%, 1.00 (0.96 to 1.03) | 29% / 28%, 1.01 (0.94 to 1.08) |
| WR | 40% / 37%, 1.08 (1.06 to 1.10) | 39% / 36%, 1.07 (1.02 to 1.12) |
| TE | 17% / 12%, 1.43 (1.22 to 1.63) | 23% / 14%, 1.65 (1.30 to 2.00) |
<!-- /table -->

Yes, for quarterbacks and tight ends. No for running backs. But knowing about the run did not improve the forecast, because the ADP and the rosters already explain most of it.

## 9. Rookie drafts (REAL classes, simulated rooms)

12 teams, 4 rounds. Classes 2021 to 2025 for Superflex and 2019 to 2025 for 1QB. The room leaves the consensus as real rookie rooms do (workstream C, `stillThere`). Score:
consensus dynasty value of your four picks one and two years later, compared with always taking the top of the list. Few classes, so treat this as weak evidence.

<!-- table:rookies -->
| Rookie draft strategy, value of four picks against taking the top of the list | Superflex, one year later | Superflex, two years later | 1QB, one year later | 1QB, two years later |
| --- | --- | --- | --- | --- |
| engine | +2.2% (-1.0 to +5.3), 5 of 5 | -0.7% (-7.8 to +6.4), 1 of 4 | +1.6% (-3.8 to +7.1), 3 of 7 | -1.7% (-6.1 to +2.6), 1 of 6 |
| engine without the NFL draft check | +1.3% (-1.2 to +3.9), 4 of 5 | -1.0% (-7.4 to +5.5), 1 of 4 | +1.8% (-3.6 to +7.2), 5 of 7 | -1.7% (-6.5 to +3.2), 3 of 6 |
| a hole first (one fixed position), then best available | -17.7% (-29.4 to -5.9), 0 of 5 | -16.8% (-31.5 to -2.0), 0 of 4 | -25.2% (-31.4 to -19.0), 0 of 7 | -20.1% (-27.8 to -12.4), 0 of 6 |
| position by position (a different one every round) | -30.8% (-41.7 to -20.0), 0 of 5 | -28.1% (-42.1 to -14.1), 0 of 4 | -37.1% (-45.6 to -28.5), 0 of 7 | -31.3% (-42.3 to -20.2), 0 of 6 |
| NFL draft order | -11.0% (-27.8 to +5.9), 1 of 5 | -17.3% (-53.6 to +18.9), 1 of 4 | -40.5% (-58.5 to -22.4), 0 of 7 | -31.8% (-67.4 to +3.8), 1 of 6 |
<!-- /table -->

- The engine takes the top of the list in 94% (Superflex) and 87% (1QB) of its picks when it ignores the NFL Draft. It is not better than the list.
- Its NFL Draft check (prefer the player NFL teams liked more when two are close) changed too little to measure. Workstream C finds the signal in single players. That is
  no contradiction, because the check acts only on near ties.
- "A hole first" means that you fill one position before anything else. The test rotates over the four positions, so in 1QB leagues it includes reaching for a quarterback.

## 10. During the draft: lost connection and odd situations

**The engine never uses the network.** It computes everything from the last picks it knows. After a reconnect the app reads the whole draft again, and the engine starts from
zero. So order, bursts and gaps cannot leave a wrong state behind.

- **You can type in names while offline.** They count until the real picks arrive. The advice is then the same as online (test; only the live
  learning skips typed picks).
- **If you type nothing in**, the old list is still good. I tested this at 1,200 picks of 100 real drafts. You take the first name you can still see on the draft board.
  The loss is measured with the engine's own values:

<!-- table:offline -->
| Picks of the others you have not received | First name is already gone | All eight names gone | Same choice as with all picks | Points a week lost |
| --- | --- | --- | --- | --- |
| 3 | 39% | 0% | 96% | 0.00 |
| 6 | 65% | 0% | 95% | 0.00 |
| 11 | 80% | 3% | 88% | 0.01 |
| 22 | 95% | 46% | 81% | 0.02 |
| For scale: top of the ADP list, all picks known |  |  | 48% | 0.12 |
<!-- /table -->

- After a full round (11 picks) the old list still works. After two rounds, eight names are too few. **Show 20 names when the last update is old.**
- The engine has no clock. The app must show how old the last update is.
- The day's list, the value curves and the room file must be on the phone before the draft. Nothing needs your desktop computer.

| Situation (all covered by tests) | What the engine does |
|---|---|
| Snake turns, first and last slot, straight order, third-round reversal | Finds your picks from the rules; at the turn nobody picks in between, so everybody lasts |
| Traded picks, old ownership data | The owner of the pick counts, not the seat |
| Keepers | They are gone, sit on their team, and do not move the clock |
| Picks out of order, in bursts, or missing | Same advice for the same picks; missing numbers are named in a message |
| A pick is undone | The earlier advice comes back exactly |
| Paused, finished, auction, team unknown | Says so; no invented advice |
| Runs, reaches, a star who falls | Fewer good players left raise the cost of waiting; the falling star is taken |
| Missing or tied ranks | Always the same order; unranked players last |
| A drafted player who is not in the database | Counts as gone; a message says so |
| Positions filled, last rounds | Filled positions lose their appeal; every team ends with a legal line-up, one kicker, one defence |

## 11. Speed and size

Measured on a shared cloud machine with other work running. "Slowed 4x" is the best stand-in for a phone. I had no real phone.

<!-- table:speed -->
| One update after a pick, median / slowest 5% in milliseconds | Node | Chromium, slowed 1x | Chromium, slowed 4x | Chromium, slowed 6x |
| --- | --- | --- | --- | --- |
| depth 0 | 2.6 / 6.7 | 2 / 5.5 | 5.1 / 14.6 | 11.5 / 21.9 |
| **depth 1 (used)** | 6.2 / 9.9 | 3.2 / 4.3 | 9.6 / 15.4 | 19 / 30.3 |
| depth 2 | 11.1 / 19.7 | 6.1 / 10.2 | 29.4 / 48.8 | 37.6 / 75.3 |
| depth 3 | 26.4 / 50.4 | 17.1 / 23.6 | 71.6 / 109.6 | 108.8 / 153 |
| whole draft | 20.8 / 41.3 | 14.7 / 20.9 | 63.7 / 88.7 | 103.9 / 143.2 |
| build the board (once a day) | 1.1 | 0.4 | 1.6 | 2.9 |
| pick trades (on request) | 60 | 31.7 | 136.3 | 202.8 |
<!-- /table -->

One pick ahead is the right depth: it gives you the "cost of waiting" and nothing deeper won more. Engine 34 kB, player list 32 kB, curves 2.5 kB, room file 1.5 kB:
70 kB, or 21 kB compressed. Memory in the browser after use: 1.2 MB.

## 12. Best ball is not your league

| | Best ball (Underdog) | Your managed leagues |
|---|---|---|
| Scatter around the ADP | Small: ADP on the screen, paid entries | About 1.3 to 1.6 times wider |
| Line-ups and waivers | None; the best scores count by themselves, so depth is worth more | You choose starters and pick up free agents |
| Format | 18 rounds, 3 receivers, 1QB, no kicker or defence | Your rules, often Superflex |

A forecast fitted on best ball and used in managed drafts is worse than the plain bell curve (0.164 against 0.161). So the engine uses the managed settings. Lessons about how many
running backs or receivers to draft in best ball do not carry over.

<!-- table:spread -->
| Spread of picks around the list, by list rank | 1-12 | 13-24 | 25-48 | 49-72 | 73-96 | 97-120 | 121-150 | 151-180 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| REAL managed Superflex 2020-21 | 2.7 | 4.2 | 7.9 | 10.1 | 11.9 | 14 | 15.6 | 17.3 |
| Simulated room, main setting | 2.1 | 3.9 | 6.4 | 9 | 11.1 | 13.3 | 16.2 | 22.8 |
| REAL best ball 2022 | 2.1 | 3 | 5.1 | 6.4 | 7.7 | 8.8 | 11 | 12.7 |
| Simulated room, sharp setting | 1.1 | 2.3 | 4 | 5.7 | 7.1 | 7.8 | 9 | 13.8 |
<!-- /table -->

## 13. What failed or did not help

1. The engine does not beat the app's assistant: +0.1 (-2.8 to +3.1) in six real seasons, +0.9 (-1.4 to +3.2) with resampled players.
2. In the untouched season 2026 it was 0.2 points worse than the plain list, and in real best-ball rooms 1.2 points worse.
3. Its value curves are fragile with few seasons behind them.
4. Value over replacement, value of the whole draft plan, and a limit of one quarterback and one tight end: no gain.
5. Runs, habits, live learning and boosted trees do not improve the forecast in a way you could notice.
6. In rookie drafts the engine did not beat the list, neither after one nor after two years.
7. "Take the list, but no second quarterback or tight end" is worth almost nothing: +0.2 (0.0 to +0.4).

## 14. Limits

- Seven seasons at most, and many comparisons. A range that just excludes zero can still be luck.
- The rooms are simulated and use the same expert list as you. If your league follows an ADP that differs from the experts, there may be more to win. I could not measure that.
- The 1QB list is made for full PPR, but I score half-PPR. With full-PPR scoring the picture is the same.
- The Superflex list has no kickers and defences. I put them in at their 1QB rank plus 14.
- Trades, bidding budgets and keeper prices are not part of the replay. TE premium was not replayed.
- Real managed drafts come from one public tournament (Superflex, TE premium, 2016 to 2021). Your leagues may be tighter or looser.
- Pick trades during the draft are priced consistently, but not tested against real trades. Moving up or down in a rookie draft: [c-picks](../c-picks/REPORT.md); at consensus value moving up never paid.
- The tiers are only an explanation. I did not test whether they help.

## 15. How sure am I?

| Statement | Confidence |
|---|---|
| The forecast is honest when it has a real ADP | High |
| The app's assistant and "starters first" beat the plain list | Medium to high |
| Waiting for both quarterback and tight end costs wins | Medium |
| The engine is better than the plain list | Low to medium |
| The engine is better than the app's assistant | Not shown |
| The engine protects you from your own wrong opinions | Low; invented owner |
| Anything about rookie drafts | Low; 4 to 7 classes |

## 16. What can go into the app

| Capability | Status | Why |
|---|---|---|
| Reading a draft: snake, reversal, traded picks, keepers, undo, gaps, typed picks | Ready for production integration review | 24 tests; no state is kept between updates |
| Chance that a player lasts to your next pick, with a real ADP | Ready for production integration review | Honest on 280 and 700 unseen real drafts; about half the error of the ADP rule |
| Real ADP for your league formats | Blocked by data availability | An expert list raises the error by half; no ADP source for your formats was available here |
| Advice that works without a connection, with typed picks and a list of 20 names | Ready for production integration review | Tested on real drafts; the app must add the age of the last update |
| The app's assistant as the main recommendation, as it is | Ready for production integration review | Better than the plain list in 7 of 7 seasons; nothing here beat it |
| Replacing the app's assistant by this engine | Not recommended | Same average, less reliable, no gain in 2026 |
| Showing the engine's points a week and cost of waiting next to the assistant | Requires an owner decision | Explains the choice, but it is not proven to win more |
| Using the engine because you have your own rankings | Promising but requires further validation | Lost less with a poor list in an invented test |
| Looking more than one pick ahead, or planning the whole draft | Not recommended | No gain, three to nine times slower |
| Learning the room during the draft | Not recommended | No gain with a real ADP; a small gain without one |
| Manager profiles such as "zero running back" or "homer" | Not recommended | Position habits are as common as chance |
| A note on quarterback and tight end runs | Promising but requires further validation | Runs are real there, but knowing them did not improve anything yet |
| Presets for famous strategies | Not recommended | None beat the plain list reliably |
| Value over replacement as the main order | Not recommended | Worse than the plain list on average |
| Prices for trading picks during the draft | Promising but requires further validation | Consistent in tests; not checked against real trades |
| Rookie draft advice: top of the list plus the chance that he lasts | Promising but requires further validation | The list was never clearly beaten; few classes |
| Warning when you draft a rookie for need | Promising but requires further validation | Need cost 18 to 25% of the value after one year, in simulated rooms |

**For the desktop session.** Import `draft.mjs` as it is. Call `readDraft`, `makeBoard` once a day, then `advise` after each poll. Use `params/room.json` (`managed`) and
`params/curves.json` (`2026` for the season 2026; run `py/curves.py` again before the 2027 drafts). Set `learn: false` as soon as you have a real ADP, and `top: 20` when the last
update is old.

## 17. Reproduce

From the repository root. The raw data are public and stay outside the repository (see `CONTRACTS.md`). Every table above is written by `tables.mjs` from `results/`.

```bash
G=research/ffcc-2027/g-draft
node --test "$G/*.test.mjs"                          # 24 tests, no data needed
node $G/show.mjs --seat=8 --seed=3                   # one invented draft, pick by pick, no data needed
node $G/show.mjs --season=2023 --seat=5              # one draft of a real season; prints only
node $G/tables.mjs                                   # fills the tables of this report from results/

export FFCC_DATA=/home/user/ffcc-data OMP_NUM_THREADS=1 NUMBA_NUM_THREADS=1; PY="/home/user/ffcc-venv/bin/python -W ignore"
for s in extract real_prep availability builds curves real_rooms_export rookies_export; do $PY $G/py/$s.py; done    # the last one needs c-picks/01 and 04
node $G/calibrate.mjs; node $G/rookie.mjs; node $G/realroom.mjs; node $G/offline.mjs; node $G/bench.mjs; node $G/bench.mjs --browser
node $G/realroom.mjs --curves=loo "--strategies=bpa|engine|engine d0"

M="node $G/replay.mjs run --mix=derived --room=managed --loose=0.8"; A='bpa|rule|need|vor|vona|earlyRb|zeroRb|heroRb|lateQbTe|earlyQb|app|engine|engine d0|engine d1|engine d2'
for c in 12one 12sf; do $M --cell=$c --view=real --drafts=96 --tag=main "--strategies=$A"; $M --cell=$c --view=resampled --drafts=24 --tag=main "--strategies=$A"; done
for c in 10one 10sf; do $M --cell=$c --view=real --drafts=100 --tag=main "--strategies=$A"; done
for c in 12one 12sf 10one 10sf; do $M --cell=$c --view=real --years=2026 --drafts=96 --tag=holdout "--strategies=$A"; done    # 100 drafts with 10 teams
node $G/replay.mjs report --tag=main --cells=1       # prints one replay; every file in results/replay/ records its settings in _meta
```
