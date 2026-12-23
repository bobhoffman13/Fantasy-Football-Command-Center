# What the lab found

For the owner. Written on 2026-12-23. "Real" means measured on real seasons or real leagues, "invented" means tested in made-up leagues. Square brackets show the likely range.

**In one paragraph.** The app's arithmetic is better than expected, but on the most important screen it stays silent: Home never tells you that one of your starters cannot play. That is repaired and tested, and waits
for your yes. For 2027 most wins are in your rosters, not in your line-ups. So the biggest new piece is a trade page that knows picks, looks at both sides, and does not believe its own best ideas.
Cleverer weekly forecasts, a new draft engine, artificial intelligence and a server would not help you. The lab tried them.

## Do this first
1. **Until the repair is released:** look at the inactives in the Sleeper app itself on Sunday morning. Do not rely on Home.
2. **Release the repairs** in the first week of January, before the first league renews. Today a renewal loses your league settings.
3. **Start saving history** in the same week. Prices, rosters and moves of today cannot be fetched next year.

## The ten most valuable discoveries
1. **Home hides the one thing it must say.** In 436 test cases with a starter who could not play it named none of them. "Refresh" does not fetch injury news, although the page says "updated". Both are repaired.
2. **Rosters decide, line-ups hardly.** Of the differences in wins in real leagues in 2020, 42% came from the players on the roster, 5% from line-up choices, about half was luck. (Real, one season)
3. **The best trade a search finds is never as good as it looks.** Out of thousands of possible trades you always see the one with the largest error. If you trust your own opinion only as far as it has earned (24% for
   a whole position, 15% for one player against another), promise and result agree. (Real points, invented leagues)
4. **Half of a paper gain is gone after a year.** 47 [29, 61] of 100 points of next-year value were left in real trades. The trade page takes that off before it shows you a number.
5. **At the same dynasty price, take the player who scores now, if you play for the title.** In 62% of real pairs the one with the better season forecast scored more, in 72% when the forecasts were two points a game apart. Dynasty prices look past this season.
6. **One trade score cannot work.** It points the wrong way for your title chance in 24% of trade sides. So you see four separate numbers and one word, with the limit at which the word would change. (Invented leagues)
7. **Picks have a calendar.** Right after the rookie draft next year's first costs 0.56 of a known first and turns out to be worth about 0.8, less if it comes from a good team. Buy firsts of weak rosters from June to early October, sell in January. (Real, but few trades)
8. **Your trade page looks away from most trades.** 81% of real dynasty trades contain picks, and today's finder does not know them. What it proposes is worth about nothing: -0.3 points a week [-0.9, 0.3].
9. **In redraft leagues one weekly job beats all others:** on Sunday morning pick up a free player who would start for you. Up to +0.64 wins a season [0.40, 0.88]. In deep dynasty leagues the leftovers are worth nothing.
10. **Nobody can see further than one year.** If three seasons count, turn depth into elite players. If five count and the team is not strong, sell for a year or two and then buy. A rebuild without an end gains nothing. (Invented leagues, checked one year ahead on real ones)

## What is already better than you may think
- The line-up calculator and the "clinched" and "eliminated" arithmetic are exact.
- The draft assistant beats simply taking the best player on the list, by two points of win rate in seven of seven seasons. Keep it.
- Names typed by strangers in Sleeper cannot run code in your app. There is no password or key in 99 versions of the code. A backup brings everything back.
- PlayerProfiler as your one reference list is fine. A paid second source would not change your results in any way we could measure.

## What is wrong or unreliable today
| Where | What happens |
|---|---|
| "This year is gone" | Wrong for 13% of the teams told so; they still made the play-offs. After the repair 1% |
| Play-off chances | When the app says 96%, it is 88% |
| Superflex, flex file loaded but no quarterback file | The proposed line-up loses 8.4 points a week |
| Settings of a league | Lost when the league renews for the new season |
| Trade finder, targets, "sell high" | Gains about nothing, does not know picks |
| Alerts from GitHub | 0 of 361 runs worked. Even repaired they would come too late on every second Sunday |

The full list has 108 verified defects. 83 are repaired by one patch, two more by a second. Each has a test.

