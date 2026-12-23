"""REAL panel for the winner's curse test: dated dynasty consensus, simple private opinions about it, and what happened 12 months later.

Usage (from the repository root, about 40 seconds):  python -W ignore research/ffcc-2027/d-trades/real_panel.py
Writes player-level rows to $FFCC_TRADES_TMP (default /tmp/d-trades), never into the repository.

One row per (page, decision date, player). Nothing dated after the decision date enters an opinion.
  seen   mean value of the last 3 snapshots up to the date          -> what a manager sees, used for every opinion
  cost   mean value of the snapshots in the 28 days after the date   -> what the trade really costs (keeps page noise from paying for itself)
  later  the same 28-day window one year later, 0 if he left the page -> the outcome
Opinions are rankings turned into market units (the k-th best by the opinion gets the k-th highest price), as the app does with an own CSV.
"""
import functools, os, pathlib, sys
import numpy as np, pandas as pd
HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'b-valuation' / 'py'))
from common import POS, add_pid, births, f                      # noqa: E402  identities linked across the NFL Draft (workstreams B and C)
from aging import fit_until                                     # noqa: E402  ageing curves from seasons that ended before 2020

TMP = pathlib.Path(os.environ.get('FFCC_TRADES_TMP', '/tmp/d-trades')); TMP.mkdir(parents=True, exist_ok=True)
PAGES = {'sf': (['dynasty-op'], '2021-03-01'), 'oneqb': (['dynasty-offense', 'dynasty-overall'], '2020-02-01')}   # before March 2021 one expert stood behind the Superflex page
REPL = {'sf': {'QB': 13.6, 'RB': 7.0, 'WR': 6.6, 'TE': 6.8}, 'oneqb': {'QB': 16.6, 'RB': 7.0, 'WR': 6.6, 'TE': 6.8}}         # b-valuation/results/replacement.json (12 teams)
GAMES, BETA = 15, .85


@functools.lru_cache(maxsize=2)
def page(kind):
    pages, first = PAGES[kind]; e = f.ecr(pages); e = e[e.pos.isin(POS) & e.ecr_type.isin(['do', 'dsf']) & (e.player != 'Player Name') & (e.scrape_date >= first)]   # the old page mixes overall, positional and rookie ranks
    e = add_pid(e); e['value'] = f.dp_value_from_ecr(e.ecr); e = e.sort_values('ecr').drop_duplicates(['scrape_date', 'pid'])
    n = e.groupby('scrape_date').pid.size(); return e[e.scrape_date.isin(n[n >= 150].index)]


def dates(kind):
    lo = pd.Timestamp(PAGES[kind][1]); hi = page(kind).scrape_date.max()
    return [d for y in range(2020, 2026) for d in (pd.Timestamp(y, 2, 15), pd.Timestamp(y, 5, 15), pd.Timestamp(y, 8, 25), pd.Timestamp(y, 11, 15))
            if d >= lo + pd.Timedelta(days=20) and d + pd.Timedelta(days=365) <= hi]


def window(e, a, b):
    """Mean value in (a, b]; a player missing from some of the snapshots counts as 0 on those."""
    x = e[(e.scrape_date > a) & (e.scrape_date <= b)]; k = x.scrape_date.nunique()
    return x.groupby('pid').value.sum() / max(k, 1), k


@functools.lru_cache(maxsize=1)
def games():
    w = f.player_weeks(2016, 2026, f.HALF)[['gsis_id', 'position', 'season', 'week', 'game_id', 'pts']]
    w = w.merge(f.games()[['game_id', 'gameday']], on='game_id'); return w[w.week <= np.where(w.season < 2021, 16, 17)]


AGE = fit_until(2019)


