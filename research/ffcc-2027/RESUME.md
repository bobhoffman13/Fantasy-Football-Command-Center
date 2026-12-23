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

## State (2026-12-23 11:35 UTC)
| Workstream | State | Where |
|---|---|---|
| Foundation, data rebuild, real-league loader | done | `shared/`, `CONTRACTS.md`, `BRIEFS.md` |
| A audit | **done**. One merged repair set, corrected in three rounds, tried step by step on `main` and `lead/next` (every test passes after each step) | `a-audit/combined/README.md`, `DEFECTS.md` |
| B valuation, C picks, D trades | **done**, corrected after the statistics and the software review; D's experiments repeated with the corrected engines | `b-valuation/`, `c-picks/`, `d-trades/` |
| Bridge from the app's data to the engines | **done**, 60 tests; never saw a real answer from Sleeper | `adapter/` |
| E models, R real leagues, N accountability, G draft, H opponents, J data, L architecture, M competitors | **done** | their directories |
| F several seasons, I weekly decisions | **done** | `f-seasons/`, `i-weekly/` |
| K three designs and gallery | Sample league rebuilt (`k-ux/shared/make-demo.mjs`, ten tests). **Next: revision by the three authors** (`k-ux/REVISION.md`). Until then `index.html` of each design still shows the old sample data and the tests of the three designs fail with the new one. Then pictures and videos (`node k-ux/gallery/shoot.mjs`), `gallery/build.mjs`, `check.mjs`, publish | `k-ux/` |
| Reviews | 1, 3, 4, 5 done and built in, see `review/DISAGREEMENTS.md`. **Open: 2 football, 6 cost and complexity, 7 does it win** | `review/` |
| Roadmap, handoff | written; adapt after reviews 2, 6, 7 | `ROADMAP.md`, `HANDOFF.md` |
| Summary | **next** | `SUMMARY.md` |

Known and open:
- Nothing has run on a real iPhone or against the real Sleeper (its address is blocked in this environment).
- The checksum of a rankings file is not compared in the repaired app, only its number of rows.
- The engines ignore scoring rules they do not know (six points per passing touchdown, bonuses for backs); `adapter/check()` names them.
- App, `js/api/fantasycalc.js:71` still throws the pick rows away.

## How to continue after an interruption
1. Rebuild the data (above), create the Python environment (`python3 -m venv`, then numpy pandas scipy scikit-learn lightgbm statsmodels
   pyarrow matplotlib lifelines numba), link the data directory to `/home/claude/data` or set `FFCC_DATA`.
2. A workstream is finished when its directory has a `REPORT.md` with a capability table. For every other one, relaunch a specialist with
   `CONTRACTS.md` plus its section in `BRIEFS.md`; they are written to continue existing work, not to start again.
3. Then the seven reviews (`review/REVIEW-BRIEF.md`), the corrections, `python3 research/ffcc-2027/review/collect.py` (defect register and capability index), and the synthesis (`README.md` index, `SUMMARY.md`, `ROADMAP.md`, `HANDOFF.md`, `DEFECTS.md`).
4. Before every push: `bash research/ffcc-2027/review/verify.sh` (safety scan, all tests, app untouched).
5. Real leagues: `git clone https://github.com/dynastyprocess/data-mfl_public` (95 MB, CC0) and `https://github.com/fantasydatapros/best-ball-data-bowl`
   (3 GB, only for draft calibration), then set `FFCC_MFL` and `FFCC_BBM` (defaults in `shared/py/realleagues.py`). Never commit names or ids from them.
