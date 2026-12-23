"""S5: what is the next man worth when a starter misses games? RB in depth, WR and QB briefly. (REAL)

Usage: python3 -W ignore s5_backups.py     -> results/s5_backups.json

Everything used to NAME the next man is dated before the missed game: the depth chart of the last game the starter
played, usage in earlier games of the season, or preseason consensus. Fantasy weeks only (1 to 17, before 2021 1 to 16).
"""
import numpy as np, pandas as pd
from common import *
from s3_breakouts import preseason

FLEX, WAIVER = 8.5, 6.0        # half-PPR points per game: a normal flex starter and the best free agent (12 teams, base.json ranks 36 to 60)
FIRST, LAST = 2013, 2025


def charts(pos=('RB', 'HB', 'TB')):
    """(season, team, week) -> ordered list of players at a position, as published before that week's game."""
    out = {}
    tg = team_games()
    for y in range(FIRST, LAST + 1):
        d = pd.read_parquet(f'{f.DATA}/nflverse/depth_charts_{y}.parquet')
        if 'club_code' in d:
            d = d[(d.game_type == 'REG') & (d.formation == 'Offense') & d.depth_position.isin(pos) & d.position.isin(pos) & d.week.notna()].copy()
            d['team'], d['week'] = d.club_code.replace(TEAM), d.week.astype(int)
            d['depth_team'] = pd.to_numeric(d.depth_team, errors='coerce')
            d = d.sort_values('depth_team', kind='stable')
            for k, z in d.groupby(['team', 'week']):
                out[(y, *k)] = list(dict.fromkeys(z.gsis_id.dropna()))
        else:
            d = d[d.pos_abb.isin(pos)].copy()
            d['team'], d['day'] = d.team.replace(TEAM), pd.to_datetime(d.dt.str[:10])
            t = tg[tg.season == y]
            by = {k: z for k, z in d.groupby('team')}
            for r in t.itertuples():
                z = by.get(r.team)
                if z is None:
                    continue
                z = z[z.day <= r.gameday]                       # charts are stamped about 07:00 UTC, before any kickoff that day
                if z.empty or (r.gameday - z.day.max()).days > 10:
                    continue
                z = z[z.day == z.day.max()]
                z = z[z.dt == z.dt.max()].sort_values('pos_rank')
                out[(y, r.team, r.week)] = list(dict.fromkeys(z.gsis_id.dropna()))
    return out


def base_games():
    g = game_log()
    g = g[g.season.between(FIRST, LAST)].copy()
    g = g[g.week <= g.season.map(last_week)]
    s = snaps()[['season', 'week', 'team', 'gsis_id', 'offense_snaps', 'offense_pct']].dropna(subset=['gsis_id'])
    s = s.drop_duplicates(['season', 'week', 'team', 'gsis_id'])
    m = g.merge(s, on=['season', 'week', 'team', 'gsis_id'], how='outer')
    m = m[(m.week <= m.season.map(last_week)) & m.season.between(FIRST, LAST)]
    p = game_log().drop_duplicates('gsis_id', keep='last').set_index('gsis_id').position
    m['position'] = m.position.fillna(m.gsis_id.map(p))
    m['played'] = (m.pts.notna()) | (m.offense_snaps.fillna(0) > 0)
    for c in ('pts', 'xpts', 'opp', 'targets', 'carries', 'tgt_share'):
        m[c] = m[c].fillna(0.0)
    return m[m.played & m.position.isin(SKILL)].reset_index(drop=True)


