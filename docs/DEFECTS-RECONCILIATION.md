# Defect reconciliation (the 21 "todo" tests of test/audit/defect.mjs)

Method: every id was run with OPEN emptied. All 21 failed as described (none already repaired, none failing differently).
Classes: (b) real defect, small safe repair, done; (c) needs an owner decision or is large, left open; (d) the assertion is at the wrong layer.
Tests before: 585 tests, 564 pass, 0 fail, 21 todo. After: 585 tests, 577 pass, 0 fail, 8 todo. Smoke test (`npm run test:smoke`): 2 of 2 pass.
Pickup logic was not touched. Waiver alerts stay unscheduled and no notification was sent (tests use a pretend network).

| Id | Title | Today (before) | Class | Done / decision needed | Commit |
|---|---|---|---|---|---|
| A3-18 | Refused push marked as sent | Alert lost for good | b | Only a delivered push is marked sent; retried next run | fc1aeeb |
| A3-19 | One failing league stops the rest | Later leagues skipped, sent alerts repeat | b | Each league isolated, state saved, exit code 1 if any failed | fc1aeeb |
| A3-20 | Public log names leagues, ranks, targets | Log full of private names | b | Log carries counts only | fc1aeeb |
| A3-21 | First run floods | 41 pushes, target twice | b | Max 5 pushes per league and run (4 + one summary); a watched player gets one alert. Review fixes: Target Alerts are never capped away (they come first and always get their own push; the cap only limits ranked free agents); a failing league or refused push exits 0 with a `::warning::` line (counts only), because the workflow's actions/cache keeps the state only after a successful job User notices: fewer pushes. The cap of 5 is a tunable constant (MAX_PUSHES) | fc1aeeb |
| A3-34b | Silent network waits for ever | No answer | b | After 5 s the saved copy answers (no copy: keeps waiting) | 7f2a0d4 |
| A3-36 | Only 1 module saved on first visit | Blank first offline start | b | sw.js saves every js file, CSS, manifest on install (list must follow new files; the test fails if one is missing) | 7f2a0d4 |
| A3-37 | "Always fresh" served from browser copy | 10-minute-old files | b | fetch with cache: 'no-cache' | 7f2a0d4 |
| A3-35 | Restart offline: no leagues/rosters/users | Offline error | b | These four answers also saved on the phone (max 7 days) and used when Sleeper cannot be reached | 348c04c |
| A3-13 | Activity checked every 10 min | Every second check read the cache | b | Transactions cache 4 min (below the 5-min poll). Up to twice the transaction requests | 348c04c |
| A3-10 | Two windows overwrite each other | Last save wins | b | A save writes only what that window changed, over the saved copy. Restore and wipe still replace everything | a2f0c3d |
| A3-45 | Setup fields unnamed | 5+ unnamed | b | aria-labels (Setup, league picker, pushover keys, thresholds) | 2214cab |
| A3-55 | "-7.0 more projected points" for an Out starter | Negative gain text | b | Says the benched player cannot play (Out, bye, IR); never a negative "more" | 42d2dfa |
| A2-50 | Startup draft uses rookie-pick trades | Wrong owners on board | b | League trade list only used when the draft is rookies-only (or type unknown). Judgement: a league that runs a yearly all-player (type 0) rookie draft and whose draft endpoint omits trades loses those trades from the board | ba713b7 |
| A3-17 | Config exported before players load | Test: no rankings, no `warning` on the league | d | Already repaired at another layer: buildAlertConfig sets `playersLoaded:false` and the Waivers screen refuses to export with a toast. The test checks the wrong layer. Corrected assertion: `early.playersLoaded` is false before and true after loading (and `readyConfig()` returns null before). Left open, as instructed | none |
| A2-08 | Redraft uses dynasty Lifetime Value | 21-year-old backup shown as upgrade | c | Decide what a redraft league's trade values are (this season's rank/projection) or just a visible "dynasty values" notice. Recommend: season-based value for redraft; belongs to the dynasty/valuation work | none |
| A2-19 | 5 bench players "buy" a superstar | +1,000 net value, no roster-spot cost | c | Decide the consolidation rule (value tax per extra roster spot, or block above N players). Recommend: tax each spare roster spot at the replacement value | none |
| A2-20 | Superflex: trade away both QBs without warning | No lineup warning | c | Decide whether to warn or exclude offers that empty a starting slot. Recommend: warn first, exclude when a required slot has no replacement | none |
| A2-21 | Superflex file on a 1QB league | Every QB looks like a bargain, no warning | c | Needs a format tag stored with each rankings profile (new data) and a mismatch warning. Recommend: add the tag | none |
| A2-26 | First "fair upgrade" is the most lopsided | Biggest gain first | c | Decide the order: closest-to-fair first, or show what the other manager gives up. Recommend: sort by fairness, show the other side's change | none |
| A2-27 | Buy-low/sell-high tips are deep-bench players | Stars' real gaps not shown | c | Decide the ranking of tips (weight by value gap and roster impact). Recommend: gap times value, minimum value floor | none |
| A2-28 | Targets: same player to three managers; sole QB | No alternative or warning | c | Decide: one offer per player, and a flag when the offered player is a position's only starter. Recommend yes to both | none |

Sprint 5 part C (dynasty GM experience: market price vs personal value, acquisition ceiling, selling floor, legal roster consequences) covers these seven; fixing them one by one first would be rework.

## Review fixes (second round)

| Finding | Fix | Commit | Test |
|---|---|---|---|
| Alert run failed on one failing league or push, so actions/cache did not save the state and sent alerts repeated | Exit 0, state saved, `::warning::` with counts only. A failing league is visible as a warning in the run log | 060f9c3 | companion: "one league fails and one push is refused: the run still exits 0, keeps the state..." |
| Service worker 5 s fallback per module could mix versions | Only the page (navigate) races the timeout. A page answered from the saved copy gets its modules from it; other modules wait for the network and use the saved copy only when it fails. A3-34b now requests the page (the assertion's intent: the app does not hang) | fd1d6c6 | static: "a page answered from the saved copy gets its modules from the saved copy..." and "...waits for the network for its modules" |
| Draft: league pick trades skipped for every non rookies-only draft | Skipped only for the startup draft of a new dynasty league (`settings.type === 2`, no `previous_league_id`, not rookies-only) | a447c5b | draft: "an all-player yearly draft in an existing dynasty league still shows the league's pick trades" |
| A watched target above the cap fell into the summary | Chosen: targets do not count against the cap and are never summarised; ranked free agents get what is left of the 5 (at least one summary push) | b228ce8 | companion: "more watched targets than the push cap..." |
| Lineup said "cannot play (Questionable (sat))" | Own wording: he can play, the risk setting sits him | 30ccde1 | lineup-text: "a Questionable starter sat by the risk setting..." |

Proposal, not done (the workflow was not edited): if the state should survive even a failed job, split actions/cache into restore and a separate save step with `if: always()`. With the exit-0 fix this is not needed for league or push failures.

## Known limits (left alone)

- Merge-on-save of settings is one level deep: lists and nested maps below the first level are still last-write-wins, and there is no storage listener, so another window's change shows only after a reload.
- On a Sleeper error while online, saved rosters up to 7 days old are returned, and only Home shows their age.
- A push that Pushover accepted but whose answer was lost can be sent twice.
- Older Actions run logs (before this fix) still contain names.
