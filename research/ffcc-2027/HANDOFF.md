# For the desktop session

You are the development lead. This branch is research: it never touches the app's own files, and nothing in it is approved.
Read [SUMMARY.md](SUMMARY.md) and [ROADMAP.md](ROADMAP.md) first, then only the report of the step you work on.

## The prompt for the desktop session
```
You are the development lead of my Fantasy Football Command Center. A research branch is ready for you: claude/brave-babbage-i9qtct, directory research/ffcc-2027.
1. Fetch it and add it as a second worktree next to your checkout. Never merge it: a push to main publishes the site, and the research does not belong there.
2. Read SUMMARY.md, ROADMAP.md and HANDOFF.md in that directory. Run review/verify.sh there and tell me in one line whether it passes.
3. Ask me for my private notes from the research chat. They hold three questions that are not in the repository.
4. Prepare step 1 of the roadmap as three branches, in this order: the three invented test files, repairs.patch with its moved tests, pickups.patch.
   For each, tell me in plain words what changes on my phone, with screenshots before and after. Do not release anything. I decide each release.
5. Then step 2. Ask me for my Sleeper name and my dynasty list and run adapter/try.mjs for my dynasty leagues. Compare the part "Look here first" with Sleeper and tell me what does not match.
   Show me the proposals here in the chat, two lines each. I answer yes or no. Fewer than five yes out of ten: tell me what was wrong with them, and do not build the trade check.
   I send the ones I like. When I write that an offer came in, answer it with the same script. It also answers "what would this player cost me?" and "who would pay for mine?". Build the page of step 3 only after somebody has accepted one of these trades, or two came back with a serious counter-offer.
6. Do not redesign what the research settled, and build nothing from its list of wishes unless I ask for it. If you find that something in it is wrong, show me the evidence first.
Rules that stay: the app prepares and I decide; it never sends a trade, a claim or a line-up. $0 more a month. No private rankings, provider files, keys, league, team or manager names
in the public repository. What try.mjs writes stays outside of it.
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
LAB=../ffcc-lab/research/ffcc-2027
# a) three test files replaced by invented ones (the reason is in the owner's private notes)
git switch -c lead/invented-tests origin/lead/next && node $LAB/a-audit/core/invented-fixtures.mjs .
# b) the repairs, and in the same commit the tests that prove them (invented players only)
git switch -c lead/repairs lead/invented-tests
git apply --3way $LAB/a-audit/combined/repairs.patch && node $LAB/a-audit/combined/move-tests.mjs .
# c) redraft leagues: the free player who would start for you, on Home
git switch -c lead/pickups lead/repairs
git apply --3way $LAB/a-audit/combined/pickups.patch
node --test "test/**/*.test.mjs"                       # after each step
bash $LAB/a-audit/combined/steps.sh lead/next          # or do all of it once on a throwaway clone first; also: main
```
| Tests of the app | today | a | b | c | later with `offline.patch` |
|---|---|---|---|---|---|
| on `lead/next` | 213 | 213 | 419 | 425 | 427 |
| on `main` | 212 | 212 | 418 | 424 | 426 |

All pass (tried on 2026-12-23). From b on 26 of them are marked "todo": known defects that stay open. They do not make a run fail.
1. Read [a-audit/combined/README.md](a-audit/combined/README.md): what changed, which six tests of the app change on purpose and why, what three rounds of review found. `prove.mjs --repairs` shows 86 repaired defects (90 numbers, four were found twice), `prove.mjs --pickups` the same with c.
2. The repairs are large. Each of the 30 changed files is noticed when it is put back. Look at every screen once on the owner's phone: buttons and links grow to 44 points.
3. **Before the first league renews.** Today a renewal loses the league's settings; repairing that afterwards does not bring them back.
4. On the PC: `tools/rankings-fetch/fetch.mjs` pulls with `--ff-only` and stops for good after one conflict; `--rebase` repairs that.
5. If the owner agrees, delete with the same release what never worked or gains nothing: `waiver-alerts.yml`, `companion/`, `js/lib/alertconfig.js` with its card and its secret (0 of 361 runs). Targets and Trade Finder go when the trade check comes, or now if step 2 says no.

