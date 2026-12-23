"""REAL rosters of 2020: one snapshot per league (just before its first accepted trade of weeks 2 to 9), the lists of that day, what every player scored
afterwards and where the experts ranked him a year later. For real-rosters.mjs.

Usage: python -W ignore research/ffcc-2027/d-trades/real_rosters_data.py     (after real_accept_data.py; 20 seconds) -> $FFCC_TRADES_TMP/real_rosters.json, never into the repository
Leagues and teams carry running numbers. Superflex order of 2020: the 1QB page through DynastyProcess's own conversion (real_accept_data.py)."""
import json, os, pathlib, sys
import numpy as np, pandas as pd
HERE = pathlib.Path(__file__).resolve().parent; sys.path.insert(0, str(HERE.parent / 'shared' / 'py'))
import ffdata as f                          # noqa: E402
TMP = pathlib.Path(os.environ.get('FFCC_TRADES_TMP', '/tmp/d-trades')); D = os.environ.get('FFCC_DATA', '/home/user/ffcc-data'); Y = 2020
T = json.loads((TMP / 'accept_players.json').read_text()); rows = [json.loads(x) for x in open(TMP / 'accept.jsonl')]; first = {}
for r in rows:
    ids = [i for t in r['rosters'] for i in t]
    if 2 <= r['week'] <= 9 and len(ids) == len(set(ids)) and min(map(len, r['rosters'])) >= 20 and (r['league'] not in first or r['week'] < first[r['league']]['week']): first[r['league']] = r
L = list(first.values()); days = sorted({r['day'] for r in L}); ids = f.ids().dropna(subset=['fp_id']).drop_duplicates('fp_id').set_index('fp_id')
num = lambda c: w[c].fillna(0) if c in w else 0
w = pd.read_parquet(f'{D}/nflverse/stats_player_week_{Y}.parquet'); w = w[w.season_type == 'REG']
w['pts'] = num('passing_yards') * .04 + num('passing_tds') * 4 - num('passing_interceptions') + num('rushing_yards') * .1 + num('rushing_tds') * 6 + num('receptions') * .5 + num('receiving_yards') * .1 + num('receiving_tds') * 6 - 2 * (num('sack_fumbles_lost') + num('rushing_fumbles_lost') + num('receiving_fumbles_lost')) + 2 * (num('passing_2pt_conversions') + num('rushing_2pt_conversions') + num('receiving_2pt_conversions'))
pts = {}
for i, k, p, r in zip(w.player_id, w.week, w.pts, num('receptions')): pts.setdefault(i, {})[int(k)] = [round(float(p), 2), float(r)]
ro = pd.read_parquet(f'{D}/nflverse/roster_weekly_{Y}.parquet'); team = ro.sort_values('week').drop_duplicates('gsis_id', keep='last').set_index('gsis_id').team.to_dict()
ir = {k: set(v) for k, v in ro[ro.status.isin(['RES', 'PUP', 'NON'])].groupby('gsis_id').week}
q = pd.read_parquet(f'{D}/nflverse/injuries_{Y}.parquet'); hurt = {(a, int(b)): c for a, b, c in zip(q.gsis_id, q.week, q.report_status)}
need = {i for d in days for i in T[d]} | {i for r in L for t in r['rosters'] for i in t}
e = pd.read_parquet(f'{D}/dp/db_fpecr.parquet', columns=['page_type', 'ecr_type', 'scrape_date', 'player', 'id', 'pos', 'ecr']); e['scrape_date'] = pd.to_datetime(e.scrape_date); e['id'] = e['id'].astype(str).str.replace('.0', '', regex=False)
def snap(kind, pages, date):
    d = e[(e.ecr_type == kind) & e.page_type.isin(pages) & (e.scrape_date <= date) & (e.scrape_date > pd.Timestamp(date) - pd.Timedelta(days=30)) & e.pos.isin(['QB', 'RB', 'WR', 'TE'])]; d = d[d.scrape_date == d.scrape_date.max()].sort_values('ecr').drop_duplicates('id'); print(kind, date, len(d), d.scrape_date.max()); return [str(i) for i in d.id]
later = {'sf': snap('dsf', ['dynasty-op'], f'{Y + 1}-11-01'), 'one': snap('do', ['dynasty-overall', 'dynasty-offense'], f'{Y + 1}-11-01')}
P = {}
for i in need | set(later['sf']) | set(later['one']):
    x = ids.loc[i] if i in ids.index else None; g = None if x is None or x.gsis_id != x.gsis_id else x.gsis_id; pos = next((T[d][i][0] for d in days if i in T[d]), None) or (None if x is None else {'FB': 'RB'}.get(x.position, x.position))
    if pos not in ('QB', 'RB', 'WR', 'TE'): continue
    P[i] = {'pos': pos, 'team': team.get(g), 'birth': None if x is None or x.birthdate != x.birthdate else str(x.birthdate)[:10], 'drafted': None if x is None or x.draft_year != x.draft_year else int(x.draft_year), 'weeks': pts.get(g, {}),
            'ir': sorted(int(k) for k in ir.get(g, [])), 'report': {k: hurt[(g, k)] for k in range(1, 18) if hurt.get((g, k)) in ('Out', 'Doubtful', 'Questionable')}}
order = {d: {**{k: [i for i, _ in sorted(((i, v[c]) for i, v in T[d].items() if v[c] > 0), key=lambda z: -z[1])] for k, c in (('one', 3), ('sf', 4))}, 'season': {p: [i for i, _ in sorted(((i, v[1]) for i, v in T[d].items() if v[0] == p), key=lambda z: -z[1])] for p in ('QB', 'RB', 'WR', 'TE')}} for d in days}
json.dump({'season': Y, 'leagues': L, 'players': P, 'order': order, 'later': later}, open(TMP / 'real_rosters.json', 'w'))
have = [np.mean([i in P and bool(P[i]['weeks']) for i in t]) for r in L for t in r['rosters']]; print('leagues', len(L), 'Superflex', sum(r['sf'] for r in L), 'players', len(P), 'rostered players with points in 2020', round(float(np.mean(have)), 2))
