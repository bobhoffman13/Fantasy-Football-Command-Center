"""S1d: did real managers who traded in the direction of the age or momentum rule come out ahead a year later? (REAL trades)

Usage: python3 -W ignore s1_realtrades.py        -> results/s1_realtrades.json   (about 10 seconds)

What this adds to s1_rules.py: the later values come from the same consensus pages, so this is not a second proof that older players lose value.
It tests the missing piece: at what PRICE real managers let a young player go for an old one. If they charge for youth, the paper gain shrinks.

Design, fixed before the first run
  * one-for-one trades of two ranked players (no picks, no kickers), public dynasty leagues, February 2019 to May 2021 (shared/py/realleagues.py)
  * the young side is the one that receives the younger player for his position. Age does not depend on the values, so noise in the values cannot
    make either side look generous (the orientation trap in CONTRACTS.md)
  * prices: the 1QB page, the only one that covers the whole period. Superflex leagues count only when no quarterback is involved
  * value now = mean of the snapshots in the 24 days after the trade, value later = the same average 12 months on, a player off the list = 0
  * intervals resample the players received and the players given independently (only two full years exist, so years cannot be resampled)
"""
import numpy as np, pandas as pd
from common import *
import realleagues as R
from s1_rules import points_between


def one_for_one():
    t = R.trades()
    t = t[~t.best_ball.fillna(False).astype(bool)].copy()
    n = t.groupby('trade_id').kind.agg(['size', lambda k: (k == 'player').all()])
    t = t[t.trade_id.isin(n.index[(n['size'] == 2) & n.iloc[:, 1]])]
    t = t[t.pos.isin(SKILL) & t.gsis_id.notna()]
    t = t[t.groupby('trade_id').trade_id.transform('size') == 2].sort_values(['trade_id', 'giver'])
    qb = t.groupby('trade_id').pos.transform(lambda p: (p == 'QB').any())
    return t[~(t.sf & qb)].copy()


def attach(t):
    """Value now, value a year later, age and 3-month momentum of every traded player, from the dated 1QB panel."""
    P = price_panel('oneqb')
    dates, col = P['dates'], {k: i for i, k in enumerate(P['keys'])}
    day = pd.DatetimeIndex(t.ts.dt.tz_localize(None) if t.ts.dt.tz is not None else t.ts).normalize()
    i = dates.searchsorted(day, side='right') - 1
    ok = (i >= 0) & t.gsis_id.isin(col).to_numpy()
    t, i, day = t[ok].copy(), i[ok], day[ok]
    fresh = (day - dates[i]).days <= 28
    t, i, day = t[fresh].copy(), i[fresh], day[fresh]
    k = t.gsis_id.map(col).to_numpy()
    j = dates.searchsorted(day + pd.DateOffset(months=12), side='right') - 1
    q = dates.searchsorted(day - pd.DateOffset(months=3), side='right') - 1
    t['v0'], t['v12'] = P['trade'][i, k], P['trade'][j, k]
    lg = lambda v: np.log(v + 100)
    t['mom3'] = np.where((q >= 0) & ((day - dates[np.clip(q, 0, None)]).days <= 120), lg(P['seen'][i, k]) - lg(P['seen'][np.clip(q, 0, None), k]), np.nan)
    t['date'], t['end_12'] = dates[i], pd.DatetimeIndex(P['trade_end'][j])
    b = bio()
    t['age'] = (day - pd.DatetimeIndex(t.gsis_id.map(b.birth))).days / 365.25
    mid = {'QB': 28.5, 'RB': 25.0, 'WR': 26.5, 'TE': 27.0}                                     # rough middle of the ranked players
    t['youth'] = (t.pos.map(mid) - t.age) / t.pos.map({'QB': 5.0, 'RB': 2.0, 'WR': 3.0, 'TE': 3.0})
    t['side'] = [age_group(p, a) if np.isfinite(a) else None for p, a in zip(t.pos, t.age)]
    t['key'] = t.gsis_id
    t['par_12'] = points_between(t.reset_index(drop=True), 12)
    return t


def pairs(t, col):
    """One row per trade: a = the player with the higher signal (the side that follows the rule receives him), b = the other one."""
    t = t[t[col].notna() & t.v0.notna() & t.v12.notna()]
    t = t[t.groupby('trade_id').trade_id.transform('size') == 2].sort_values(['trade_id', col])
    b, a = t.groupby('trade_id').nth(0).set_index('trade_id'), t.groupby('trade_id').nth(1).set_index('trade_id')
    x = a.join(b, lsuffix='_a', rsuffix='_b')
    return x[(x.v0_a > 0) & (x.v0_b > 0) & (x[col + '_a'] > x[col + '_b'])]


