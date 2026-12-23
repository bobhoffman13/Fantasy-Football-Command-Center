"""E5 (REAL): chance of playing, production when playing, and games missed, by injury designation.

Populations (the rate depends strongly on WHO you ask about, so use the one that fits the decision):
  worth starting   played within three weeks and recent or preseason expectation of a starter (LEVEL); Friday report, no ranking used
  thursday / sunday startable   ranked startable by consensus on Thursday evening / on Sunday morning
  all relevant     models.relevant, includes fringe players, whose coaches scratch them without an injury
Corrected on review: the first version gave only "all relevant" (healthy starters looked 5% likely to miss a game), and mixed the
old eight-week injured-reserve rule (to 2019) with today's four-game rule (from 2022).
Played = at least one offensive snap or a stat line. Reports are final on Friday afternoon (median time stamp 47-55 h
before kickoff, 2013-2024). The 2025 and 2026 files carry no time stamp, so they are used only as a check.
"""
import numpy as np
import pandas as pd
from scipy import stats
import build_panel as b
import harness as H
import models as M

ST = ['Questionable', 'Doubtful', 'Out', 'none']
LEVEL = {'QB': 14, 'RB': 9, 'WR': 9, 'TE': 7}


def wilson(k, n, z=1.96):
    if n == 0:
        return None
    p = k / n
    c = (p + z * z / (2 * n)) / (1 + z * z / n)
    h = z * np.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return {'p': p, 'lo': c - h, 'hi': c + h, 'n': int(n)}


def cl_rate(q, col='played'):
    """Rate with a season-clustered t interval next to the pooled rate."""
    s = q.groupby('season')[col].mean()
    r = H.season_ci(s)
    return {'p': float(q[col].mean()), 'lo': r['lo'], 'hi': r['hi'], 'n': int(len(q)), 'seasons': r['seasons']}


def km(dur, ev, tmax=12):
    """Kaplan-Meier: share still missing after t team games."""
    s, out = 1.0, []
    for t in range(1, tmax + 1):
        risk = (dur >= t).sum()
        if risk == 0:
            break
        back = ((dur == t) & ev).sum()
        s *= 1 - back / risk
        out.append((t, float(s), int(risk), float(back / risk)))
    return out


def spells(h, raw):
    """Absences that start right after a game played. Duration in team games; censored at season end or team change."""
    g = raw['games']
    done = g[g.home_score.notna()]
    tg = pd.concat([done[['season', 'week', 'home_team']].set_axis(['season', 'week', 'team'], axis=1), done[['season', 'week', 'away_team']].set_axis(['season', 'week', 'team'], axis=1)])
    sched = {k: np.sort(v.week.to_numpy()) for k, v in tg.groupby(['season', 'team'])}
    pa = b.player_asof(h)[['gsis_id', 'k', 'ew4_xfp', 'ew4_pts']]
    x = h[h.season >= 2016][['gsis_id', 'season', 'week', 'k', 'team', 'position']].merge(pa, on=['gsis_id', 'k'])
    ij = raw['injuries'].set_index(['season', 'week', 'gsis_id'])
    ro = raw['roster'].set_index(['season', 'week', 'gsis_id']).status
    rows = []
    for (gid, s), q in x.groupby(['gsis_id', 'season']):
        w = q.week.to_numpy(); T = q.team.to_numpy(); lvl = q[['ew4_xfp', 'ew4_pts']].max(axis=1).to_numpy(); p = q.position.iloc[-1]
        for i in range(len(w)):
            sc = sched.get((s, T[i]))
            if sc is None or lvl[i] < M.THR[p]:
                continue
            after = sc[sc > w[i]]
            if len(after) == 0:
                continue
            nxt = w[i + 1] if i + 1 < len(w) else None
            if nxt is not None and nxt <= after[0]:
                continue                                  # played the next team game
            same = nxt is not None and T[i + 1] == T[i]
            missed = int((after < nxt).sum()) if same else len(after)
            first = after[0]
            ky = (s, first, gid)
            rs = ij.report_status.get(ky) if ky in ij.index else None
            inj = ij.report_primary_injury.get(ky) if ky in ij.index else None
            prac = ij.practice_primary_injury.get(ky) if ky in ij.index else None
            rows.append((s, first, gid, p, missed, same, rs, ro.get(ky), inj or prac, lvl[i]))
    return pd.DataFrame(rows, columns=['season', 'week', 'gsis_id', 'pos', 'missed', 'back', 'report', 'roster', 'injury', 'level'])


