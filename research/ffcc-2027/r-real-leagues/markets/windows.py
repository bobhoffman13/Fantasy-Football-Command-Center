"""Does an injury open a trade window? The football review wants a line every Monday: which rival has just lost a starter, and who on my bench would fill the hole.
That is only worth building if such a rival really trades more, buys that position, and pays more for it. REAL, described: dynasty leagues of 2019 and 2020.

Fixed before the first look
  lost      a player who started for this team in at least two of its last three weeks, the last one included, who played then, and who is known to be out this week
            (reserve list, out, doubtful) and does not play. "Good" = by season average so far among the first 24 QB, 30 RB, 36 WR, 12 TE.
  window    from the Monday after his last game, 14 days. Weeks 2 to 10, because many leagues close their market after that.
  compared  with the teams of the same league, week and half of the table that lost no good starter that week.
  placebo   the 14 days that ended on the Sunday morning before that last game. Teams that trade more anyway would show up there too.
  interval  NFL player and league are resampled together: one torn knee hits hundreds of leagues at once.
Run: python windows.py   (after build.py and outcomes.py here and behaviour/build.py; about 3 minutes; `prices` runs only the second half)   -> results/windows.json"""
import json
import numpy as np, pandas as pd
import common as c

POS = {0: 'QB', 1: 'RB', 2: 'WR', 3: 'TE'}; TOP = {'QB': 24, 'RB': 30, 'WR': 36, 'TE': 12}; MONDAY1 = {2019: '2019-09-09 09:00', 2020: '2020-09-14 09:00'}  # first Monday after week 1, UTC
DAY = pd.Timedelta(days=1)


def lost_starters(y):
    d = pd.read_parquet(f'/tmp/behaviour/pw_{y}.parquet', columns=['lg', 'week', 'fr', 'pid', 'pos', 'started', 'score', 'gsis', 'why', 'nv', 'kout']); d = d[d.pos.isin(POS)]; d['pos'] = d.pos.map(POS)
    d['played'] = d.score.notna(); d = d.sort_values(['lg', 'fr', 'pid', 'week']); g = d.groupby(['lg', 'fr', 'pid'], sort=False)
    for k in (1, 2, 3):
        same = g.week.shift(k).eq(d.week - k); d[f's{k}'] = (g.started.shift(k).fillna(False).astype(bool) & same); d[f'p{k}'] = (g.played.shift(k).fillna(False).astype(bool) & same)
    d['rk'] = d.drop_duplicates(['week', 'pos', 'gsis']).groupby(['week', 'pos']).nv.rank(ascending=False); d['rk'] = d.groupby(['week', 'pos', 'gsis']).rk.transform('max')
    out = d.why.isin(['reserve or cut', 'out or doubtful']) & ~d.played; d['lost'] = out & d.s1 & d.p1 & (d.s2 | d.s3); d['good'] = d.lost & (d.rk <= d.pos.map(TOP))
    d['long'] = d.good & d.why.eq('reserve or cut'); return d[d.week.between(2, 10)]


