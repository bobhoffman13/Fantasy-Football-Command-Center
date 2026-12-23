"""Real seasons for the draft simulator: dated preseason boards, weekly consensus projections, actual points.

  FFCC_DATA=<dir> python -W ignore research/ffcc-2027/g-draft/py/extract.py [season ...]

Output stays OUTSIDE the repository ($FFCC_DRAFT_TMP, default /tmp/g-draft, folder data/): it holds player-level expert
rankings. Needs $FFCC_WORK/fp_weekly_history.parquet (default /tmp/weekly) from e-models/weekly/extract_weekly_history.py for
the Sunday-morning snapshots of 2021 onwards; without it the Thursday snapshots are used.

Point-in-time rules
  board     last consensus snapshot at least one day before the first kickoff (5 to 7 days before: a normal draft date)
  weekly    last Sunday snapshot at least 30 minutes before the main kickoff (2021 on); Thursday evening in 2020
  inactive  a player who did not play is not startable that week: the list is public 90 minutes before kickoff
2019 is a bonus season: its board comes from the archive folder (dates from file names only) and has no weekly consensus.
"""
import io, json, os, re, subprocess, sys
from pathlib import Path
import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / 'shared' / 'py'))
import ffdata as f  # noqa: E402

OUT = Path(os.environ.get('FFCC_DRAFT_TMP', '/tmp/g-draft')) / 'data'
WORK = os.environ.get('FFCC_WORK', '/tmp/weekly')
POS = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF']
TEAM = {'JAC': 'JAX', 'LAR': 'LA', 'WSH': 'WAS', 'OAK': 'LV', 'LVR': 'LV', 'GBP': 'GB', 'KCC': 'KC', 'NEP': 'NE', 'NOS': 'NO',
        'SFO': 'SF', 'TBB': 'TB', 'SD': 'LAC', 'STL': 'LA', 'SL': 'LA', 'ARZ': 'ARI', 'BLT': 'BAL', 'CLV': 'CLE', 'HST': 'HOU'}
WEEKS = 17                      # league weeks; in 2020 and earlier the NFL's own last week (17) is simply not used by the simulator


def fixt(s):
    return s.replace(TEAM)


def norm(s):
    s = re.sub(r"[^a-z ]", '', str(s).lower().replace('-', ' '))
    return re.sub(r'\b(jr|sr|ii|iii|iv|v)\b', '', s).replace(' ', '')


def archive():
    d = pd.read_parquet(f'{f.DATA}/dp/db_fpecr.parquet', columns=['page_type', 'fp_page', 'ecr_type', 'player', 'id', 'pos', 'team', 'ecr', 'sd', 'best', 'worst', 'scrape_date'])
    d['scrape_date'] = pd.to_datetime(d.scrape_date)
    d = d.rename(columns={'id': 'fp_id'})
    d['pos'] = d.pos.replace({'PK': 'K', 'DST': 'DEF'})
    d = d[d.pos.isin(POS)].copy()
    d['team'] = fixt(d.team)
    d['page'] = d.fp_page.str.replace('/nfl/rankings/', '', regex=False).str.replace('.php', '', regex=False)
    return d


def games():
    g = f.games()
    g = g[g.game_type == 'REG'].copy()
    g['home_team'], g['away_team'] = fixt(g.home_team), fixt(g.away_team)
    g['kick'] = pd.to_datetime(g.gameday.dt.strftime('%Y-%m-%d') + ' ' + g.gametime.fillna('13:00')).dt.tz_localize('America/New_York')
    return g


