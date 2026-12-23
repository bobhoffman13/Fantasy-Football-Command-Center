# Revision pass for the three designs

For the three authors. Reason: the independent critic (`review/4-mobile-design.md`, read all of it) and a rebuilt sample league. The three designs stay three different answers.
What must be equal in all of them is the arithmetic and what they claim.

## 1. New shared files (read-only for you)
| File | What you get |
|---|---|
| `shared/demo.js` | `window.FFCC`, one consistent invented world, new names. Ids are the same kind as before (`p001`), people and teams are not |
| `shared/brain.js` | `const B = FFCC_BRAIN.make(FFCC)`: `B.best(L, { out, from })`, `B.moves(L, from, to)`, `B.chance(L, seats, { out })`, `B.changes(L, from, to)`, `B.seats(starters)`, `B.man(L, id)`. **Use it instead of your own line-up and win arithmetic and delete yours** |
| `node shared/make-demo.mjs --show` | one line per league, move and action, to read the data quickly |

What moved in the data:
- `matchup.moves`: `[{ slot, at, out, in, from }]`, the way from the line-up in Sleeper to the best one, slot by slot. `matchup.changes` are the same changes as pairs, with points and chance. `matchup.risk` is a tempting change that loses.
- Players carry `plays` (chance to play, REAL rates), `practice`, `played`, `kick`, `order`. `current.total` is as projected, `current.expected` counts the chance that a man sits.
- `moments.ruledOut`: the 8:31 moment. `leagues[id].ignored`, `.only` (replace him), `.all` (whole best line-up), each with `win`, `total`, `moves`.
- `trade.give` can hold a pick: `{ pick: '2030 1st', from: 'own', value }`. `trade.steps`: `open`, `target`, `stop`, `other`, `simple` (the shortest offer), each with `give`, `get`, `you`, `them`, `says`, `reasons`. `trade.verdict`: **one word for all three designs**, with `because` and `flips`. `trade.rank`: how the position's rank changes.
- `outlook`: no yearly title chances any more. The season study showed that nobody can see further than one year. Now: `question`, `choices` (three or five seasons: `name`, `do`, `why`, `cost`), `sight` (this year calculated, next year measured, after that a guess), `coin`, `note`.
- `draft.top`, `draft.rule`: take the top of your list. `draft.needs`: Set or Weak.

## 2. Rules for all three
1. **No button claims what Sleeper has not done.** After "replace him" or "set the line-up" comes the Sleeper list: league, slot, who goes in, who comes out, a box to tick, "Copy". It stays, saved in `localStorage` (try/catch), until ticked. The bar or Home shows how many are open.
   The draft button copies the name and says "Pick him in Sleeper".
2. **Moves by slot**, from `moves`. Nobody whose game has begun is moved.
3. **Missing is not zero.** A missing projection says "no projection" and keeps its place; "out" comes only from the injury status. Try it: delete one projection per team.
4. **A questionable starter is counted at the rate such men play** (`B.chance` does it) and says so in his row.
5. **One verdict.** Use `trade.verdict.word`. Your page may explain it in your way (dots, slider, two columns), but the headline and the button follow the shared word. A slider starts where the shared verdict stands.
6. Gains under 2 points a week are not called better or worse ("about the same"). Title chance in whole numbers, "about". No chance that somebody says yes.
7. Managers by name or "they", never "he". Players may be "he".
8. `#screen` in the address opens that screen (`#home`, `#lineup`, `#team`, `#trade`, `#draft`, `#player`, `#next`), so that one picture script fits all.
9. Letters of 12 px and more, main answers in the first third at 390 x 844 and 375 x 667, side insets for landscape, nothing covers text.
10. "Sample data" stays visible once per screen.

## 3. Your three changes
**War Room.** (a) The verdict hung on an untouched slider: use the shared one and start there. (b) After "Take all": the Sleeper list above the chart, by slot, saved; "Replace Dray Verholt in all three" apart from the optional swaps.
(c) Put the answer in the title of Team, Trade and Draft; outline the bench instead of greying it; drop the tag height.
**Broadcast.** (a) The bar stays on "3 to set in Sleeper" until ticked. (b) "Questionable" with the news time in the player's row, his gain counted. (c) Under 700 px of height the swap rows start below "give or take 10"; animate the page itself, so that no tap is lost after a league is opened.
`make-trade.mjs` and `trade-data.js` can go: use `trade.steps`.
**Desk.** (a) The sterner count decides headline and button; "favored" only from 12 of 20. (b) "Replace him in all three" opens the Sleeper list. (c) Team: names beside the starters instead of ages, and every tapped name opens a page (short if nothing is known).

## 4. Done when
- Your own tests pass with the new data, plus one test for each of your three changes and one for "missing is not zero".
- `node k-ux/shared/check.mjs <design>` shows no error and no overflow, dark and light, at 390 x 844, 375 x 667 and 844 x 390 (landscape).
- Your `REPORT.md` says what changed, what you left and why, in at most 25 lines, and claims nothing the critic refuted.
- `node k-ux/shared/inline.mjs <design>` rebuilt `index.html`.
Write only in your own directory. No commits. Two cores, commands under a minute. At most 45 messages. Hand back at most 200 words: what changed, what you could not do.
