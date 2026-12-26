// EXPERIMENT, not used by the app. How a redraft pickup should be judged once more than this week counts.
//
// Today's rule on Home (genWeeklyPickup): add the free player who lifts THIS week's lineup most, if he brings at least
// one projected point (PICKUP_MIN_GAIN), and drop the bench player with the worst season rank. It ignores what the drop
// would have been worth later, what the claim costs (FAAB, waiver priority), the playoff weeks and the end of the season.
//
// This model puts all of it in points, so the ideas can be compared. Every input is something the app has or could have:
//   gainNow        projected points the add brings this week (today's number)
//   add / drop     { weekly: [points per remaining week], startShare: [chance he is in your best lineup that week] }
//                  (from rest-of-season ranks, bye weeks and the schedule; here typed in per scenario)
//   bench          the next-best player who would play in the drop's place on the weeks the drop would have started
//   weeksLeft      remaining weeks of YOUR season (regular season + the playoff weeks you can still reach)
//   playoffWeight  how much a playoff week counts against a regular week (1 = the same). A week in the final is worth more.
//   claim          { kind: 'free' | 'faab' | 'rolling', bid, budget, priorityPoints }
//                  priorityPoints: what your waiver spot is expected to win you later, in points (rolling waivers)
//   weights        optional: per-week weight list (overrides playoffFrom/playoffWeight): 0 for an eliminated team, higher in the final
//   keeper         optional { add, drop }: multi-year points the players carry past this season (dynasty/keeper)
//   noise          how uncertain a one-week projection difference is (points); a gain below it is a coin toss
//
// Result: { net, parts, verdict } where net = gainNow + addLater - dropLater - claimCost, in points.

export function judgePickup(s) {
  const weeks = s.weeksLeft ?? 0;
  const w = (i) => s.weights ? (s.weights[i] ?? 0) : (s.playoffFrom != null && i + 1 >= s.playoffFrom ? (s.playoffWeight ?? 1) : 1); // week i counts from next week
  const later = (p, rep) => {
    let sum = 0;
    for (let i = 0; i < weeks; i++) {
      const pts = p?.weekly?.[i] ?? 0, share = p?.startShare?.[i] ?? 0, alt = rep?.weekly?.[i] ?? 0;
      sum += w(i) * share * Math.max(0, pts - alt);
    }
    return sum;
  };
  const addLater = later(s.add, s.bench);
  const dropLater = later(s.drop, s.bench);
  const c = s.claim || { kind: 'free' };
  const claimCost = c.kind === 'faab' ? (c.budget ? (c.bid / c.budget) * (s.faabPoints ?? 0) : 0)
    : c.kind === 'rolling' ? (c.priorityPoints ?? 0) : 0;
  // keeper/dynasty: multi-year points the add and the drop carry beyond this season (counted once, here, never in the weekly sums)
  const keeper = (s.keeper?.add ?? 0) - (s.keeper?.drop ?? 0);
  const net = s.gainNow + addLater - dropLater - claimCost + keeper;
  const noise = s.noise ?? 1;
  const verdict = net >= noise ? 'add' : net > 0 ? 'close' : 'keep';
  return { net: round(net), parts: { gainNow: round(s.gainNow), addLater: round(addLater), dropLater: round(dropLater), claimCost: round(claimCost), keeper: round(keeper) }, verdict };
}

// Today's rule, for comparison: only this week's gain counts.
export const todaysRule = (s) => (s.gainNow >= 1 ? 'add' : 'keep');

const round = (x) => Math.round(x * 10) / 10;
const flat = (n, pts, share) => ({ weekly: Array(n).fill(pts), startShare: Array(n).fill(share) });

// Invented scenarios. Each shows a case where the right answer is not "one point this week".
export const SCENARIOS = [
  {
    id: 'plain', title: 'Mid-season, the drop is a spare part',
    note: 'The usual case: the drop never starts again. Today\'s rule is right.',
    gainNow: 4, weeksLeft: 8, add: flat(8, 7, 0.2), drop: flat(8, 4, 0.02), bench: flat(8, 6, 1),
  },
  {
    id: 'valuable-bench', title: 'A small gain costs a bench back who will start later',
    note: 'A +1.5 streamer this week for the RB who starts whenever an injury or bye opens a slot. The drop is worth more later than the gain now.',
    gainNow: 1.5, weeksLeft: 8, add: flat(8, 5, 0.05), drop: flat(8, 11, 0.35), bench: flat(8, 7, 1),
  },
  {
    id: 'final-week', title: 'The final: nothing after this week counts',
    note: 'In the last week you can play, every later point is worth nothing: even a half point is worth a move (free agent, nothing to lose).',
    gainNow: 0.6, weeksLeft: 0, add: flat(0, 0, 0), drop: flat(0, 0, 0), bench: flat(0, 0, 0), noise: 0.3,
  },
  {
    id: 'playoffs-ahead', title: 'Week 13: the drop has the good playoff schedule',
    note: 'Two weeks of regular season, then the playoffs counted double. The drop\'s playoff matchups make him a likely starter then.',
    gainNow: 2.5, weeksLeft: 4, playoffFrom: 3, playoffWeight: 2,
    add: flat(4, 6, 0.1), drop: { weekly: [6, 6, 13, 13], startShare: [0, 0, 0.6, 0.6] }, bench: flat(4, 8, 1),
  },
  {
    id: 'rolling-priority', title: 'Rolling waivers: the claim costs your top priority',
    note: 'With rolling waivers a claim sends you to the back. If the top spot is expected to win a much better player later, +2 now is not enough.',
    gainNow: 2, weeksLeft: 8, add: flat(8, 6, 0.1), drop: flat(8, 3, 0), bench: flat(8, 6, 1),
    claim: { kind: 'rolling', priorityPoints: 4 },
  },
  {
    id: 'faab-cheap', title: 'FAAB: a $1 claim is nearly free',
    note: 'A minimum bid costs almost nothing, so the plain rule holds.',
    gainNow: 2, weeksLeft: 8, add: flat(8, 6, 0.1), drop: flat(8, 3, 0), bench: flat(8, 6, 1),
    claim: { kind: 'faab', bid: 1, budget: 100 }, faabPoints: 40,
  },
  {
    id: 'faab-expensive', title: 'FAAB: the add is contested and needs a big bid',
    note: 'A quarter of the budget for two points this week: the budget is worth more later.',
    gainNow: 2, weeksLeft: 8, add: flat(8, 6, 0.1), drop: flat(8, 3, 0), bench: flat(8, 6, 1),
    claim: { kind: 'faab', bid: 25, budget: 100 }, faabPoints: 40,
  },
  {
    id: 'add-keeps-value', title: 'Below one point now, but the add is a real asset',
    note: 'A back who just took over a starting job: +0.7 this week, but he will start most weeks. Today\'s rule never names him.',
    gainNow: 0.7, weeksLeft: 8, add: flat(8, 12, 0.6), drop: flat(8, 4, 0.02), bench: flat(8, 8, 1),
  },
];