def stats(season):
    """Half-PPR points of every player-game, kickers and team defences included (Sleeper default scoring for those two)."""
    s = pd.read_parquet(f'{f.DATA}/nflverse/stats_player_week_{season}.parquet')
    s = s[s.season_type == 'REG'].copy()
    s['team'], s['opponent_team'] = fixt(s.team), fixt(s.opponent_team)
    g = lambda c: s[c].fillna(0) if c in s else pd.Series(0.0, index=s.index)
    s['pts'], s['rec'] = f.score(s, f.HALF), g('receptions')
    k = s.position.eq('K')
    s.loc[k, 'pts'] = (3 * (g('fg_made_0_19') + g('fg_made_20_29') + g('fg_made_30_39')) + 4 * g('fg_made_40_49')
                       + 5 * (g('fg_made_50_59') + g('fg_made_60_')) + g('pat_made') - g('fg_missed') - g('pat_missed'))[k]
    off = s[s.position.isin(['QB', 'RB', 'WR', 'TE', 'FB', 'HB', 'K']) | (s.pts != 0)]
    off = off.assign(position=off.position.replace({'FB': 'RB', 'HB': 'RB'}))
    ply = off.groupby(['player_id', 'week']).agg(pts=('pts', 'sum'), rec=('rec', 'sum'), position=('position', 'first'), team=('team', 'first'),
                                                 name=('player_display_name', 'first')).reset_index()
    s['dtd'] = g('def_tds') + g('special_teams_tds') + g('fumble_recovery_tds').where(g('fumble_recovery_opp') > 0, 0)
    s['blk'] = g('def_punt_blocks') + g('def_pat_blocks') + g('def_fg_blocks')
    dc = ['def_sacks', 'def_interceptions', 'fumble_recovery_opp', 'def_safeties', 'def_fumbles_forced']
    for c in dc:
        s[c] = g(c)
    t = s.groupby(['team', 'week'])[['dtd', 'blk'] + dc].sum().reset_index()
    gm = games(); gm = gm[(gm.season == season) & gm.home_score.notna()]
    pa = pd.concat([gm[['week', 'home_team', 'away_score']].set_axis(['week', 'team', 'pa'], axis=1),
                    gm[['week', 'away_team', 'home_score']].set_axis(['week', 'team', 'pa'], axis=1)])
    t = t.merge(pa, on=['week', 'team'])
    tier = np.select([t.pa <= 0, t.pa <= 6, t.pa <= 13, t.pa <= 20, t.pa <= 27, t.pa <= 34], [10, 7, 4, 1, 0, -1], -4)
    t['pts'] = 6 * t.dtd + 2 * t.blk + t.def_sacks + 2 * t.def_interceptions + 2 * t.fumble_recovery_opp + 2 * t.def_safeties + t.def_fumbles_forced + tier
    dst = pd.DataFrame({'player_id': 'DEF_' + t.team, 'week': t.week, 'pts': t.pts, 'rec': 0.0, 'position': 'DEF', 'team': t.team, 'name': t.team + ' Defense'})
    a = pd.concat([ply, dst], ignore_index=True)
    return a[a.week <= WEEKS]


def snaps(season):
    p = pd.read_parquet(f'{f.DATA}/nflverse/players.parquet', columns=['gsis_id', 'pfr_id']).dropna().drop_duplicates('pfr_id')
    m = dict(zip(p.pfr_id, p.gsis_id))
    d = pd.read_parquet(f'{f.DATA}/nflverse/snap_counts_{season}.parquet')
    d = d[(d.game_type == 'REG') & (d.offense_snaps > 0)]
    return set(zip(d.pfr_player_id.map(m), d.week))


def identity(d, st):
    """fp_id -> gsis id; team defences by club; the rest by a unique name and position in that season's statistics."""
    m = f.fp_to_gsis()
    g = d.fp_id.map(m).astype(object)
    g = g.where(d.pos != 'DEF', 'DEF_' + d.team.astype(str))
    x = st[st.position.isin(POS)].drop_duplicates('player_id')
    nm = x.assign(k=x.name.map(norm)).groupby(['k', 'position']).player_id.agg(['nunique', 'first'])
    nm = nm[nm['nunique'] == 1]['first'].to_dict()
    miss = g.isna()
    g[miss] = [nm.get((norm(p), q)) for p, q in zip(d.player[miss], d.pos[miss])]
    return g.where(g.notna(), 'fp' + d.fp_id.astype(str))


