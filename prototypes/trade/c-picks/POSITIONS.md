# Pick positions: where will each pick be selected, and how sure are we?

Module `positions.mjs` (pure, no network, no file access), tests `positions.test.mjs`, demonstration `demo/index.html` (invented data, review only).
Built on the owner's 2026-12-27 approval: reuse the read-only Sleeper draft data already in the app, keep confirmed, configured, projected and unknown apart.
Values use B as the main figure, A beside it, D as negotiation range, C experimental (`PICK-VALUATION.md`).

Try it: `python3 -m http.server 8080` from the repository root, then open `/prototypes/trade/c-picks/demo/index.html`.
Test: `node --test --test-timeout=60000 prototypes/trade/c-picks/positions.test.mjs`.

## The four statuses (strongest first)

| Status | Meaning | Where it comes from |
|---|---|---|
| confirmed | Sleeper itself lists the slot | the draft object's `slot_to_roster_id` (or `draft_order` mapped through the rosters). `draft_order` null or missing is not confirmed. If the draft is still `pre_draft`, the pick carries "the commissioner can still change it" |
| configured | a slot the owner typed into the per-league `config.overrides` | beats a projection, loses to confirmed. If it contradicts a confirmed slot the pick says so (`flags.conflict`); Sleeper's slot is the one shown |
| projected | worked out from results | finished regular season: exact except ties and playoff teams; unfinished: a distribution from the existing forecast (`slotDistribution` through `createPicks`) with a most likely slot and a 10 to 90 percent range |
| unknown | no basis | no draft order, no note and no results to use (no games played, records missing, Max PF missing under the Max PF rule, an auction draft, or a draft more than `projectAhead` = 1 seasons after the next). No slot is invented |

Every pick also has `why` (one sentence), `inputs` (what was used, so the answer can be reproduced) and the original owner and the holder. A traded pick's slot always follows the ORIGINAL roster.

## What the module reads

League (`season`, `status`, `total_rosters`, `settings.playoff_teams`, `playoff_week_start`), rosters (`settings.wins/losses/ties/fpts/ppts` and the `_decimal` parts), full draft objects (`season`, `status`, `type`, `settings.rounds`, `draft_order`, `slot_to_roster_id`), traded-pick rows `{season, round, roster_id, previous_owner_id, owner_id}`, and optionally a winners bracket. Nothing else, and no new request. Several rows for one pick are followed as a chain from the original owner; duplicates are counted once; a chain that cannot be followed without guessing is reported and gives no holder. Ties on record are broken by points for, then marked tied with a range (never by roster id). A tie exactly at the playoff line is marked as such.

## What it cannot know

- Who the commissioner will put where before the draft is set, or whether a lottery or a manual order is used.
- The playoff order without the bracket: playoff teams are placed by record as "most likely", with the whole playoff block as range.
- Anything about a draft two or more seasons after the next: shown as unknown. One season further is a weak forecast and says so.
- Whether `winners_bracket` rows look as assumed (see below); the app does not fetch them today.

## Rules we need from the owner, per league

Each is a question the Sleeper data cannot answer. Until answered the module uses the assumption and says "assumed" on the pick.

1. **How are teams that missed the playoffs ordered?** By reverse standings or by reverse Max PF (best possible line-up points)? Assumed: reverse standings. Changes: which team picks first among the non-playoff teams, and how early the forecast settles (Max PF predicts the order better).
2. **How are playoff teams ordered?** By playoff finish (champion last), or by record? Assumed: finish when the bracket is known, otherwise record with a range. Changes: slots 7 to 12 of a 12-team league.
3. **Lottery or manual order?** Is the order set by the commissioner by hand, a lottery, or the rule above? Assumed: the rule above until Sleeper shows an order. Changes: a lottery makes every projected slot of the lottery teams a range, not one slot.
4. **Linear or snake rookie rounds?** Assumed: linear (the usual rookie format) unless the draft object says otherwise. Changes: prices by place in round, round 2 onwards.
5. **Consolation or "toilet bowl" brackets.** Does a consolation bracket move any non-playoff team's slot? Assumed: no. Changes: the order of the non-playoff block.
6. **Divisions or other seeding rules.** Does a division winner make the playoffs ahead of a better record? Assumed: playoff teams are the best records, then points for. Changes: who is a playoff team near the line.
7. **Tie-breaks for the draft order.** Points for, then a coin flip? Assumed: points for, then the commissioner. Changes: tied teams are shown as a range.
8. **Number of rookie rounds** when neither the draft nor the league settings say. Assumed: 4, shown as assumed.
9. **Which season the order depends on** after the league renews for a new year. Assumed: the rosters given are those of the season that decides the next draft.

## Assumptions about Sleeper's data that this repository does not verify

`league.status` values and `settings.playoff_teams` / `playoff_week_start`; `slot_to_roster_id` keys are slots and values are roster ids; `draft.type` is `snake`, `linear` or `auction`; a traded pick appears as one row per pick (several rows are handled as a chain); the winners bracket row shape `{r, t1, t2, w, l, p}`; `draft.settings.reversal_round` (third-round reversal) is not read.

## Personal factors

0.85 (contend) and 1.15 (build) multiply D into a "personal" figure. They are judgement, experimental, and configurable (`valuePositions(..., { utility })`; the demo has two input fields).
