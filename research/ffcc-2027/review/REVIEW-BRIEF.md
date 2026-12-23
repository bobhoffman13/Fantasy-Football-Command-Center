# How the lab is reviewed

Written before the results were in. Reviewers wrote none of the work they judge. Their job is to break it, not to polish it.

## Every reviewer
1. Read `CONTRACTS.md`, then the reports in your area. Ignore the authors' confidence.
2. List the claims that would change what the owner does or builds. Rank them by the damage if they were wrong.
3. Reproduce at least three of the most important ones **with your own code or your own route**, not by rerunning the author's script. Rerun the author's
   commands as well: does the report say what the results say?
4. For each claim write: what is claimed and where, your verdict (`confirmed`, `weaker than claimed`, `wrong`, `cannot be checked`), the evidence with a command
   that shows it, how much it matters, and the smallest correction.
5. Say what is missing: the question nobody asked, the test nobody ran.
6. Do not soften. Do not invent problems either: a finding you could not reproduce is labelled a suspicion.

Hunt for: wrong assumptions, arithmetic errors, data leakage, overfitting, misleading benchmarks, false precision, trades nobody would accept, impossible league
situations, needless engineering, weak differentiation, upkeep the owner will not do, recommendations without support.

Output: `review/<number>-<name>.md` (findings table first, at most two pages of text) and scripts in `review/<number>/`. Edit nothing else.

## The seven chairs
| No. | Chair | Reads | Must answer |
|---|---|---|---|
| 1 | Statistics | B, C, E, R, N, H, I | Is every REAL number out of sample, at the right unit (season, league, player), with an honest interval? How many hypotheses were tried, and how many "wins" would chance alone produce? |
| 2 | Football | B, C, D, G, I, F, R | Would an excellent dynasty player follow this advice? Give the ten worst recommendations the engines produce, with inputs. |
| 3 | Software | all modules, A, L | Could the owner's desktop lead maintain it? Correctness of the shared core by independent reimplementation or fuzzing, interfaces, dead weight, integration cost. |
| 4 | Mobile design | K | At the kitchen table with one thumb on a Sunday: what is unclear, slow, ugly, unreadable or fake? Which concept wins and why? |
| 5 | Data and privacy | J, L, R, the public branch | Is anything in the public branch that should not be there? What breaks when a source changes, disappears or lies? Licences and terms. |
| 6 | Cost and complexity | everything | What should be deleted? For each feature: hours to build, hours a year to keep alive, benefit in wins. Which five parts give most of the value? |
| 7 | Does it win? | everything | Follow one season of an owner with and without the product. Add up the measured gains without double counting. What is the honest total in wins and hours? |

## After the reviews
The PI sends each finding to the author. The author fixes it and reruns the tests, or disputes it with evidence. Unsettled points stay visible in
`review/DISAGREEMENTS.md` with both positions and what would settle them. Nothing marked `wrong` may survive in a report, a summary or a prototype.
