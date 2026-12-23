# What the lab found

For the owner. Written on 2026-12-23. "Real" means measured on real seasons or real leagues, "invented" means tested in made-up leagues. Square brackets show the likely range.

**In one paragraph.** The app's arithmetic is better than expected, but on the most important screen it stays silent: Home never tells you that one of your starters cannot play. That is repaired and tested, and waits
for your yes. In dynasty leagues only accepted trades move your wins, in redraft leagues the free player you pick up on Sunday. Cleverer weekly forecasts, a new draft engine, artificial intelligence and a server
would not help you; the lab tried them. My first plan was twice as big as needed. The new one has about 30 hours, and the first eight tell you whether the other 22 are worth it.

## Would you win more?
The last reviewer replayed whole seasons with and without the product: 936 team seasons with real players and points, invented rosters, same luck on both sides. The manager in the test is already good:
reads the experts' list on Sunday, makes a claim every week, starts nobody who is known to be out. Without help that gives about one title in two years over five leagues.

| All five leagues, one year | Wins (of 70) | Titles |
|---|---|---|
| With the product, but nobody accepts a trade | +0.6 [0.2, 0.9] | +0.07 [-0.01, 0.15] |
| **One extra accepted trade in each dynasty league** | **+2.5 [1.9, 3.1]** | **+0.21 [0.12, 0.30], one more in about five years** |
| The same, but you would have made a trade yourself | +0.9 [0.0, 1.8] | +0.12 [0.04, 0.20] |

- **It is the number of accepted trades that counts, not how clever they are.** A trade to win now in August brings 0.65 wins [0.45, 0.85] in that league, a second one as much again. More than one in four still costs wins.
- **Nobody knows how often somebody says yes.** That is the biggest open question of the whole lab.
- **It does not save time.** The alarms and lists save a little, more offers cost more.

## Do this first
1. **Until the repairs are out:** look at the inactives in the Sleeper app itself on Sunday morning. Do not rely on Home.
2. **Release the repairs** in January, before the first league renews. Today a renewal loses your league settings. With them comes one new line for redraft leagues: the free player who would start for you.
3. **Read ten trade proposals per dynasty league**, as plain text, before anybody builds a page. A script writes them. If you would not send five of ten, the page is not worth building.

## The ten most valuable discoveries
1. **Home hides the one thing it must say.** In 436 test cases with a starter who could not play it named none of them. "Refresh" does not fetch injury news, although the page says "updated". Both are repaired.
2. **One more accepted trade is worth more than everything else together** (table above). And the year after was no worse: +0.5 wins [0.3, 0.7]. (Real players, invented rosters)
3. **Rosters decide, line-ups hardly.** Of the differences in wins in real leagues in 2020, 42% came from the players on the roster, 5% from line-up choices, about half was luck. (Real, one season)
4. **A trade engine can keep its promises, if it is modest.** Ours promised 4.9 points a week in August and 4.9 [4.4, 5.3] arrived. In 520 real leagues of 2020 it promised 5.8 and 4.7 [4.5, 5.0] arrived.
   One trade in five still made the line-up worse. Against trades that managers made themselves on the same day it was better by only 1.2 points [0.1, 2.1], and their partner had really said yes.
5. **The best trade a search finds is never as good as it looks, and half of a paper gain is gone after a year.** The engine therefore trusts your own opinion only as far as opinions have earned it (24% for
   a whole position, 15% for one player against another), and counts 47 [29, 61] of 100 points of price advantage. Age counts in full: a veteran really loses what the age table says.
6. **At the same dynasty price, take the player who scores now, if you play for the title.** In 62% of real pairs he scored more, in 72% when the forecasts were two points a game apart. You need no app for this rule:
   one such trade brings 0.54 wins [0.26, 0.82], if the other side agrees. The engine's advantage is that it finds an offer that looks fair to them for 90% of the teams, the rule only for 42%.
7. **In redraft leagues one weekly job beats all others:** on Sunday morning pick up a free player who would start for you. It adds 0.2 wins a season in each redraft league on top of a normal weekly claim, 0.6 if you never touch
   your roster. Two of our tests agree. In deep dynasty leagues the leftovers are worth little.
8. **One trade score cannot work.** It points the wrong way for your title chance in 24% of trade sides. So you see four separate numbers and one word, with the limit at which the word would change. (Invented leagues)
9. **Picks have a calendar.** Right after the rookie draft next year's first costs 0.56 of a known first and turns out to be worth about 0.8. Buy firsts of weak rosters from June to early October. Sell a first you do not want when it is on the clock:
   after the NFL Draft known picks cost 20% more [16%, 26%], and in May people trade four times as much. (Real, but few trades; it is about value, no win was measured)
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
| Superflex, flex file loaded but no quarterback file | The proposed line-up loses 8.4 points a week, more than two good trades bring |
| Settings of a league | Lost when the league renews for the new season |
| Trade finder, targets, "sell high" | Gains about nothing: -0.1 points a week [-0.5, 0.3] in invented leagues. Does not know picks, and 81% of real dynasty trades contain some |
| Alerts from GitHub | 0 of 361 runs worked. Even repaired they would come too late on every second Sunday |

The full list has 111 verified defects. 86 are repaired by one patch, two more by another. Each has a test. In the repaired app twenty untidy league states and 105 real leagues from public files opened all 15 screens without a crash; record and rank on Home were right in all 96 with games.