PAGES = {'one': 'ppr-cheatsheets', 'sf': 'ppr-superflex-cheatsheets', 'QB': 'qb-cheatsheets', 'RB': 'ppr-rb-cheatsheets', 'WR': 'ppr-wr-cheatsheets',
         'TE': 'ppr-te-cheatsheets', 'K': 'k-cheatsheets', 'DEF': 'dst-cheatsheets'}


def preseason(arc, season, kick):
    """{one: overall 1QB page (FULL PPR), sf: Superflex page (2021 on), QB..DEF: positional pages} at the last date before kickoff."""
    if season == 2019:
        return preseason_2019()
    a = arc[(arc.scrape_date < kick) & (arc.scrape_date > kick - pd.Timedelta(days=45)) & arc.page_type.str.startswith('redraft')]
    out, dates = {}, {}
    for k, p in PAGES.items():
        x = a[a.page == p]
        if x.empty:
            continue
        x = x[x.scrape_date == x.scrape_date.max()].sort_values('ecr').drop_duplicates('fp_id')
        out[k], dates[k] = x, str(x.scrape_date.max().date())
    return out, dates


def preseason_2019():
    repo, base = f'{f.DATA}/repos/dpdata', 'files/archives/fantasypros/'
    sys.path.insert(0, str(HERE.parents[1] / 'e-models' / 'season'))
    from extract_archive_2019 import split_name
    i = f.ids(); i = i[i.position.isin(['QB', 'RB', 'WR', 'TE', 'FB', 'PK', 'K'])].copy()
    i['pos'] = i.position.replace({'FB': 'RB', 'PK': 'K'}); i['k'] = i.name.map(norm); i['dy'] = pd.to_numeric(i.draft_year, errors='coerce')
    i = i[(i.dy.isna()) | (i.dy <= 2019)].sort_values('dy', ascending=False).drop_duplicates(['k', 'pos'])
    fp = {(a, b): c for a, b, c in zip(i.k, i.pos, i.fp_id)}
    alias = {'robbyanderson': 'robbiechosen', 'mitchtrubisky': 'mitchelltrubisky'}
    out, dates = {}, {}
    for k, p in PAGES.items():
        if k == 'sf':
            continue
        txt = subprocess.run(['git', '-c', 'gc.auto=0', '-C', repo, 'show', f'HEAD:{base}{p}-20190903.csv'], capture_output=True, text=True, check=True).stdout
        raw = pd.read_csv(io.StringIO(txt), dtype=str, engine='python', on_bad_lines='skip', index_col=False)
        d = raw[pd.to_numeric(raw['Rank'], errors='coerce').notna()].reset_index(drop=True)
        col = [c for c in raw.columns if '(Team)' in c or c == 'Team DST'][0]
        nm = d[col].map(split_name)
        x = pd.DataFrame({'player': [a for a, _ in nm], 'team': [b for _, b in nm]})
        x['pos'] = d['Pos'].str.extract(r'([A-Z]+)')[0] if k == 'one' else k
        x['pos'] = x.pos.replace({'DST': 'DEF', 'PK': 'K'})
        for a, b in [('ecr', 'Avg'), ('sd', 'Std Dev'), ('best', 'Best'), ('worst', 'Worst')]:
            x[a] = pd.to_numeric(d[b], errors='coerce')
        x['adp'] = pd.to_numeric(d['ADP'], errors='coerce') if 'ADP' in d else np.nan
        isd = x.pos == 'DEF'
        x.loc[isd, 'team'] = d[col][isd].str.extract(r'\(([A-Z]{2,3})\)')[0]          # 'Chicago (CHI)CHI DST'
        x['team'] = fixt(x.team)
        key = [norm(q) for q in x.player]
        x['fp_id'] = [('D' + str(t)) if q == 'DEF' else (fp.get((a, q)) or fp.get((alias.get(a), q)) or 'n' + a) for a, q, t in zip(key, x.pos, x.team)]
        x = x[x.pos.isin(POS)]
        out[k], dates[k] = x.sort_values('ecr').drop_duplicates('fp_id'), '2019-09-03'
    return out, dates


