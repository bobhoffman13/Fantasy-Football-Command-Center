# Resume here

Updated by the PI after every phase. If a session stops, start with this file.

- Branch: `claude/brave-babbage-i9qtct` (this environment only allows pushing there), based on `lead/next` at `14422bf`. Never merge it: a push to `main` publishes the site.
  Its history up to 2026-12-23 was put together into one commit. Commit numbers in the reviews (`e4010db`, `e778827`) mean versions before that.
  `research/ffcc-2027-intelligence-lab` is an older state of the same lab and can be deleted by the owner.
- Pushing this branch triggers no workflow (`check` runs on `main`, `lead/**` and pull requests). Do not open a pull request from it.
- Product decisions were taken from the assignment itself. Re-check conclusions marked ASSUMED when the owner's own brief is at hand.
- Notes that concern only the owner are not in this public repository. They were delivered in the chat as `private-notes.md`.
- Raw data: recreate outside the repository with `FFCC_DATA=<dir> bash research/ffcc-2027/shared/py/fetch_data.sh` (about 2 minutes, includes the
  dated git history), then `shared/py/extract_dp_history.py`, `e-models/weekly/extract_weekly_history.py` and `e-models/season/extract_archive_2019.py`.

## State (2026-12-23 10:30 UTC)
| Workstream | State | Where |
|---|---|---|
| Foundation, data rebuild, real-league loader | done | `shared/`, `CONTRACTS.md`, `BRIEFS.md` |
| A audit: core, decisions, platform | **done**. One merged repair set, corrected after the software review, proven on `main` and `lead/next` | `a-audit/combined/README.md`, `DEFECTS.md` |
| B valuation, C picks and rookies | **done**, corrected after the statistics review (measured pick prices, paper gains shrink) | `b-valuation/`, `c-picks/` |
| D trades | done; the author is building in the same corrections | `d-trades/` |
| E weekly and season models, R real leagues, N accountability | **done** | `e-models/`, `r-real-leagues/`, `n-accountability/` |
| G live draft, H opponents and portfolio, J data, L architecture, M competitors | **done** | `g-draft/`, `h-opponents/`, `j-data/`, `l-architecture/`, `m-competitive/` |
| F several seasons, I weekly decisions | running | `f-seasons/`, `i-weekly/` |
| K three designs and gallery | designs done, design critic running. Then: fix the shared sample data, revision by the three authors, pictures and videos again (`node k-ux/gallery/shoot.mjs`), `gallery/review.html`, build, check, publish | `k-ux/` |
| Reviews | 1 statistics done and built in. 3 software, 4 mobile design, 5 data and privacy running. 2 football after F and I. 6 cost and 7 "does it win" last | `review/` |
| Roadmap, handoff | first versions, to be updated with F, I and the reviews | `ROADMAP.md`, `HANDOFF.md` |
| Summary, `review/DISAGREEMENTS.md` | not started; all results so far are in `LEDGER.md` | - |

Known and not yet corrected:
- `shared/js/lineup.mjs`: `makeLineupScorer` returns a wrong total when a projection is missing (NaN); treat it as 0, then rerun the tests that use it.
- `j-data/ladder.mjs`: `sitOutState` says "clear" for a check dated in the future; pass the time of the web server (`l-architecture/phone.mjs`).
- `k-ux/shared/make-demo.mjs`: Harbor's draft needs contradict its depth ranks, the trade lacks the partner's roster and a price for a first and a third, no starter is ruled out,
  Lantern "is set" while a swap waits, one injured player is called healthy, one kickoff window, one best line-up needs a man who has already played, "oldest" roster is the youngest.

## How to continue after an interruption
1. Rebuild the data (above), create the Python environment (`python3 -m venv`, then numpy pandas scipy scikit-learn lightgbm statsmodels
   pyarrow matplotlib lifelines numba), link the data directory to `/home/claude/data` or set `FFCC_DATA`.
2. A workstream is finished when its directory has a `REPORT.md` with a capability table. For every other one, relaunch a specialist with
   `CONTRACTS.md` plus its section in `BRIEFS.md`; they are written to continue existing work, not to start again.
3. Then the seven reviews (`review/REVIEW-BRIEF.md`), the corrections, `python3 research/ffcc-2027/review/collect.py` (defect register and capability index), and the synthesis (`README.md` index, `SUMMARY.md`, `ROADMAP.md`, `HANDOFF.md`, `DEFECTS.md`).
4. Before every push: `bash research/ffcc-2027/review/verify.sh` (safety scan, all tests, app untouched).
5. Real leagues: `git clone https://github.com/dynastyprocess/data-mfl_public` (95 MB, CC0) and `https://github.com/fantasydatapros/best-ball-data-bowl`
   (3 GB, only for draft calibration), then set `FFCC_MFL` and `FFCC_BBM` (defaults in `shared/py/realleagues.py`). Never commit names or ids from them.
