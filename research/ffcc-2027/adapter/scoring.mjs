// What are a league's own scoring rules worth, in points a game?
//
// The curves in shared/params/base.json were measured with the rules in MEASURED_WITH. The engines read two more: points per catch and
// the tight-end bonus. Every other rule is counted here: how often it happens per game to a player of this position who scores x points
// a game, [a, b] for a + b * x (REAL, 2020 to 2025, rules_real.py). Fitted on 2016 to 2020 and tested on 2021 to 2025, the error between
// positions falls from 3.0 to 0.1 points a game when a passing touchdown counts six, from 0.7 to 0.04 when an interception costs two.

const MEASURED_WITH = {
  pass_yd: 0.04,
  pass_td: 4,
  pass_int: -1,
  rush_yd: 0.1,
  rush_td: 6,
  rec_yd: 0.1,
  rec_td: 6,
  fum_lost: -2,
};
const READ_BY_ENGINES = new Set(['rec', 'bonus_rec_te']);

// <table>
const PER_GAME = {
  pass_yd: { QB: [90.2538, 8.0563], RB: [-0.0159, 0.0034], WR: [-0.0206, 0.0152], TE: [-1.0841, 0.2522] },
  pass_td: { QB: [-0.2383, 0.1015], RB: [-0.0016, 0.0003], WR: [0.0001, 0.0002], TE: [-0.0047, 0.0011] },
  pass_int: { QB: [0.699, -0.0018], WR: [0.0002, 0], TE: [-0.0046, 0.001] },
  pass_att: { QB: [19.5771, 0.6997], RB: [-0.0024, 0.0007], WR: [0.0009, 0.0012], TE: [-0.1444, 0.0333] },
  pass_cmp: { QB: [10.8788, 0.5693], RB: [-0.0018, 0.0004], WR: [0.0005, 0.0006], TE: [-0.0922, 0.0213] },
  pass_inc: { QB: [8.6983, 0.1304], RB: [-0.0006, 0.0003], WR: [0.0003, 0.0006], TE: [-0.0523, 0.0121] },
  pass_sack: { QB: [2.3246, -0.0099], RB: [-0.0009, 0.0002], WR: [0.0006, 0.0002], TE: [-0.0109, 0.0028] },
  pass_fd: { QB: [3.9057, 0.4168], RB: [-0.0012, 0.0003], WR: [-0.0004, 0.0006], TE: [-0.0513, 0.0119] },
  pass_cmp_40p: { QB: [0.0466, 0.0246], TE: [-0.0022, 0.0006] },
  pass_2pt: { QB: [0.0491, 0.0014] },
  rush_att: { QB: [0.0584, 0.224], RB: [1.2063, 0.9449], WR: [0.104, 0.0128], TE: [-0.1384, 0.0411] },
  rush_yd: { QB: [-5.647, 1.386], RB: [0.3898, 4.6598], WR: [0.5801, 0.0753], TE: [-0.7757, 0.2122] },
  rush_td: { QB: [-0.1545, 0.0208], RB: [-0.0977, 0.0458], WR: [-0.0043, 0.0018], TE: [-0.0113, 0.0034] },
  rush_fd: { QB: [-0.3465, 0.1028], RB: [0.0905, 0.2369], WR: [0.025, 0.0049], TE: [-0.0511, 0.0156] },
  rush_40p: { QB: [-0.014, 0.0015], RB: [-0.0319, 0.0089], WR: [0.0008, 0.0001], TE: [-0.0024, 0.0006] },
  rush_2pt: { QB: [0.0058, 0.0004], RB: [-0.0061, 0.0019] },
  rec_yd: { QB: [-0.0476, 0.0048], RB: [3.3589, 1.2896], WR: [1.4656, 5.3732], TE: [0.4376, 5.0436] },
  rec_td: { QB: [-0.004, 0.0004], RB: [-0.01, 0.0099], WR: [-0.0587, 0.042], TE: [-0.0065, 0.0396] },
  rec_fd: { QB: [-0.0019, 0.0003], RB: [0.1437, 0.0588], WR: [0.0684, 0.2577], TE: [-0.0253, 0.2666] },
  rec_40p: { RB: [-0.0086, 0.0028], WR: [-0.0165, 0.0167], TE: [-0.0083, 0.0062] },
  rec_2pt: { QB: [-0.003, 0.0002], RB: [0.0015, 0.0002], WR: [0.0048, 0.0011], TE: [-0.0007, 0.0024] },
  fum: { QB: [0.4541, 0.0009], RB: [0.0216, 0.0083], WR: [0.0364, 0.0018], TE: [0.0152, 0.0038] },
  fum_lost: { QB: [0.2195, -0.0017], RB: [0.0096, 0.0047], WR: [0.0116, 0.0016], TE: [0.0073, 0.0023] },
  bonus_pass_yd_300: { QB: [-0.0985, 0.0159] },
  bonus_pass_yd_400: { QB: [-0.0306, 0.0029] },
  bonus_pass_cmp_25: { QB: [-0.0295, 0.0183] },
  bonus_rush_yd_100: { QB: [-0.0148, 0.0013], RB: [-0.0934, 0.0193], TE: [-0.0017, 0.0004] },
  bonus_rush_yd_200: { RB: [-0.0073, 0.0011] },
  bonus_rush_att_20: { RB: [-0.105, 0.0221] },
  bonus_rec_yd_100: { RB: [-0.0042, 0.0008], WR: [-0.1223, 0.0262], TE: [-0.0791, 0.0165] },
  bonus_rec_yd_200: { WR: [-0.0056, 0.0009] },
  bonus_rush_rec_yd_100: { QB: [-0.0148, 0.0013], RB: [-0.1559, 0.035], WR: [-0.1283, 0.0276], TE: [-0.0816, 0.017] },
  bonus_rush_rec_yd_200: { RB: [-0.0166, 0.0024], WR: [-0.0059, 0.0009] },
  bonus_rec_qb: { QB: [0.0029, 0.0005] },
  bonus_fd_qb: { QB: [3.5573, 0.5199] },
  bonus_rec_rb: { RB: [0.5963, 0.1564] },
  bonus_fd_rb: { RB: [0.2341, 0.2957] },
  bonus_rec_wr: { WR: [0.3951, 0.3878] },
  bonus_fd_wr: { WR: [0.0934, 0.2626] },
  bonus_rec_te: { TE: [0.4253, 0.4143] },
  bonus_fd_te: { TE: [-0.0764, 0.2822] },
};
// </table>

