"""College production by player-season, 2004-2025, from the public cfbfastR-data repository (CC BY 4.0, source
CollegeFootballData.com). Plays are summed to player totals and team shares; nothing is written into the repository.

  seasons 2014-2025  player_stats/parquet/player_stats_YYYY.parquet
  seasons 2004-2013  pbp/parquet/play_by_play_YYYY.parquet (frozen files, player names parsed from play text)

Run: python3 -W ignore research/ffcc-2027/c-picks/05_fetch_college.py   (about 500 MB of downloads, one file at a time)
"""
import os, tempfile, urllib.request
import numpy as np
import pandas as pd
import lib as L

BASE = 'https://raw.githubusercontent.com/sportsdataverse/cfbfastR-data/main'


def get(url, path):
    with urllib.request.urlopen(url, timeout=300) as r, open(path, 'wb') as fh:
        while (b := r.read(1 << 20)):
            fh.write(b)


def new(p):
    d = pd.read_parquet(p, columns=['season', 'week', 'game_id', 'team', 'reception_player', 'reception_yds', 'completion_player', 'completion_yds', 'rush_player',
                                    'rush_yds', 'interception_thrown_player', 'touchdown_player', 'incompletion_player'])
    rec = d[d.reception_player.notna()]; ru = d[d.rush_player.notna()]; co = d[d.completion_player.notna()]
    inc = d[d.incompletion_player.notna()]; it = d[d.interception_thrown_player.notna()]
    out = []
    add = lambda q, who, what, yds, td: out.append(pd.DataFrame(dict(game=q.game_id, team=q.team, player=q[who], stat=what, yds=q[yds] if yds else 0.0, td=td)))
    add(rec, 'reception_player', 'rec', 'reception_yds', (rec.touchdown_player.eq(rec.reception_player) | rec.touchdown_player.eq(rec.completion_player)).astype(int))
    add(ru, 'rush_player', 'rush', 'rush_yds', ru.touchdown_player.eq(ru.rush_player).astype(int))
    add(co, 'completion_player', 'cmp', 'completion_yds', (co.touchdown_player.eq(co.reception_player) | co.touchdown_player.eq(co.completion_player)).astype(int))
    add(inc, 'incompletion_player', 'inc', None, 0); add(it, 'interception_thrown_player', 'int', None, 0)
    return pd.concat(out, ignore_index=True)


def old(p):
    d = pd.read_parquet(p, columns=['season', 'week', 'game_id', 'pos_team', 'rusher_player_name', 'receiver_player_name', 'passer_player_name', 'yds_rushed', 'yds_receiving',
                                    'completion', 'pass_attempt', 'rush_td', 'pass_td', 'int'])
    d = d.rename(columns={'pos_team': 'team'}); n = lambda c: pd.to_numeric(d[c], errors='coerce').fillna(0)
    d['yr'], d['yrec'], d['cmp'], d['att'], d['rtd'], d['ptd'] = n('yds_rushed'), n('yds_receiving'), n('completion'), n('pass_attempt'), n('rush_td'), n('pass_td')
    d['int_'] = n('int') if 'int' in d else 0
    out = []
    ru = d[d.rusher_player_name.notna() & d.passer_player_name.isna()]
    out.append(pd.DataFrame(dict(game=ru.game_id, team=ru.team, player=ru.rusher_player_name, stat='rush', yds=ru.yr, td=ru.rtd)))
    rc = d[(d.cmp > 0)]
    out.append(pd.DataFrame(dict(game=rc.game_id, team=rc.team, player=rc.receiver_player_name, stat='rec', yds=rc.yrec, td=rc.ptd)))
    out.append(pd.DataFrame(dict(game=rc.game_id, team=rc.team, player=rc.passer_player_name, stat='cmp', yds=rc.yrec, td=rc.ptd)))
    ic = d[(d.att > 0) & (d.cmp == 0) & d.passer_player_name.notna()]
    out.append(pd.DataFrame(dict(game=ic.game_id, team=ic.team, player=ic.passer_player_name, stat=np.where(ic.int_ > 0, 'int', 'inc'), yds=0.0, td=0)))
    o = pd.concat(out, ignore_index=True)
    return o[o.player.notna()]


def season(y):
    with tempfile.TemporaryDirectory() as t:
        p = os.path.join(t, 'x.parquet')
        get(f'{BASE}/player_stats/parquet/player_stats_{y}.parquet' if y >= 2014 else f'{BASE}/pbp/parquet/play_by_play_{y}.parquet', p)
        o = new(p) if y >= 2014 else old(p)
    o['player'] = o.player.astype(str).str.replace(r'\s*\(.*?\)', '', regex=True).str.strip(); o['team'] = o.team.astype(str)
    o = o[o.player.ne('') & o.player.str.upper().ne('TEAM') & ~o.team.isin(['nan', 'None'])]
    g = o.groupby(['team', 'player', 'stat']).agg(n=('yds', 'size'), yds=('yds', 'sum'), td=('td', 'sum')).unstack('stat', fill_value=0)
    g.columns = [f'{b}_{a}' for a, b in g.columns]; g = g.reset_index()
    for c in [f'{s}_{k}' for s in ('rec', 'rush', 'cmp', 'inc', 'int') for k in ('n', 'yds', 'td')]:
        if c not in g:
            g[c] = 0.0
    games = o.groupby('team').game.nunique(); pg = o.groupby(['team', 'player']).game.nunique().rename('gp').reset_index()
    g = g.merge(pg, on=['team', 'player']); g['team_g'] = g.team.map(games)
    tm = g.groupby('team')[['rec_yds', 'rec_td', 'rush_yds', 'rush_td', 'rec_n', 'cmp_n', 'inc_n', 'int_n']].sum()
    g['t_rec_yds'], g['t_rec_td'], g['t_rush_yds'], g['t_rush_td'] = (g.team.map(tm[c]) for c in ('rec_yds', 'rec_td', 'rush_yds', 'rush_td'))
    g['t_att'] = g.team.map(tm.cmp_n + tm.inc_n + tm.int_n)
    g.insert(0, 'season', y)
    return g[(g.rec_n + g.rush_n + g.cmp_n + g.inc_n) >= 5]


if __name__ == '__main__':
    out = []
    for y in range(2004, 2026):                              # one cached file per season, so an interrupted run continues where it stopped
        c = L.CACHE / f'college_{y}.parquet'
        if not c.exists():
            try:
                season(y).to_parquet(c)
            except Exception as e:                           # a missing season is reported, never silently filled
                print(y, 'FAILED', type(e).__name__, str(e)[:120], flush=True); continue
        g = pd.read_parquet(c); out.append(g); r = g.sort_values('rush_yds').iloc[-1]; q = g.sort_values('rec_yds').iloc[-1]
        print(y, len(g), 'teams', g.team.nunique(), '| top rusher', r.player, int(r.rush_yds), '| top receiver', q.player, int(q.rec_yds), flush=True)
    pd.concat(out, ignore_index=True).to_parquet(L.CACHE / 'college.parquet')
