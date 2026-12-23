# Desk: one line, twenty dots

Open `index.html`. Everything on it is a SYNTHETIC sample; the few real numbers are named on the page and in `NOTES.md`.

## The idea

Every screen opens with a sentence that answers the question, then one exhibit that proves it, then the action under the thumb. The exhibit always
follows one rule: a line, twenty equally likely outcomes, and past the line is good, so a chance is something you count and not a percentage you have
to believe. When a call is close the headline says so: a trade needs 14 of 20 futures before the Desk advises it, and a lineup change, which costs
nothing, needs 12 of 20 Sundays.

## What it does better than a table

- **The answer comes before the numbers.** Slide a thumb along the bottom bar and all seven answers can be read without opening a screen.
- **Closeness is visible.** 11 against 12 of 20 looks like what it is. A table with 55% and 60% invites a decision that is not there.
- **The effect of a decision is visible.** Ringed dots are the Sundays that the waiting changes win back.
- **One rule for seven questions.** Lineup, trade, draft and value two years out are all read the same way.
- **A trade is a range with picks in it.** Adding a pick moves every dot, the headline and the button. Priya's side is one tap away, and the page says
  that nobody can know whether she accepts.

## Known weaknesses

- **The trade advice hangs on how fast players fade.** In the sample the offer is better in 14 of 20 futures. With what real backs and receivers kept
  after two years it is 12, below our own bar. The page says both; the final product must use the real figure.
- Twenty dots hide any effect under 5 points, and every count is give or take one.
- In the draft, prospects who are gone at once form a clump that nobody can count. The number at the right carries it.
- The points and title rows of the trade use a plain bell curve (ASSUMED shape). Only its width is taken from history.
- Text is dense for someone who only wants the button, and the calm look has less excitement than the other two concepts.
- The draft misses the 50 ms target for a screen change at 4x throttling (57 ms), the trade screen sits on it (50 ms). Details in `NOTES.md`.
- Seen only in Chromium's phone emulation. Safari on a real iPhone, VoiceOver and a real thumb are still to come.

## Capabilities

| Capability | Class | Why |
|---|---|---|
| Counts of 20 with "give or take one" instead of a win percentage | Ready for production integration review | A display rule for chances the app computes; five points of projection error move the count by about one |
| Next: one decision at a time, with what happens if nothing is done | Ready for production integration review | Arrangement of lineup calls that already exist |
| Roster as ages along a line, against an average starter | Ready for production integration review | Needs only rosters, ages, projections and injury status |
| Late games kept in the flex spots | Ready for production integration review | Same ten men and same points, a rule with tests; needs kickoff times |
| Home: five leagues, twenty Sundays each, changes as rings | Promising but requires further validation | Needs the calibrated spread of a team score, not only of a player |
| A starter who can't play comes first on Home and is replaced in every league at once | Promising but requires further validation | Rehearsed in the sample; needs live injury and lock data |
| Trade: four values, pick chips, weight slider, price ladder | Promising but requires further validation | The advice falls below the bar with real fading rates; two of four spreads have an assumed shape |
| Draft: who is still there at the next pick, in twenty drafts | Promising but requires further validation | The spread of draft positions comes from the sample, not from real rookie drafts |
| Thumb index and dots that travel between screens | Promising but requires further validation | Works in emulation; needs a real iPhone next to the home gesture |
| The bar of 14 of 20 and how much later value counts, per league | Requires an owner decision | A preference, not a fact; the slider shows what it changes |
| Chance that the other manager accepts | Not recommended | Declined offers are not visible, so there is nothing to learn it from |
