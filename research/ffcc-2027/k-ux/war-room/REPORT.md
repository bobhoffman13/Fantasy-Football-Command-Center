# War Room, after the critique

Your leagues are a wall of enamel boards, every player is a name magnet, and red pencil marks only what the app would do. Open `index.html` (one file, no network). Players, managers and results are SYNTHETIC. "Give or take 10" on a win chance is ASSUMED.

- **The way to Sleeper.** "Take all" or "Replace him" leads to a list above the chart, one row per slot: who goes in, who comes out, a box to tick. It can be copied, survives a reload, and the Home tab counts what is open. A win chance moves only when you tick a row. "Replace Dray Verholt in all three" replaces him and nothing else.
- **One verdict.** Trade opens with the shared word and the slider at the shared limit. Title and button follow the slider, which is saved per league. The invented ranges and the price shelf are gone.
- **The answer is the title** of Team, Trade and Draft. The bench is an outline. Tags on Home all have one height and hang by their middle. The draft takes the top of your list and its button copies the name.
- **Common rules.** Lineup and win arithmetic come from `FFCC_BRAIN`. A missing projection says so, keeps its place and counts at the season average. Questionable starters show their rate in their row. Gaps under 2 points are "your call".
- **Measured with the critic's scripts.** Stops before Home's main button for a screen reader: 13 (was 43). Height left on a phone on its side: 80% (was 39 to 65%), installed: 70 to 76% (was 63 to 76%).
- **Checked in Chromium.** `check.mjs`: 42 screens, no problems. `stress.mjs`: 171 taps at three sizes, the sizes the shared check lacks (844x390 in both themes, 375x667 light, double text size), seven odd samples, a reload and every address, no problems. Screen changes take 11 to 37 ms of processor time at 4x throttling.
- **Left as it was.** Pencil, travelling magnets and the 100 dots are the character of this look, and the brief asked for no new one. First screens still hold 122 to 151 words, and Home is three screens long. The 200 px wall stays because it is the one place that shows all five games.
- **Not tested:** a real iPhone, Safari's back swipe beside the slider, and whether "Open Sleeper" opens the app. A copied trade offer is not on the list to tick.

| Capability | Class | Why |
|---|---|---|
| List of changes for Sleeper, by slot, kept until ticked | Ready for production integration review | Tested for every league and tick order. Needs lineups and injury status |
| Depth board by tier, age, value and bye week | Ready for production integration review | Needs only rosters and your own ranks |
| Wall of win chances | Promising but requires further validation | The width of the doubt has to come from your finished games |
| Trade board with a limit you can move | Promising but requires further validation | A starting limit is known only for a team that plays for the title |
| Draft wall with the chance that a player lasts | Promising but requires further validation | The chances are SYNTHETIC and need real rookie drafts |
| Entering a lineup from the page | Blocked by data availability | Sleeper's public interface is read-only |
| Which of the three looks to build | Requires an owner decision | Try all three on your phone |
| A chance that the other manager says yes | Not recommended | Refused offers are never shown, so nothing could check it |