## What could really give you an edge
1. **More accepted trades.** The script gives you ideas in two lines each, says what a player would cost you and who would pay for one of yours, and answers offers that others send you: take it, ask for more first,
   change it, or no. Start with those offers; there the partner has already said yes. Dynasty only: in redraft 29% of its deals were bad.
2. **Two prices for every player:** what he costs in trades, and what he does for this team. The gap is where trades come from. It is the same lever as 1, not a second one.
3. **The free player on Sunday**, now a line on Home for your redraft leagues.
4. **The pick calendar** from point 9. Free, and three sentences long.

## How sure is this?
Seven independent reviewers checked the work, several with their own code. All seven headline results of the statistics review held, some became smaller. About 1,100 things were tried, so about 55 would look like discoveries by luck alone; four results were withdrawn for that reason.
The trade engine was wrong six times on the way: it bought worthless late picks, it believed your list completely, it made veterans too cheap, it said "take it" to offers without telling you that you overpay, between the rookie draft and the August cuts it found hardly any trade, and it cut your only kicker to make room and then called the deal impossible.
Reviewers, our own replays and rehearsals found these. The last rehearsal used 41 real dynasty leagues from public files. The first try refused 38 of them, most because of ordinary house rules such as minus 2 for an interception. Now 29 get proposals; the rest have defensive players, a passed deadline, rules nobody measured or a player too new for our list.
No reviewer saw the last two faults, so expect one or two more in the first real run. The numbers above are those of the corrected engine. No engine has seen your real leagues. Nobody knows how many of its offers a manager would accept. Nothing has run on a real iPhone yet.

## What failed
- An own weekly forecast: worse than the experts of Sunday morning in six of six seasons.
- Breakout lists, touchdown luck, buying the dip, contract years: nothing. For rookies, once the draft pick is known: college scores, athletic scores, the landing spot, "he reminds me of": nothing.
- A new live draft engine, learning during the draft, famous draft strategies: no better than your assistant.
- Reading rival managers. Only four habits repeat: how often they trade, how often they pick up players, how much they bid, whether they start absent players.
- Line-ups by win chance, "ceiling" and "floor", planning for the play-off schedule, handcuffs, a bid planner: 0.00 to 0.01 wins.
- One page for Sunday over all five leagues: 0.01 to 0.04 wins a league for somebody who reads the inactives anyway.
- Spreading players over your five leagues for safety: fewer titles, not more.
- Searching five times as hard for trades: prettier on paper, the same in real football. Offering trades to somebody whose starter was just injured: hardly more trades, no higher price.
- Artificial intelligence that explains trades: its checker let 20 of 22 false sentences pass.
- A simulator for several seasons: a rule of two lines did as well.

## What remains speculation
Whether somebody accepts a trade; Sleeper never shows refused offers, so nobody can give you an honest percentage. Everything beyond next season. Trades in redraft leagues. How good your own rankings are: to know that you would need dated copies and more than four seasons.

## Where I would contradict the assignment
- **More intelligence is not the bottleneck.** Accepted trades in dynasty and the free player on Sunday in redraft carry nearly all of the value. Everything else explains, warns or pleases.
- **It will not save you time.** A tool that finds more trades makes more messages, and most get no yes. It has to pay in wins.
- **A premium look wins nothing.** The three designs are good. Choose one if you enjoy it, not because of the standings.
- **"Personal general manager" should mean fewer screens.** Every design works better the earlier the answer stands. Most numbers can stay behind a tap.
- **A month of results proves nothing.** To show a true edge of one point per decision you would need about 750 decisions, more than four seasons. Do not judge the app, or yourself, by last week.

## Leave out or postpone
Leave out: own projections, trade grades, acceptance chances, chat with an AI inside the app, alerts from GitHub, a server, paid data, a page for Sunday, a new draft engine.
Postpone: trade advice for redraft, opening the app without a connection, the archive for your notes, defence by betting line (it works, +0.24 wins, but there is no free source for the lines yet).

## In which order
1. **January, eight hours:** three small releases, then ten proposals per dynasty league as text. They stop wrong advice and show whether the trade ideas are any good.
2. **Until June, no building:** send the offers you like. When an offer comes in, ask in the chat; the script answers it.
3. **By August, 22 hours, only after the first yes:** the trade check as a page in the app.

Everything else is on a list of wishes, with what it brings and what it costs. Details: [ROADMAP.md](ROADMAP.md).

## Decisions only you can make
1. May the three small releases go out, one after the other? (Why the first one comes first: your private notes.)
2. Would you send five of the ten proposals?
3. How much of next year's value may one point a week cost you? We start with what real managers paid. Your own dynasty list counts as an opinion (15%), not as the truth; one switch changes that.
4. Shall the GitHub alerts and the two old trade pages go for good? Two alarms on your phone and Sleeper's AutoSub do the first job.
5. Do you want one of the three designs? Test them on your phone: eight moments, five seconds each, "what would you do?"
6. Do you want a daily copy of prices and rosters? It wins nothing now, but it is the only thing that waiting makes impossible.
7. The three questions in your private notes.

Smaller ones, with our proposal, stand in the reports: rookie order by record or potential points, a season list next to the dynasty list, three or five seasons for each dynasty team.

## Where to look
- The three designs side by side: [k-ux/index.html](k-ux/index.html)
- Every capability with its class: [CAPABILITIES.md](CAPABILITIES.md). Every idea we tried, failures included: [LEDGER.md](LEDGER.md)
- What the reviewers found and what was changed: [review/DISAGREEMENTS.md](review/DISAGREEMENTS.md)
- For the desktop session: [HANDOFF.md](HANDOFF.md), with a prompt to copy