def table(y):
    d = lost_starters(y); tw = pd.read_parquet(f'/tmp/behaviour/tw_{y}.parquet', columns=['lg', 'week', 'fr', 'A']).sort_values(['lg', 'fr', 'week'])
    tw['sofar'] = tw.groupby(['lg', 'fr']).A.transform(lambda s: s.shift().expanding().mean()); tw = tw[tw.week.between(2, 10)]; tw['top'] = tw.groupby(['lg', 'week']).sofar.rank(pct=True, ascending=False) <= 0.5
    any_good = d[d.good].groupby(['lg', 'week', 'fr']).size(); tw['hit'] = pd.MultiIndex.from_frame(tw[['lg', 'week', 'fr']]).isin(any_good.index); tw['monday'] = pd.Timestamp(MONDAY1[y]) + (tw.week - 2) * 7 * DAY
    a = pd.read_parquet(c.TMP / 'assets.parquet', columns=['trade_id', 'league_id', 'day', 'giver', 'receiver', 'cls', 'pos', 'gsis_id']); a = a[(a.day >= f'{y}-08-20') & (a.day < f'{y}-12-31')]; a['fr'] = a.receiver.astype(int); a['from'] = a.giver.astype(int)
    deals = pd.concat([a[['trade_id', 'league_id', 'day', 'fr']], a[['trade_id', 'league_id', 'day', 'from']].rename(columns={'from': 'fr'})]).drop_duplicates(); inn = a[a.cls.eq('player')][['trade_id', 'league_id', 'day', 'fr', 'pos', 'gsis_id']]
    traded = tw.lg.isin(set(a.league_id)); tw = tw[traded]  # leagues without a single trade cannot show anything
    def within(x, start, stop, name):
        m = tw[['lg', 'week', 'fr', 'monday']].merge(x.rename(columns={'league_id': 'lg'}), on=['lg', 'fr']); m = m[(m.day >= m.monday + start) & (m.day < m.monday + stop)]; return m
    for name, (lo, hi) in {'after': (0 * DAY, 14 * DAY), 'before': (-15.8 * DAY, -1.8 * DAY)}.items():
        tw = tw.merge(within(deals, lo, hi, name).groupby(['lg', 'week', 'fr']).trade_id.nunique().rename(f'{name}_any').reset_index(), how='left', on=['lg', 'week', 'fr'])
        b = within(inn, lo, hi, name).groupby(['lg', 'week', 'fr', 'pos']).trade_id.nunique().unstack('pos').reindex(columns=list(TOP)).add_prefix(f'{name}_'); tw = tw.merge(b.reset_index(), how='left', on=['lg', 'week', 'fr'])
    f = [k for k in tw.columns if k.startswith(('after_', 'before_'))]; tw[f] = (tw[f].fillna(0) > 0).astype(float); tw['year'] = y
    e = d[d.good][['lg', 'week', 'fr', 'pos', 'gsis', 'long', 'rk']].merge(tw, on=['lg', 'week', 'fr']); return e, tw


def main():
    E, T = zip(*(table(y) for y in (2019, 2020))); e, t = pd.concat(E, ignore_index=True), pd.concat(T, ignore_index=True); key = ['year', 'lg', 'week', 'top']; free = t[~t.hit]; f = [k for k in t.columns if k.startswith(('after_', 'before_'))]
    base = free.groupby(key)[f].mean().add_prefix('c_'); e = e.merge(base.reset_index(), on=key, how='inner'); e['event'] = e.gsis + e.week.astype(str) + e.year.astype(str); e['league'] = e.lg.astype(str) + e.year.astype(str)
    for w in ('after', 'before'):
        e[f'{w}_same'] = [r[f'{w}_{p}'] for p, r in zip(e.pos, e[[f'{w}_{q}' for q in TOP]].to_dict('records'))]; e[f'c_{w}_same'] = [r[f'c_{w}_{p}'] for p, r in zip(e.pos, e[[f'c_{w}_{q}' for q in TOP]].to_dict('records'))]
    def line(x):
        if len(x) < 40: return {'lost starters': len(x)}
        o = {'lost starters': int(len(x)), 'NFL players': int(x.event.nunique()), 'leagues': int(x.league.nunique())}
        for name, k in {'trades at all within 14 days': 'any', 'gets a player of that position': 'same'}.items():
            for w, l in {'after': '', 'before': ', placebo before'}.items():
                a, b = x[f'{w}_{k}'].to_numpy(), x[f'c_{w}_{k}'].to_numpy(); ci = c.multiway_ci(lambda v: np.average(a - b, weights=v), [x.event, x.league], B=1000); o[name + l] = {'he': round(100 * a.mean(), 1), 'others': round(100 * b.mean(), 1), 'difference': [round(100 * v, 1) for v in ((a - b).mean(), *ci)]}
        return o
    out = {'all good starters': line(e), 'on the reserve list, so for longer': line(e[e.long]), 'top half of the table': line(e[e.top]), 'bottom half': line(e[~e.top]), 'top half and for longer': line(e[e.top & e.long]), 'by position': {p: line(e[e.pos.eq(p)]) for p in TOP}, 'by season': {str(y): line(e[e.year.eq(y)]) for y in (2019, 2020)}}
    c.save('windows.json', {'_meta': {'label': 'REAL, described', 'script': 'windows.py', 'unit': 'percent of teams', 'teamWeeks': int(len(t)), 'compared': 'teams of the same league, week and half of the table without a lost good starter', 'interval': '95%, NFL player and league resampled together'}, **out})
    e.to_parquet(c.TMP / 'windows.parquet')
    for k, v in out.items():
        for n, z in (v.items() if k.startswith('by ') else [(k, v)]): print(f"{n:38s}", z.get('lost starters'), z.get('NFL players'), '|', ' | '.join(f"{q[:32]} {z[q]['he']} vs {z[q]['others']} {z[q]['difference']}" for q in z if isinstance(z[q], dict)))