def spells(m, position, share, need, chart):
    """Absences of a clear lead player. One row per missed team game, with the next man named three ways beforehand."""
    tg = team_games()
    sched = {k: z.sort_values('week').week.tolist() for k, z in tg.groupby(['season', 'team'])}
    x = m[m.position == position]
    rows = []
    where = x.groupby(['season', 'gsis_id']).apply(lambda z: dict(zip(z.week, z.team))).to_dict()
    for (s, t), z in x.groupby(['season', 'team']):
        weeks = [w for w in sched.get((s, t), []) if w <= last_week(s)]
        sh = z.pivot_table(index='week', columns='gsis_id', values=share, aggfunc='first').reindex(weeks)
        pl = z.assign(o=1).pivot_table(index='week', columns='gsis_id', values='o', aggfunc='first').reindex(weeks).notna()
        out_until = {}
        for i in range(2, len(weeks)):
            w, w0 = weeks[i], weeks[i - 1]
            r = {}
            for p in sh.columns:
                h = sh[p].iloc[:i][pl[p].iloc[:i]].tail(4)
                if len(h) >= 2 and pl[p].iloc[max(0, i - 4):i].any():
                    r[p] = h.mean()
            if not r:
                continue
            lead = max(r, key=r.get)
            if r[lead] < need or not pl[lead].iloc[i - 1] or pl[lead].iloc[i]:
                continue                                                         # no clear starter, or he did not just stop playing
            if any(wk >= w and tm != t for wk, tm in where[(s, lead)].items()):
                continue                                                         # traded, not missing
            others = {p: v for p, v in r.items() if p != lead}
            lst = [p for p in chart.get((s, t, w0), []) if p != lead]
            lst_now = [p for p in chart.get((s, t, w), []) if p != lead]
            usage = max(others, key=others.get) if others else None
            for j in range(i, len(weeks)):
                if pl[lead].iloc[j]:
                    break
                rows.append({'season': s, 'team': t, 'week': weeks[j], 'first_week': w, 'game_no': j - i + 1, 'starter': lead, 'starter_share': r[lead],
                             'listed': lst[0] if lst else None, 'listed3': lst[1] if len(lst) > 1 else None, 'listed_now': lst_now[0] if lst_now else None, 'usage2': usage,
                             'usage2_share': others.get(usage, np.nan) if usage else np.nan})
    return pd.DataFrame(rows)


def weekly_consensus():
    e = f.weekly_ecr(2020, LAST, drop_thursday=False)
    e['key'] = link(e.assign(gsis_id=e.gsis_id))
    e['team'] = e.team.replace(TEAM)
    return e.sort_values('ecr').drop_duplicates(['season', 'week', 'team', 'pos']).set_index(['season', 'week', 'team', 'pos']).key


