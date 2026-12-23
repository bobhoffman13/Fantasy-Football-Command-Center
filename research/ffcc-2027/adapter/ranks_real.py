"""Which answers survive when the input is ranks and not points? REAL data, aggregates only.

  python -I adapter/ranks_real.py points | pairs | trades | weekly | rules      (each under a minute, one core)

Ranks: FantasyPros consensus in the DynastyProcess archive. Results: nflverse. Curves are fitted on EARLIER seasons only,
with the recipe of shared/py/build_base_params.py; 2026 is also judged with the shipped shared/params/base.json, which has
never seen it. Projections: no archive of them exists. The stand-in is the walk-forward forecast of
e-models/season/s5_preseason.py (last year's production, usage, age and expert rank together): run that script first.
Everything is points per game played, half-PPR, players with at least four games. Six or seven seasons only.
Output: results/ranks.json
"""

import json, pathlib, sys, warnings
import numpy as np, pandas as pd
from scipy import stats
from sklearn.isotonic import IsotonicRegression

warnings.filterwarnings('ignore', category=DeprecationWarning)
HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'shared' / 'py'))
import ffdata as f

OUT = HERE / 'results' / 'ranks.json'
PROJ = pathlib.Path('/tmp/season/s5_oos.parquet')
LENGTH = {'QB': 40, 'RB': 80, 'WR': 100, 'TE': 40}
BASE = json.loads((HERE.parent / 'shared/params/base.json').read_text())['pos']
KICK = f.games().query("game_type == 'REG'").groupby(['season', 'week']).gameday.min()
rnd = np.random.default_rng(7)


def curve(rank, y, w, n):
    """Points at each rank: never rising, smoothed. The recipe of build_base_params.py."""
    raw = (
        IsotonicRegression(increasing=False, out_of_bounds='clip')
        .fit(rank, y, sample_weight=w)
        .predict(np.arange(1, n + 1))
    )
    return np.minimum.accumulate(pd.Series(raw).rolling(7, center=True, min_periods=1).mean().to_numpy())


def at(c, rank):
    """pointsAtRank() of adapter.mjs."""
    c, r = np.asarray(c), np.asarray(rank, int)
    return np.where(r <= len(c), c[np.clip(r, 1, len(c)) - 1], np.maximum(0.8, c[-1] * np.exp(-0.03 * (r - len(c)))))


def lists(pages, kind, dates, days):
    """The last list before each date, with the rank inside the position. dates: {label: date}."""
    e = f.ecr(pages)
    e = e[e.ecr_type == kind]
    out = []
    for key, d in dates.items():
        for pos in f.SKILL:
            x = e[(e.pos == pos) & (e.scrape_date < d) & (e.scrape_date > d - pd.Timedelta(days=days))]
            x = x[x.page_type.str.endswith(f'-{pos.lower()}') | x.page_type.str.endswith('-offense')]
            x = x[x.scrape_date == x.scrape_date.max()].sort_values('ecr').drop_duplicates('fp_id')
            out.append(
                x.assign(key=[key] * len(x), p=pos, rank=np.arange(1, len(x) + 1))[
                    ['key', 'p', 'rank', 'ecr', 'sd', 'gsis_id']
                ]
            )
    return pd.concat(out, ignore_index=True)


def results(weeks, after=0):
    """Points and catches per game played in the weeks after `after`."""
    y = (
        weeks[weeks.week > after]
        .groupby(['season', 'gsis_id'])
        .agg(gp=('pts', 'size'), pts=('pts', 'sum'), rec=('receptions', 'sum'))
        .reset_index()
    )
    return y.assign(ppg=y.pts / y.gp, rpg=y.rec / y.gp)


def interval(per_season):
    """Mean of one number per season with a 95% t interval over seasons."""
    v = np.asarray([x for x in per_season if np.isfinite(x)], float)
    n = len(v)
    h = stats.t.ppf(0.975, n - 1) * v.std(ddof=1) / np.sqrt(n) if n > 1 else np.nan
    return [round(float(v.mean()), 2), round(float(v.mean() - h), 2), round(float(v.mean() + h), 2)]


