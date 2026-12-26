# Pickup intelligence (experiment, not in the app)

Status: investigation for the owner, 2026-12-26. Code: `prototypes/pickups/model.mjs`, checked by `test/pickup-model.test.mjs`.
Invented numbers only. Nothing here changes the released Home pickup.

## Today's rule
Home (redraft, current weekly file) names the free player who lifts **this week's** lineup most, if he brings at least
**one projected point**, and drops the bench player with the worst **season rank**. In replayed seasons this was the most
useful weekly job (research: about +0.2 wins per redraft league per season, invented rosters with real points). It ignores:
what the drop is worth later, what the claim costs, the playoff weeks, and the end of the season.

## A model that counts more than this week
Everything in points: `net = gain now + what the add brings later − what the drop would have brought later − claim cost`.
"Later" sums, over your remaining weeks, the chance the player is in your best lineup × his points above the player who would
play instead; playoff weeks can count more. The claim cost is the share of the FAAB budget spent, or the value of your waiver
spot under rolling waivers. A net below the projection noise (about a point) is "close", not a firm add.

## Scenarios where the best answer changes

| Scenario | Today | Model | Why |
|---|---|---|---|
| Mid-season, the drop is a spare part | add | add | The usual case: today's rule is right |
| +1.5 now, but the drop is a bench back who starts whenever a slot opens | add | **keep** | He is worth ~11 points later |
| The final (no later weeks) | keep (+0.6) | **add** | Nothing after this week counts: even half a point is worth a free move |
| Week 13, the drop has the good playoff schedule | add | **keep** | Playoff weeks count double; he is a likely starter then |
| Rolling waivers, the claim costs the top priority | add | **keep** | The top spot is expected to win more later |
| FAAB, a $1 claim | add | add | Nearly free |
| FAAB, contested, 25% of the budget for +2 | add | **keep** | The budget is worth more later |
| +0.7 now, but the add just took over a starting job | keep | **add** | He starts most weeks from now on |

## Is one point the right threshold?
Not as a universal number. One point was the best fixed threshold in the replay (a two-point limit cost a sixth to a third
of the wins), and it is a sound default **when the drop is a spare part and the claim costs nothing**. The threshold should move:
- **lower in the last week you can play** (no future to protect; only the projection noise matters);
- **higher when the drop has later value**, when the claim spends FAAB or a rolling-waiver spot, or before the playoffs;
- **ignored when the add has later value of his own** (a new starter is worth adding even at +0 this week).

## What the app would need
| Input | Source | New provider? |
|---|---|---|
| Drop's and add's later value | season rankings already loaded (rest-of-season rank → start share against your roster depth) | no |
| Bye weeks and playoff schedule | Sleeper's scores list for the coming weeks, the endpoint RC3 already uses | no (same endpoint, more weeks) |
| Waiver type, FAAB budget left | league settings (`waiver_type`, `waiver_budget`, roster `waiver_budget_used`) | no |
| Your waiver position, its worth | roster `waiver_position`; its worth needs an estimate (research: blocked without saved claims) | no, but unvalidated |
| Final week / weeks left | `playoff_week_start`, playoff teams, your standing | no |

## Recommendation
1. Keep the released rule; it is right in the common case.
2. Next small, safe step (a candidate for its own approval): in the **last week you can play**, lower the threshold to half a point,
   and **never drop a bench player whose season rank says he is a likely future starter** for a gain under three points;
   instead say "only if you can spare X". Both use data the app has.
3. FAAB and waiver-priority costs, playoff schedules and the "add has later value" case need validation on replayed seasons first
   (the research harness can do it); they should not ship on these invented scenarios.