def rb(m, chart):
    ev = spells(m, 'RB', 'rb_share', .5, chart)
    r = m[m.position == 'RB']
    pts = r.set_index(['season', 'week', 'team', 'gsis_id'])[['pts', 'xpts', 'opp', 'rb_share', 'offense_pct']]
    pts = pts[~pts.index.duplicated()]
    lead_opp = r.sort_values('opp', ascending=False).drop_duplicates(['season', 'week', 'team']).set_index(['season', 'week', 'team'])
    lead_snap = r.sort_values('offense_pct', ascending=False).drop_duplicates(['season', 'week', 'team']).set_index(['season', 'week', 'team'])
    lead_pts = r.sort_values('pts', ascending=False).drop_duplicates(['season', 'week', 'team']).set_index(['season', 'week', 'team'])
    k3 = pd.MultiIndex.from_frame(ev[['season', 'week', 'team']])
    ev['lead_opp'], ev['lead_snap'], ev['lead_pts'] = (x.gsis_id.reindex(k3).to_numpy() for x in (lead_opp, lead_snap, lead_pts))
    ev['lead_opp_pts'] = lead_opp.pts.reindex(k3).to_numpy()
    wc = weekly_consensus()
    ev['experts'] = wc.reindex(pd.MultiIndex.from_arrays([ev.season, ev.week, ev.team, ['RB'] * len(ev)])).to_numpy()
    ev = ev[ev.lead_opp.notna()].reset_index(drop=True)
    # starter's and next man's own level before the absence (last 4 games together)
    hist = r.sort_values('week')

    def before(season, team, week, p):
        h = hist[(hist.season == season) & (hist.team == team) & (hist.week < week) & (hist.gsis_id == p)].tail(4)
        return (h.pts.mean(), h.xpts.mean()) if len(h) else (np.nan, np.nan)
    cache = {}
    for who in ('starter', 'listed', 'usage2'):
        v = []
        for s, t, w, p in zip(ev.season, ev.team, ev.first_week, ev[who]):
            key = (s, t, w, p)
            if key not in cache:
                cache[key] = before(*key) if p else (np.nan, np.nan)
            v.append(cache[key][0])
        ev[who + '_before'] = v
    out = {}
    spell = ev.team + ev.season.astype(str) + '_' + ev.first_week.astype(str)
    out['absences'] = {'spells': int(spell.nunique()), 'missed_games': len(ev), 'seasons': f'{FIRST}-{LAST}', 'games_per_spell': float(len(ev) / spell.nunique())}

    def describe(z, who):
        z = z[z[who].notna()].reset_index(drop=True)
        idx = pd.MultiIndex.from_frame(z[['season', 'week', 'team', who]].rename(columns={who: 'gsis_id'}))
        q = pts.reindex(idx).reset_index(drop=True)
        act = q.pts.notna().to_numpy()
        p, sh, sn = q.pts.fillna(0).to_numpy(), q.rb_share.fillna(0).to_numpy(), q.offense_pct.fillna(0).to_numpy()
        tw = TwoWay(z.season, z.team + z.season.astype(str))
        a = {'n': len(z), 'played': tw.est(tw.mean(act)), 'led_backfield_in_touches': tw.est(tw.mean((z[who] == z.lead_opp).astype(float))),
             'led_in_snaps': tw.est(tw.mean((z[who] == z.lead_snap).astype(float))), 'led_in_points': tw.est(tw.mean((z[who] == z.lead_pts).astype(float))),
             'points': tw.est(tw.mean(p)), 'points_if_he_led': tw.est(tw.mean(p, z[who] == z.lead_opp)), 'touch_share': tw.est(tw.mean(sh)), 'snap_share': tw.est(tw.mean(sn)),
             'ten_points_or_more': tw.est(tw.mean((p >= 10).astype(float))), 'above_flex_level': tw.est(tw.mean((p >= FLEX).astype(float))), 'under_five': tw.est(tw.mean((p < 5).astype(float)))}
        if who + '_before' in z:
            b = z[who + '_before'].fillna(0).to_numpy()
            a['points_before'] = tw.est(tw.mean(b))
            a['gain'] = tw.est(tw.mean(p - b))
        a['starter_before'] = tw.est(tw.mean(z.starter_before.fillna(0)))
        a['share_of_starter_points'] = tw.est(tw.ratio(p, z.starter_before.fillna(0)))
        return a
    out['next_man'] = {}
    for nm, who, z in (('listed second on the last chart', 'listed', ev), ('second in touches so far', 'usage2', ev), ('listed third', 'listed3', ev),
                       ('top backup on the chart of game week', 'listed_now', ev), ('highest in weekly expert consensus (2020 on)', 'experts', ev[ev.season >= 2020]),
                       ('listed second, first missed game', 'listed', ev[ev.game_no == 1]), ('listed second, later games', 'listed', ev[ev.game_no > 1]),
                       ('listed second, starter had 65%+ of touches', 'listed', ev[ev.starter_share >= .65]),
                       ('chart and touches agree', 'listed', ev[ev.listed == ev.usage2]), ('chart and touches disagree: listed', 'listed', ev[ev.listed.notna() & ev.usage2.notna() & (ev.listed != ev.usage2)]),
                       ('chart and touches disagree: touches', 'usage2', ev[ev.listed.notna() & ev.usage2.notna() & (ev.listed != ev.usage2)]),
                       ('listed second, 2020 on', 'listed', ev[ev.season >= 2020]), ('second in touches, 2020 on', 'usage2', ev[ev.season >= 2020])):
        out['next_man'][nm] = describe(z, who)
        a = out['next_man'][nm]
        print(f'{nm:48s} n {a["n"]:4d} played {a["played"][0]:.2f} led touches {a["led_backfield_in_touches"][0]:.2f} [{a["led_backfield_in_touches"][1]:.2f},{a["led_backfield_in_touches"][2]:.2f}] snaps {a["led_in_snaps"][0]:.2f} pts {a["points"][0]:.1f} [{a["points"][1]:.1f},{a["points"][2]:.1f}] if led {a["points_if_he_led"][0]:.1f} before {a.get("points_before", [np.nan])[0]:.1f} >=10 {a["ten_points_or_more"][0]:.2f} <5 {a["under_five"][0]:.2f} starter before {a["starter_before"][0]:.1f}')
    led = np.where(ev.lead_opp == ev.listed, 'listed second', np.where(ev.lead_opp == ev.usage2, 'second in touches (not listed second)', np.where(ev.lead_opp == ev.listed3, 'listed third', 'somebody else (signing, call-up, change of plan)')))
    out['who_led_the_touches'] = pd.Series(led).value_counts(normalize=True).round(3).to_dict()
    tw = TwoWay(ev.season, ev.team + ev.season.astype(str))
    out['whoever_led'] = {'points': tw.est(tw.mean(ev.lead_opp_pts))}
    print(out['who_led_the_touches'], out['whoever_led'], out['absences'])
    return out, ev