def production_opinion(x, t, kind):
    """What a careful analyst without market data would say: points per game of the last three seasons (recent games count more, four games
    of prior), aged with pre-2020 curves, five discounted seasons above a free replacement. Players without NFL games keep the market view."""
    g = games(); g = g[(g.gameday < t) & g.gsis_id.isin(x.gsis_id)]; yrs = (t - g.gameday).dt.days / 365.25; g = g.assign(w=np.select([yrs < 1, yrs < 2, yrs < 3], [1, .6, .3], 0.0))
    s = g.assign(wp=g.w * g.pts).groupby('gsis_id')[['w', 'wp']].sum(); r = x.pos.map(REPL[kind]); w, wp = (x.gsis_id.map(s[c]).fillna(0).to_numpy() for c in ('w', 'wp'))
    ppg = (wp + 4 * .6 * r) / (w + 4); from scipy.stats import norm
    tot, mult, live, age = np.zeros(len(x)), np.ones(len(x)), np.ones(len(x)), x.age.to_numpy().copy()
    for h in range(1, 6):
        sd = np.array([AGE[p]['sd'][h] for p in x.pos]); z = (ppg * mult - r) / sd; tot += BETA ** (h - 1) * live * GAMES * sd * (z * norm.cdf(z) + norm.pdf(z))
        i = [int(np.clip(np.floor(a), AGE[p]['lo'], AGE[p]['hi'])) - AGE[p]['lo'] for a, p in zip(age, x.pos)]
        mult *= np.array([AGE[p]['prod'][j] for j, p in zip(i, x.pos)]); live *= np.array([AGE[p]['plays'][j] for j, p in zip(i, x.pos)]); age += 1
    return pd.Series(np.where(w > 0, tot, np.nan), x.index), pd.Series(np.where(w > 0, ppg, np.nan), x.index)


def as_market(score, market):
    """Private ranking in market units. Players the opinion says nothing about (NaN) keep their market value."""
    k = score.notna(); out = market.astype(float).copy(); r = score[k].rank(ascending=False, method='first').astype(int) - 1
    out[k] = np.sort(market[k].to_numpy())[::-1][r]; return out


def build(kind, top=220):
    e = page(kind); rows = []; b = births(); D = sorted(e.scrape_date.unique())
    for t in dates(kind):
        last = [d for d in D if d <= t][-3:]
        if (t - last[-1]).days > 28: continue
        seen, _ = window(e, last[0] - pd.Timedelta(days=1), last[-1]); cost, k0 = window(e, t, t + pd.Timedelta(days=28)); later, k1 = window(e, t + pd.Timedelta(days=365), t + pd.Timedelta(days=393))
        if k1 == 0: later, k1 = window(e, t + pd.Timedelta(days=345), t + pd.Timedelta(days=373))
        if not (k0 and k1): continue
        old = [d for d in D if d <= t - pd.Timedelta(days=91)][-3:]; past = window(e, old[0] - pd.Timedelta(days=1), old[-1])[0] if len(old) == 3 and (t - old[-1]).days < 130 else None
        info = e[e.scrape_date <= t].sort_values('scrape_date').drop_duplicates('pid', keep='last').set_index('pid')[['gsis_id', 'pos', 'sd', 'ecr']]
        x = pd.DataFrame({'seen': seen}).join(info).reset_index(); q = b.reindex(x.gsis_id); x['age'] = (t.to_datetime64() - q.birth_date.to_numpy()) / np.timedelta64(1, 'D') / 365.25
        x['rookie'] = q.rookie_season.to_numpy(); held = ~(x.rookie > t.year) & ~((x.rookie == t.year) & (t < pd.Timestamp(t.year, 5, 1))); x = x[held & x.gsis_id.notna()].sort_values('seen', ascending=False).head(top).reset_index(drop=True)
        x['age'] = x.age.fillna(x.groupby('pos').age.transform('median')); x['page'], x['date'], x['year'] = kind, t, t.year; x['cost'] = x.pid.map(cost).fillna(0); x['later'] = x.pid.map(later).fillna(0); x['past'] = x.pid.map(past) if past is not None else np.nan
        was = (x.rookie + 4 / 12) <= (t - pd.Timedelta(days=91)).year + (t - pd.Timedelta(days=91)).month / 12; x['past'] = np.where(was, x.past.fillna(0), np.nan) if past is not None else np.nan
        sc, x['ppg'] = production_opinion(x, t, kind); x['production'] = as_market(sc, x.seen)
        g = games(); y = g[(g.gameday >= t) & (g.gameday < t + pd.Timedelta(days=365))]; y = y.assign(a=y.pts - y.position.map(REPL[kind])).groupby('gsis_id').a.sum().clip(lower=0); x['points'] = x.gsis_id.map(y).fillna(0)
        rows.append(x)
    return pd.concat(rows, ignore_index=True)


if __name__ == '__main__':
    d = pd.concat([build('sf'), build('oneqb')], ignore_index=True); d.to_parquet(TMP / 'real_panel.parquet')
    print(d.groupby(['page', 'date']).agg(n=('pid', 'size'), seen=('seen', 'sum'), cost=('cost', 'sum'), later=('later', 'sum'), noopinion=('ppg', lambda x: x.isna().sum()), past=('past', lambda x: x.notna().sum()), points=('points', 'mean')).round(0).to_string())
