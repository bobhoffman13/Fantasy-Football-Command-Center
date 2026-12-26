# Time value of draft picks: what the lab assumes, and what the market says

Sprint 3 item: investigate the time value of picks and the factors around it, with every assumption labelled.
Labels: **REAL** = measured on accepted trades or real leagues; **MARKET** = read off FantasyCalc's public values on one date;
**ASSUMED** = a choice, not measured; **JUDGEMENT** = a cut chosen to give useful lists.

## 1. The market's own discount per year (MARKET, FantasyCalc dynasty values, 12 teams, half PPR, read 2026-12-26)

| Round | 2027 (slot unknown) | 2028 | 2029 | 2028 / 2027 | 2029 / 2028 |
|---|---|---|---|---|---|
| 1st, Superflex | 2,966 | 2,435 | 2,048 | 0.82 | 0.84 |
| 2nd, Superflex | 1,777 | 1,564 | 1,403 | 0.88 | 0.90 |
| 3rd, Superflex | 1,141 | 1,037 | 981 | 0.91 | 0.95 |
| 4th, Superflex | 829 | 823 | 819 | 0.99 | 1.00 |
| 1st, 1QB | 2,803 | 2,302 | 1,936 | 0.82 | 0.84 |

- One year of waiting costs a 1st about 18% of its market value, a 2nd about 12%, a 3rd about 9%, a 4th nothing. This is on FantasyCalc's
  scale, which is not linear in what managers actually pay; on the lab's price curve the ratios differ a little.
- The engine's own measured discount (picks.json `discount.perYear` = 0.8, **REAL**, accepted trades 2019 to 2021, three classes) agrees with
  the market's 0.82 for a 1st. Two independent sources agree on about 0.8 per year for a 1st in mid-winter (see the next point for the draft-time figure, which is lower).
- Right after the NFL Draft a pick of the next year but one is charged far less (`discount.charged`, **REAL**: 0.56 of a known 1st in Superflex,
  0.71 in 1QB). The market's number above is a mid-winter snapshot; the discount grows when the current class becomes known players.

## 2. Unknown slot is not the average of the slots (MARKET)

2027 1st (Early) 5,347, (Mid) 3,520, (Late) 2,772: their average is 3,880, but the plain "2027 1st" is 2,966, below even the Mid. The market
prices a pick of unknown slot about 24% under the average of its possible slots. Possible reasons (not tested): FantasyCalc's plain row may
describe a typical traded pick, which comes more often from a good team; or risk aversion. **What the lab does today:** whenever FantasyCalc gives Early, Mid and Late rows
(2027 only, on this date), the lab prices a pick as a distribution over those three rows, weighted by the projected slot; a pick with no
projection gets equal weights, i.e. the average of the three. Only when one of the three is missing does it use the plain row. So the lab's 2027
1sts sit above FantasyCalc's plain number (measured with these rows: worst team 4,639, middle team 3,908, best team 3,204, against FantasyCalc's
2,966), while 2028 and 2029, which have only plain rows, do not. **Owner decision:** keep pricing 2027 picks from the slot rows (the lab's view:
a projected slot is real information) or follow FantasyCalc's plain row (the market's discount for an unknown slot).
Follow-up (sprint 4): PICK-VALUATION.md explains the gap as far as public data allows and compares four methods; both values are kept.
Since the fix of 2026-12-26 (f086e85) the projection follows team strength (record after 3 games, else roster value), not roster id.

## 3. How well today's strength predicts the slot (REAL for one and two drafts ahead, ASSUMED after)

`slotOutlook.correlation` (3,300 teams in 275 real leagues, 2019 to 2020): 0.44 for the next draft before week 1, 0.30 a year further,
then ASSUMED 0.15 and 0. After week 3 it rises to 0.66, after week 9 to 0.82. A 2029 pick of a strong team today is worth nearly the same as
anyone's 2029 pick: time erases the information about the slot faster than it erases the value.

## 4. What changes the time value for one team (ASSUMED, owner decisions)

- **Team direction** (direction.mjs, sprint 3 labels): the desk's per-point price of next-year value (`perPoint`: win-now 560, in-between 320,
  build 170) and the spend limit (6% / 2% / 0% of next-year value per trade). A contender's pick is worth less *to them* than its market price;
  a rebuilder's line-up points are worth less to them. These are the owner's to set; the lab shows how each label changes them.
- **Roster spot:** a pick costs no roster spot until it becomes a player; a player costs one now. Not priced separately (ASSUMED 0).
- **Class strength:** `classStrength` in picks.json measures only how much classes differ (spread of log class value in mid May, REAL);
  it widens the uncertainty, it is no opinion about a given class. The market's 2027 rows already hold the market's view of the 2027 class;
  the lab adds none of its own (ASSUMED: the market knows the class as well as we do).
- **Outcome and availability:** `outcome` (one-year return of a pick against its slot group, REAL) and `availability` (who is still there at a
  slot, REAL, rookie drafts 2019 to 2021) shape the spread of a pick's value, not its time value.

## 5. What the lab does with this

- With FantasyCalc pick rows (the normal case since `22a0da9`): 2027 picks are priced from FantasyCalc's Early / Mid / Late rows by projected slot
  (section 2), 2028 and 2029 from their own plain rows, so the market's ~0.82 per year between 2028 and 2029 is used directly, not the engine's 0.8.
- Without rows, or for a round FantasyCalc does not price: the pick table and `discount.perYear` 0.8 (REAL) per year, later years ASSUMED.
- The next-year value (B) of a pick moves with its tilt (`trust.picks`), and the slot projection firms up as weeks are played (passed to the pick board since the second review; before that the pre-season 0.44 was used all season).

## 6. Open questions (proposals, not approved work)

1. Read the plain-row gap (section 2) again after the 2027 NFL Draft and in mid-season; if it persists, price "unknown slot" from the plain row
   on purpose and say why.
2. Record the market's per-year ratios at a few dates (a history archive would give this for free; the archive is waiting for the owner).
3. Whether the owner wants a personal discount rate (for example, "I value a 2029 pick at half of a 2027 one") as an override like the direction label.