def weekly(arc, g, season):
    """Consensus rank within the position for every week: Sunday morning for QB/RB/WR/TE from 2021, else Thursday evening."""
    gs = g[g.season == season]
    cal = gs.groupby('week').gameday.agg(['min', 'max'])
    pages = {'QB': 'qb', 'RB': 'ppr-rb', 'WR': 'ppr-wr', 'TE': 'ppr-te', 'K': 'k', 'DEF': 'dst'}
    wk = arc[arc.page_type.str.startswith('weekly')]
    sun, p = None, f'{WORK}/fp_weekly_history.parquet'
    if season >= 2021 and os.path.exists(p):
        h = pd.read_parquet(p)
        lo, hi = gs.kick.min() - pd.Timedelta(days=3), gs.kick.max() + pd.Timedelta(days=1)
        sun = h[(h.commit_utc >= lo.tz_convert('UTC')) & (h.commit_utc <= hi.tz_convert('UTC'))].rename(columns={'fantasypros_id': 'fp_id', 'player_name': 'player'})
        sun['team'] = fixt(sun.team)
    slate = gs.groupby(['week', 'kick']).size().reset_index(name='n').sort_values(['week', 'n', 'kick'], ascending=[True, False, True]).drop_duplicates('week').set_index('week').kick
    out, src = [], {}
    for w, r in cal.iterrows():
        if w > WEEKS:
            continue
        for pos, page in pages.items():
            if sun is not None and pos in ('QB', 'RB', 'WR', 'TE'):
                lim = slate[w].tz_convert('UTC')
                c = sun[(sun.pos == pos) & (sun.commit_utc <= lim - pd.Timedelta(minutes=30)) & (sun.commit_utc >= lim - pd.Timedelta(hours=40))]
                if len(c):
                    out.append(c[c.commit_utc == c.commit_utc.max()][['fp_id', 'player', 'pos', 'team', 'ecr']].assign(week=w)); src[f'{w}{pos}'] = 'sunday'
                    continue
            c = wk[(wk.page == page) & (wk.scrape_date >= r['min'] - pd.Timedelta(days=3)) & (wk.scrape_date <= r['max'])]
            if len(c):
                out.append(c[c.scrape_date == c.scrape_date.max()][['fp_id', 'player', 'pos', 'team', 'ecr']].assign(week=w)); src[f'{w}{pos}'] = 'thursday'
    if not out:
        return None, src
    d = pd.concat(out, ignore_index=True)
    d = d.sort_values(['week', 'pos', 'ecr']).drop_duplicates(['week', 'pos', 'fp_id'])
    d['rank'] = d.groupby(['week', 'pos']).cumcount() + 1
    return d, src


def rest_of_season(arc, g, season):
    """Overall rest-of-season consensus rank, archived Thursday evening of each week (used only by the active-waiver variant)."""
    cal = g[g.season == season].groupby('week').gameday.agg(['min', 'max'])
    a = arc[arc.page == 'ros-ppr-overall']
    out = []
    for w, r in cal.iterrows():
        x = a[(a.scrape_date >= r['min'] - pd.Timedelta(days=3)) & (a.scrape_date <= r['min'] + pd.Timedelta(days=2))]
        if len(x) and w <= WEEKS:
            x = x[x.scrape_date == x.scrape_date.max()].sort_values('ecr').drop_duplicates('fp_id')
            out.append(pd.DataFrame({'week': w, 'fp_id': x.fp_id, 'player': x.player, 'pos': x.pos, 'team': x.team, 'ros': np.arange(1, len(x) + 1)}))
    return pd.concat(out, ignore_index=True) if out else None


