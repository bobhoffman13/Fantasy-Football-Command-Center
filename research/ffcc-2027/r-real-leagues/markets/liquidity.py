"""Market liquidity (REAL, described): how often does a player of a given price, position and age change hands in a season, and is he sold at the price of the list?
12-team dynasty leagues of data-mfl_public with trades, 2019 to 2021. Tier = consensus rank on the day of the trade (own format). A player that high is owned in practically
every such league, so traded / (players in the tier x league-seasons) is the chance that one of them is traded within a year. Run after build.py: python liquidity.py -> results/liquidity.json"""
import json, pathlib
import numpy as np, pandas as pd
import common as c

HERE = pathlib.Path(__file__).resolve().parent
TIERS = [(1, 12), (13, 36), (37, 72), (73, 120), (121, 200)]


def main():
    a = pd.read_parquet(c.TMP / 'assets.parquet'); one = pd.read_parquet(c.TMP / 'one.parquet'); lg = c.rl.leagues(); lg = lg[lg['size'].eq(12) & lg.dynasty & ~lg.best_ball.fillna(False).astype(bool)]
    a = a[a.cls.eq('player') & a.pid.notna()].merge(lg[['league_id', 'year', 'sf']].rename(columns={'sf': 'fmt_sf'}), on=['league_id', 'year']); act = a.drop_duplicates(['league_id', 'year'])[['league_id', 'year', 'fmt_sf']]
    dates = np.array(sorted(one.date.unique())); i = np.clip(np.searchsorted(dates, a.day.to_numpy().astype(dates.dtype), side='right') - 1, 0, None); a = a.drop(columns=[x for x in ('date', 'rk', 'srk', 'p') if x in a]).assign(date=dates[i])
    a = a.merge(one[['date', 'pid', 'rk', 'srk', 'pos']].rename(columns={'pos': 'p'}), on=['date', 'pid'], how='inner'); a['rank'] = np.where(a.fmt_sf, a.srk, a.rk); a = a.drop_duplicates(['league_id', 'year', 'trade_id', 'pid'])
    out = {'_meta': {'label': 'REAL, described', 'script': 'liquidity.py', 'leagues': int(act.league_id.nunique()), 'leagueSeasons': int(len(act)), 'note': 'leagues without a single trade in a season are not in the count, so true rates are somewhat lower'}}
    r = np.random.default_rng(3)
    for sf, name in ((True, 'superflex'), (False, 'oneQb')):
        n = act[act.fmt_sf.eq(sf)]; x = a[a.fmt_sf.eq(sf)]; col = 'srk' if sf else 'rk'; ids = n.league_id.unique(); seasons = n.groupby('league_id').size(); out[name] = {'leagueSeasons': int(len(n)), 'tiers': {}, 'positions': {}}
        for lo, hi in TIERS:
            k = x[x['rank'].between(lo, hi)]; cnt = k.groupby('league_id').size().reindex(ids, fill_value=0); size = hi - lo + 1; b = [cnt.reindex(s).sum() / (seasons.reindex(s).sum() * size) for s in (r.choice(ids, len(ids)) for _ in range(1000))]
            out[name]['tiers'][f'{lo}-{hi}'] = {'tradedPerSeason': round(float(cnt.sum() / (len(n) * size)), 3), 'range95': [round(float(v), 3) for v in np.percentile(b, [2.5, 97.5])]}
        top = one[one[col].le(120)]; share = top.groupby(['date', 'pos']).size().groupby('pos').mean(); k = x[x['rank'].le(120)]
        for q in ('QB', 'RB', 'WR', 'TE'): out[name]['positions'][q] = round(float((k.p.eq(q)).sum() / (len(n) * share[q])), 3)
    (HERE / 'results/liquidity.json').write_text(json.dumps(out, indent=1) + '\n'); print(json.dumps(out))


if __name__ == '__main__': main()