// Kickers, defences, special teams, two-point tries, defensive players: no difference between the four
// positions we rank, or too rare to matter.
const HARMLESS = new RegExp(
  '^(fg|xp|def_|pts_allow|yds_allow|sack|int|ff|fum_rec|fum_ret|safe|blk|st_|kr_|pr_' +
    '|tkl|idp_|qb_hit|pass_int_td|(pass|rush|rec)_2pt|bonus_(def|sack|tkl))',
);

// A good starter of each position scores about this much. Only for the sentence that says what the rules do.
const GOOD_STARTER = { QB: 18, RB: 12, WR: 12, TE: 9 };

/**
 * odd: the rules that are counted. unknown: rules nobody has measured, so points cannot be trusted. add(pos, points): what the counted
 * rules bring a player who scores `points` with the rules of the curves. effect: that for a good starter. spread: largest minus smallest effect.
 */
export function houseRules(scoring) {
  const counted = [],
    odd = [],
    unknown = [];
  for (const key of new Set([...Object.keys(MEASURED_WITH), ...Object.keys(scoring || {})])) {
    const value = Number(scoring?.[key]) || 0,
      more = value - (MEASURED_WITH[key] || 0);
    if (READ_BY_ENGINES.has(key) || HARMLESS.test(key) || Math.abs(more) < 1e-4) continue; // Sleeper sends 0.03999999910593033
    if (!PER_GAME[key]) {
      unknown.push(`${key} = ${value}`);
      continue;
    }
    counted.push([more, PER_GAME[key]]);
    odd.push(`${key} = ${Number(value.toFixed(3))}`);
  }
  const add = (pos, points) => counted.reduce((sum, [more, times]) => sum + (times[pos] ? more * Math.max(0, times[pos][0] + times[pos][1] * points) : 0), 0),
    effect = Object.fromEntries(Object.entries(GOOD_STARTER).map(([pos, points]) => [pos, add(pos, points)]));
  return { odd, unknown, add, effect, spread: Math.max(...Object.values(effect)) - Math.min(...Object.values(effect)) };
}
