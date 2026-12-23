# Review 4: mobile design

I built none of this. I used all three concepts by touch at 390 x 844 and 375 x 667, dark and light, then added what the authors did not try: the notch and
Safari's bars, landscape, 200% zoom, changed data, and a thumb that misses by 1.2 mm. Scripts: `node review/4/<name>.mjs` from `research/ffcc-2027`, each under a minute.
The authors' own checks pass when rerun (31 of 31 tests, no errors, screen changes under 50 ms). **Chromium only: nothing here was seen in Safari, on an iPhone or by the owner.**

**In one sentence:** Desk is the best base, because the answer is always the first line and only its trade advice tests itself; but in all three, the
moment that matters most, a starter ruled out before kickoff, ends before the lineups in Sleeper are right.

| # | Claim and place | Verdict | My evidence | Matters | Smallest correction |
|---|---|---|---|---|---|
| 1 | Desk: a ruled-out starter "is replaced in every league at once" (REPORT, capabilities) | **wrong** | `lastmile`: after the tap it says "Everyone you start can play again" and never mentions Sleeper, where he still starts three times. Accept the other changes too and the list reads "Inglefort in, Vandermeel out; Vandermeel in, Mossgrove out" (`chain`) | Critical | Go straight to the Sleeper list Next already ends with; net moves only |
| 2 | Broadcast: "one button fills all three spots" (REPORT) | **wrong** | `lastmile`: "Now set them in Sleeper" is a note that vanishes after 5.2 s. What stays is the word "Planned" in three columns under "Ahead in two, chasing one" | Critical | Keep "3 to set in Sleeper" in the bar until ticked |
| 3 | War Room: the Sleeper list "stays until every swap is ticked off" (NOTES) | **weaker than claimed** | The only real list, and the best last step. But at 375 x 667 none of its eight rows is on the first screen (`marks`), and a reload empties it (`lastmile`; no concept saves a decision) | High | List above the chart; save it |
| 4 | All three: this man in, that man out | **wrong in 1 of 3 leagues** | `chain`: Harbor's open spot is for a running back, the replacement is a tight end. Pinecroft has to slide over first and no concept says so. Only Broadcast's copied lineup, one level deeper, is right | High | Write moves by slot |
| 5 | "Take Tamsworth" (War Room), "Draft Tamsworth" (Desk) | **wrong** | Both show the pick as made. Nothing reached Sleeper, and the clock is running. Broadcast: "Copy his name", then "Pick him in Sleeper" | High | Broadcast's words |
| 6 | War Room: "Send it. You ... lose nothing now" | **weaker than claimed** | `verdicts`: War Room and Broadcast use the same sum. Only the untouched slider differs, 35% this season against 60%. "Send it" ends at 38%. Its own table of real outcomes (REAL, 40 players) has its middle at +1,074, not at the +2,700 shown: "Too close", and no slider position gives "Send it". The page does not say so | High | Use the real middle, not only the real width |
| 7 | Desk: 14 of 20, 12 with real fading; "when a call is close the headline says so" | numbers **confirmed**, sentence **wrong** | 12 is under its own bar of 14, yet headline and button still say offer | High | The lower count decides |
| 8 | Broadcast: two swaps, +8 points, 70% to 80% | **weaker than claimed** | One of the two is questionable; such quarterbacks played 49% of the time (REAL). War Room counts that: +4.6 points, 75%. Broadcast says it only behind "Tell me more" and far down the lineup | High | Say it in his row and count it |
| 9 | No screens for missing data (admitted by all three) | **worse than admitted** | `states`: one missing projection per team and War Room announces "Drumheller-Fox is out", Broadcast's Lineup crashes, Desk drops from "favored in four" to "in one" | High | Missing is not zero; "out" only from the injury status |
| 10 | Broadcast "passes every check at 375" (REPORT) | **wrong** | `realphone`: at 375 x 667 and 390 x 664 the first swap covers the line "give or take 10". The shared check does not look for covered text | Medium | Rows below that line |
| 11 | Broadcast: rounded chances are ready for production | **weaker than claimed** | `rounding`: +25 shown for +21 computed (Desk's dots do the same, +15 for +11); a lopsided week reads "95% ±10" | Medium | Round the gain itself; words near the ends |
| 12 | War Room: the taller the tag, the less sure; white starts, grey sits | **weaker than claimed** | `rounding`, `marks`: all five tags are 67 to 79 px tall. The two strips differ by 1.2 to 1 in light, 1.6 to 1 in dark | Medium | Drop the height; outline the bench |
| 13 | Controls are big enough (all three) | **confirmed** | `thumb`: 2 of 363 controls open something else in 5% of taps or more. Desk's age dots (`marks`): 4% on average, the worst 18% | Low | None |
| 14 | Broadcast: wipes show where you are | **weaker than claimed** | `motion`: for at least 250 ms after a league is opened, taps are lost | Low | Animate the page itself |

## Speed is reading, not tapping
Every answer is one to three taps from Home in all three. What differs is where it stands on the first screen at 390 x 844 (`answers`, `thumb`, `realphone`, `voiceover`).

| | War Room | Broadcast | Desk |
|---|---|---|---|
| Trade verdict: how far down, words above it | 78%, 104 | 8%, 6 | 10%, 5 |
| Draft name: how far down, words above it | 75%, 173 | 19%, 13 | 10%, 9 |
| Words on a first screen | 125 to 155 | 81 to 127 | 106 to 182 |
| Letters smaller than 14 px | 27 to 51% | 0 to 8% | 3 to 23% |
| Height left between notch and buttons | 63 to 76% | 70% | 77% |
| Screen reader stops before Home's main button | 43 | 33 | 13 |
| JavaScript and CSS, KB | 121 and 43 | 129 and 52 | 93 and 26 |

At 200% zoom Broadcast loses its last tab or two on every screen and Desk its last on three; War Room's Home tags no longer hold their text. In landscape 39 to 65% of the height is left, and
Broadcast puts text under the notch. With red-green blindness simulated the six busiest screens still read; only Desk's ring for players past their best years leans on red alone. Every control and picture has a spoken name.

## Trade and win chance
**Trade: Desk leads to the better decision.** It counts futures instead of judging one middle value, prints the sterner count, and its button changes with the verdict. War Room hides the
weak case most: a big red "Send it" three points from its tipping point, for an 8-2 team. Broadcast gives the best bargaining advice: "Open straight up. Add the 2nd only if Priya asks."
**Win chance: Broadcast's "70% ±10" reads fastest** and it calls the even league even. Desk's "14 of 20" explains a single decision well, but its 8 px dots cannot be counted, and it calls 11 of 20,
give or take one, "favored". War Room's tag works only where it touches the 50% line.

## Three changes for each
**War Room.** (1) `model.js`, `deal()`: `LATER` already finds the real two-year middle and throws it away; use it (the verdict becomes "Too close"), and start the slider from a saved choice per league. (2) After "Take all": Sleeper list
above the chart, by slot, saved; "Replace Mossgrove in all three" apart from the five optional swaps. (3) Put the answer in the title of Team, Trade and Draft; outline the bench.
**Broadcast.** (1) Bar stays on "3 to set in Sleeper" with the slot list that `copy-lineup` already writes. (2) "Questionable, news 11:55" in the player's row, his gain counted at the rate such men play. (3) Under
700 px of height, swap rows start below "give or take 10"; side insets for landscape.
**Desk.** (1) The sterner count decides headline and button; "favored" from 12 of 20. (2) "Replace him in all three" opens the Sleeper list; "Draft" becomes "Copy his name". (3) Team: names beside the
starters instead of ages, and a tapped name opens his page (today a dead end, only four players have one); league row from the top to above the tabs.

## What the real app should take
**Base: Desk's frame**, one sentence, one exhibit, one button that follows the verdict. **From Broadcast:** the type size and short words, league color with a sign, the Draft screen and its honest button.
**From War Room:** the Sleeper list, the lineup rule that counts the chance a man sits, the tier boards for Team and Draft without the pencil, a page for every player.
**Drop:** tag height, the 100-dot panel, handwriting, hatching and brackets, fitted letter widths, wipes, sliding along the tab bar, the five mini-states above Broadcast's tabs, the slider as the first control.
**Cost.** The screens are plain HTML and CSS and need no build step: by the sizes above a quarter to a third more JavaScript than the app's 395 KB, and about twice its 32 KB of CSS. The data costs more. The app has no kickoff
times and no spread per player, and keeps injury status for 24 hours (`js/api/sleeper.js:4`), so "ruled out at 9:31" cannot be relied on today.
**Before any look is built:** missing is not zero; no button claims what Sleeper has not done; moves by slot; decisions survive a reload; the owner names his leagues (all three label by first word, so two leagues can share a name).

## What is missing
No concept has a place for free agents and waivers, or for seeing and changing the owner's rankings, which is what the app is for today. None can search a player. None shows the age of its data, a week without
games, live games or an eliminated team. The gallery works, but it asks which look he likes, not what he would do, never says that the three advise differently on the same data, and its three videos have no file.

**Not tested, only suspected:** the sliders start 14 to 20 px from the left edge, where Safari's back swipe begins; whether iOS drops the page while the owner is in Sleeper.

**What would change my mind:** the owner's own phone. Eight moments, five seconds each, "what would you do?" If Broadcast gets two more right than Desk, take Broadcast as the base and keep Desk's trade rule.
If he reads "14 of 20" as points, or counts dots, drop the dots. If he mostly browses rosters, start from War Room's board.
