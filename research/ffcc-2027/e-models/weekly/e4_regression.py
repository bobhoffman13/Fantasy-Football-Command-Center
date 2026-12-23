"""E4 (REAL): players far above or below their expected points. Do they come back, how fast, and is it already priced?

Expected points = what an average player scores from the same targets, carries and throws (ffopportunity, half-PPR).
gap = points minus expected points per game so far. Four questions:
  1. How much of the gap is still there in later games?     2. Does it fade slowly or at once?
  3. Does weekly consensus or the rest-of-season expert rank already allow for it?     4. Does the dynasty price move back?
"""
import numpy as np
import pandas as pd
import ffdata as f
import harness as H
import e6_rest_of_season as E6

CUT = 2.5     # "far": at least this many points per game above or below expected


def slope(q, x, y, w=None):
    """Season-by-season slope of y on x with position means removed."""
    out = []
    for _, z in q.groupby('season'):
        g = np.ones(len(z)) if w is None else z[w].to_numpy(float)
        xm = z[x] - z.groupby('pos')[x].transform('mean'); ym = z[y] - z.groupby('pos')[y].transform('mean')
        out.append(float((g * xm * ym).sum() / (g * xm * xm).sum()))
    return H.season_ci(out)


def main():
    d, h, raw = E6.table()
    M = E6.predict(d)
    d['gap'] = d.pts - d.xfp
    d['gap_later'] = d.y - d.yx
    q = d[(d.n >= 3) & (d.season >= 2014)]
    R = {'share_of_gap_that_stays': {**{f'after week {W}': slope(q[q.W == W], 'gap', 'gap_later', 'gy') for W in E6.WEEKS}, **{f'{p}, after week 8': slope(q[(q.W == 8) & (q.pos == p)], 'gap', 'gap_later', 'gy') for p in H.POS}}}
    # speed: gap after week 8 against the gap in each later stretch
    hh = h[(h.season >= 2014)]
    z = q[q.W == 8][['gsis_id', 'season', 'pos', 'gap']]
    R['share_left_by_later_week'] = {}
    for a, b_ in ((9, 9), (10, 11), (12, 14), (15, 17)):
        x = hh[hh.week.between(a, b_)].groupby(['gsis_id', 'season']).fpoe.mean().rename('g').reset_index()
        R['share_left_by_later_week'][f'weeks {a}-{b_}'] = slope(z.merge(x, on=['gsis_id', 'season']), 'gap', 'g')
    # priced by the rest-of-season experts?
    t = q[(q.season >= 2021) & q.experts.notna()].copy()
    t['miss'] = t.y - t.experts
    t['miss'] -= t.groupby(['season', 'pos']).miss.transform('mean')
    R['rest_of_season_experts'] = {'points_missed_per_point_of_gap': slope(t, 'gap', 'miss', 'gy')}
    for nm, k in ((f'{CUT}+ below expected (buy low)', t.gap <= -CUT), (f'{CUT}+ above expected (sell high)', t.gap >= CUT)):
        R['rest_of_season_experts'][nm] = {**H.season_ci(t[k].groupby('season').miss.mean()), 'n': int(k.sum()), 'players': int(t[k].gsis_id.nunique()), 'gap_so_far': float(t.gap[k].mean()), 'gap_later': float(t.gap_later[k].mean())}
    # priced by Sunday-morning consensus?
    e = pd.read_parquet(f'{H.WORK}/e1.parquet')
    e = e[(e.season >= 2021) & e.played & e.after_main & e.cp.notna() & (e.prank_s <= e.pos.map(H.STARTABLE)) & (e.std_n >= 3)].copy()
    e['miss'] = (e.pts - e.cp) - (e.pts - e.cp).groupby([e.season, e.pos]).transform('mean')
    R['weekly_consensus'] = {'points_missed_per_point_of_gap': slope(e, 'std_fpoe', 'miss')}
    for nm, k in ((f'{CUT}+ below expected', e.std_fpoe <= -CUT), (f'{CUT}+ above expected', e.std_fpoe >= CUT)):
        R['weekly_consensus'][nm] = {**H.season_ci(e[k].groupby('season').miss.mean()), 'n': int(k.sum())}
    # does the dynasty price come back? log value change from week W+1 to about eight weeks later and to the next late August
    v = f.sf_values().dropna(subset=['gsis_id']).sort_values('commit_date')
    days = np.array(sorted(v.commit_date.unique()))
    val = {k: x.drop_duplicates('gsis_id').set_index('gsis_id').value_2qb for k, x in v.groupby('commit_date')}
    def at(day):
        i = np.searchsorted(days, np.datetime64(day), side='right') - 1
        return val[pd.Timestamp(days[i])] if i >= 0 and (np.datetime64(day) - days[i]) <= np.timedelta64(21, 'D') else None
    g = raw['games']; start = g.groupby(['season', 'week']).gameday.min()
    rows = []
    for (s, W), x in q[(q.season >= 2021)].groupby(['season', 'W']):
        d0 = start[(s, W + 1)] + pd.Timedelta(days=1); v0 = at(d0)
        late = at(d0 + pd.Timedelta(days=21)) if d0 + pd.Timedelta(days=21) <= pd.Timestamp('2026-12-19') else None
        for nm, v0, d1 in (('8 weeks later', v0, d0 + pd.Timedelta(days=56)), ('next August', v0, pd.Timestamp(f'{s + 1}-08-28')), ('weeks 4 to 8 after', late, d0 + pd.Timedelta(days=56))):
            v1 = at(d1) if d1 <= pd.Timestamp('2026-12-19') else None
            if v0 is None or v1 is None:
                continue
            y = x.assign(v0=x.gsis_id.map(v0), v1=x.gsis_id.map(v1).fillna(20.0), to=nm).dropna(subset=['v0'])
            rows.append(y[y.v0 >= 300])
    r = pd.concat(rows, ignore_index=True)
    r['chg'] = np.log(r.v1.clip(lower=20) / r.v0)
    r['band'] = pd.qcut(np.log(r.v0), 5, labels=False)
    r['chg'] -= r.groupby(['season', 'W', 'to', 'band']).chg.transform('mean')
    R['dynasty_price'] = {k: {'log_change_per_point_of_gap': slope(x, 'gap', 'chg'), 'buy_low_log_change': {**H.season_ci(x[x.gap <= -CUT].groupby('season').chg.mean()), 'n': int((x.gap <= -CUT).sum())},
                              'sell_high_log_change': {**H.season_ci(x[x.gap >= CUT].groupby('season').chg.mean()), 'n': int((x.gap >= CUT).sum())}} for k, x in r.groupby('to')}
    # Robustness: outliers capped, same position, price band and age; points and usage side by side; only valuable players
    r['chg_cap'] = np.log(r.v1.clip(lower=20) / r.v0).clip(-1, 1)
    bio = raw['players'].set_index('gsis_id')
    r['age'] = (pd.to_datetime(r.season.astype(str) + '-10-15') - pd.to_datetime(r.gsis_id.map(bio.birth_date), errors='coerce')).dt.days / 365.25
    r['cell'] = r.season.astype(str) + r.W.astype(str) + r.pos + r.band.astype(str)
    def controlled(x):
        out = []
        for _, z in x.dropna(subset=['age']).groupby('season'):
            w = lambda c: (c - c.groupby(z.cell).transform('mean')).to_numpy(float)
            X = np.column_stack([w(z.pts), w(z.xfp), w(z.prior), w(z.age), w(z.age ** 2)])
            out.append(np.linalg.lstsq(X, w(z.chg_cap), rcond=None)[0][:3])
        out = np.array(out)
        return {'per_point_scored_per_game': H.season_ci(out[:, 0]), 'per_expected_point_per_game': H.season_ci(out[:, 1]), 'per_preseason_point': H.season_ci(out[:, 2]), 'n': int(len(x))}
    R['dynasty_price_controlled'] = {k: {'all': controlled(x), 'value_1500_and_more': controlled(x[x.v0 >= 1500])} for k, x in r.groupby('to')}
    # Does the price really react too slowly? Test on points instead of prices: at equal price now, who scores more NEXT season?
    nx = h[h.week <= 17].groupby(['gsis_id', 'season']).pts.sum() / h[h.week <= 17].groupby('season').week.nunique()          # per week, missed games count 0
    x = r[(r.to == '8 weeks later') & (r.season <= 2025)].copy()
    x['next'] = [nx.get((g_, s_ + 1), 0.0) for g_, s_ in zip(x.gsis_id, x.season)]
    def ahead(x):
        out = []
        for _, z in x.dropna(subset=['age']).groupby('season'):
            w = lambda c: (c - c.groupby(z.cell).transform('mean')).to_numpy(float)
            lv = np.log(z.v0)
            X = np.column_stack([w(z.pts), w(z.xfp), w(z.prior), w(z.age), w(z.age ** 2), w(lv)])
            out.append(np.linalg.lstsq(X, w(z.next), rcond=None)[0][:3])
        out = np.array(out)
        return {'per_point_scored_per_game': H.season_ci(out[:, 0]), 'per_expected_point_per_game': H.season_ci(out[:, 1]), 'per_preseason_point': H.season_ci(out[:, 2]), 'n': int(len(x))}
    R['next_season_points_at_equal_price'] = {'all': ahead(x), 'value_1500_and_more': ahead(x[x.v0 >= 1500]), **{p: ahead(x[x.pos == p]) for p in H.POS}}
    R['params'] = {'shareOfGapThatStays': {p: R['share_of_gap_that_stays'][f'{p}, after week 8']['mean'] for p in H.POS}, 'pricedByExperts': True, 'dynastyLogPriceChangeIn8WeeksPerPointScored': R['dynasty_price_controlled']['8 weeks later']['all']['per_point_scored_per_game']['mean'], 'label': 'REAL, 2014-2026; expert tests 2021-2026'}
    H.save('e4_regression', R, {'label': 'REAL', 'gap': 'points minus expected points per game so far, 3+ games', 'intervals': '95% t interval over seasons', 'dynasty': 'superflex consensus value, not trades'})
    f3 = lambda c: f"{c['mean']:+.3f} [{c['lo']:+.3f},{c['hi']:+.3f}] {c['positive_seasons']}/{c['seasons']}" + (f" n {c['n']}" if 'n' in c else '')
    for k in ('share_of_gap_that_stays', 'share_left_by_later_week', 'rest_of_season_experts', 'weekly_consensus'):
        print(k); [print('   ', a, f3(c)) for a, c in R[k].items()]
    for k, c in R['dynasty_price'].items():
        print('dynasty', k, {a: f3(x) for a, x in c.items()})
    for k, c in R['next_season_points_at_equal_price'].items():
        print('next season at equal price', k, c['n'], {m: f3(z) for m, z in c.items() if m != 'n'})
    for k, c in R['dynasty_price_controlled'].items():
        for a, x in c.items():
            print('dynasty controlled', k, a, x['n'], {m: f3(z) for m, z in x.items() if m != 'n'})


if __name__ == '__main__':
    main()
