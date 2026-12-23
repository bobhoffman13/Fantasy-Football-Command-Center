# Notes on Broadcast

`REPORT.md` says what changed and how sure it is. This page is for whoever continues the work.

## Rules that hold it together
- White line: what Sleeper has. Yellow: what we suggest, and nothing else. A button is only yellow when we recommend it.
- Hatching: a gain that is not real yet, or a range. League colour: the place you are in. One marker drawing per screen.
- One dominant idea per screen, in a sentence of its own. The lower third holds the decision.
- No button claims what Sleeper has not done. "Use this lineup" writes the list, a tick says that Sleeper has it.
- Under two points a week is "about the same" and starts switched off.

## What each interaction is for
- **Home:** tap a column to open that league. The time switches the sample moment, the sun or moon switches the look.
- **Sleeper list:** opens after "Replace him" or from the bar. Tick, copy, or take a league off.
- **Five cells above the tabs:** change the league and stay on the same screen.
- **Next:** one job at a time. "Not now" moves it to the back; "Tell me more" opens in place.
- **Lineup:** tick a swap and the yellow line moves, so you see what each swap is worth. Then use it, or undo.
- **Trade:** the ladder goes from the opening offer to the point where you stop. Tap a row for its reason. The slider is your price for a weekly point.
- **Team:** "Show all" adds the bench, a name opens the player, "How many seasons count?" decides the direction.
- **Draft:** copy the name, pick him in Sleeper, then say so. Picks come in; pause them or skip to your turn.

## Files
- `js/model.js`: state, Sleeper list, chances and stories. All lineup and win arithmetic comes from `../shared/brain.js`.
- `js/set.js` the list, `js/ui.js` sizes and the lower third, `js/app.js` navigation, one file for each other screen.
- `css/land.css`: the phone on its side, 320 points wide, and 200% zoom.

## What would be expensive in the real app
- Chances for five leagues need projections with a known error and the opponents' lineups, again after every change.
- The draft field needs a model of the other managers' picks.
- The sentences come from rules written for this sample. Real names, ties and missing data need more rules and tests.
- The letter widths need a variable font in the file and a layout pass after the first paint.

## Good to know
- `EXPERTS` in `js/trade.js` holds how far single experts differ on each of the three offers. The shared trade does not carry it yet; it is `rel` of `negotiate` in `d-trades/trades.mjs`.
- `sure()` in `js/model.js` looks once more at each starter with a tag, because the shared `best()` goes by the projection alone.
- `walk.json` drives the recorded walk through `shared/record.mjs`. `localStorage` holds the list under `ffcc-broadcast`; choosing 8:12 starts again.
