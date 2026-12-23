# Resume here

Updated by the PI after every phase. If a session stops, start with this file.

- Branch: `research/ffcc-2027-intelligence-lab`, based on `lead/next` at `14422bf`. Never merge it: a push to `main` publishes the site.
- Pushing this branch triggers no workflow (`check` runs on `main`, `lead/**` and pull requests). Do not open a pull request from it.
- Missing input: `FFCC-2027.md` was referenced as attached but did not arrive (also not in past chats or Drive).
  Product decisions were taken from section 2 of the assignment. Re-check conclusions marked ASSUMED once it is available.
- Raw data: recreate outside the repository with `bash research/ffcc-2027/shared/py/fetch_data.sh` and
  `python3 research/ffcc-2027/shared/py/extract_dp_history.py` (needs a `--filter=blob:none` clone of dynastyprocess/data).

## State
| Workstream | State | Where |
|---|---|---|
| Foundation | done | `shared/`, `CONTRACTS.md` |
| A audit | running | `a-audit/` |
| B valuation | running | `b-valuation/` |
| C picks and rookies | running | `c-picks/` |
| E models | running | `e-models/` |
| J data, M competitors | running | `j-data/`, `m-competitive/` |
| D, F, G, H, I, K, L | not started | |
| Reviews | not started | `review/` |