def report(x, name):
    x = x.reset_index(drop=True)
    tw = TwoWay(x.gsis_id_b, x.gsis_id_a, n=2000)
    paid, got0, got12, kept12 = x.v0_b.to_numpy(), x.v0_a.to_numpy(), x.v12_a.to_numpy(), x.v12_b.to_numpy()
    g0, g12 = tw.ratio(got0 - paid, paid), tw.ratio(got12 - kept12, paid)
    r = {'trades': len(x), 'players_received': int(x.gsis_id_a.nunique()), 'players_given': int(x.gsis_id_b.nunique()), 'mean_price': float(paid.mean()),
         'consensus_gain_on_the_day': tw.est(g0), 'consensus_gain_after_12_months': tw.est(g12), 'change_over_the_year': tw.est(g12 - g0),
         'share_ahead_on_the_day': tw.est(tw.mean((got0 > paid) * 1.0)), 'share_ahead_after_12_months': tw.est(tw.mean((got12 > kept12) * 1.0)),
         'points_above_replacement_given_up_per_1000_value': tw.est(1000 * tw.ratio(x.par_12_b - x.par_12_a, paid)),
         'by_year': {int(y): {'trades': len(z), 'on_the_day': float((z.v0_a.sum() - z.v0_b.sum()) / z.v0_b.sum()), 'after_12_months': float((z.v12_a.sum() - z.v12_b.sum()) / z.v0_b.sum())}
                     for y, z in x.groupby(x.date_a.dt.year)}}
    f3 = lambda v: f'{v[0]:+.2f} [{v[1]:+.2f},{v[2]:+.2f}]'
    print(f'{name:58s} n {len(x):4d} | on the day {f3(r["consensus_gain_on_the_day"])} | after 12 months {f3(r["consensus_gain_after_12_months"])} | ahead {r["share_ahead_on_the_day"][0]:.2f} -> {f3(r["share_ahead_after_12_months"])} | points given up /1000 {f3(r["points_above_replacement_given_up_per_1000_value"])}')
    return r


def main():
    t = attach(one_for_one())
    out = {'_meta': {'evidence': 'REAL one-for-one trades in public dynasty leagues (one operator, full PPR, paying members), February 2019 to May 2021, source github.com/dynastyprocess/data-mfl_public (CC0)',
                     'gain': 'consensus value received minus given / value given, seen from the side that follows the rule', 'price': '1QB consensus page, 24-day averages',
                     'interval': '95%, players received and players given resampled independently; only two full years, so nothing here speaks for other years',
                     'limits': 'trades that were refused are not in the archive: a rule can look good because only fair offers were accepted'}}
    x = pairs(t, 'youth')
    big = x[(x.v0_a >= 1000) & (x.v0_b >= 1000)]
    S = {'received the younger player, any age gap': x, 'gave an old player, received a young one': x[(x.side_a == 'young') & (x.side_b == 'old')],
         'same, both worth 1000 or more': big[(big.side_a == 'young') & (big.side_b == 'old')],
         'same, equal price on the day (within 15%)': x[(x.side_a == 'young') & (x.side_b == 'old') & ((x.v0_a / x.v0_b - 1).abs() <= .15)],
         'gave an old running back, received a young receiver': x[(x.side_a == 'young') & (x.pos_a == 'WR') & (x.side_b == 'old') & (x.pos_b == 'RB')]}
    # added after s7_rookies.py: a rookie for a veteran in the summer of the rookie year. Were rookies as cheap in real trades as on the page?
    r = t[t.date.dt.month.between(5, 8)].assign(rook=lambda q: (q.gsis_id.map(bio().rookie) == q.date.dt.year) * 1.0)
    z = pairs(r, 'rook')
    S['received a rookie for a veteran, May to August'] = z
    S['same, for a young veteran'] = z[z.side_b == 'young']
    y = pairs(t, 'mom3')
    S['received the player whose price had risen more (3 months)'] = y
    S['same, difference in momentum above 0.3'] = y[y.mom3_a - y.mom3_b > .3]
    S['same, both in the same age group, difference above 0.3'] = y[(y.mom3_a - y.mom3_b > .3) & (y.side_a == y.side_b)]
    for n, z in S.items():
        if len(z) >= 30:
            out[n] = report(z, n)
    save('s1_realtrades.json', out)


if __name__ == '__main__':
    main()