def handcuffs(m, chart):
    """Preseason view, 2019 to 2025: top consensus RB of each team, the next RB of that team, and what starting him in every missed game returned."""
    r = m[m.position == 'RB']
    P = r.set_index(['season', 'team', 'week', 'gsis_id']).pts
    P = P[~P.index.duplicated()]
    played = set(zip(r.season, r.team, r.week, r.gsis_id))
    tg = team_games()
    rows = []
    for s in range(2019, LAST + 1):
        pre = preseason(s)
        pre = pre[pre.pos == 'RB'].sort_values('prank')
        for t, z in pre.groupby('team'):
            if len(z) < 2 or z.prank.iloc[0] > 36:
                continue
            a, b = z.iloc[0], z.iloc[1]
            weeks = [w for w in tg[(tg.season == s) & (tg.team == t)].week if w <= last_week(s)]
            if not weeks:
                continue
            ch = [p for p in chart.get((s, t, weeks[0]), []) if p != a.key]
            for nm, h, hr in (('next in consensus', b.key, b.prank), ('listed second in week 1', ch[0] if ch else None, np.nan)):
                if h is None:
                    continue
                q = [P.get((s, t, w, h), np.nan) if (s, t, w, h) in played else np.nan for w in weeks if (s, t, w, a.key) not in played]
                on = [P[(s, t, w, h)] for w in weeks if (s, t, w, a.key) in played and (s, t, w, h) in played]
                got = [v for v in q if np.isfinite(v)]
                rows.append({'season': s, 'team': t, 'rule': nm, 'starter_rank': a.prank, 'cuff_rank': hr, 'player': h, 'missed': len(q), 'starts': len(got),
                             'pts': sum(got), 'par_flex': sum(got) - FLEX * len(got), 'par_waiver': sum(got) - WAIVER * len(got), 'usable': sum(v >= FLEX for v in got),
                             'n_with': len(on), 'pts_with': sum(on), 'same': b.key == (ch[0] if ch else None)})
    d = pd.DataFrame(rows)
    out = {}
    tier = pd.cut(d.starter_rank, [0, 12, 24, 36], labels=['starter RB1-12', 'starter RB13-24', 'starter RB25-36']).astype(str)
    sets = [('all', d.index == d.index)] + [(t, tier == t) for t in ('starter RB1-12', 'starter RB13-24', 'starter RB25-36')]
    for rule in ('next in consensus', 'listed second in week 1'):
        out[rule] = {}
        for nm, k in sets + ([('true handcuff (own rank 37 or lower)', d.cuff_rank > 36), ('own rank 37-60', d.cuff_rank.between(37, 60)), ('own rank 61+', d.cuff_rank > 60)] if rule == 'next in consensus' else []):
            z = d[(d.rule == rule) & k].reset_index(drop=True)
            if len(z) < 15:
                continue
            tw = TwoWay(z.season, z.player)
            v = {'player_seasons': len(z), 'starter_missed_games': tw.est(tw.mean(z.missed)), 'starter_missed_any': tw.est(tw.mean((z.missed > 0).astype(float))), 'weeks_you_would_start_him': tw.est(tw.mean(z.starts)),
                 'weeks_above_flex_level': tw.est(tw.mean(z.usable)), 'points_in_those_weeks': tw.est(tw.ratio(z.pts, z.starts)), 'points_with_starter_active': tw.est(tw.ratio(z.pts_with, z.n_with)),
                 'season_points_above_flex': tw.est(tw.mean(z.par_flex)), 'season_points_above_waiver': tw.est(tw.mean(z.par_waiver)), 'never_needed': tw.est(tw.mean((z.starts == 0).astype(float))),
                 'four_or_more_starts': tw.est(tw.mean((z.starts >= 4).astype(float)))}
            out[rule][nm] = v
            print(f'  {rule:26s} {nm:38s} n {len(z):3d} missed {v["starter_missed_games"][0]:.2f} starts {v["weeks_you_would_start_him"][0]:.2f} [{v["weeks_you_would_start_him"][1]:.2f},{v["weeks_you_would_start_him"][2]:.2f}] pts {v["points_in_those_weeks"][0]:.1f} [{v["points_in_those_weeks"][1]:.1f},{v["points_in_those_weeks"][2]:.1f}] with {v["points_with_starter_active"][0]:.1f}'
                  f' PAR flex {v["season_points_above_flex"][0]:+.1f} [{v["season_points_above_flex"][1]:+.1f},{v["season_points_above_flex"][2]:+.1f}] waiver {v["season_points_above_waiver"][0]:+.1f} [{v["season_points_above_waiver"][1]:+.1f},{v["season_points_above_waiver"][2]:+.1f}] never {v["never_needed"][0]:.2f} 4+ {v["four_or_more_starts"][0]:.2f}')
    z = d[d.rule == 'next in consensus']
    out['consensus_and_chart_name_the_same_man'] = float(z.same.mean())
    return out


