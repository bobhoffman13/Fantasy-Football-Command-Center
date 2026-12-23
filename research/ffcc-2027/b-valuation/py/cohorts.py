"""Decision-date cohorts and targets for PART 1. Features use only rows dated on or before the decision date.

Two decision dates per season: early February (after the season, before the NFL Draft) and the last snapshot before Week 1.
Seasons 2020-2025 are the main test. 2026 (weeks 1-15 only) is a hold-out that no earlier choice in this workstream has seen."""
from common import *
from panel import load, preseason_ranks, curve, KICK, UNRANKED
from replacement import FORMATS, level_table

FMT = {'sf': 'sf12_tep', 'oneqb': 'oneqb12_tep', 'sfplain': 'sf12'}         # price page + scoring rules of the target league
PRICE = {'sf': 'sf', 'oneqb': 'oneqb', 'sfplain': 'sf'}                     # consensus knows no TE premium: 'sfplain' is the fair fight without it
PRE, FEB = range(2020, LAST_SEEN + 1), range(2021, LAST_SEEN + 1)


def decision_dates():
    days = pd.Series(sorted(f.dp_values().commit_date.unique())); kick = KICK(); out = []
    for s in PRE: out.append((f'pre{s}', days[days < kick[s]].max(), s))
    for s in FEB: out.append((f'feb{s}', days[days <= pd.Timestamp(f'{s}-02-10')].max(), s))
    return sorted(out, key=lambda x: x[1])


@functools.lru_cache(maxsize=1)
def repl():
    """Replacement points per game by format and position, pooled over 2020-2025 (a property of the format, not of any player)."""
    d = load(); d = d[d.season.between(2020, 2025)]
    return {k: level_table(d, FORMATS[v]).groupby('pos').repl.mean().to_dict() for k, v in FMT.items()}


@functools.lru_cache(maxsize=1)
def realised():
    """Season value above replacement per player: only weeks in which his pre-week forecast beat replacement count (a manager would
    have started him), then floored at zero for the season. Two alternative definitions are kept for robustness."""
    d = load(); d = d[d.available].copy(); te = d.pos == 'TE'; out = {}
    for k, R in repl().items():
        tep = FORMATS[FMT[k]]['tep']; d['p'] = d.pts + np.where(te, tep * d.rec, 0); d['q'] = d.fc + np.where(te, tep * d.fc_rec, 0)
        r = d.pos.map(R); d['a'] = np.where(d.q >= r, d.p - r, 0.0); d['b'] = np.maximum(d.p - r, 0); d['c'] = d.p - r; d['w'] = np.maximum(d.p - .6 * r, 0) * (d.q >= .6 * r)
        y = d.groupby(['gsis_id', 'season'])[['a', 'b', 'c', 'w']].sum(); y['a'] = y.a.clip(lower=0); y['c'] = y.c.clip(lower=0)
        out[k] = y.rename(columns={'a': 'started', 'b': 'bestball', 'c': 'seasonfloor', 'w': 'waiverlevel'})
    return out


def production_history(tep=.5):
    s = season_table(2015, LAST_FULL, f.Scoring(te_bonus=tep)); return s.set_index(['gsis_id', 'season'])[['ppg', 'gp', 'pts', 'pos']]


