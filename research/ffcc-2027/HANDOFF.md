# For the desktop session

You are the development lead. This branch is research: it never touches the app's own files, and nothing in it is approved.
Read [SUMMARY.md](SUMMARY.md) and [ROADMAP.md](ROADMAP.md) first, then only the report of the step you work on.

## The prompt for the desktop session
```
You are the development lead of my Fantasy Football Command Center. A research branch is ready for you: claude/brave-babbage-i9qtct, directory research/ffcc-2027.
1. Fetch it and add it as a second worktree next to your checkout. Never merge it: a push to main publishes the site, and the research does not belong there.
2. Read research/ffcc-2027/SUMMARY.md, ROADMAP.md and HANDOFF.md. Run research/ffcc-2027/review/verify.sh and tell me in one line whether it passes.
3. Ask me for my private notes from the research chat. They hold three questions that are not in the repository.
4. Then prepare step 1 of the roadmap as three separate branches: the three invented test files, repairs.patch with its moved tests, offline.patch. Show me for each what changes on my phone,
   in plain words, with screenshots before and after. Do not release anything. I decide each release.
5. Do not redesign what the research settled. If you find that something in it is wrong, show me the evidence first.
Rules that stay: the app prepares and I decide; it never sends a trade, a claim or a line-up. $0 more a month. No private rankings, provider files, keys, league, team or manager names in the public repository.
```

## Get it
```bash
git fetch origin claude/brave-babbage-i9qtct
git worktree add ../ffcc-lab origin/claude/brave-babbage-i9qtct   # read here, build in your own checkout
cd ../ffcc-lab && bash research/ffcc-2027/review/verify.sh        # safety scan, every test, app untouched; about a minute
```
On a computer without the raw data the scan cannot compare with lists of real names, and a few Python tests are skipped. It says so; the app needs neither.
Copy the few files a step needs into your own branch; format them once while copying (they are dense). Keep `research/` off `main`, it is 24 MB of a public site.

## Step 1: three small releases
```bash
# a) three test files replaced by invented ones (the reason is in the owner's private notes)
git switch -c lead/invented-tests origin/lead/next && node ../ffcc-lab/research/ffcc-2027/a-audit/core/invented-fixtures.mjs .
# b) the repairs
git switch -c lead/repairs lead/invented-tests
git apply --3way ../ffcc-lab/research/ffcc-2027/a-audit/combined/repairs.patch
node ../ffcc-lab/research/ffcc-2027/a-audit/combined/move-tests.mjs .     # same commit: the tests that prove the repairs, invented players only
node --test "test/**/*.test.mjs"
node ../ffcc-lab/research/ffcc-2027/a-audit/combined/prove.mjs --repairs  # 83 repaired defects (87 numbers, four were found twice), on a throwaway copy
# c) the app without a connection, on its own branch, after b) is released
git apply --3way ../ffcc-lab/research/ffcc-2027/a-audit/combined/offline.patch
node ../ffcc-lab/research/ffcc-2027/a-audit/combined/move-tests.mjs .     # again: two more defects now count as repaired
```
1. Read [a-audit/combined/README.md](a-audit/combined/README.md): what changed, which six tests of the app change on purpose and why, what three rounds of review found.
2. It is large. After each of the three steps every test must pass: 213, 413 and 415 on `lead/next`, 212, 412 and 414 on `main` (tried on 2026-12-23). Each of the 30 changed files is noticed when it is put back.
3. Look at every screen once on the owner's phone: buttons and links grow to 44 points.
4. `offline.patch` only after the owner has opened the app on the iPhone in flight mode. Afterwards run `check-release.mjs <address>`. From then on a test asks for a new `VERSION` in `sw.js` whenever a file changes.
5. On the PC: `tools/rankings-fetch/fetch.mjs` pulls with `--ff-only` and stops for good after one conflict; `--rebase` repairs that. The alert workflow never worked (0 of 361 runs); delete it and its secret if the owner says so.
6. `js/api/fantasycalc.js:71` throws the pick rows away. Collect them (`{ name, value }`) as `map.picks`; the pick engine reads such names.