def wr(m):
    """A clear No. 1 receiver (22%+ of targets to date) is out: who gets the targets?"""
    ev = spells(m, 'WR', 'tgt_share', .22, {})
    x = m[m.position.isin(['WR', 'TE', 'RB'])]
    P = x.set_index(['season', 'week', 'team', 'gsis_id'])[['tgt_share', 'pts']]
    P = P[~P.index.duplicated()]
    rows = []
    for (s, t, fw), z in ev.groupby(['season', 'team', 'first_week']):
        h = x[(x.season == s) & (x.team == t) & (x.week < fw)]
        wks = sorted(h.week.unique())[-4:]
        h = h[h.week.isin(wks)]
        a = h.groupby(['gsis_id', 'position']).agg(ts=('tgt_share', 'mean'), pts=('pts', 'mean'), n=('pts', 'size')).reset_index()
        a = a[(a.gsis_id != z.starter.iloc[0]) & (a.n >= 2)]
        wr_ = a[a.position == 'WR'].sort_values('ts', ascending=False)
        te, rb_ = a[a.position == 'TE'].sort_values('ts', ascending=False), a[a.position == 'RB'].sort_values('ts', ascending=False)
        roles = {'second WR': wr_.iloc[0:1], 'third WR': wr_.iloc[1:2], 'fourth WR': wr_.iloc[2:3], 'top TE': te.iloc[0:1], 'top receiving RB': rb_.iloc[0:1]}
        for w in z.week:
            for role, q in roles.items():
                for r in q.itertuples():
                    if (s, w, t, r.gsis_id) in P.index:
                        c = P.loc[(s, w, t, r.gsis_id)]
                        rows.append({'season': s, 'team': t, 'cl': t + str(s), 'role': role, 'd_ts': c.tgt_share - r.ts, 'd_pts': c.pts - r.pts, 'pts': c.pts, 'before': r.pts})
    d = pd.DataFrame(rows)
    out = {'missed_games': len(ev), 'spells': int(ev.groupby(['season', 'team', 'first_week']).ngroups)}
    for role, z in d.groupby('role'):
        z = z.reset_index(drop=True)
        tw = TwoWay(z.season, z.cl)
        out[role] = {'n': len(z), 'points_before': float(z.before.mean()), 'points_with_star_out': tw.est(tw.mean(z.pts)), 'gain_points': tw.est(tw.mean(z.d_pts)), 'gain_target_share': tw.est(tw.mean(z.d_ts)), 'ten_points_or_more': tw.est(tw.mean((z.pts >= 10).astype(float)))}
        print('  WR out:', role, len(z), 'before %.1f' % z.before.mean(), 'gain', np.round(out[role]['gain_points'], 2).tolist(), 'target share', np.round(out[role]['gain_target_share'], 3).tolist())
    return out