def share(d, hit, by='season', digits=3):
    """Share of rows with a 95% interval that resamples whole seasons."""
    g = d.assign(_h=np.asarray(hit, float)).groupby(by)._h.agg(['sum', 'size'])
    k, n = g['sum'].to_numpy(), g['size'].to_numpy()
    pick = rnd.integers(0, len(k), (2000, len(k)))
    s = k[pick].sum(1) / n[pick].sum(1)
    return [
        round(float(k.sum() / n.sum()), digits),
        round(float(np.quantile(s, 0.025)), digits),
        round(float(np.quantile(s, 0.975)), digits),
    ]


def save(part, value):
    OUT.parent.mkdir(exist_ok=True)
    old = json.loads(OUT.read_text()) if OUT.exists() else {}
    old['_meta'] = {
        'label': 'REAL',
        'source': 'FantasyPros consensus ranks (DynastyProcess archive), nflverse results; aggregates only',
        'scoring': 'half-PPR, 4 points per passing touchdown, points per game played, at least 4 games',
        'intervals': '95%, over whole seasons',
        'projections': 'no archive exists; stand-in = walk-forward forecast of e-models/season/s5_preseason.py',
        'season2026': 'weeks 1 to 15',
    }
    old[part] = value
    OUT.write_text(json.dumps(old, indent=1))
    print('wrote', part)


def panel(first=2020):
    """One row per ranked player and season before week 1: ranks on the season and the dynasty list, forecast, result."""
    dates = {s: KICK[(s, 1)] for s in range(first, 2027)}
    a = lists(['redraft-qb', 'redraft-rb', 'redraft-wr', 'redraft-te', 'redraft-offense'], 'rp', dates, 45)
    b = lists([f'dynasty-{p.lower()}' for p in f.SKILL], 'dp', {s: d for s, d in dates.items() if s > 2020}, 45)
    d = a.merge(
        b[['key', 'gsis_id', 'rank']]
        .rename(columns={'rank': 'dyn'})
        .dropna(subset='gsis_id')
        .drop_duplicates(['key', 'gsis_id']),
        how='left',
        on=['key', 'gsis_id'],
    )
    d = d.rename(columns={'key': 'season'}).merge(
        results(f.player_weeks(first, 2026)), how='left', on=['season', 'gsis_id']
    )
    if PROJ.exists():
        q = (
            pd.read_parquet(PROJ)[['season', 'key', 'blend', 'own', 'age', 'ppg1']]
            .rename(columns={'key': 'gsis_id'})
            .drop_duplicates(['season', 'gsis_id'])
        )
        d = d.merge(q, how='left', on=['season', 'gsis_id'])
    d['cur'] = np.nan
    d['cdyn'] = np.nan
    d['flat'] = np.nan
    for s in range(first + 1, 2027):
        for p in f.SKILL:
            t = d[(d.season < s) & (d.p == p) & (d.gp >= 4) & (d['rank'] <= LENGTH[p])]
            c = curve(t['rank'], t.ppg, t.gp, LENGTH[p])
            i = (d.season == s) & (d.p == p)
            d.loc[i, 'cur'] = at(c, d.loc[i, 'rank'])
            d.loc[i, 'flat'] = np.average(t.ppg, weights=t.gp)
            j = i & d.dyn.notna()
            d.loc[j, 'cdyn'] = at(c, d.loc[j, 'dyn'])
    # A dynasty list ranks careers: it puts young players too high for this season and old ones too low. The shift by age, from earlier seasons.
    d['cage'] = d.cdyn
    if 'age' in d:
        d['old'] = pd.cut(d.age, [0, 24, 28, 50], labels=False)
        for s in range(first + 3, 2027):
            t = d[(d.season < s) & (d.gp >= 4) & d.cdyn.notna() & (d.p != 'QB') & (d['rank'] <= d.p.map(LENGTH))]
            e = t.cdyn - t.ppg
            shift = e.groupby(t.old).mean() - e.mean()
            i = (d.season == s) & (d.p != 'QB') & d.cdyn.notna()
            d.loc[i, 'cage'] = d.loc[i, 'cdyn'] - d.loc[i, 'old'].map(shift).fillna(0)
    return d


def errors(d, col):
    """Bias, mean and typical (root mean square) error of one column, per season first."""
    e = (d[col] - d.ppg).dropna()
    g = e.groupby(d.season)
    return {
        'n': int(len(e)),
        'bias': interval(g.mean()),
        'mae': interval(g.apply(lambda x: x.abs().mean())),
        'rmse': interval(g.apply(lambda x: np.sqrt((x**2).mean()))),
    }


