# War Room, notes for whoever builds it

**Idea.** The draft room of a front office: enamel boards, name magnets, tape and one red grease pencil. Every colour has one job.
Blue is yours, a white strip is a starter, a grey strip is on the bench, red is what the app would do. Dark is the same room with
the lights down, so the strips stay the brightest thing in it. `REPORT.md` has the claims, weaknesses and sources.

## What each interaction is for

- **Tap a name.** The magnet travels and grows into the player's page, so you never lose whose page it is. Back puts it back.
- **Tap a starter in Lineup.** The men who can legally take his spot open below him with the points each would add or cost.
- **Take and Undo.** The board changes at once. A list on Home stays until every swap is ticked off in Sleeper.
- **Not now.** The decision goes to the end of the list. Nothing disappears without a word.
- **League strip above the tabs.** Same screen, other team. Players both teams own glide across.
- **Tiers, Age, Value, Byes.** Same magnets, other question. They move to their new rows, so you can follow one.
- **Three offers and the slider.** The offers show how far to go. The red bar shows where the verdict flips before you get there.
- **Draft.** Picks come in one by one and the wall closes up. Tap another man and it says what you give up by taking him.

## What it does better than a card dashboard

- Place carries the meaning: height is win chance, column is position, row is tier, left or right of the line is loss or gain.
- Empty places show. Cards can only show what is there.
- Each screen has one red thing, so the advice is found first and the reasons second.

## What would be expensive in the real app

- **Motion.** Every magnet needs a stable key and every screen has to be drawn through one function (`paint` in `app.js`).
- **The pencil.** Marks are drawn from measured positions and have to be redrawn when the width or the text size changes.
- **The planner.** It counts both outcomes for every questionable starter, so three of them mean eight lineups and six mean 64.
- **The data.** Projections with a spread, league ranks by position, and simulated drafts for "who will still be there".
- **The fonts.** Two faces, 96 KB. Letters outside A to Z need their widths added to `ADV` in `ui.js`.

## Checks (Chromium, 4x CPU throttling where it says so)

- `check.mjs`: no errors, no outside requests, no text under 12 px, AA contrast everywhere. Screen changes 10 to 47 ms at 4x.
- Every tap target is at least 44 by 44 points (measured on all seven screens at 375, 390 and 430 wide).
- `stress.mjs`: 96 taps, no errors. CPU time per change 10 to 39 ms at 4x.
- `model.test.mjs`: 9 of 9. `walk.json`: 33 seconds.
- The numbers are SYNTHETIC except where the screen names years or sources. ASSUMED: 5 points of doubt in a win chance, the ranges for
  points and title chance in a trade, and 15% a year for waiting on a pick.

### Modern Web Guidance

- Slider: "Use a labeled `<input type="range">` rather than recreating a slider with `<div>` elements or custom pointer handlers."
- Motion: "Always respect reduced motion preferences."
- Lights: "A dark mode toggle lets users override the system color scheme for one site."
- News of a pick: "Live regions let assistive tech announce content updates that aren't tied to navigation or focus changes."
