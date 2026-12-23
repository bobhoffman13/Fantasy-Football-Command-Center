// Research only: the exact plan for several claims on one roster spot, and the worth of money. Tested in bids.test.mjs, used by exp/bids.mjs.
// It does not beat the rule in bids.mjs, so it does not belong in the app.
/** Points the money can still buy from week w on: table[w - 1] holds the values for 0, 10, ... 100% of the budget. */
export function moneyWorth(week, budget, table) {
  if (week > table.length) return 0;
  const row = table[Math.max(0, week - 1)], x = Math.min(100, Math.max(0, budget)) / 10, i = Math.min(9, Math.floor(x));
  return row[i] + (x - i) * (row[i + 1] - row[i]);
}

/** Several wanted players, ONE roster spot: the best set of bids, exact if the chances are independent. options: [{id, worth, chance(bid)}].
 *  The bids also fix the order: whoever you want first needs the highest bid (or an equal one, placed first). cost(x) = worth of the money. */
export function planClaims(options, { budget, cost = () => 0 }) {
  const n = options.length, B = Math.floor(budget), full = (1 << n) - 1;
  let prev = new Float64Array(full + 1);                    // best value with bids below the current one, for every set of players not yet claimed
  const pick = [];
  for (let b = 0; b <= B; b++) {
    const cur = new Float64Array(full + 1), ch = new Int8Array(full + 1).fill(-1), paid = cost(b), p = options.map((o) => o.chance(b));
    for (let S = 1; S <= full; S++) {
      cur[S] = prev[S];
      for (let i = 0; i < n; i++) if (S >> i & 1) { const v = p[i] * (options[i].worth - paid) + (1 - p[i]) * cur[S & ~(1 << i)]; if (v > cur[S] + 1e-12) { cur[S] = v; ch[S] = i; } }
    }
    pick.push(ch); prev = cur;
  }
  const claims = [];
  for (let b = B, S = full; b >= 0 && S;) { const i = pick[b][S]; if (i < 0) b--; else { claims.push({ id: options[i].id, bid: b }); S &= ~(1 << i); } }
  return { claims, value: prev[full] };
}
