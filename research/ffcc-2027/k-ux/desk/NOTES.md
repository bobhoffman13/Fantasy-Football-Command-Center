# Desk: working notes

One line, twenty dots, past the line is good. The headline answers, the dots prove it, the button acts. Paper by day, the same paper at night.
Blue is for you, grey-green is not, a ring is won back by a change, red is against you or can't play, yellow marks the count that decides.

Files: `calc.js` numbers (tests in `calc.test.mjs`), `draw.js` marks, `screens.js` the seven screens, `app.js` state, movement and taps, `desk.css`.
Build with `node k-ux/shared/inline.mjs k-ux/desk`. `value-spread.py` makes `value-spread.json`. `walk.json` drives the video (34 seconds).

## What each interaction is for
- **Slide along the bottom bar:** read every screen's answer, let go to open it. For two minutes before kickoff.
- **Home, "Rehearse it":** a starter is ruled out. The bad news takes over the page, and one button replaces him in all three leagues.
- **Next:** accept, not now, tell me more. One decision at a time, a player who fits two leagues counts once. The end sheet undoes all; a switch on Lineup undoes one.
- **Lineup:** one switch per change moves the dots, so he sees what each is worth. "Reorder them" keeps late games in the flex spots.
- **Team:** tap an age for the name. Summit adds three plans (compete now, balanced, rebuild) with what each costs.
- **Trade:** pick chips, the slider between this season and two years out, You or Priya. Each changes the dots, the headline and the button.
- **Draft:** tap a prospect to compare, draft, pause or skip ahead. Picks come in and the dots slide past the line or not.
- **Player:** points against workload, then this week in twenty ways, then value two years out, on which teams he is, what would change our mind.
- **Movement:** the same twenty dots travel from one exhibit to the next. Off with reduced motion.

## Better than a card dashboard
No card has to be opened to learn whether it matters. Nothing is sorted by module, only by decision. The same reading rule serves all screens, and an
empty state is a sentence ("Nothing left to change."), not an empty box.

## Weaknesses, and what I am still unhappy with
- Real fading rates push the sample's trade from 14 to 12 of 20, under our own bar. Shown on the page, but the headline still says offer.
- Clumps in the draft exhibit cannot be counted; long double names in the sample cost space everywhere.
- The Player screen has two exhibits of equal weight. It is the least decisive of the seven.
- Rows in the draft are 40 points high on the smallest iPhone (44 elsewhere).
- Never seen in Safari or on a real phone.

## Expensive in the real app
A calibrated spread for a whole lineup in five leagues, live injury and lock data that is minutes old, two years of value history kept fresh, and
movement between screens, which needs all screens drawn from one state. Sleeper has no way to write a lineup, so the last step stays a list to follow.

## Where numbers come from
SYNTHETIC: teams, players, projections, prices, draft. REAL: price spread between experts and value kept after 24 months (FantasyPros via
DynastyProcess, 2020 to 2026: the typical one of 13 backs like Mossgrove kept 19%, of 27 receivers like Drumheller-Fox 50%), pick curve, projection errors.
ASSUMED: bell curve for points and title rows, 15% a year off future picks, best years by position, the bar of 14.

## Checks
- `calc.test.mjs` 19 of 19. `check.mjs` on all sizes and both themes: no errors, outside requests, overflow, small text, weak contrast.
- `stress.mjs`: 1,320 random taps at 375, 390, 1024 and 1280 wide without a fault.
- Speed, main-thread time of a first visit at 4x throttling, median of 8 loads on a busy machine: home 49, next 34, team 40, trade 50, draft 57,
  player 28, lineup 26 ms; slider and pick chips 50. The draft misses the 50 ms target, trade and slider sit on it, single visits reach 100.
  Tried without gain: keeping finished screens ready, simpler dot positions. The cost is laying out about 180 dots and the text.

## Gaps in the shared sample
No starter is ruled out. No prices for 1sts and 3rds. Summit is called the oldest lineup but is the youngest. "Lantern is set" while a five-point call
waits. "Both are healthy" for a questionable player. Harbor's draft needs disagree with its depth. Many last names appear twice.

### Modern Web Guidance
- Screen changes: "Shift focus programmatically to an updated page heading or view container (using `tabindex="-1"`)"
- Slider: "Do not combine WebKit and Firefox pseudo-selectors into a single comma-separated list"
- Light and dark: "the user is undoing their adjustment: remove the stored value."
- Tap areas: "at least 44×44 on touch screens, where a fingertip is less precise than a mouse pointer"
- Tell me more: "Do not put headings inside `summary`."