## Traps
| Trap | What to do |
|---|---|
| Prices | The lab measured on DynastyProcess values. The app shows FantasyCalc values. `adapter/` converts them through ranks. Factors such as 0.78 for two-for-one trades belong to the first scale only |
| Own opinions | Never use a projection at full weight in a search. 24% for a position as a whole, 15% inside a position, until the owner's ranking has a record. `toLab()` does it if it gets `crowd`, FantasyCalc's order for this season (`getConsensusValues` with `isDynasty: false`). Without `crowd` the owner's list is taken as the truth, for the partner too. `ownListIs: 'truth'` switches it on purpose |
| Untouchable players | The search cannot know them. Pass their keys as `untouchable`: they are never offered and never asked for. The app needs one switch per player, and two lines of notes per rival |
| What the numbers of a trade leave out | Show every sentence in `warnings`: the third quarterback, "open at the full price", a player who counts as out until the end, paying with the own early first. In Superflex nobody, you or the partner, is left with fewer than two of the 26 starting quarterbacks |
| Long deals | Three of four proposals have five pieces, real trades seldom. For one in five there is a version with 3.6 pieces instead of 4.9 (`simpler(D, proposal)`). It costs 0.4 points a week in a trade for now, or 250 of value in a trade for later. Show it as a second choice |
| Future value | About half of a paper gain is gone after a year. The desk already takes it off; do not take it off twice. The price of a pick and its growth must come from the same scale, or late picks look like gold (that was a fault, found by the football review) |
| A rival offers a first | Such picks land about one slot later than the record of their owner says (REAL). Take a tenth off; the engine does not do it yet |
| Small trades | Under two points a week a trade is a coin flip. The finder leaves them out; elsewhere say "about the same" |
| Redraft | The trade engine is not convincing there. Dynasty first |
| Missing data | Missing is not zero. Use `adapter/check()` and show its sentence instead of a number |
| Numbers with a tenth | Title odds move by about a point between two simulations. Whole numbers and "about" |
| Later seasons | No title chance beyond this season. Next year in words, after that nothing |
| Sleeper's player list | Sleeper asks for about one download a day. A button, never a timer |
| Acceptance | No percentages. Reasons, levels, directions |
| Real leagues | The lab could not reach Sleeper. The first real league has to be compared by eye, player by player |

## The files each step needs
| Step | Take | Leave |
|---|---|---|
| 1 Releases | `a-audit/core/invented-fixtures.mjs`, `a-audit/combined/*.patch`, `move-tests.mjs`, `check-release.mjs` | The three single patches, they are merged already |
| 2 Save | `l-architecture/snapshot.mjs`, `freshness.mjs`, `n-accountability/ledger.mjs` | `vault.mjs` until there are notes to keep |
| 4 Engines | `adapter/*.mjs`, `shared/js/{league,lineup,prng}.mjs`, `b-valuation/engine.mjs`, `c-picks/picks.mjs`, `shared/params/*.json`, with their tests | Python, `exp-*.mjs`, `bench*`. The league simulation runs in a background worker |
| 5 Trades | `d-trades/{desk,trades,answer}.mjs` (their numbers stand in `PARAMS` at the top; `answer` judges an offer that comes in: take, change, no), the chosen design's trade page | The other two designs |
| 6 Picks | `c-picks/picks.mjs`, section 9 of `f-seasons/REPORT.md` (the two-line rule) | The simulator |
| 8 Drafts | `g-draft/draft.mjs` (only `readDraft` and the chance that a player lasts) | The draft engine's own advice |
| 9 Sunday | `i-weekly/weekly.mjs`, `j-data/ladder.mjs`, `sunday_check.mjs`. The app needs kickoff times first | `winprob.mjs`, `bids.mjs`, language model parts of `l-architecture` |

Not worth copying: `maxWin`, `budget`, `check_texts`, the text gate in `explain`, `briefing` until somebody reads it.

## Rules that stay
- The app prepares, the owner decides. It never sends a trade, a claim or a line-up.
- A release to `main` needs the owner's yes. Costs stay at $0 more a month; anything up to $5 needs a plan, anything above needs a yes.
- No private rankings, provider files, keys, league, team or manager names in the public repository. This repository can be read by everybody, rivals included.
- Whoever publishes tables made from nflverse data names the source: see "Sources and licences" in [README.md](README.md).