def points():
    d = panel()
    play = d[(d.gp >= 4) & (d.season > 2020)]
    out = {'before the season': {}}
    for p in f.SKILL:
        x = play[(play.p == p) & (play['rank'] <= LENGTH[p])]
        o = {'ranks': errors(x, 'cur'), 'everybody the same': errors(x, 'flat')['mae']}
        o['bias by season'] = {int(s): round(float((g.cur - g.ppg).mean()), 2) for s, g in x.groupby('season')}
        o['bias by rank'] = {
            k: interval((g.cur - g.ppg).groupby(g.season).mean())
            for k, g in x.groupby(
                pd.cut(x['rank'], [0, 12, 36, 100], labels=['1 to 12', '13 to 36', 'rest']), observed=True
            )
        }
        if 'blend' in x:
            z = x[x.blend.notna()]
            (
                o['same players: ranks'],
                o['same players: forecast'],
                o['same players: forecast without ranks'],
                o['same players: last season'],
            ) = (
                errors(z, 'cur')['mae'],
                errors(z, 'blend')['mae'],
                errors(z[z.own.notna()], 'own')['mae'],
                errors(z[z.ppg1.notna()], 'ppg1')['mae'],
            )
        h = x[x.season == 2026]
        e = at(BASE[p]['ppgByPreseasonRank'], h['rank']) - h.ppg
        o['2026, shipped curve'] = {
            'n': len(h),
            'bias': round(float(e.mean()), 2),
            'mae': round(float(e.abs().mean()), 2),
            'rmse': round(float(np.sqrt((e**2).mean())), 2),
            'risk in base.json': BASE[p]['seasonPpgSd'],
        }
        c = BASE[p]['recPerPoint'] * x.cur - x.rpg
        o['catches per game'] = {
            'bias': interval(c.groupby(x.season).mean()),
            'rmse': interval(c.groupby(x.season).apply(lambda v: np.sqrt((v**2).mean()))),
        }
        # One expert instead of the average of many: the real spread between experts, drawn at random. An upper bound: a good expert is not random.
        one = []
        for _ in range(20):
            q = x.assign(n=x.ecr + x.sd.fillna(0) * rnd.standard_normal(len(x)))
            q['r1'] = q.groupby('season').n.rank(method='first').astype(int)
            m = q.merge(
                q[['season', 'rank', 'cur']].rename(columns={'rank': 'r1', 'cur': 'c1'}),
                on=['season', 'r1'],
                how='left',
            )
            one.append(np.sqrt(((m.c1 - m.ppg) ** 2).mean()))
        o['one expert, drawn'] = {
            'rmse': round(float(np.mean(one)), 2),
            'times the consensus': round(float(np.mean(one) / np.sqrt(((x.cur - x.ppg) ** 2).mean())), 2),
        }
        z = x[x.cdyn.notna()]
        r = lambda c: np.sqrt(((z[c] - z.ppg) ** 2).mean())
        o['dynasty list'] = {
            **errors(z, 'cdyn'),
            'times the season list': round(float(r('cdyn') / r('cur')), 2),
            'with a correction for age, 2023 on': round(
                float(
                    np.sqrt(((z.cage - z.ppg)[z.season > 2022] ** 2).mean())
                    / np.sqrt(((z.cur - z.ppg)[z.season > 2022] ** 2).mean())
                ),
                2,
            ),
        }
        if 'age' in z:
            o['dynasty list']['bias by age'] = {
                k: interval((g.cdyn - g.ppg).groupby(g.season).mean())
                for k, g in z.groupby(
                    pd.cut(z.age, [0, 24, 28, 50], labels=['under 24', '24 to 28', 'over 28']), observed=True
                )
            }
        tail = d[(d.p == p) & (d.gp >= 4) & (d.season > 2020) & (d['rank'] > LENGTH[p])]
        o['past the curve'] = {
            **errors(tail, 'cur'),
            'times': round(float(np.sqrt(((tail.cur - tail.ppg) ** 2).mean()) / BASE[p]['seasonPpgSd']), 2),
        }
        out['before the season'][p] = o
    z = play[(play.p != 'QB') & play.cdyn.notna() & (play['rank'] <= play.p.map(LENGTH))]
    e = z.cdyn - z.ppg
    out['dynasty list, too high by age, for the adapter'] = {
        k: {'points': round(float(v - e.mean()), 2), 'n': int(n)}
        for k, v, n in zip(['under 24', '24 to 28', 'over 28'], e.groupby(z.old).mean(), e.groupby(z.old).size())
    }
    out['during the season'], out['during the season, fair test'] = during(d)
    save('points', out)


