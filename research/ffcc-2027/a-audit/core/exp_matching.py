"""REAL names. Step 1 of 2 of the identity test: who does each ranking row land on?

Player database  = every row of $FFCC_DATA/dp/db_playerids.csv that has a Sleeper id (real Sleeper ids, 6,400 players
                   including defenders, whose names can collide with fantasy players).
Ranking files    = dated public consensus lists (FantasyPros via DynastyProcess), which carry their own player id.
Truth            = the id file's FantasyPros id -> Sleeper id map.
Name variants    = nflverse's legal, football and display names of the same players (same person, other spelling).
Writes /tmp/a-core/match.json (never committed); step 2 is exp-matching.mjs.
"""
import json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '../../shared/py'))
import pandas as pd, ffdata as f

os.makedirs('/tmp/a-core', exist_ok=True)
POS = {'PK': 'K', 'PN': 'P', 'CB': 'DB', 'S': 'DB', 'DB': 'DB', 'DT': 'DL', 'DE': 'DL', 'DL': 'DL', 'LB': 'LB', 'OT': 'OL', 'T': 'OL', 'C': 'OL', 'QB': 'QB', 'RB': 'RB', 'WR': 'WR', 'TE': 'TE'}
TEAM = {'GBP': 'GB', 'KCC': 'KC', 'NEP': 'NE', 'NOS': 'NO', 'SFO': 'SF', 'TBB': 'TB', 'LVR': 'LV', 'JAC': 'JAX', 'FA': None, 'FA*': None, 'OAK': None, 'RAM': None, 'SDC': None, 'STL': None}
d = pd.read_csv(f'{f.DATA}/dp/db_playerids.csv', dtype=str, keep_default_na=False, na_values=['NA'])
d = d[d.sleeper_id.notna()].drop_duplicates('sleeper_id')
db = [dict(id=r.sleeper_id, name=r.name_, pos=POS.get(r.position), team=TEAM.get(r.team, r.team) if isinstance(r.team, str) else None,
           year=int(r.draft_year) if isinstance(r.draft_year, str) and r.draft_year.isdigit() else None) for r in d.rename(columns={'name': 'name_'}).itertuples()]
truth = d[d.fantasypros_id.notna()].drop_duplicates('fantasypros_id').set_index('fantasypros_id').sleeper_id.to_dict()
year = {r['id']: r['year'] for r in db}
drafts = {2021: '2021-05-01', 2022: '2022-04-30', 2023: '2023-04-29', 2024: '2024-04-27', 2025: '2025-04-26', 2026: '2026-04-25'}

e = f.ecr(['dynasty-op', 'dynasty-overall', 'weekly-op']).drop(columns=['gsis_id'])
def rows(page, after, before):
    s = e[(e.page_type == page) & (e.scrape_date >= after) & (e.scrape_date <= before)]
    if s.empty: return None
    s = s[s.scrape_date == s.scrape_date.min()].sort_values('ecr').drop_duplicates('fp_id')
    return dict(date=str(s.scrape_date.iloc[0])[:10], rows=[dict(name=r.player, pos=r.pos, team=(r.team or ''), truth=truth.get(r.fp_id), year=year.get(truth.get(r.fp_id))) for r in s.itertuples()])

lists = {'dynasty, December 2026': rows('dynasty-op', '2026-12-15', '2026-12-31'), 'weekly, December 2026': rows('weekly-op', '2026-12-15', '2026-12-31')}
after = {y: rows('dynasty-op', dt, str(pd.Timestamp(dt) + pd.Timedelta(days=30))[:10]) for y, dt in drafts.items()}
# When does a new class first show up in the public dynasty list? (rows of that class in the top 300, by month)
early = {}
for y in drafts:
    for m in ('01', '02', '03', '04'):
        s = rows('dynasty-op', f'{y}-{m}-01', f'{y}-{m}-28')
        if s: early[f'{y}-{m}'] = sum(r['year'] == y for r in s['rows'][:300])

p = pd.read_parquet(f'{f.DATA}/nflverse/players.parquet').drop_duplicates('gsis_id').set_index('gsis_id')
g2s = d[d.gsis_id.notna()].drop_duplicates('gsis_id').set_index('sleeper_id').gsis_id.to_dict()
variants = []
for i, r in enumerate(lists['dynasty, December 2026']['rows'][:350]):
    g = g2s.get(r['truth'])
    if g is None or g not in p.index: continue
    q = p.loc[g]; last = q.last_name
    v = dict(legal=f'{q.first_name} {last}', football=f'{q.football_name} {last}' if isinstance(q.football_name, str) else None, display=q.display_name)
    variants.append(dict(rank=i + 1, pos=r['pos'], team=r['team'], truth=r['truth'], file=r['name'], **v))
json.dump(dict(db=db, lists=lists, after=after, early=early, variants=variants), open('/tmp/a-core/match.json', 'w'))
print('database', len(db), {k: len(v['rows']) for k, v in lists.items()}, 'after drafts', {y: (v['date'], len(v['rows'])) for y, v in after.items()}, 'variants', len(variants))
print('rows of the new class in the top 300 before the draft', early)
