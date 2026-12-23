// Which scoring rules of a league do the engines ignore, and how many points a game is that worth?
//
// The curves in shared/params/base.json were measured with the rules in MEASURED_WITH. The engines read two
// more: points per catch and the tight-end bonus. Any other rule moves one position against another and no
// engine notices. The gate refuses when that is big, or when we cannot say how big it is.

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

// How often it happens per game to a good starter (REAL, results/ranks.json "rules", 2021 to 2025: the best
// 12 QB, 30 RB, 40 WR and 12 TE of each season).
const PER_GAME = {
  pass_att: { QB: 33 },
  pass_cmp: { QB: 22 },
  pass_inc: { QB: 11 },
  pass_yd: { QB: 250 },
  pass_td: { QB: 1.8 },
  pass_int: { QB: 0.65 },
  pass_fd: { QB: 12 },
  pass_sack: { QB: 2.1 },
  rush_att: { QB: 5, RB: 14.4 },
  rush_yd: { QB: 25.5, RB: 64.6, WR: 1.5, TE: 2 },
  rush_td: { QB: 0.29, RB: 0.52 },
  rush_fd: { QB: 2, RB: 3.3 },
  rec_fd: { RB: 0.9, WR: 3.2, TE: 2.6 },
  rec_yd: { RB: 21, WR: 67, TE: 51 },
  rec_td: { RB: 0.13, WR: 0.45, TE: 0.38 },
  bonus_rec_rb: { RB: 2.7 },
  bonus_rec_wr: { WR: 5.1 },
  fum: { QB: 0.44, RB: 0.14, WR: 0.05, TE: 0.04 },
  fum_lost: { QB: 0.17, RB: 0.08, WR: 0.03, TE: 0.02 },
};

// Kickers, defences, special teams, two-point tries, defensive players: no difference between the four
// positions we rank, or too rare to matter.
const HARMLESS = new RegExp(
  '^(fg|xp|def_|pts_allow|yds_allow|sack|int|ff|fum_rec|fum_ret|safe|blk|st_|kr_|pr_' +
    '|tkl|idp_|qb_hit|pass_int_td|(pass|rush|rec)_2pt)',
);

/** { odd: rules we can weigh, unknown: rules we cannot, spread: points a game between the most and the least favoured position } */
export function ignoredRules(scoring) {
  const shift = { QB: 0, RB: 0, WR: 0, TE: 0 },
    odd = [],
    unknown = [];
  for (const key of new Set([...Object.keys(MEASURED_WITH), ...Object.keys(scoring || {})])) {
    const value = Number(scoring?.[key]) || 0,
      more = value - (MEASURED_WITH[key] || 0);
    if (READ_BY_ENGINES.has(key) || HARMLESS.test(key) || Math.abs(more) < 1e-6) continue;
    if (!PER_GAME[key]) {
      unknown.push(`${key} = ${value}`);
      continue;
    }
    for (const [pos, times] of Object.entries(PER_GAME[key])) shift[pos] += more * times;
    odd.push(`${key} = ${value}`);
  }
  return { odd, unknown, spread: Math.max(...Object.values(shift)) - Math.min(...Object.values(shift)) };
}