def qb(m):
    """Superflex backups: how many starts does the listed No. 2 get, and what does he score in them?"""
    ch = charts(('QB',))
    g = f.games()
    g = g[(g.game_type == 'REG') & g.season.between(FIRST, LAST)]
    st = pd.concat([g[['season', 'week', 'home_team', 'home_qb_id']].set_axis(['season', 'week', 'team', 'qb'], axis=1),
                    g[['season', 'week', 'away_team', 'away_qb_id']].set_axis(['season', 'week', 'team', 'qb'], axis=1)])
    st['team'] = st.team.replace(TEAM)
    st = st[(st.week <= st.season.map(last_week)) & st.qb.notna()]
    P = m[m.position == 'QB'].drop_duplicates(['season', 'week', 'gsis_id']).set_index(['season', 'week', 'gsis_id']).pts
    st['pts'] = P.reindex(pd.MultiIndex.from_frame(st[['season', 'week', 'qb']])).fillna(0).to_numpy()
    rows = []
    for (s, t), z in st.groupby(['season', 'team']):
        z = z.sort_values('week')
        one = z.qb.iloc[0]
        c = [q for q in ch.get((s, t, int(z.week.iloc[0])), []) if q != one]
        two = c[0] if c else None
        oth = z[z.qb != one]
        b = oth[oth.qb == two]
        rows.append({'season': s, 'team': t, 'cl': t + str(s), 'two': two or 'none', 'not_one': len(oth), 'two_starts': len(b), 'two_pts': b.pts.sum(), 'oth_pts': oth.pts.sum(), 'one_pts': z[z.qb == one].pts.sum(), 'one_n': int((z.qb == one).sum())})
    d = pd.DataFrame(rows)
    out = {}
    for nm, z in ((f'{FIRST}-{LAST}', d), ('2019-2025', d[d.season >= 2019])):
        z = z.reset_index(drop=True)
        tw = TwoWay(z.season, z.team)
        out[nm] = {'team_seasons': len(z), 'starts_not_made_by_week1_starter': tw.est(tw.mean(z.not_one)), 'listed_backup_starts': tw.est(tw.mean(z.two_starts)), 'listed_backup_never_starts': tw.est(tw.mean((z.two_starts == 0).astype(float))),
                   'share_of_those_starts_taken_by_listed_backup': tw.est(tw.ratio(z.two_starts, z.not_one)), 'four_or_more_starts': tw.est(tw.mean((z.two_starts >= 4).astype(float))),
                   'backup_points_per_start': tw.est(tw.ratio(z.two_pts, z.two_starts)), 'week1_starter_points_per_start': tw.est(tw.ratio(z.one_pts, z.one_n)),
                   'season_points_above_flex': tw.est(tw.mean(z.two_pts - FLEX * z.two_starts))}
        print('  QB', nm, {k: (np.round(v, 2).tolist() if isinstance(v, list) else v) for k, v in out[nm].items()})
    return out


if __name__ == '__main__':
    m = base_games()
    ch = charts()
    out = {'_meta': {'evidence': 'REAL', 'scoring': 'half-PPR', 'flex level': f'ASSUMED {FLEX} points per game', 'waiver level': f'ASSUMED {WAIVER} points per game',
                     'starter': 'RB with 50%+ of the backfield\'s carries and targets over his last 2 to 4 games, who then misses a team game', 'interval': '95%, seasons and team-seasons (or players) resampled'}}
    out['rb_next_man'], ev = rb(m, ch)
    ev.to_parquet(f'{TMP}/s5_rb_events.parquet')
    out['rb_handcuffs'] = handcuffs(m, ch)
    save('s5_backups.json', out)
    out['wr'] = wr(m)
    out['qb'] = qb(m)
    save('s5_backups.json', out)
