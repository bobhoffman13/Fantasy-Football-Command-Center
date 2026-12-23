# War Room, notes for whoever builds it

**Idea.** The draft room of a front office: enamel boards, name magnets, tape and one red grease pencil. Every mark has one job.
Blue is yours, a filled strip starts, an outlined strip is on the bench, red is what the app would do. Dark is the same room with
the lights down. `REPORT.md` has what changed after the critique, what was left and what was not tested.

## What each interaction is for

- **Take, then tick.** Taking a swap decides it. The list on Home says what to enter in Sleeper, slot by slot, and stays until every
  row is ticked. Only a tick changes a win chance. "Take back" drops what is not ticked.
- **Tap a name.** The magnet travels and grows into the player's page, so you never lose whose page it is. Back puts it back.
- **Tap a starter in Lineup.** The players who can legally take his spot open below him with the points each would add or cost.
- **Not now.** The decision goes to the end of the list. Nothing disappears without a word.
- **Tiers, Age, Value, Byes.** Same magnets, other question. They move to their new rows, so you can follow one.
- **Open, Target, Stop, One pick.** How far to go in a trade. The slider is your own limit, and the title answers it.
- **Draft.** "Copy his name" picks nothing. The board moves on when the pick shows up ("Sample: go on" plays that part here).

## How it is built

| File | Job |
|---|---|
| `model.js` | What to do: plans, late changes, the list for Sleeper, trade steps, draft advice. All arithmetic comes from `../shared/brain.js` |
| `ui.js` | Magnets, number words, the pencil, the travelling. Letter widths for fitted names are in `ADV` |
| `screens.js` | State in, HTML out, one function per screen. Runs without a browser, which is how the tests read titles and lists |
| `app.js` | State, events, addresses (`#home` to `#next`) and storage |

- **Storage.** `war-room` holds the list, your limit per league and the number of seasons; `war-room-lights` the light. A list of
  another week or roster is dropped. Without storage everything lasts for the visit, and the list says so.
- **Line-ups** are lists of ids in Sleeper's slot order. `rowsTo` turns two of them into rows for Sleeper, `enter` applies one row.

## What would be expensive in the real app

- **Motion.** Every magnet needs a stable key and every screen has to be drawn through one function (`paint` in `app.js`).
- **The pencil.** Marks are drawn from measured positions and redrawn when the width changes.
- **The data.** Projections with a spread, league ranks by position, and chances to last from real rookie drafts.
- **The fonts.** Two faces, 96 KB.

## Things to know about the shared files

- In Lantern the note on `matchup.risk` reads like a tempting change that loses. By the shared arithmetic it wins about 3 more in 100:
  Kestrelman plays 53% of the time and nobody can replace him at 11:55. War Room shows it as "your call".
- `FFCC_BRAIN` counts a missing projection as nothing. The page has to stand in for it first (`eyes` in `model.js`).
- `check.mjs` has no landscape and no light picture at 375, so `stress.mjs` adds them with the same measurements.

## Reproduce, from `research/ffcc-2027`

```bash
node k-ux/shared/inline.mjs k-ux/war-room                          # builds index.html
node --test k-ux/war-room/model.test.mjs                           # 8 tests
node k-ux/war-room/stress.mjs taps                                 # also: sizes, states, sleeper, cpu
node k-ux/shared/check.mjs k-ux/war-room/index.html /tmp/war-room-check
node k-ux/shared/record.mjs k-ux/war-room /tmp/war-room.mp4 --theme=dark
```