def during(pre):
    """A list for the rest of the season, or the August lists, through the preseason curve; and the August lists mixed with the points
    scored since, weight games / (games + k), k from shared/params/weekly_dist.json (four round numbers fitted on 2020 to 2026, so slightly in-sample).
    """
    weeks, out, parts = f.player_weeks(2020, 2026), {}, []
    k = json.loads((HERE.parent / 'shared/params/weekly_dist.json').read_text())['restOfSeason']
    k = {p: float(k['k'][p] if 'k' in k else k[p]['k']) for p in f.SKILL}
    for W in (4, 8, 12):
        d = lists(
            [f'redraft-{p.lower()}' for p in f.SKILL] + ['redraft-offense'],
            'rp',
            {s: KICK[(s, W + 1)] for s in range(2020, 2027) if (s, W + 1) in KICK.index},
            21,
        ).rename(columns={'key': 'season'})
        d = d.merge(results(weeks, W), how='left', on=['season', 'gsis_id']).merge(
            pre[['season', 'gsis_id', 'rank', 'cage']]
            .rename(columns={'rank': 'aug', 'cage': 'dynasty'})
            .dropna(subset=['aug', 'gsis_id'])
            .drop_duplicates(['season', 'gsis_id']),
            how='left',
            on=['season', 'gsis_id'],
        )
        d = d.merge(
            results(weeks[weeks.week <= W])[['season', 'gsis_id', 'gp', 'ppg']].rename(
                columns={'gp': 'g0', 'ppg': 'p0'}
            ),
            how='left',
            on=['season', 'gsis_id'],
        )
        d = d[(d.gp >= 3)]
        d['new'] = d['old'] = d['own'] = np.nan
        for s in range(2021, 2027):
            for p in f.SKILL:
                t = pre[(pre.season < s) & (pre.p == p) & (pre.gp >= 4) & (pre['rank'] <= LENGTH[p])]
                c = curve(t['rank'], t.ppg, t.gp, LENGTH[p])
                i = (d.season == s) & (d.p == p)
                j = i & d.aug.notna()
                u = d[(d.season < s) & (d.p == p) & (d['rank'] <= LENGTH[p])]
                d.loc[i, 'new'] = at(c, d.loc[i, 'rank'])
                d.loc[j, 'old'] = at(c, d.loc[j, 'aug'])
                d.loc[i, 'own'] = at(curve(u['rank'], u.ppg, u.gp, LENGTH[p]), d.loc[i, 'rank'])
        w = d.g0.fillna(0) / (d.g0.fillna(0) + d.p.map(k))
        mix = lambda c: (1 - w) * d[c] + w * d.p0.fillna(0)
        d['old+'], d['new+'], d['dynasty+'] = mix('old'), mix('new'), mix('dynasty')
        parts.append(d.assign(W=W))
        out[f'after week {W}'] = {
            p: {
                'fresh list, preseason curve': errors(x, 'new'),
                'fresh list, its own curve': errors(x, 'own')['mae'],
                'August list, same players': errors(x[x.old.notna()], 'old')['mae'],
                'fresh list, same players': errors(x[x.old.notna()], 'new')['mae'],
                'August list and points since': errors(x[x.old.notna()], 'old+')['mae'],
                'fresh list and all points': errors(x[x.old.notna()], 'new+')['mae'],
                'August dynasty list with age': errors(x[x.dynasty.notna()], 'dynasty')['mae'],
                'August dynasty list with age and points since': errors(x[x.dynasty.notna()], 'dynasty+')['mae'],
                '2026 only: August, and points since, fresh': [
                    round(float((x[c] - x.ppg)[(x.season == 2026) & x.old.notna()].abs().mean()), 2)
                    for c in ('old', 'old+', 'new')
                ],
            }
            for p, x in d[(d.season > 2020) & (d['rank'] <= d.p.map(LENGTH))].groupby('p')
        }
    return out, fair(pd.concat(parts))