def prices():
    """What does he pay? Every deal in which a team gets a player of the lost position: value given against value got, on the consensus of the day before. Compared with other buyers of that
    position in the same weeks, same format, and who gets the best single piece of the deal (whoever gets the star always pays more on this scale)."""
    a = pd.read_parquet(c.TMP / 'outcomes.parquet', columns=['trade_id', 'league_id', 'year', 'day', 'giver', 'receiver', 'cls', 'pos', 'gsis_id', 'sf', 'v0', 'money']); bad = a.groupby('trade_id').v0.transform(lambda v: v.isna().any()); a = a[~bad & a.day.dt.month.isin([9, 10, 11])]
    side = lambda k: a.groupby(['trade_id', k]).v0.sum(); got, gave = side('receiver'), side('giver'); m = pd.concat([got.rename('got'), gave.rename('gave')], axis=1).reset_index(names=['trade_id', 'fr']).dropna(); m = m[(m.gave > 50) & (m.got > 50)]
    best = a.sort_values('v0').groupby('trade_id').receiver.last().rename('best'); info = a.drop_duplicates('trade_id').set_index('trade_id')[['league_id', 'day', 'sf', 'year']]; m = m.join(best, on='trade_id').join(info, on='trade_id'); m['star'] = m.best.eq(m.fr); m['pays'] = np.log(m.gave / m.got).clip(-1.5, 1.5); m['fr'] = m.fr.astype(int)
    e = pd.read_parquet(c.TMP / 'windows.parquet')[['lg', 'fr', 'pos', 'monday', 'event', 'gsis', 'long', 'top']]; inn = a[a.cls.eq('player')][['trade_id', 'receiver', 'pos', 'gsis_id', 'v0']].rename(columns={'receiver': 'fr', 'v0': 'v'}); inn['fr'] = inn.fr.astype(int)
    m = m.merge(inn.sort_values('v').drop_duplicates(['trade_id', 'fr', 'pos'], keep='last'), on=['trade_id', 'fr']); m = m[m.v >= 300]; j = m.merge(e.rename(columns={'lg': 'league_id'}), on=['league_id', 'fr', 'pos']); j = j[(j.day >= j.monday) & (j.day < j.monday + 14 * DAY)].drop_duplicates(['trade_id', 'fr', 'pos'])
    key = ['trade_id', 'fr', 'pos']; m['hit'] = pd.MultiIndex.from_frame(m[key]).isin(pd.MultiIndex.from_frame(j[key])); strata = ['pos', 'sf', 'star']; rest = m[~m.hit]; b = rest.groupby(strata).pays.agg(['median', 'mean', 'size']); j = j.join(b, on=strata); j['extra'] = j.pays - j['mean']
    def line(x):
        if len(x) < 30: return {'deals': int(len(x))}
        ci = c.multiway_ci(lambda v: np.average(x.extra, weights=v), [x.event, x.league_id], B=1000); return {'deals': int(len(x)), 'NFL players': int(x.event.nunique()), 'pays more than other buyers, percent of the price': [round(100 * (np.exp(v) - 1), 1) for v in (x.extra.mean(), *ci)]}
    out = {'other buyers of the same position': {'deals': int(len(rest)), 'median value given for 1 got': round(float(np.exp(rest.pays.median())), 2)}, 'after losing a good starter': line(j), 'for longer': line(j[j.long]), 'top half of the table': line(j[j.top]), 'top half and for longer': line(j[j.top & j.long]), 'gets the best piece': line(j[j.star])}
    f = c.RESULTS / 'windows.json'; o = json.loads(f.read_text()); o['prices'] = out; c.save('windows.json', o); print(json.dumps(out, indent=1))


if __name__ == '__main__':
    import sys
    if 'prices' not in sys.argv[1:]: main()
    prices()