def build(season, arc, g):
    kick = g[(g.season == season) & (g.week == 1)].gameday.min()
    st, sn = stats(season), snaps(season)
    pre, dates = preseason(arc, season, kick)
    wk, src = weekly(arc, g, season)
    ros = rest_of_season(arc, g, season)
    for x in list(pre.values()) + [y for y in (wk, ros) if y is not None]:
        x['gid'] = identity(x, st)
    rows = {}                       # universe: everyone on a preseason page or relevant in some week
    def add(x):
        for r in x.itertuples():
            rows.setdefault(r.gid, dict(id=r.gid, name=r.player, pos=r.pos, team=r.team))
    for k in ['one', 'QB', 'RB', 'WR', 'TE', 'K', 'DEF', 'sf']:
        if k in pre:
            add(pre[k])
    if wk is not None:
        add(wk[wk['rank'] <= wk.pos.map({'QB': 40, 'RB': 90, 'WR': 110, 'TE': 45, 'K': 32, 'DEF': 32})])
    P = pd.DataFrame(rows.values()).set_index('id')
    for k, x in pre.items():
        x = x.drop_duplicates('gid').set_index('gid')
        if k in ('one', 'sf'):
            for c in [c for c in ('ecr', 'sd', 'best', 'worst', 'adp') if c in x]:
                P[f'{k}_{c}'] = x[c].reindex(P.index)
        else:
            m = P.index.isin(x.index) & (P.pos == k)
            P.loc[m, 'pecr'], P.loc[m, 'psd'] = x.ecr.reindex(P.index[m]).to_numpy(), x.sd.reindex(P.index[m]).to_numpy()
    P = P.sort_values(['one_ecr', 'pecr'], na_position='last')
    gm = g[g.season == season]
    plays = set(zip(gm.home_team, gm.week)) | set(zip(gm.away_team, gm.week))
    n = len(P); idx = {i: k for k, i in enumerate(P.index)}
    A = {k: np.zeros((WEEKS, n), np.float32) for k in ('wrank', 'pts', 'rec', 'act', 'ros')}
    for r in st.itertuples():
        k = idx.get(r.player_id)
        if k is not None:
            A['pts'][r.week - 1, k], A['rec'][r.week - 1, k], A['act'][r.week - 1, k] = round(r.pts, 2), r.rec, 1
    for pid, w in sn:
        if pid in idx and w <= WEEKS:
            A['act'][w - 1, idx[pid]] = 1
    for x, key, col in ((wk, 'wrank', 'rank'), (ros, 'ros', 'ros')):
        if x is not None:
            for r in x[['gid', 'week', col]].itertuples(index=False):
                if r[0] in idx:
                    A[key][r[1] - 1, idx[r[0]]] = r[2]
    P['bye'] = [next((w for w in range(1, WEEKS + 1) if (t, w) not in plays), 0) if (t, 1) in plays or (t, 2) in plays else 0 for t in P.team]
    meta = dict(season=season, kickoff=str(kick.date()), boards=dates, weeklySource={s: sum(v == s for v in src.values()) for s in ('sunday', 'thursday')},
                lastWeek=int(st.week.max()), weeks=WEEKS, arrays=list(A))
    cols = [c for c in ['name', 'pos', 'team', 'bye', 'one_ecr', 'one_sd', 'one_best', 'one_worst', 'one_adp', 'sf_ecr', 'sf_sd', 'sf_best', 'sf_worst', 'pecr', 'psd'] if c in P]
    return meta, json.loads(P.reset_index()[['id'] + cols].to_json(orient='records')), A


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    seasons = [int(a) for a in sys.argv[1:]] or list(range(2019, 2027))
    arc, g = archive(), games()
    for s in seasons:
        meta, rec, A = build(s, arc, g)
        (OUT / f'season_{s}.json').write_text(json.dumps({**meta, 'players': rec}))
        np.concatenate([A[k].ravel() for k in A]).astype(np.float32).tofile(OUT / f'season_{s}.bin')
        i = [k for k, r in enumerate(rec) if r.get('one_ecr') and r['one_ecr'] <= 200]
        never = [rec[k]['name'] for k in i if A['act'][:, k].sum() == 0]
        print(meta, 'players', len(rec), '| consensus rank 200 or better:', len(i), '| of these never active:', len(never), never[:12], flush=True)


if __name__ == '__main__':
    main()