## What could really give you an edge
1. **A trade page that is honest with you.** In invented leagues with a hidden truth its dynasty proposals promised 5.3 points a week and 4.7 [3.7, 5.8] arrived. 6% left you worse off. For redraft leagues it is not convincing, so it should stay out of them.
2. **Two prices for every player:** what he costs in trades, and what he does for this team. The gap is where trades come from.
3. **The pick calendar** from point 7.
4. **One Sunday list for all five leagues:** who is out, which slot is empty, which free player would start, what to type into Sleeper.
5. **Your own dated forecasts.** Nobody has ever tested whether your rankings are better than the market. In a year you would know. No product we found offers that.

## How sure is this?
Independent reviewers repeated the seven most important results with their own code. All seven held, some became smaller. About 950 things were tried, so about 48 would look like discoveries by luck alone; four results were withdrawn for that reason.
Trade results come from invented leagues, because nobody publishes how trades would have ended otherwise. No engine has seen your real leagues, and nothing has run on a real iPhone yet.

## What failed
- An own weekly forecast: worse than the experts of Sunday morning in six of six seasons.
- Breakout lists, touchdown luck, buying the dip, contract years: nothing. For rookies, once the draft pick is known: college scores, athletic scores, the landing spot, "he reminds me of": nothing.
- A new live draft engine, learning during the draft, famous draft strategies: no better than your assistant.
- Reading rival managers. Only four habits repeat: how often they trade, how often they pick up players, how much they bid, whether they start absent players.
- Line-ups by win chance, "ceiling" and "floor", planning for the play-off schedule, handcuffs, a bid planner: 0.00 to 0.01 wins.
- Spreading players over your five leagues for safety: fewer titles, not more.
- Artificial intelligence that explains trades: its checker let 20 of 22 false sentences pass.
- A simulator for several seasons: a rule of two lines did as well.

## What remains speculation
Everything beyond next season. Whether somebody accepts a trade; Sleeper never shows refused offers, so nobody can give you an honest percentage. Trades in redraft leagues. How good your own rankings are.

## Where I would contradict the assignment
- **More intelligence is not the bottleneck.** The weekly part asks for the most and can give the least. Trades, picks and one honest list on Sunday carry nearly all of the value.
- **"Personal general manager" should mean fewer screens.** Every design works better the earlier the answer stands. Most numbers can stay behind a tap.
- **A month of results proves nothing.** To show a true edge of one point per decision you would need about 750 decisions, more than four seasons. Do not judge the app, or yourself, by last week.

## Leave out or postpone
Leave out: own projections, trade grades, acceptance chances, chat with an AI, alerts from GitHub, a server, paid data.
Postpone: trade advice for redraft, the bid planner, the archive for your notes, defence by betting line (it works, +0.24 wins, but there is no free source for the lines yet).

## In which order
Repairs and history in January. Then the bridge from Sleeper to the engines, and the trade page in the design you choose, by April. Rookies and picks by May. Draft help in August. The Sunday list in September.
About 77 hours of supervised work in total, perhaps half as much or half as much again. The first ten hours are the most valuable. Details: [ROADMAP.md](ROADMAP.md).

## Decisions only you can make
1. May the repairs be released, and before them a small change of three test files? (Why it comes first: your private notes.)
2. Which of the three designs? Test them on your phone: eight moments, five seconds each, "what would you do?"
3. For each dynasty team: do three or five seasons count? And how much of next year's value may one point a week cost you? We start with what real managers paid.
4. Shall the GitHub alerts go for good? Two alarms on your phone and Sleeper's AutoSub do the job.
5. The three questions in your private notes.

Smaller ones, with our proposal, stand in the reports: rookie order by record or potential points, a season list next to the dynasty list, the draft engine's numbers beside the assistant.

## Where to look
- The three designs side by side: [k-ux/index.html](k-ux/index.html)
- Every capability with its class: [CAPABILITIES.md](CAPABILITIES.md). Every idea we tried, failures included: [LEDGER.md](LEDGER.md)
- What the reviewers found and what was changed: [review/DISAGREEMENTS.md](review/DISAGREEMENTS.md)
- For the desktop session: [HANDOFF.md](HANDOFF.md), with a prompt to copy
