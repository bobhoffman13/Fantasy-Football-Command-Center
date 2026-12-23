"""Step 10b. Does the clock still run? The same 'value later' table without trades, from the consensus pages of 2019 to 2026. -> results/clock_check.json

Every quarter: all ranked players of the 1QB dynasty page (top 200), their consensus value 12 and 24 months later divided by the value at the start.
Two periods: starts in 2019 to 2021 (the years of the trades) and starts from 2022 on. No trade is used, so this only checks the consensus side of the story.
"""
import numpy as np, pandas as pd
import common as c

G = {'rookies, May to August': lambda z: z.ex.eq(0) & z.t.dt.month.between(5, 8), 'rookies, September to November': lambda z: z.ex.eq(0) & (z.t.dt.month >= 9), 'second-year players': lambda z: z.ex.eq(1), 'players 23-24': lambda z: z.age.between(23, 24.999), 'players 25-26': lambda z: z.age.between(25, 26.999), 'players 27-28': lambda z: z.age.between(27, 28.999), 'players 29 and older': lambda z: z.age >= 29,
     'RB': lambda z: z.pos.eq('RB'), 'WR': lambda z: z.pos.eq('WR'), 'QB': lambda z: z.pos.eq('QB'), 'TE': lambda z: z.pos.eq('TE'), 'RB 27 and older': lambda z: z.pos.eq('RB') & (z.age >= 27), 'WR 27 and older': lambda z: z.pos.eq('WR') & (z.age >= 27), 'all players': lambda z: z.age > 0}

if __name__ == '__main__':
    one = pd.read_parquet(c.TMP / 'one.parquet'); ids = c.f.ids().dropna(subset=['fp_id']); pid = c.pid_of(ids.fp_id, ids.name, ids.position); dy = dict(zip(pid, pd.to_numeric(ids.draft_year, errors='coerce'))); bd = dict(zip(pid, pd.to_datetime(ids.birthdate, errors='coerce'))); V = one.drop_duplicates(['date', 'pid']).set_index(['date', 'pid']).rk; last = one.date.max(); rows = []
    for t in pd.date_range('2019-02-20', last, freq='QS-FEB') + pd.Timedelta(days=19):
        s = c.snap_near([t])[0]
        if pd.isna(s): continue
        z = one[one.date.eq(s) & one.rk.le(200)][['pid', 'pos', 'rk']].drop_duplicates('pid').copy(); z['t'] = t; z['v0'] = 10376 * np.exp(-.02343 * z.rk)
        for h, d in ((12, 365), (24, 730)):
            u = c.snap_near([t + pd.Timedelta(days=d)])[0] if t + pd.Timedelta(days=d) <= last else pd.NaT; r = V.loc[u].reindex(z.pid).to_numpy() if not pd.isna(u) else np.nan; z[f'v{h}'] = np.where(np.isnan(r), 0., 10376 * np.exp(-.02343 * r)) if not pd.isna(u) else np.nan
        rows.append(z)
    d = pd.concat(rows, ignore_index=True); d['age'] = (d.t - pd.to_datetime(d.pid.map(bd))).dt.days / 365.25; d['ex'] = d.t.dt.year - d.pid.map(dy); d['yr'] = d.t.dt.year.astype(str); out = {'_meta': {'label': 'REAL', 'what': 'consensus only, no trades; top 200 of the 1QB dynasty page, one start per quarter', 'lastConsensus': str(last)[:10], 'intervals': 'players and start years resampled', 'withAge': float(d.age.notna().mean())}}
    for k, f_ in G.items():
        o = out[k] = {}
        for per, m in (('starts 2019 to 2021', d.t.dt.year <= 2021), ('starts from 2022', d.t.dt.year >= 2022)):
            for h in (12, 24):
                z = d[f_(d) & m & d[f'v{h}'].notna()]; a_, b_ = z.v0.to_numpy(), z[f'v{h}'].to_numpy(); s = lambda W: float((W * b_).sum() / (W * a_).sum()); o[f'{per}, {h} months'] = {'left': s(np.ones(len(z))), 'ci': c.multiway_ci(s, [z.pid, z.yr], 200).tolist(), 'players': int(z.pid.nunique())}
        print(f'{k:32s}', ' | '.join(f"{n[7:]}: {z['left']:.2f} [{z['ci'][0]:.2f},{z['ci'][1]:.2f}] n{z['players']}" for n, z in o.items()))
    c.save('clock_check.json', out)
