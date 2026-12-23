# Broadcast: one of three looks for the command center

**The idea.** Your five leagues are five team colours side by side, and a white line in each shows how likely you are to win
this week. Yellow is kept for one thing, what the app suggests, so the gap between the white and the yellow line is what the
suggestion is worth. Every other screen treats one decision like a television graphic: a short sentence, the evidence, and one
button within reach of the thumb.

Open `index.html` (one file, no network). Players, teams and results are SYNTHETIC unless this page says otherwise. The time in
the top left corner of Home switches between three sample moments: Sunday 9:12, Sunday 9:31 with a starter ruled out, and draft
night.

## What it does better than a table

- **Where to look first.** Five leagues in a table are ten percentages to compare. Here the biggest gain is the biggest block.
- **A starter who cannot play.** Home opens with his name, the line drops in each league where he starts, and one button
  fills all three spots.
- **What is missing.** The roster board circles the empty cell ("Nobody in the top 24" at receiver). A sorted list only shows
  the players you have.
- **A trade as a choice.** Four separate ranges, a ladder of picks from the opening offer to the point where you walk away, and
  a slider between this season and later years. The verdict changes in words, and the yellow line marks where it flips.
- **How long until your pick.** The picks before yours are a field, and each one that comes in moves you closer to the line.
- **Coin flips look like coin flips.** The swap says so and starts switched off.

## How sure the numbers are

- Win chances are rounded to five and always carry ±10. That width is ASSUMED: it is what a projected margin that is seven
  points off does to an even game. The lab found single-game chances hardly better than a coin (REAL, Brier score 0.236
  against 0.250, 14,400 games, `a-audit/core/REPORT.md`).
- A trade shows ranges, never one number, and never a chance that the other manager says yes. The price range uses how far
  experts disagree, 14.5% (REAL, `k-ux/desk/value-spread.json`). The two-year range uses how much value players of that age kept
  (REAL, same file, only 13 to 27 players per group). The ranges for points and title chance are ASSUMED.
- Picks are part of the trade because 81% of 27,597 accepted dynasty trades contained them (REAL, `a-audit/decisions/REPORT.md`).
- A swap below 58% counts as a coin flip. That limit is ASSUMED.

## Checks

| Check | Result |
|---|---|
| `check.mjs`, 42 pictures (4 sizes dark, 2 light) | No script errors, outside requests, cut-off pages, text under 12 px, targets under 44 px or weak contrast |
| `contrast.mjs`, every screen and league, dark and light | 1,870 texts measured from pixels, none below WCAG AA |
| `speed.mjs 8`, first visit to each screen at 4x CPU throttling, by the clock | **Not settled.** Medians from 16 to 31 ms in the best run, from 65 to 95 ms in the worst (load 7 on 4 cores), slowest visit 275 ms |
| `trade.test.mjs` | 3 of 3 pass |

## What failed or did not help

- **Setting names by letter width was slow.** Each width is a new font instance; the first visit to Next took a median of 187 ms
  (6 loads). Every screen is now laid out once, unseen, right after the first paint: 44 ms in the same run. To repeat it, remove
  the last line of `js/app.js`, build, and pass that file to `speed.mjs`.
- **Measuring main-thread time instead of the clock.** Two attempts contradicted each other, so neither is used.
- **"Ahead in four" was wrong.** One of the four stood at 55 ±10. The title now counts only leagues outside 45 to 55 and names
  the even ones.
- **Very wide letters on short lines looked like noise.** The width is now capped on Next.

## Known weaknesses

- It shows one decision at a time. To compare twenty players, a table is faster.
- Colour carries the league. Five fit; with eight, a column would be 49 px wide and the text would not fit.
- It is loud. The light look is brighter, not calmer.
- The trade screen changes the pick and what you care about, not the players.
- There are no screens yet for old or missing data, no connection, or the first start.
- The 50 ms limit for a change of screen is not proven. It needs a quiet machine or, better, the phone.
- It was only tested in Chromium. Safari on a real iPhone still has to show the wipes, the letter widths and the speed.

## Problems in the shared sample data

- The draft needs (receiver set, tight end weak, back thin) contradict Harbor's own ranks (10th, 6th and 5th of 12).
- The trade has no roster for the other manager and no price for a first or a third. `make-trade.mjs` rebuilds both.
- No starter is ruled out, so this concept adds the 9:31 moment itself.
- Some sample sentences contradict the numbers beside them. The screens follow the numbers.

## Reproduce

```bash
cd research/ffcc-2027
node k-ux/shared/inline.mjs k-ux/broadcast                                 # build index.html
node k-ux/shared/check.mjs k-ux/broadcast/index.html /tmp/k-ux/broadcast   # pictures and audit
node k-ux/broadcast/contrast.mjs                                           # contrast from pixels
node k-ux/broadcast/speed.mjs 8                                            # first visits by the clock at 4x throttling
node --test k-ux/broadcast/trade.test.mjs
node k-ux/shared/record.mjs k-ux/broadcast /tmp/k-ux/broadcast.mp4         # the 40-second walk
node k-ux/broadcast/make-trade.mjs                                         # trade numbers; they move with the lab's pick table
```

## Capabilities

| Capability | Class | Why |
|---|---|---|
| Lower third: one suggested action within thumb reach | Ready for production integration review | Pure layout, passes every check at 375, 390, 430 and 1280 |
| Rounded chances with ± and swaps that say "coin flip" | Ready for production integration review | A display rule for numbers the app already shows; only the width needs calibrating |
| Roster board with circled holes | Ready for production integration review | Needs only rosters and position ranks |
| Home as five columns with the gain as distance | Promising but requires further validation | Needs calibrated win chances and a try on the owner's own Sunday |
| A ruled-out starter first on Home, fixed in all leagues at once | Promising but requires further validation | The replacement rule ran on one sample case; needs live injury data and tests |
| Trade with four ranges, pick ladder and slider | Promising but requires further validation | The ranges for points and title chance are assumed |
| Draft field with picks until yours | Promising but requires further validation | Needs the lab's model of who is gone by the next pick |
| Wipes from the tapped element and the marker line | Promising but requires further validation | Not tested in Safari on an iPhone |
| Chance that a manager accepts a trade | Not recommended | The lab found no basis for it; the screen says so |
| Which of the three looks to build | Requires an owner decision | Best judged on the phone, side by side |
