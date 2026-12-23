# For the desktop session

You are the development lead. This branch is research: it never touches the app's own files, and nothing in it is approved.
Read [SUMMARY.md](SUMMARY.md) and [ROADMAP.md](ROADMAP.md) first, then only the report of the step you work on.

## Get it
```bash
git fetch origin claude/brave-babbage-i9qtct
git worktree add ../ffcc-lab origin/claude/brave-babbage-i9qtct   # read here, build in your own checkout
cd ../ffcc-lab && bash research/ffcc-2027/review/verify.sh        # safety scan, every test, app untouched; about 5 minutes
```
Do **not** merge this branch into `main`: a push to `main` publishes the site, and the lab does not belong there.
Copy the few files a step needs into your own branch. The older branch `research/ffcc-2027-intelligence-lab` is an early state of this one and can be deleted.

## Step 1, the repair release
```bash
git switch -c lead/repairs origin/lead/next
git apply --3way ../ffcc-lab/research/ffcc-2027/a-audit/combined/repairs.patch
node --test "test/**/*.test.mjs"                                          # 213 of 213 (tried on 2026-12-23 on `lead/next`; 212 on `main`)
node ../ffcc-lab/research/ffcc-2027/a-audit/combined/prove.mjs --repairs  # 87 repaired defects, on a throwaway copy
```
1. Read [a-audit/combined/README.md](a-audit/combined/README.md): what changed, which six tests of the app change on purpose and why.
2. Review it like any other change. It is large (about 2,300 lines of patch). The independent software review found eight faults in the first version; all are repaired and tested.
3. Look at every screen once on the owner's phone: buttons and links grow to 44 points.
4. Release. Then `offline.patch` as a release of its own, after the owner has opened the app on the iPhone in flight mode. From then on a test asks for a new `VERSION` in `sw.js` whenever a file changes, and names it.
5. Before all of that, as a small release of its own: `a-audit/core/invented-fixtures.mjs` replaces three test files by invented ones. Why is in the owner's private notes; ask for them, they are not in this repository.

## Traps
| Trap | What to do |
|---|---|
| Prices | The lab measured on DynastyProcess values. The app shows FantasyCalc values. Factors such as 0.78 for two-for-one trades belong to the first scale. Measure again before you use them |
| Own opinions | Never use a projection at full weight in a search. 24% overall, 15% inside a position, until the owner's ranking has a record |
| Future value | Half of a paper gain is gone after a year. Halve it before you show it |
| Redraft | The trade engine is not convincing there. Dynasty first |
| Numbers with a tenth | Title odds move by about a point between two simulations. Round, or show "about" |
| Sleeper's player list | Sleeper asks for about one download a day. A button, never a timer |
| Acceptance | No percentages. Reasons, levels, directions |

## The files each step needs
| Step | Take | Leave |
|---|---|---|
| 1 Repairs | `a-audit/combined/*.patch`; the tests in `a-audit/**` become regression tests | The three single patches, they are merged already |
| 2 Save | `j-data/archive/archive.mjs`, `n-accountability/ledger.mjs` | |
| 3 Trade desk | `d-trades/desk.mjs`, `b-valuation/engine.mjs`, `c-picks/picks.mjs`, `shared/js/*.mjs`, their `params` | Every `exp-*.mjs` and `py/` |
| 4 Design | The chosen folder in `k-ux/` | The other two |
| 5, 6 Drafts | `c-picks/picks.mjs`, `g-draft/draft.mjs` (only `readDraft` and the chance that a player lasts) | The draft engine's own advice |
| 7 Sunday | `j-data/ladder.mjs`, `j-data/sunday_check.mjs` | |

## Rules that stay
- The app prepares, the owner decides. It never sends a trade, a claim or a line-up.
- A release to `main` needs the owner's yes. Costs stay at $0 more a month; anything up to $5 needs a plan, anything above needs a yes.
- No private rankings, provider files, league, team or manager names in the public repository.