def fair(z):
    """The mixture again, with weights fitted on EARLIER seasons only; and how often it orders two players rightly in mid-season."""
    z = z[z.old.notna() & (z.season > 2020) & (z['rank'] <= z.p.map(LENGTH))].reset_index(drop=True)
    games, seen, used = z.g0.fillna(0), z.p0.fillna(0), {}
    mix = lambda i, k: (k * z.old[i] + games[i] * seen[i]) / (k + games[i])
    z['walk'] = np.nan
    for s in range(2022, 2027):
        for p in f.SKILL:
            past, now = (z.season < s) & (z.p == p), (z.season == s) & (z.p == p)
            best = min(range(1, 25), key=lambda k: (mix(past, k) - z.ppg[past]).abs().mean())
            z.loc[now, 'walk'] = mix(now, best)
            used.setdefault(p, []).append(best)
    t = z[z.season > 2021]
    miss = lambda c: (t[c] - t.ppg).abs().groupby(t.season).mean()
    out = {
        'n': len(t),
        'players and seasons': len(t.drop_duplicates(['season', 'gsis_id'])),
        'weights by season, 2022 to 2026': used,
        'August list alone': interval(miss('old')),
        'fresh list': interval(miss('new')),
        'August list and points since': interval(miss('walk')),
        'the same with the weights in the adapter': interval(miss('old+')),
        'mixed minus August alone': interval(miss('walk') - miss('old')),
        'mixed minus fresh list': interval(miss('walk') - miss('new')),
        'two players of RB, WR, TE or two QB': {},
    }
    rows, z = [], z[z['rank'] <= z.p.map({'QB': 28, 'RB': 48, 'WR': 60, 'TE': 20})]
    for (s, _), x in z.groupby(['season', 'W']):
        i, j = np.triu_indices(len(x), 1)
        qb, v = (x.p == 'QB').to_numpy(), lambda c: x[c].to_numpy()[i] - x[c].to_numpy()[j]
        rows.append(
            pd.DataFrame({'season': s, 'keep': qb[i] == qb[j], 'mixed': v('old+'), 'fresh': v('new'), 'real': v('ppg')})
        )
    q = pd.concat(rows)
    q = q[q.keep]
    for lo, hi in GAPS:
        o = out['two players of RB, WR, TE or two QB'][f'{lo} to {hi}' if hi < 99 else f'over {lo}'] = {}
        for c in ('mixed', 'fresh'):
            y = q[(q[c].abs() > 0.005) & q[c].abs().between(lo, hi, inclusive='left')]
            o[f'{c}, right'] = share(y, np.sign(y[c]) == np.sign(y.real))
    return out


GAPS = [(0, 1), (1, 2), (2, 4), (4, 99)]


def pairs():
    """Two players: does the sign change when points come from ranks?"""
    d = panel()
    d = d[(d.season > 2020) & (d.gp >= 4) & d.blend.notna()]
    d = d[d['rank'] <= d.p.map({'QB': 28, 'RB': 48, 'WR': 60, 'TE': 20})]
    rows = []
    for s, x in d.groupby('season'):
        i, j = np.triu_indices(len(x), 1)
        v = lambda c: x[c].to_numpy()[i] - x[c].to_numpy()[j]
        rows.append(
            pd.DataFrame(
                {
                    'season': s,
                    'a': x.p.to_numpy()[i],
                    'b': x.p.to_numpy()[j],
                    'rank': v('cur'),
                    'proj': v('blend'),
                    'own': v('own'),
                    'dyn': v('cdyn'),
                    'cage': v('cage'),
                    'real': v('ppg'),
                }
            )
        )
    q = pd.concat(rows)
    q = q[q['rank'].abs() > 0.005]
    q['same'] = q.a == q.b
    out = {}
    for name, x in [
        ('same position', q[q.same]),
        ('RB, WR or TE against each other', q[~q.same & (q.a != 'QB') & (q.b != 'QB')]),
        ('QB against another position', q[~q.same & ((q.a == 'QB') | (q.b == 'QB'))]),
    ]:
        o = out[name] = {}
        for lo, hi in GAPS:
            z = x[x['rank'].abs().between(lo, hi, inclusive='left')]
            z = z[z.dyn.notna()]
            ok = lambda c, y: np.sign(z[c]) == np.sign(y[c] if isinstance(y, pd.DataFrame) else y)
            o[f'{lo} to {hi}' if hi < 99 else f'over {lo}'] = {
                'pairs': len(z),
                'ranks and forecast disagree': share(z, ~(np.sign(z['rank']) == np.sign(z.proj))),
                'ranks and a forecast without ranks disagree': share(
                    z[z.own.notna()], ~(np.sign(z['rank']) == np.sign(z.own))[z.own.notna()]
                ),
                'ranks right': share(z, np.sign(z['rank']) == np.sign(z.real)),
                'forecast right': share(z, np.sign(z.proj) == np.sign(z.real)),
                'forecast without ranks right': share(
                    z[z.own.notna()], (np.sign(z.own) == np.sign(z.real))[z.own.notna()]
                ),
                'dynasty list right': share(z, np.sign(z.dyn) == np.sign(z.real)),
                'dynasty list with age right': share(z, np.sign(z.cage) == np.sign(z.real)),
            }
    save('pairs', out)


