"""Weekly panel 2018-2026 with a point-in-time forecast for every player who was available that week.
Used only to decide who would have been STARTED (never as a valuation candidate). Cached outside the repository.

available  skill player with a stat line or an offensive snap; a quarterback only if he was the listed starter
           (both facts are known before kick-off, so no result leaks into the start decision)
fc         (k*prior + sum of this season's earlier games) / (k + games), prior = preseason consensus rank -> points curve
"""
from common import *

CACHE = pathlib.Path('/tmp/b-valuation/panel.parquet')
FANTASY_WEEKS = lambda s: 16 if s < 2021 else 17      # the last NFL week is not played in most leagues
UNRANKED = {'QB': 11.0, 'RB': 3.6, 'WR': 3.8, 'TE': 2.8}
BASE = json.loads((LAB / 'shared/params/base.json').read_text())['pos']
KICK = lambda: f.games()[lambda g: (g.game_type == 'REG') & (g.week == 1)].groupby('season').gameday.min()


def preseason_ranks(first=2020, last=2026, asof=None):
    """Positional redraft consensus rank before Week 1. asof: {season: date} moves the cut-off earlier (point-in-time backtests)."""
    e = f.ecr(['redraft-qb', 'redraft-rb', 'redraft-wr', 'redraft-te', 'redraft-offense']); e = e[(e.ecr_type == 'rp') & e.pos.isin(POS)]
    kick, out = KICK(), []
    for s in range(first, last + 1):
        cut = (asof or {}).get(s, kick[s] - pd.Timedelta(days=1))
        x = e[(e.scrape_date <= cut) & (e.scrape_date > kick[s] - pd.Timedelta(days=45))]
        for pos in POS:
            z = x[x.pos == pos]; z = z[z.scrape_date == z.scrape_date.max()].sort_values('ecr').drop_duplicates('fp_id')
            z = z.assign(season=s, prank=np.arange(1, len(z) + 1)); out.append(z[['season', 'pos', 'gsis_id', 'prank']])
    return pd.concat(out).dropna(subset=['gsis_id']).drop_duplicates(['season', 'gsis_id'])


def curve(pos, rank):
    c = np.array(BASE[pos]['ppgByPreseasonRank']); r = np.asarray(rank, float)
    return np.where(r <= len(c), np.interp(r, np.arange(1, len(c) + 1), c), np.maximum(UNRANKED[pos], c[-1] * np.exp(-.03 * (r - len(c)))))


def build():
    w = f.player_weeks(2018, 2026, f.HALF)[['gsis_id', 'name', 'position', 'season', 'week', 'team', 'pts', 'receptions']].rename(columns={'position': 'pos', 'receptions': 'rec'})
    i = f.ids().dropna(subset=['gsis_id', 'pfr_id']).drop_duplicates('pfr_id').set_index('pfr_id').gsis_id
    sc = pd.concat([pd.read_parquet(f'{f.DATA}/nflverse/snap_counts_{y}.parquet') for y in range(2018, 2027)])
    sc = sc[(sc.game_type == 'REG') & sc.position.isin(['RB', 'WR', 'TE', 'FB', 'HB']) & (sc.offense_snaps > 0)]
    sc = sc.assign(gsis_id=sc.pfr_player_id.map(i), pos=sc.position.replace({'FB': 'RB', 'HB': 'RB'})).dropna(subset=['gsis_id'])[['gsis_id', 'player', 'pos', 'season', 'week', 'team']]
    z = sc.merge(w[['gsis_id', 'season', 'week', 'pts']], on=['gsis_id', 'season', 'week'], how='left'); z = z[z.pts.isna()].rename(columns={'player': 'name'}).assign(pts=0.0, rec=0.0)
    d = pd.concat([w, z[w.columns]], ignore_index=True).drop_duplicates(['gsis_id', 'season', 'week'])
    g = f.games(); g = g[(g.game_type == 'REG') & g.season.between(2018, 2026)]
    qb = pd.concat([g[['season', 'week', c]].rename(columns={c: 'gsis_id'}) for c in ('home_qb_id', 'away_qb_id')]).dropna().assign(st=True).drop_duplicates()
    d = d.merge(qb, on=['season', 'week', 'gsis_id'], how='left'); d['available'] = (d.pos != 'QB') | d.st.fillna(False).astype(bool)
    d = d[d.week <= d.season.map(FANTASY_WEEKS)].drop(columns='st')
    pr = preseason_ranks(); d = d.merge(pr.drop(columns='pos'), on=['season', 'gsis_id'], how='left')
    d['prior'] = np.nan
    for pos in POS:
        k = d.pos == pos; d.loc[k, 'prior'] = np.where(d[k].prank.notna(), curve(pos, d[k].prank.fillna(999)), UNRANKED[pos])
    # seasons before 2020 have no archived preseason rank here: use last season's average, pulled to the unranked level
    old = d[d.available].groupby(['gsis_id', 'season']).pts.agg(['sum', 'size']).reset_index(); old['season'] += 1
    old['lp'] = (old['sum'] + 6 * 4.5) / (old['size'] + 6); d = d.merge(old[['gsis_id', 'season', 'lp']], on=['gsis_id', 'season'], how='left')
    k = d.season < 2020; d.loc[k, 'prior'] = d[k].lp.fillna(d[k].pos.map(UNRANKED)); d = d.drop(columns='lp')
    d['prior_rec'] = d.prior * d.pos.map({p: BASE[p]['recPerPoint'] for p in POS})
    d = d.sort_values(['gsis_id', 'season', 'week']).reset_index(drop=True); a = d.available.astype(float)
    gr = [d.gsis_id, d.season]
    d['n0'] = a.groupby(gr).cumsum() - a; d['s0'] = (d.pts * a).groupby(gr).cumsum() - d.pts * a; d['r0'] = (d.rec * a).groupby(gr).cumsum() - d.rec * a
    best = {}
    for pos in POS:
        q = d[(d.pos == pos) & d.available & d.season.between(2020, 2025) & (d.prior > UNRANKED[pos])]
        best[pos] = min(range(1, 25), key=lambda K: (((K * q.prior + q.s0) / (K + q.n0) - q.pts) ** 2).mean())
    kk = d.pos.map(best); d['fc'] = (kk * d.prior + d.s0) / (kk + d.n0); d['fc_rec'] = (kk * d.prior_rec + d.r0) / (kk + d.n0)
    print('prior worth this many games:', best)
    CACHE.parent.mkdir(exist_ok=True); d.drop(columns=['n0', 's0', 'r0']).to_parquet(CACHE); return d


def load():
    return pd.read_parquet(CACHE) if CACHE.exists() else build()


if __name__ == '__main__':
    d = build(); q = d[d.available & d.season.between(2020, 2025)]
    print(len(d), q.groupby('pos').apply(lambda x: pd.Series({'corr': x.fc.corr(x.pts), 'bias': (x.pts - x.fc).mean(), 'n': len(x)})))
