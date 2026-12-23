# War Room: one of three looks for the command center

**The idea.** Your leagues are a wall of enamel boards, every player is a name magnet, and tape marks the tiers, the deadlines and
the 50% line. Red grease pencil is kept for one thing: what the app would do. You move a magnet, the board shows what changed, and
the same magnet opens into the player's page.

Open `index.html` (one file, no network). Players, teams, managers and results are SYNTHETIC unless this page says otherwise. At the
foot of Home you can switch between game day, a late scratch and draft night.

## What it does better than a table

- **Five games at once.** A tag hangs at your win chance and is as tall as the doubt in it. Red shows where the swaps would move it.
- **What to do first.** The list is in the order to work through. A starter who is ruled out comes before everything else, in every
  league where he starts.
- **Who is missing.** A dashed box on the depth board marks a starter most rivals have and you lack. A table lists only the players
  you own.
- **A change before you make it.** The old name is struck through, the new one is circled, and both ranges sit on one scale. One tap
  moves the magnet and one tap undoes it.
- **Four trade values on one chart.** Price, points, title chance and long-term value share one "no change" line, for you and for the
  other manager. Three offers run from the opening one to too far, and a slider shows where the verdict flips.
- **A draft you can read while it runs.** Tiers, your gaps and who will still be there at your next pick are one picture.

## How sure the numbers are

- **Win chance.** Shown with 5 to 7 points either way, which is what a gap between the teams that is 5 points off does to it. The 5
  points are ASSUMED. The lab found such chances hardly better than a coin (REAL, Brier score 0.236 against 0.250, 14,400 games,
  `a-audit/core/REPORT.md`).
- **Questionable starters.** They count at the rate at which such players then played: quarterbacks 49%, backs 63%, receivers 73%,
  tight ends 70% (REAL, 2016 to 2024, 3,279 cases, `e-models/weekly/results/e5_availability.json`).
- **Trades.** Always a range, and never a chance that the other manager says yes. The price range is REAL (experts differ by 14.5%).
  The two-year range is REAL but thin: 13 backs and 27 receivers (`k-ux/desk/value-spread.json`). The ranges for points and title
  chance, and 15% less for every year you wait for a pick, are ASSUMED.

## Checks

| Check | Result |
|---|---|
| `check.mjs`, 42 pictures (4 sizes dark, 2 light) | No script errors, outside requests, cut-off pages, text under 12 px, small targets or weak contrast |
| Same check, first visit to each screen at 4x CPU throttling, three runs | 10 to 47 ms |
| `stress.mjs`, 96 taps through all three scenes, phone and desktop | No script errors |
| `stress.mjs`, CPU time per screen change at 4x, medians of 7, two runs | 10 to 39 ms, also right after loading |
| `model.test.mjs`, the lineup, trade and draft rules | 9 of 9 pass |
| Reduced motion and keyboard | Nothing animates and picks still come in. The focus ring shows at each of the first 14 stops on Home |

## What failed or did not help

- **Projections alone picked the wrong starter.** The first version started a questionable quarterback for +6.9 points. Such men
  play 49% of the time, so a healthy one now goes first for +3.8 and he adds 0.8 after that.
- **Fitting every name by letter width was slow.** Each width is a new font instance, and the changing font was about half of the
  layout time. The page now uses three fixed widths.
- **The browser's own number format took 40 ms** on the first trade at 4x throttling. One line of code replaced it.
- **Red and green for good and bad** gave red two meanings, so both are gone.

## Known weaknesses

- To compare twenty players on one number, a table is faster.
- Magnets show the surname. When two men share it, the small first name has to tell them apart.
- The full lineup needs scrolling. The changes stand at the top and the rest runs down the clock.
- On a small phone the trade verdict and its slider take a third of the screen.
- The trade screen changes the picks, not the players.
- Red is taken, so errors need another sign.
- There are no screens yet for old or missing data, no connection, or the first start.
- It was only tested in Chromium. Safari on a real iPhone still has to show the motion, the pencil marks and the speed.

## Gaps in the shared sample data

- The game-day list calls Lantern "set" and also asks for a swap there.
- It calls Vostrikova healthy (he is questionable) and says Inglefort is not in the first window (he kicks off at 10:00).
- Granite's best lineup needs Iverdale, who played on Thursday.
- Summit should rebuild because its starters are old, but its roster averages 23.6 years, the youngest of the five.
- The headlines on Zellwinger and Northrupe say the opposite of their last four games.
- `draft.needs` has receivers "Set" and tight ends "Weak". Harbor ranks 10th of 12 at receiver and owns two top-12 tight ends.
- A 2nd costs 850 in a trade, while the prospects at 2.09 are worth about 2,000.
- 127 players share 51 surnames.

## What each part is ready for

| Capability | Class | Why |
|---|---|---|
| Ruled-out starter first, in every league where he starts | Ready for production integration review | The rule is tested and needs only rosters, lineups and injury status |
| Depth board with tiers, ages, byes and gaps | Ready for production integration review | Needs only rosters and your own position ranks |
| Lineup planner that counts the chance a questionable man sits | Promising but requires further validation | The rates are by position only. Practice reports would sharpen them (REAL: 82% after a full practice, 43% after none) |
| Win chance as a tag as tall as the doubt | Promising but requires further validation | The width is ASSUMED. It has to be set from your own finished games |
| Trade chart with four ranges, three offers and a slider | Promising but requires further validation | The ranges for points and title chance are ASSUMED, and players cannot be swapped yet |
| Draft board with the chance a player lasts until your pick | Promising but requires further validation | The chances here are SYNTHETIC. They need real pick orders for rookies |
| Magnets that travel between screens | Promising but requires further validation | Fast in Chromium, untested on an iPhone |
| Entering a lineup in Sleeper from the app | Blocked by data availability | Sleeper's public interface is read-only. The page keeps a list to tick off instead |
| Which of the three looks to build | Requires an owner decision | It is a matter of taste. Try all three on your phone |
| A chance that the other manager accepts | Not recommended | Sleeper never shows refused offers, so nothing could check it |

## Reproduce, from the top folder of the repository

```bash
node research/ffcc-2027/k-ux/shared/inline.mjs research/ffcc-2027/k-ux/war-room
node --test research/ffcc-2027/k-ux/war-room/model.test.mjs
node research/ffcc-2027/k-ux/war-room/stress.mjs
node research/ffcc-2027/k-ux/shared/check.mjs research/ffcc-2027/k-ux/war-room/index.html /tmp/war-room-check
node research/ffcc-2027/k-ux/shared/record.mjs research/ffcc-2027/k-ux/war-room /tmp/war-room.mp4 --theme=dark
```