def lineup(v, pos, sf):
    """Best line-up of QB, 2 RB, 2 WR, TE, FLEX and, in Superflex, one more of anybody. Greedy is exact: every flex contains the smaller one."""
    o = np.argsort(-v)
    need, t, flex, any_ = {'QB': 1, 'RB': 2, 'WR': 2, 'TE': 1}, 0.0, 1, int(sf)
    for i in o:
        p = pos[i]
        if need[p]:
            need[p] -= 1
            t += v[i]
        elif flex and p != 'QB':
            flex -= 1
            t += v[i]
        elif any_:
            any_ -= 1
            t += v[i]
    return t


def trades(drafts=30, deals=200):
    """Random trades between drafted teams: what the line-up gains, from ranks, from the forecast, and what really happened."""
    d = panel()
    out = {}
    for fmt, page, kind in [('Superflex', 'redraft-op', 'rsf'), ('1QB', 'redraft-overall', 'ro')]:
        e = f.ecr([page])
        e = e[(e.ecr_type == kind) & e.pos.isin(f.SKILL)]
        rows, order_ = [], []
        for s in range(2021, 2027):
            x = e[(e.scrape_date < KICK[(s, 1)]) & (e.scrape_date > KICK[(s, 1)] - pd.Timedelta(days=45))]
            x = x[x.scrape_date == x.scrape_date.max()].sort_values('ecr').drop_duplicates('gsis_id')
            x = (
                x[['gsis_id', 'ecr', 'sd']]
                .merge(
                    d[(d.season == s) & (d.gp >= 4)][['gsis_id', 'p', 'cur', 'cdyn', 'cage', 'blend', 'own', 'ppg']],
                    on='gsis_id',
                )
                .head(190)
                .reset_index(drop=True)
            )
            x['proj'], x['own'], x['cdyn'], x['cage'] = (
                x.blend.fillna(x.cur),
                x.own.fillna(x.cur),
                x.cdyn.fillna(2.0),
                x.cage.fillna(2.0),
            )
            pos, V = x.p.to_numpy(), {c: x[c].to_numpy() for c in ('cur', 'proj', 'own', 'cdyn', 'cage', 'ppg')}
            for k in range(drafts):
                order, teams, cap = (
                    np.argsort(x.ecr + x.sd.fillna(5) * 0.7 * rnd.standard_normal(len(x))).tolist(),
                    [[] for _ in range(12)],
                    {'QB': 3 if fmt == 'Superflex' else 2, 'RB': 6, 'WR': 7, 'TE': 2},
                )
                for r in range(13):
                    for t in (range(12) if r % 2 == 0 else range(11, -1, -1)):
                        pick = next((i for i in order if sum(pos[j] == pos[i] for j in teams[t]) < cap[pos[i]]), None)
                        if pick is not None:
                            teams[t].append(pick)
                            order.remove(pick)
                free = max(order, key=lambda i: V['cur'][i]) if order else None
                L = lambda c, ids: lineup(V[c][ids], pos[ids], fmt == 'Superflex')
                before = {c: [L(c, t) for t in teams] for c in V}
                order_.append(
                    (
                        s,
                        *(np.corrcoef(before[c], before['ppg'])[0, 1] for c in ('cur', 'proj', 'cage')),
                        np.std(before['cur']),
                        np.std(np.subtract(before['cur'], before['ppg'])),
                    )
                )
                for _ in range(deals):
                    a, b = rnd.choice(12, 2, replace=False)
                    m, n = [(1, 1), (2, 1), (2, 2)][rnd.integers(3)]
                    give, get = (
                        rnd.choice(teams[a][:10], m, replace=False).tolist(),
                        rnd.choice(teams[b][:10], n, replace=False).tolist(),
                    )
                    after = (
                        [i for i in teams[a] if i not in give] + get + ([free] if m > n and free is not None else [])
                    )
                    rows.append(
                        (
                            s,
                            f'{m} for {n}',
                            len({pos[i] for i in give + get}) > 1,
                            *(L(c, after) - before[c][a] for c in V),
                        )
                    )
        q = pd.DataFrame(rows, columns=['season', 'shape', 'cross', 'rank', 'proj', 'own', 'dyn', 'cage', 'real'])
        o = out[fmt] = {
            'trades': len(q),
            'less than 0.5 points either way (nothing changes)': share(q, q['rank'].abs() < 0.5),
        }
        for lo, hi in [(0.5, 1), (1, 2), (2, 4), (4, 99)]:
            z = q[q['rank'].abs().between(lo, hi, inclusive='left')]
            right = lambda c: share(z, np.sign(z[c]) == np.sign(z.real))
            o[f'{lo} to {hi}' if hi < 99 else f'over {lo}'] = {
                'n': len(z),
                'ranks and forecast disagree': share(z, np.sign(z['rank']) != np.sign(z.proj)),
                'ranks and a forecast without ranks disagree': share(z, np.sign(z['rank']) != np.sign(z.own)),
                'forecast is under half of it': share(z, z.proj * np.sign(z['rank']) < z['rank'].abs() / 2),
                'ranks right': right('rank'),
                'forecast right': right('proj'),
                'forecast without ranks right': right('own'),
                'dynasty list right': right('dyn'),
                'dynasty list with age right': right('cage'),
            }
        t = (
            pd.DataFrame(order_, columns=['season', 'ranks', 'forecast', 'dynasty list with age', 'spread', 'miss'])
            .groupby('season')
            .mean()
        )
        o['strength of the twelve teams, predicted against real'] = {
            **{f'correlation, {c}': interval(t[c]) for c in ('ranks', 'forecast', 'dynasty list with age')},
            'points between teams, predicted (sd)': interval(t.spread),
            'points the prediction misses (sd)': interval(t.miss),
        }
        big = q[q['rank'].abs() >= 0.5]
        slope = lambda c, g: float((g[c] * g.real).sum() / (g[c] ** 2).sum())
        for c, name in [
            ('rank', 'ranks'),
            ('proj', 'forecast'),
            ('own', 'forecast without ranks'),
            ('dyn', 'dynasty list'),
            ('cage', 'dynasty list with age'),
        ]:
            o[f'share of a predicted point that arrives: {name}'] = interval(
                [slope(c, g) for _, g in q.groupby('season')]
            )
        o['by shape, ranks right'] = {
            k: share(g, np.sign(g['rank']) == np.sign(g.real)) for k, g in big.groupby('shape')
        }
        o['between positions, ranks right'] = {
            str(k): share(g, np.sign(g['rank']) == np.sign(g.real)) for k, g in big.groupby('cross')
        }
    save('trades', out)


