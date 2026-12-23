# Desk: notes for whoever builds on it

## The idea
A research desk that covers football. Every screen is a sentence, an exhibit and an action, in this order. The exhibit is always the same: a line, twenty dots, past the line is good. Blue is past the line, grey-green is not, a ring is won back by the changes, red cannot play or is against you, the yellow marker is the count that decides. Light is printed paper, dark the same paper at night.

## What the parts are for
- **Home**: twenty Sundays per league as Sleeper has the line-ups now, and what the changes would win back. If a starter cannot play, that is the headline, in every league he starts in, with one button for all of them.
- **The Sleeper list** (Home, Next, Lineup lead there; `#list`): league, spot, who goes in, who comes out, a box. "Now" always means Sleeper as read, plus what is ticked. Decisions change the plan, only ticks change "now".
- **Next**: one decision at a time, grouped by the same swap in several leagues. Not now puts it aside, below. If you do nothing says what it costs.
- **Lineup**: switches for the changes that matter, "looked at and left alone" for the rest, late games in the flex spots.
- **Team**: starters by name against an average starter, the bench as small dots, ages at which a price usually halves, picks, and which plan fits a weak team. No yearly forecast.
- **Trade**: four offers from the first ask to the last word, then three separate values for you or for the partner, then all of it at your price for a weekly point. Moving the slider changes headline and button.
- **Draft**: the top of the list is the pick. Twenty drafts show who is still there at the next pick. The rehearsal button stands for Sleeper showing the pick.
- **Player**: decision first, then this week in twenty ways, then what real players of his age and price were worth a year later.

## Rules in `calc.js`
Advise from 14 of 20, "favored" from 12, "too close" from 9 to 13 in trades, "about the same" under 2 points a week. The verdict on a trade is the more careful of the shared rule and the strict count. A gain is rounded itself, never as the difference of two rounded numbers.

## Files
`calc.js` arithmetic on top of the shared `brain.js`; `plan.js` decisions, ticks and memory (`localStorage` key `desk-list`, bound to week and line-ups); `draw.js` dots, ranges, axes; `screens.js` seven screens and the list as plain functions of the state; `app.js` address, taps, movement; `later.js` one-year outcomes, written by `value-spread.py` from public data, aggregates only; `calc.test.mjs` 18 tests; `stress.mjs` real taps in a browser; `walk.json` the film.

## Better than a dashboard of cards
The answer is a sentence, so nothing has to be compared to find it. Uncertainty is the picture itself and not a footnote. The same picture everywhere is learned once. A decision ends in Sleeper and not in this app.

## Weaker
Twenty dots are coarse: one is five points of win chance. On Home they are 8 px small and show a spread; for counting there is the number. While a screen changes, dots cross the text for less than half a second (not under reduced motion). Whoever wants every player in one table needs "All players" on Team. Sentences have to be written for every case; each new case needs its own test.

## Expensive in the real app
Reading the line-up back from Sleeper so that ticks set themselves. A reliable source for "ruled out" ninety minutes before kickoff. New one-year outcomes every spring. Good short sentences for real data with long names and gaps.

## Checks
- `node --test k-ux/desk/calc.test.mjs`: 18 of 18. One test each for the strict count, "favored", the way to Sleeper, names on Team, a page for every name, and a missing projection in every team.
- `node k-ux/shared/check.mjs k-ux/desk/index.html <folder>`: no errors, no outside requests, no problems, dark and light, at 375, 390, 430 and 1280.
- `node k-ux/desk/stress.mjs`: the way to Sleeper with a reload in between, 844 x 390 and 667 x 375, 320 and 195 wide (Display Zoom, 200%), names as long as the longest real ones with a projection missing in every team, several hundred random taps, screen changes with the processor slowed four times: 5 to 47 ms in the shared check, up to about 100 ms in this run while the machine was busy.
- The shared check measures width against `innerWidth`, which grows with the page on an emulated phone; the stress run compares with the real width and found one such fault on Home at 320.