PART = [('Hamstring', 'hamstring'), ('Concussion', 'concussion|head'), ('Ankle', 'ankle'), ('Knee', 'knee|acl|mcl'), ('Shoulder', 'shoulder|clavicle|collarbone'),
        ('Groin/hip', 'groin|hip'), ('Calf/quad/thigh', 'calf|quad|thigh'), ('Foot/toe', 'foot|toe|heel|achilles'), ('Ribs/chest/back', 'rib|chest|back|abdomen|oblique|core'),
        ('Hand/wrist/arm', 'hand|wrist|finger|thumb|elbow|arm|forearm'), ('Illness', 'illness|covid|flu')]


def main():
    d = H.load()
    d['rel'] = M.relevant(d)
    d = d[d.rel & (d.season >= 2016)].copy()
    # a 'none' row only exists for players who were ranked or played, so only listed players are used for rates
    d['st'] = d.report_status.where(d.report_status.isin(ST)).fillna('none')
    d['pr'] = np.select([d.prac_full == 1, d.prac_lim == 1, d.prac_dnp == 1], ['Full', 'Limited', 'DNP'], 'not listed')
    old, new = d[d.season <= 2024], d[d.season >= 2025]
    R = {}

    # ---- 1. chance of playing
    rate = {}
    for st in ('Questionable', 'Doubtful', 'Out'):
        q = old[old.st == st]
        rate[st] = {'all': cl_rate(q), 'by_practice': {p: cl_rate(q[q.pr == p]) for p in ('Full', 'Limited', 'DNP')},
                    'by_pos': {p: wilson(q[q.pos == p].played.sum(), (q.pos == p).sum()) for p in H.POS},
                    'by_pos_practice': {p: {r: wilson(q[(q.pos == p) & (q.pr == r)].played.sum(), ((q.pos == p) & (q.pr == r)).sum()) for r in ('Full', 'Limited', 'DNP')} for p in H.POS}}
    # listed on the practice report but no game designation (sampling: the report itself, so not conditioned on playing)
    # players moved to a reserve list after that report are left out: the app sees them as IR, not as undesignated
    q = old[(old.st == 'none') & (old.listed == 1) & ~old.rstatus.isin(['RES', 'PUP', 'SUS', 'NWT', 'EXE', 'CUT', 'DEV', 'RSN'])]
    rate['NoDesignation'] = {'all': cl_rate(q), 'by_practice': {p: cl_rate(q[q.pr == p]) for p in ('Full', 'Limited', 'DNP')}}
    R['play_probability_2016_2024'] = rate
    def by_status(q, tag):
        o = {'Questionable': {'all': tag(q[q.st == 'Questionable']), **{p: tag(q[(q.st == 'Questionable') & (q.pr == p)]) for p in ('Full', 'Limited', 'DNP')}},
             'Doubtful': tag(q[q.st == 'Doubtful']), 'Out': tag(q[q.st == 'Out']),
             'NoDesignation': {p: tag(q[(q.st == 'none') & (q.pr == p)]) for p in ('Full', 'Limited', 'DNP')}, 'notListed': tag(q[(q.st == 'none') & (q.pr == 'not listed') & ~q.rstatus.isin(OFF)])}
        return o
    OFF = ['RES', 'PUP', 'SUS', 'NWT', 'EXE', 'CUT', 'DEV', 'RSN']
    w = d[(d[['prior', 'ew4_xfp', 'ew4_pts']].max(axis=1) >= d.pos.map(LEVEL)) & (d.gap_weeks <= 3) & ~((d.st == 'none') & d.rstatus.isin(OFF))]
    tag = lambda q: cl_rate(q) if len(q) else {'p': None, 'n': 0}
    R['worth_starting_2016_2026'] = {**by_status(w, tag), 'questionable_by_pos': {p: cl_rate(w[(w.st == 'Questionable') & (w.pos == p)]) for p in H.POS}, 'level': LEVEL}
    zz = d[d.after_main & (d.season >= 2021)]
    R['thursday_startable_2021_2026'] = by_status(zz[zz.prank_t <= zz.pos.map(H.STARTABLE)], tag)
    R['sunday_startable_2021_2026'] = by_status(zz[zz.prank_s <= zz.pos.map(H.STARTABLE)], tag)
    z = zz[(zz.prank_s <= zz.pos.map(H.STARTABLE)) & (zz.st == 'Questionable')]          # late games: more is still open on Sunday morning
    win = np.array(['early', 'late afternoon', 'Sunday night', 'Monday'])[np.searchsorted([1, 5, 12], (z.kick - z.main_kick).dt.total_seconds() / 3600, side='right')]
    R['sunday_startable_questionable_by_window'] = {k: cl_rate(q) for k, q in z.groupby(win)}
    print('Q by window', {k: (round(v['p'], 2), v['n']) for k, v in R['sunday_startable_questionable_by_window'].items()})
    # consensus-startable players on Sunday morning: how many still do not play?
    z = H.load(); z = z[(z.prank_s <= z.pos.map(H.STARTABLE)) & z.after_main]
    z['st'] = z.report_status.where(z.report_status.isin(ST)).fillna('none')
    R['sunday_startable_that_play'] = {'all': cl_rate(z), 'by_status': {k: cl_rate(g) for k, g in z.groupby('st') if len(g) >= 20}}
    zt = H.load(); zt = zt[(zt.prank_t <= zt.pos.map(H.STARTABLE)) & zt.after_main & (zt.season >= 2021)]
    R['thursday_startable_that_play'] = {'all': cl_rate(zt)}

    # ---- 2. are the 2025 and 2026 files usable?
    rel = {}
    for s, q in d.groupby('season'):
        rel[int(s)] = {'questionable': int((q.st == 'Questionable').sum()), 'p_play_q': float(q[q.st == 'Questionable'].played.mean()),
                       'doubtful': int((q.st == 'Doubtful').sum()), 'out': int((q.st == 'Out').sum()), 'p_play_out': float(q[q.st == 'Out'].played.mean()),
                       'p_play_none_dnp': float(q[(q.st == 'none') & (q.pr == 'DNP')].played.mean())}
    a, c = old[old.st == 'Questionable'].played, new[new.st == 'Questionable'].played
    se = np.sqrt(a.var() / len(a) + c.var() / len(c))
    R['file_check'] = {'by_season': rel, 'q_rate_2016_2024': float(a.mean()), 'q_rate_2025_2026': float(c.mean()), 'difference': float(c.mean() - a.mean()),
                       'difference_95': [float(c.mean() - a.mean() - 1.96 * se), float(c.mean() - a.mean() + 1.96 * se)],
                       'time_stamp': '2013-2024 yes (final report median 47-55 h before kickoff); 2025 and 2026 none, so point-in-time cannot be proven'}

    # ---- 3. production when he plays
    p = pd.read_parquet(f'{H.WORK}/preds.parquet')
    p = p[p.played & p.rel & (p.season >= 2018)].copy()
    p['st'] = p.report_status.where(p.report_status.isin(ST)).fillna('none')
    p['pr'] = np.select([p.prac_full == 1, p.prac_lim == 1, p.prac_dnp == 1], ['Full', 'Limited', 'DNP'], 'not listed')
    p['r_own'], p['r_cons'] = p.pts - p.ens_core, p.pts - p.cons_s
    p['snapd'] = p.snap_now - p.ew4_snap
    def drop(q):
        o = {'n': int(len(q)), 'expected': float(q.ens_core.mean()), 'diff_vs_own_expectation': H.season_ci(q.groupby('season').r_own.mean()),
             'snap_share_change': H.season_ci(q.groupby('season').snapd.mean())}
        c = q[q.cons_s.notna() & (q.prank_s <= q.pos.map(H.RANK_FIT)) & q.after_main]
        if len(c) > 60:
            o['diff_vs_sunday_consensus'] = H.season_ci(c.groupby('season').r_cons.mean())
            o['n_consensus'] = int(len(c))
        return o
    R['production_when_playing_2018_2026'] = {
        'not_listed': drop(p[p.pr == 'not listed']), 'listed_no_designation': drop(p[(p.st == 'none') & (p.pr != 'not listed')]),
        'questionable': drop(p[p.st == 'Questionable']),
        'questionable_by_practice': {k: drop(p[(p.st == 'Questionable') & (p.pr == k)]) for k in ('Full', 'Limited', 'DNP')},
        'questionable_by_pos': {k: drop(p[(p.st == 'Questionable') & (p.pos == k)]) for k in H.POS}}

    # ---- 4. games missed once out
    raw = pd.read_pickle(f'{H.WORK}/raw.pkl')
    h = b.game_history(raw)
    s = spells(h, raw)
    s['inj'] = s.report.isin(['Out', 'Doubtful', 'Questionable']) | s.roster.isin(['RES', 'PUP'])
    # 2020 and 2021 reserve lists mix in COVID absences (often one game), so injured reserve uses the other seasons
    s = s[s.inj & ~(s.roster.isin(['RES', 'PUP']) & s.season.isin([2020, 2021]))].copy()
    s['kind'] = np.where(s.roster.isin(['RES', 'PUP']), 'injured reserve', np.where(s.report == 'Questionable', 'questionable, sat', 'ruled out (active roster)'))
    def surv(q):
        k = km(q.missed.to_numpy(), q.back.to_numpy())
        S = dict((t, v) for t, v, *_ in k)
        med = next((t for t, v, *_ in k if v <= .5), None)
        # season-cluster bootstrap for the one-game share
        rng = np.random.default_rng(3); g = [x for _, x in q.groupby('season')]
        bs = []
        for _ in range(400):
            z = pd.concat([g[i] for i in rng.integers(0, len(g), len(g))])
            bs.append(1 - km(z.missed.to_numpy(), z.back.to_numpy(), 1)[0][1])
        return {'n': int(len(q)), 'returned': int(q.back.sum()), 'median_games_missed': med, 'p_back_after_1': 1 - S.get(1, np.nan), 'p_back_after_1_95': [float(np.percentile(bs, 2.5)), float(np.percentile(bs, 97.5))],
                'p_back_within': {t: 1 - S[t] for t in (1, 2, 3, 4, 6, 8) if t in S}, 'return_hazard_by_games_missed': {t: hz for t, _, r, hz in k if r >= 40}}
    R['injured_reserve_by_rule'] = {'2016-2019 (eight weeks, few returns)': surv(s[(s.kind == 'injured reserve') & (s.season <= 2019)]), '2022-2026 (four games)': surv(s[(s.kind == 'injured reserve') & (s.season >= 2022)])}
    s = s[(s.kind != 'injured reserve') | (s.season >= 2022)].copy()          # today's rule only
    R['games_missed_2016_2026'] = {'all': surv(s), 'by_kind': {k: surv(q) for k, q in s.groupby('kind')},
                                   'by_pos': {k: surv(q) for k, q in s[s.kind != 'injured reserve'].groupby('pos')}}
    inj = s.injury.fillna('').str.lower()
    s['part'] = 'Other/unknown'
    for nm, rx in reversed(PART):
        s.loc[inj.str.contains(rx, regex=True), 'part'] = nm
    R['games_missed_2016_2026']['by_injury'] = {k: {x: v for x, v in surv(q).items() if x in ('n', 'median_games_missed', 'p_back_after_1', 'p_back_within')} for k, q in s.groupby('part') if len(q) >= 60}

    # ---- 5. first game back
    ret = s[s.back].copy()
    nxt = h[['gsis_id', 'season', 'week']].copy()
    m = p.merge(ret.assign(key=1)[['gsis_id', 'season', 'week', 'missed']].rename(columns={'week': 'out_from'}), on=['gsis_id', 'season'])
    m = m[(m.week > m.out_from)].sort_values('week').drop_duplicates(['gsis_id', 'season', 'out_from'])
    m['bucket'] = pd.cut(m.missed, [0, 1, 3, 20], labels=['missed 1', 'missed 2-3', 'missed 4+'])
    R['first_game_back'] = {str(k): drop(q) for k, q in m.groupby('bucket', observed=True)}
    H.save('e5_availability', R, {'label': 'REAL', 'source': 'nflverse injuries, weekly rosters, snap counts, stats; consensus via DynastyProcess',
                                  'scoring': 'half-PPR', 'intervals': '95% t interval over seasons unless called Wilson (by position)'})
    W = R['worth_starting_2016_2026']; fm = lambda o: {k: (round(v['p'], 3), v['n']) for k, v in o.items() if v.get('p') is not None}
    for nm in ('worth_starting_2016_2026', 'thursday_startable_2021_2026', 'sunday_startable_2021_2026'):
        x = R[nm]; print(nm, 'Q', fm(x['Questionable']), 'none', fm(x['NoDesignation']), 'not listed', x['notListed']['p'], 'D', x['Doubtful']['p'], x['Doubtful']['n'])
    print('Q by pos', fm(W['questionable_by_pos'])); print({k: (v['n'], v['p_back_within']) for k, v in R['injured_reserve_by_rule'].items()})
    for k, vv in R['first_game_back'].items():
        print(k, vv['n'], round(vv['expected'], 1), {a: (round(vv[a]['mean'], 2), round(vv[a]['lo'], 2), round(vv[a]['hi'], 2)) for a in vv if isinstance(vv[a], dict)})


if __name__ == '__main__':
    main()