def weekly():
    """This week: position ranks through a curve against the experts' own order over all positions, both against real points. Full PPR, like the lists."""
    w = f.weekly_ecr(2020, 2026)
    w['p'] = w.pos
    op = f.ecr(['weekly-op'])
    op = (
        op[op.ecr_type == 'wsf'][['scrape_date', 'gsis_id', 'ecr']]
        .rename(columns={'ecr': 'all'})
        .dropna()
        .drop_duplicates(['scrape_date', 'gsis_id'])
    )
    y = f.player_weeks(2020, 2026)
    y['ppr'] = y.pts + 0.5 * y.receptions
    w = w.merge(op, on=['scrape_date', 'gsis_id']).merge(
        y[['season', 'week', 'gsis_id', 'ppr']], on=['season', 'week', 'gsis_id']
    )
    w['r'] = w.groupby(['season', 'week', 'p']).ecr.rank(method='first').astype(int)
    top = {'QB': 24, 'RB': 40, 'WR': 50, 'TE': 18}
    w = w[w.r <= w.p.map(top)]
    w['c'] = np.nan
    for s in range(2021, 2027):
        for p in f.SKILL:
            t = w[(w.season < s) & (w.p == p)]
            i = (w.season == s) & (w.p == p)
            w.loc[i, 'c'] = at(curve(t.r, t.ppr, np.ones(len(t)), top[p]), w.loc[i, 'r'])
    w = w[w.season > 2020]
    rows = []
    for (s, k), x in w.groupby(['season', 'week']):
        i, j = np.triu_indices(len(x), 1)
        p = x.p.to_numpy()
        keep = p[i] != p[j]
        i, j = i[keep], j[keep]
        v = lambda c: x[c].to_numpy()[i] - x[c].to_numpy()[j]
        rows.append(
            pd.DataFrame(
                {'season': s, 'qb': (p[i] == 'QB') | (p[j] == 'QB'), 'c': v('c'), 'all': -v('all'), 'real': v('ppr')}
            )
        )
    q = pd.concat(rows)
    q = q[(q.real != 0) & (q['all'] != 0) & (q.c != 0)]
    out = {'weeks': int(w.groupby(['season', 'week']).ngroups)}
    for name, x in [('RB, WR or TE', q[~q.qb]), ('QB against another position', q[q.qb])]:
        o = out[name] = {}
        for lo, hi in GAPS:
            z = x[x.c.abs().between(lo, hi, inclusive='left')]
            no = z[np.sign(z.c) != np.sign(z['all'])]
            o[f'{lo} to {hi}' if hi < 99 else f'over {lo}'] = {
                'pairs': len(z),
                'order changes against the experts': share(z, np.sign(z.c) != np.sign(z['all'])),
                'ranks right': share(z, np.sign(z.c) == np.sign(z.real)),
                'experts right': share(z, np.sign(z['all']) == np.sign(z.real)),
                'where they differ, ranks right': (
                    share(no, np.sign(no.c) == np.sign(no.real)) if len(no) > 50 else None
                ),
            }
    save('weekly', out)


