"""Real players, dated expert ranks and real weekly points for the football review. Output holds real names: it goes to /tmp only.
   python -I review/2/world.py 2026 /tmp/rev2      needs the public data in $FFCC_DATA (default /home/user/ffcc-data)
World of season Y: start-up draft in August Y-2, two rookie drafts, then August Y and the end of October Y (before week 9)."""
import json, os, sys
import pandas as pd
D = os.environ.get('FFCC_DATA', '/home/user/ffcc-data'); Y = int(sys.argv[1]); OUT = sys.argv[2]
num = lambda s: pd.to_numeric(s, errors='coerce')
e = pd.read_parquet(f'{D}/dp/db_fpecr.parquet', columns=['page_type', 'ecr_type', 'scrape_date', 'player', 'id', 'pos', 'team', 'ecr', 'sd'])
e['scrape_date'] = pd.to_datetime(e.scrape_date); e['id'] = e['id'].astype(str).str.replace('.0', '', regex=False)
def snap(kind, page, date, back=45):
    d = e[(e.ecr_type == kind) & (e.page_type == page) & (e.scrape_date <= date) & (e.scrape_date > pd.Timestamp(date) - pd.Timedelta(days=back))]
    return d[d.scrape_date == d.scrape_date.max()].sort_values('ecr') if len(d) else d
dates = {'startup': f'{Y-2}-08-31', 'rookies1': f'{Y-1}-05-20', 'summer1': f'{Y-1}-08-31', 'rookies2': f'{Y}-05-20', 'august': f'{Y}-08-31', 'week9': f'{Y}-11-02', 'spring': f'{Y}-04-12', 'later': f'{Y+1}-08-31', 'december': f'{Y}-12-20'}
# Added by the PI for a replication on seasons the review had not looked at. The Superflex consensus is usable from spring 2021, so these leagues are younger: 2022 starts in August 2021, 2021 in April 2021.
if Y == 2022: dates.update(startup='2021-08-31')
if Y == 2021: dates.update(startup='2021-04-20', rookies1='2021-04-20', summer1='2021-04-20')
ids = pd.read_csv(f'{D}/dp/db_playerids.csv', low_memory=False); ids = ids[ids.fantasypros_id.notna()].copy()
ids['fp'] = num(ids.fantasypros_id).astype('Int64').astype(str); ids = ids.drop_duplicates('fp').set_index('fp')
dyn, sea, names, spread = {}, {}, {}, {}
for k, d in dates.items():
    s = snap('dsf', 'dynasty-op', d)
    if not len(s): continue
    dyn[k] = [str(x) for x in s.id]; spread[k] = {str(i): round(float(x), 1) for i, x in zip(s.id, s.sd) if x == x}
    for i, n, p, t in zip(s.id, s.player, s.pos, s.team): names.setdefault(str(i), {})['name'] = n; names[str(i)]['pos'] = p; names[str(i)]['team' if k in ('august', 'week9') else 'team_old'] = t
for k in ('startup', 'summer1', 'spring', 'august', 'week9'):
    sea[k] = {}
    for p in ('qb', 'rb', 'wr', 'te'):
        s = snap('rp', f'redraft-{p}', dates[k]); sea[k][p.upper()] = [str(x) for x in s.id]
        for i, n, t in zip(s.id, s.player, s.team): names.setdefault(str(i), {}).update(name=n, pos=p.upper()); names[str(i)]['team' if k in ('august', 'week9') else 'team_old'] = t
    s = snap('rsf', 'redraft-op', dates[k]) if k != 'week9' else []; sea[k]['all'] = [str(x) for x in s.id] if len(s) else []
w = pd.read_parquet(f'{D}/nflverse/stats_player_week_{Y}.parquet'); w = w[w.season_type == 'REG']; g = lambda c: w[c].fillna(0) if c in w else 0
w['pts'] = g('passing_yards') * .04 + g('passing_tds') * 4 - g('passing_interceptions') + g('rushing_yards') * .1 + g('rushing_tds') * 6 + g('receptions') * .5 + g('receiving_yards') * .1 + g('receiving_tds') * 6 - 2 * (g('sack_fumbles_lost') + g('rushing_fumbles_lost') + g('receiving_fumbles_lost')) + 2 * (g('passing_2pt_conversions') + g('rushing_2pt_conversions') + g('receiving_2pt_conversions'))
w['rec'] = g('receptions'); pts = {}
for i, k, p, r in zip(w.player_id, w.week, w.pts, w.rec): pts.setdefault(i, {})[int(k)] = [round(float(p), 2), float(r)]
r = pd.read_parquet(f'{D}/nflverse/roster_weekly_{Y}.parquet'); r = r[r.week.isin([8, 9])].sort_values('week'); ir = set(r[r.status.isin(['RES', 'PUP', 'NON'])].groupby('gsis_id').week.max()[lambda s: s >= 9].index)
q = pd.read_parquet(f'{D}/nflverse/injuries_{Y}.parquet'); q = q[q.week == 9].drop_duplicates('gsis_id').set_index('gsis_id').report_status.to_dict()
gm = pd.read_parquet(f'{D}/nflverse/games.parquet'); gm = gm[(gm.season == Y) & (gm.game_type == 'REG')]; clubs = sorted(set(gm.home_team)); byes = {c: sorted(set(range(5, 15)) - set(gm[(gm.home_team == c) | (gm.away_team == c)].week)) for c in clubs}; byes = {c: (b[0] if b else None) for c, b in byes.items()}
fix = {'JAC': 'JAX', 'LAR': 'LA', 'LVR': 'LV', 'KCC': 'KC', 'NOS': 'NO', 'TBB': 'TB', 'GBP': 'GB', 'SFO': 'SF', 'NEP': 'NE'}
out = {}
for i, n in names.items():
    if n['pos'] not in ('QB', 'RB', 'WR', 'TE'): continue
    x = ids.loc[i] if i in ids.index else None; gs = None if x is None or x.gsis_id != x.gsis_id else x.gsis_id; t = n.get('team') or n.get('team_old'); t = fix.get(t, t)
    out[i] = {'name': n['name'], 'pos': n['pos'], 'team': t if t in clubs else None, 'birth': None if x is None or x.birthdate != x.birthdate else str(x.birthdate)[:10], 'drafted': None if x is None or x.draft_year != x.draft_year else int(x.draft_year),
              'status': 'IR' if gs in ir else (q.get(gs) if q.get(gs) in ('Out', 'Doubtful', 'Questionable') else None), 'weeks': pts.get(gs, {})}
json.dump({'season': Y, 'dates': dates, 'players': out, 'dynasty': dyn, 'seasonal': sea, 'byes': byes, 'spread': spread}, open(f'{OUT}/world_{Y}.json', 'w'))
print(Y, len(out), {k: len(v) for k, v in dyn.items()}, {k: len(v['RB']) for k, v in sea.items()}, 'IR week 9', sum(p['status'] == 'IR' for p in out.values()), 'with points', sum(bool(p['weeks']) for p in out.values()), 'byes', len(byes))
