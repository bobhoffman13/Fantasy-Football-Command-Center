# Notes on Broadcast

`REPORT.md` has the idea in full, the comparison with a table, the checks and the capability table. This page is for whoever
continues the work.

## Rules that hold it together
- White line: where you stand. Yellow: what the app suggests, and nothing else. A button is only yellow when we recommend it.
- Hatching: a gain or a range. League colour: the place you are in. One marker drawing per screen.
- One dominant idea per screen, in a sentence of its own. The lower third holds the decision.
- Compared with a dashboard of cards: size means importance here, and distance means value. Cards make everything equal.

## What each interaction is for
- **Home:** tap a column to open that league; the column itself grows into the screen, so you know where you are. "Fix all three"
  replaces a ruled-out starter everywhere. The time switches the sample moment, the sun or moon switches the look.
- **Five cells above the tabs:** change the league and stay on the same screen.
- **Next:** one step at a time. "Not now" moves it to the back; "Tell me more" opens in place.
- **Lineup:** tick a swap and the yellow line moves at once, so you see what each swap is worth. Then use, undo or copy.
- **Trade:** the ladder adds a pick, the slider says what you care about, "Swap" shows the deal from the other side.
- **Team:** "Show all" adds the bench, a name opens the player, the plans compare three directions.
- **Draft:** copy the name, then picks come in; pause them or skip to your turn. Tap an alternative and it takes the stage.
- **Player:** tap a week for its numbers, slide along the value line for a month.

## What would be expensive in the real app
- Win chances for five leagues need projections with a known error and the opponents' lineups, again after every change.
- The title and two-year ranges need a season simulation for two rosters, in a worker or a nightly job.
- The draft field needs a model of the other managers' picks.
- The sentences come from rules written for this sample. Real names, ties and missing data need more rules and tests.
- The letter widths need a variable font in the file and a layout pass after the first paint.

## Weaknesses
- Dense comparisons, more than five leagues, and calm. No screens for old or missing data. Not tried in Safari.

## Checks
- Shared check, pixel contrast and trade tests are clean. First visits at 4x throttling have medians from 16 to 31 ms in the best
  run and from 65 to 95 ms in the worst, so the 50 ms limit is not proven.
- `contrast.mjs` and `speed.mjs` repeat the measurements. `walk.json` drives the 40-second video.