def build(series='page'):
    """One row per (cohort, player on the consensus list): market values, age, history features, targets by year ahead.
    series 'page': raw Superflex page, one method throughout (starts Oct 2020, so August 2020 falls back to the DynastyProcess formula and is
    marked modelled=True). series 'dp': values-players.csv as published, whose 2QB method changed in May 2021. 1QB values are the same in both."""
    v = f.dp_values(); v = add_pid(v[(v.player != 'Player Name') & v.pos.isin(POS)]); days = pd.Series(sorted(v.commit_date.unique()))
    hist = production_history(); Y = realised(); pr = preseason_ranks(asof={s: d for n, d, s in decision_dates() if n.startswith('pre')}).set_index(['season', 'gsis_id']).prank; rows = []
    near = lambda d: (lambda c: c.iloc[(c - d).abs().argmin()] if len(c) and (c - d).abs().min() <= pd.Timedelta(days=21) else None)(days)
    file = lambda d, col: v[v.commit_date == d].sort_values(col, ascending=False).drop_duplicates('pid').set_index('pid')[col]
    sf = lambda d: (lambda q: q.set_index('pid').value if q is not None else None)(sf_asof(d)) if series == 'page' else file(d, 'value_2qb')
    for name, d, s in decision_dates():
        a = v[v.commit_date == d].sort_values('value_2qb', ascending=False).drop_duplicates('pid'); price = sf(d); modelled = price is None or (series == 'dp' and d < pd.Timestamp('2021-05-12'))
        if price is None: price = file(d, 'value_2qb')
        info0 = a.set_index('pid')[['player', 'pos', 'draft_year', 'age']]
        if series == 'page' and not modelled: q = sf_asof(d).set_index('pid')[['player', 'pos']]; info0 = info0.combine_first(q)
        x = info0.reset_index(); x['m_sf'] = x.pid.map(price).fillna(1.0).astype(float); x['m_oneqb'] = x.pid.map(file(d, 'value_1qb')).fillna(1.0).astype(float); x['gsis_id'] = x.pid.map(identity()[2])
        x = x[(x.m_sf > 1) | (x.m_oneqb > 1)].sort_values('m_sf', ascending=False).reset_index(drop=True); x['modelled'] = modelled
        x['cohort'], x['date'], x['first'] = name, d, s; x['kind'] = name[:3]
        x['age_exact'] = age_on(x.gsis_id, d); x['age_exact'] = x.age_exact.fillna(x.age); x['age'] = x.age_exact.fillna(x.groupby('pos').age_exact.transform('median'))
        info = births().reindex(x.gsis_id); x['draft_pick'] = info.draft_pick.to_numpy(); x['exp'] = (s - info.rookie_season.to_numpy()); x['exp'] = x.exp.fillna(s - x.draft_year).fillna(0).clip(lower=0); x['rookie'] = (x.exp == 0).astype(float)
        if name.startswith('feb'): x.loc[x.rookie == 1, 'draft_pick'] = np.nan          # in February nobody knows where a prospect will be drafted
        for j in (1, 2, 3):
            q = hist.reindex(pd.MultiIndex.from_arrays([x.gsis_id, np.full(len(x), s - j)])); x[f'ppg_{j}'], x[f'gp_{j}'] = q.ppg.to_numpy(), q.gp.fillna(0).to_numpy()
        x['prank'] = pr.reindex(pd.MultiIndex.from_arrays([np.full(len(x), s), x.gsis_id])).to_numpy() if name.startswith('pre') else np.nan
        for fm in FMT:
            for h in range(1, 6):
                yr = s + h - 1
                for c in ('started', 'bestball', 'seasonfloor', 'waiverlevel'):
                    t = Y[fm][c].reindex(pd.MultiIndex.from_arrays([x.gsis_id, np.full(len(x), yr)])).fillna(0).to_numpy(); x[f'y_{fm}_{c}_{h}'] = t if yr <= LAST_SEEN else np.nan
        for m in (12, 24):
            t = d + pd.DateOffset(months=m); e = near(t); x[f'v{m}_sf'] = np.nan; x[f'v{m}_oneqb'] = np.nan
            if e is not None:
                later = sf(e); x[f'v{m}_oneqb'] = x.pid.map(file(e, 'value_1qb')).fillna(0)
                if later is not None and not modelled: x[f'v{m}_sf'] = x.pid.map(later).fillna(0)       # never compare two different methods
        rows.append(x)
    return pd.concat(rows, ignore_index=True)


if __name__ == '__main__':
    for series, name in (('page', 'cohorts'), ('dp', 'cohorts_dp')):
        c = build(series); c.to_parquet(TMP / f'{name}.parquet')
        print(series); print(c.groupby('cohort', sort=False).agg(date=('date', 'first'), n=('player', 'size'), modelled=('modelled', 'first'), noresults=('gsis_id', lambda x: x.isna().sum()), rookies=('rookie', 'sum'), y1=('y_sf_started_1', 'sum'), v12=('v12_sf', 'mean'), v24=('v24_sf', 'mean')).round(0).to_string())
