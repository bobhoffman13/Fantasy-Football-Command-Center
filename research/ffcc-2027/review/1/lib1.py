"""Reviewer 1 (statistics): own loaders. Raw files only; nothing from the authors' modules is imported.
Player, league and team level tables stay in /tmp/rev1. Only aggregates are printed or saved."""
import glob, json, os, re, unicodedata
import numpy as np, pandas as pd, pyarrow.dataset as ds
from scipy import stats
D = '/home/user/ffcc-data'; M = '/home/user/dynastyprocess/data-mfl_public/safeleagues'; TMP = '/tmp/rev1'; os.makedirs(TMP, exist_ok=True)
HERE = os.path.dirname(os.path.abspath(__file__)); SK = ['QB', 'RB', 'WR', 'TE']
FIX = {'JAC': 'JAX', 'LAR': 'LA', 'WSH': 'WAS', 'OAK': 'LV', 'SD': 'LAC', 'STL': 'LA', 'KCC': 'KC', 'NEP': 'NE', 'NOS': 'NO', 'SFO': 'SF', 'TBB': 'TB', 'GBP': 'GB', 'LVR': 'LV', 'HST': 'HOU', 'BLT': 'BAL', 'CLV': 'CLE', 'ARZ': 'ARI'}

def norm(s):
    s = unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower().replace('-', ' ')
    return re.sub(r'\b(jr|sr|ii|iii|iv|v)\b', '', re.sub(r"[^a-z ]", '', s)).replace(' ', '')

def ids():
    d = pd.read_csv(f'{D}/dp/db_playerids.csv', dtype=str); d['position'] = d.position.replace({'FB': 'RB'}); return d

def pages(names, types=None):
    f = ds.field('page_type').isin(names)
    t = ds.dataset(f'{D}/dp/db_fpecr.parquet').to_table(columns=['page_type', 'ecr_type', 'fp_page', 'player', 'id', 'pos', 'team', 'ecr', 'sd', 'scrape_date'], filter=f).to_pandas()
    t['day'] = pd.to_datetime(t.scrape_date); t['pos'] = t.pos.replace({'FB': 'RB'})
    if types: t = t[t.ecr_type.isin(types)]
    return t

def games():
    g = pd.read_parquet(f'{D}/nflverse/games.parquet'); g['gameday'] = pd.to_datetime(g.gameday)
    for c in ('home_team', 'away_team'): g[c] = g[c].replace(FIX)
    return g[g.game_type == 'REG']

def points(y0, y1, rec=.5, passtd=4., te=0.):
    out = []
    for y in range(y0, y1 + 1):
        d = pd.read_parquet(f'{D}/nflverse/stats_player_week_{y}.parquet'); d = d[d.season_type == 'REG']; z = lambda c: d[c].fillna(0) if c in d else 0.
        pos = d.position.replace({'FB': 'RB', 'HB': 'RB'})
        p = (.04 * z('passing_yards') + passtd * z('passing_tds') - z('passing_interceptions') + .1 * z('rushing_yards') + 6 * z('rushing_tds') + rec * z('receptions') + .1 * z('receiving_yards') + 6 * z('receiving_tds')
             - 2 * (z('sack_fumbles_lost') + z('rushing_fumbles_lost') + z('receiving_fumbles_lost')) + 2 * (z('passing_2pt_conversions') + z('rushing_2pt_conversions') + z('receiving_2pt_conversions')) + te * z('receptions') * (pos == 'TE'))
        out.append(pd.DataFrame({'gsis': d.player_id, 'pos': pos, 'season': y, 'week': d.week, 'pts': p}))
    d = pd.concat(out, ignore_index=True); return d[d.pos.isin(SK)]

def tci(x, logs=False):
    x = np.asarray([v for v in x if np.isfinite(v)], float); n = len(x); m = x.mean(); se = x.std(ddof=1) / np.sqrt(n); h = stats.t.ppf(.975, n - 1) * se
    r = [m, m - h, m + h]; r = [float(np.exp(v)) for v in r] if logs else [float(v) for v in r]
    return {'est': round(r[0], 3), 'ci': [round(r[1], 3), round(r[2], 3)], 'n_units': n, 'positive': int((x > 0).sum()), 'p': float(2 * stats.t.sf(abs(m) / max(se, 1e-12), n - 1))}

def value(ecr): return 10376. * np.exp(-.02343 * np.asarray(ecr, float))          # the lab's scale
def market(rank, a=1.33): return 10000. * ((np.asarray(rank, float) + 12) / 13) ** -a   # the lab's curve from real trades (R1), Superflex

def save(name, o):
    def c(v):
        if isinstance(v, dict): return {str(k): c(q) for k, q in v.items()}
        if isinstance(v, (list, tuple, np.ndarray)): return [c(q) for q in v]
        if isinstance(v, (np.integer,)): return int(v)
        if isinstance(v, (float, np.floating)): return None if not np.isfinite(v) else round(float(v), 4)
        if isinstance(v, np.bool_): return bool(v)
        return v
    os.makedirs(f'{HERE}/results', exist_ok=True); open(f'{HERE}/results/{name}.json', 'w').write(json.dumps(c(o), indent=1)); print(json.dumps(c(o))[:3500])