## Step 2: ten proposals as text, before any page
```bash
node $LAB/adapter/try.mjs <Sleeper name> --list my-dynasty.csv                       # one file per dynasty league, in ffcc-try in the home folder
node $LAB/adapter/try.mjs <Sleeper name> --offer "Jon Doe + 2028 1st for Max Roe"    # answers an offer that came in: what they send for what they want
node $LAB/adapter/try.mjs <Sleeper name> --want "Max Roe"                            # what would he cost? also: --sell "Jon Doe", --with "team", --keep "never, offer, these"
```
It only reads, needs no key and works after the season too: a finished league is taken as it goes into next year. The research could not reach Sleeper, so **this is the first time the engines see a real answer.** Untidy leagues (`adapter/try.test.mjs`) and 41 real dynasty leagues from public files were rehearsed, but expect one or two surprises. First compare "Look here first" with
Sleeper: slots, scoring, own picks, points of the twelve dearest players, all teams. If something is wrong there, repair that and forget the proposals. The files name rivals and stay outside every repository; the script refuses a folder inside one.

**Then use it.** Proposals whenever the owner asks, an answer whenever an offer comes in, both in the chat. Keep a short list outside the repository: sent, accepted, countered, refused. It is the first honest number about acceptance anybody will have,
and it decides step 3. An extra accepted trade in August is worth +0.65 wins [0.45, 0.85] in that league; one that only replaces a trade of the owner's own +0.1 [-0.2, 0.4] (`review/7-does-it-win.md`).

## Step 3: the trade check as a page, dynasty only, after the first yes
1. **The answer to an offer first** (`answer.mjs`): tap what they send and what they want; it says take it, ask for more first, change it, or no, with the words for the counter. `try.mjs` is the shortest complete example of all calls.
2. **Then three ideas a league**, `describeShort(D, p)`: two lines each, 46 words. Everything from `describe` and `describeDeal` behind a tap.
3. **Load the engines only when the page opens** (`import()` and `fetch`): 11 programs and 5 number files, 113 KB compressed. In every start they would cost half a second on a slow link. Run the search in a background worker, or the page freezes for up to three seconds.
4. **Ask Sleeper for the weeks and rosters of a league together**, not one after the other: up to 14 requests per league.
5. `toLab(comingSeason(app) ?? app, ...)`, so that the page also works between the last game and the renewal.
6. `js/api/fantasycalc.js:71` throws the pick rows away. Collect them (`{ name, value }`) as `map.picks`; the pick engine reads such names.
7. Its gain is more offers with less effort, not cleverer ones. So the way from an idea to a message for Sleeper has to be short: one tap copies the text.
8. Write down which answers were opened. What nobody opened by 1 November goes out in January.

## Traps
| Trap | What to do |
|---|---|
| Prices | The lab measured on DynastyProcess values. The app shows FantasyCalc values. `adapter/` converts them through ranks. Factors such as 0.78 for two-for-one trades belong to the first scale only |
| Own opinions | Never use a projection at full weight in a search. 24% for a position as a whole, 15% inside a position, until the owner's ranking has a record. `toLab()` does it if it gets `crowd`, FantasyCalc's order for this season (`getConsensusValues` with `isDynasty: false`). Without `crowd` the owner's list is taken as the truth, for the partner too. `ownListIs: 'truth'` switches it on purpose. During the season the dynasty list counts nowhere: points need a list for this season, prices are what others pay |
| Untouchable players | The search cannot know them. Pass their keys as `untouchable`: they are never offered and never asked for. The app needs one switch per player |
| What the numbers of a trade leave out | Show every sentence in `warnings`: the third quarterback, "open at the full price", a player who counts as out until the end, paying with the own early first. The two-line version always says the price and missing quarterbacks and counts the rest as notes |
| An offer is not a proposal | They send what suits them. `answer.mjs` counts only 60% of the next-year value an offer promises. Do not feed offers into the finder's `evaluate` and call the result an answer |
| Rosters above the limit | After a rookie draft most teams hold too many players. `utility.cuts` are only the additional cuts, `utility.saved` whom the trade saves; `engine.due(rosterId)` names who has to go anyway. Say who has too many: two of theirs for one of the owner's saves them a cut |
| Long deals | Three of four proposals have five pieces, real trades seldom. For one in five there is a version with 3.6 pieces instead of 4.9 (`simpler(D, proposal)`). It costs 0.4 points a week in a trade for now, or 230 of value in a trade for later. Show it as a second choice |
| Future value | About half of a paper gain is gone after a year. The desk already takes it off; do not take it off twice. The price of a pick and its growth must come from the same scale, or late picks look like gold (that was a fault, found by the football review) |
| A rival offers a first | Such picks land about one slot later than the record of their owner says (REAL). Take a tenth off; the engine does not do it yet |
| Small trades | Under two points a week a trade is a coin flip. The finder leaves them out; elsewhere say "about the same" |
| Redraft | The trade engine is not convincing there. Dynasty only |
| Missing data | Missing is not zero. Use `adapter/check()` and show its sentence instead of a number |
| Numbers with a tenth | Title odds move by about a point between two simulations. Whole numbers and "about" |
| Later seasons | No title chance beyond this season. Next year in words, after that nothing |
| Sleeper's player list | Sleeper asks for about one download a day. A button, never a timer |
| Acceptance | No percentages. Reasons, levels, directions |

