# Broadcast, revised after the critique
Five leagues are five team colours side by side. A white line shows where the lineup in Sleeper stands, a yellow one what our suggestion adds. One decision per screen, one button under the thumb.
Open `index.html`. All people, teams and results are SYNTHETIC.

**What changed**
- **The way to Sleeper.** "Replace him" and "Use this lineup" only write a list: league, slot, who goes in, who comes out. The bar stays on "4 to set in Sleeper", also after a reload, until you tick each move. Only a tick lifts the white line.
- **Doubtful players.** A questionable man says so in his row, with the share that plays and the news time, and is counted that way. A missing projection says "No projection" and keeps its place.
- **One source.** Lineups and chances come from `FFCC_BRAIN`, offers and verdict from the shared trade; my own arithmetic is gone. The slider asks what a weekly point may cost and starts at the shared limit.
- **Small screens.** Swaps start below the chance, taps count at once, landscape shows field and moves side by side, all seven tabs stay at 200% zoom.

**What I left, and why.** Wipes, fitted letters and the marker line are the character of this design and no longer cost a tap. It still shows one decision at a time: to compare twenty players, a table is faster. More than five leagues do not fit.
**How sure.** ±10 on a win chance is ASSUMED. The price strip is the trade desk's figure for how far single experts differ on the package, about 40% (REAL rates on invented prices). Nothing was tried in Safari on an iPhone. First visits at 4x throttling had medians from 15 to 55 ms on a quiet machine and from 28 to 119 ms on a busy one, so the 50 ms limit is not proven.
**Reproduce**, from `research/ffcc-2027`: `node k-ux/shared/inline.mjs k-ux/broadcast`, then `node --test k-ux/broadcast/broadcast.test.mjs` (11 checks), `node k-ux/broadcast/contrast.mjs`, `node k-ux/broadcast/speed.mjs 6`.

| Capability | Class | Why |
|---|---|---|
| Sleeper list by slot, open until ticked | Ready for production integration review | Tested through a reload; the real app can read Sleeper again and tick the moves off itself |
| Five columns on Home, chance with ±10, swaps by counted points | Promising but requires further validation | Needs calibrated chances and the owner's own Sunday |
| Trade with a price range, three offers and a limit slider | Promising but requires further validation | The limit of 560 is an owner decision, and only one deal was built |
| Chance that a manager accepts a trade | Not recommended | Nobody can see declined offers |
| Which of the three looks to build | Requires an owner decision | Best judged on the phone, side by side |