def rules():
    """What a scoring rule is worth per game to a starter, 2021 to 2025: the twelve best QB and TE, thirty RB, forty WR of each season."""
    raw = pd.concat([pd.read_parquet(f'{f.DATA}/nflverse/stats_player_week_{s}.parquet') for s in range(2021, 2026)])
    y = f.player_weeks(2021, 2025)
    t = results(y)
    t = t[t.gp >= 8].merge(
        y.drop_duplicates(['season', 'gsis_id'])[['season', 'gsis_id', 'position']], on=['season', 'gsis_id']
    )
    t['r'] = t.groupby(['season', 'position']).ppg.rank(ascending=False)
    t = t[t.r <= t.position.map({'QB': 12, 'RB': 30, 'WR': 40, 'TE': 12})]
    src = raw.rename(columns={'player_id': 'gsis_id'})
    src = src[src.season_type == 'REG'].merge(
        t[['season', 'gsis_id', 'position']].rename(columns={'position': 'p'}), on=['season', 'gsis_id']
    )
    want = {
        'pass_att': 'attempts',
        'pass_cmp': 'completions',
        'pass_yd': 'passing_yards',
        'pass_td': 'passing_tds',
        'pass_int': 'passing_interceptions',
        'pass_fd': 'passing_first_downs',
        'pass_sack': 'sacks_suffered',
        'rush_att': 'carries',
        'rush_yd': 'rushing_yards',
        'rush_td': 'rushing_tds',
        'rush_fd': 'rushing_first_downs',
        'rec': 'receptions',
        'rec_yd': 'receiving_yards',
        'rec_td': 'receiving_tds',
        'rec_fd': 'receiving_first_downs',
    }
    out = {
        k: {
            p: round(float(v), 2)
            for p, v in src.groupby('p')[c].mean().items()
            if v > (0.02 if 'td' in k or 'int' in k else 0.2)
        }
        for k, c in want.items()
        if c in src
    }
    out['pass_inc'] = {p: round(out['pass_att'][p] - out['pass_cmp'].get(p, 0), 2) for p in out['pass_att']}
    lost = [c for c in ('sack_fumbles_lost', 'rushing_fumbles_lost', 'receiving_fumbles_lost') if c in src]
    out['fum_lost'] = {p: round(float(v), 2) for p, v in src[lost].sum(axis=1).groupby(src.p).mean().items()}
    alls = [c for c in ('sack_fumbles', 'rushing_fumbles', 'receiving_fumbles') if c in src]
    if alls:
        out['fum'] = {p: round(float(v), 2) for p, v in src[alls].sum(axis=1).groupby(src.p).mean().items()}
    save('rules', out)


if __name__ == '__main__':
    for name in sys.argv[1:] or ['points']:
        rnd = np.random.default_rng(7)  # the same draws, whether a part runs alone or after another
        globals()[name]()