## The files each step needs
Checked by `review/handoff_files.mjs`: it runs these tests in an empty folder with nothing but these files and the app's `js/`.
| Step | Take | Leave |
|---|---|---|
| 1 Releases | `a-audit/core/invented-fixtures.mjs`, `a-audit/combined/*.patch`, `move-tests.mjs` | The three single patches of the audits, they are merged already |
| 2 Try-out | Nothing. Run it from the worktree | - |
| 3 Trade check, programs | `adapter/{adapter,gate,scoring}.mjs`, `shared/js/{league,lineup,prng}.mjs`, `b-valuation/engine.mjs`, `c-picks/picks.mjs`, `d-trades/{desk,trades,answer}.mjs` (the numbers to turn stand in `PARAMS` and `OFFER`) | Python, `exp-*.mjs`, `bench*` |
| 3 Trade check, numbers | `shared/params/{base,aging,picks}.json`, `r-real-leagues/markets/results/{market_params,pick_prices}.json`. `d-trades/node.mjs` shows how they go in | - |
| 3 Trade check, tests | `adapter/{adapter,try}.test.mjs`, `b-valuation/engine.test.mjs`, `c-picks/picks.test.mjs`, `d-trades/{trades,answer}.test.mjs`, `shared/js/lineup.test.mjs`. They also need `adapter/{run,sleeper,try}.mjs`, `adapter/results/{ranks,rules}.json`, `b-valuation/{params,scalar,trades}.mjs`, `d-trades/node.mjs`, `h-opponents/{opponents,portfolio}.mjs`, `i-weekly/{weekly,winprob}.mjs`, `shared/js/fixtures.mjs`, `shared/params/weekly_dist.json` | - |

Not worth copying: `maxWin`, `budget`, `check_texts`, the text gate in `explain`, `briefing`, `vault`, the draft engine's own advice, the season simulator, the bid planner.

## Only if the owner asks for a wish
- **Daily copy of prices, rosters and moves:** `l-architecture/snapshot.mjs` and the two files in `l-architecture/examples/`, in the private repository. The app needs one line on Home, `historyLine(status, now)`: it stays silent while the job runs and says so when it has stopped. First read section 4 of `l-architecture/REPORT.md` about Sleeper's terms.
- **The app without a connection:** `git apply --3way $LAB/a-audit/combined/offline.patch`, then `move-tests.mjs` again. One test then asks for a new `VERSION` in `sw.js` and names it, now and whenever a file changes. Only after the owner has opened the app on the iPhone in flight mode; afterwards run `check-release.mjs <address>`.
- **A new look:** the three designs are in `k-ux/`. Take one, not a mixture. Each page has to pass the checks of its prototype before it replaces the old one.
- **"Will he last":** `g-draft/draft.mjs`, only `readDraft` and the chance that a player lasts.

## Rules that stay
- The app prepares, the owner decides. It never sends a trade, a claim or a line-up.
- A release to `main` needs the owner's yes. Costs stay at $0 more a month; anything up to $5 needs a plan, anything above needs a yes.
- No private rankings, provider files, keys, league, team or manager names in the public repository. This repository can be read by everybody, rivals included.
- Whoever publishes tables made from nflverse data names the source: see "Sources and licences" in [README.md](README.md).
