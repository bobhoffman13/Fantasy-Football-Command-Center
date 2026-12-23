"""REAL in-season trades of 2020 with both rosters as they stood before the deal, for real_accept.mjs.

Usage (repository root, about 1 minute):  python -W ignore research/ffcc-2027/d-trades/real_accept_data.py
Writes $FFCC_TRADES_TMP/accept.jsonl and accept_players.json (default /tmp/d-trades). Leagues and teams get running numbers; nothing
that identifies a league or a manager is written, and nothing goes into the repository.

Sample   public 12-team dynasty leagues that set line-ups (no best ball), two-team trades of players and future picks between week 1 and
         the end of the 2020 season, every traded player on the giver's roster of the last completed week.
Values   dynasty: FantasyPros 1QB page of that week (several experts). Superflex value = the same page through DynastyProcess's own
         1QB-to-Superflex conversion, refitted here on Apr to Oct 2020 (the raw Superflex page had a single expert before March 2021).
Points   rest-of-season expert ranks of that week -> points per game by positional rank (shared/params/base.json).
"""
import json, os, pathlib, sys
import numpy as np, pandas as pd
from sklearn.isotonic import IsotonicRegression
HERE = pathlib.Path(__file__).resolve().parent; sys.path.insert(0, str(HERE.parent / 'shared' / 'py'))
import ffdata as f, realleagues as R      # noqa: E402
TMP = pathlib.Path(os.environ.get('FFCC_TRADES_TMP', '/tmp/d-trades')); TMP.mkdir(parents=True, exist_ok=True)
BASE = json.loads((HERE.parent / 'shared/params/base.json').read_text())['pos']
LOW = {'QB': 9.0, 'RB': 3.0, 'WR': 3.0, 'TE': 2.4}          # rostered but ranked by nobody


def ppg(pos, rank):
    c = np.array(BASE[pos]['ppgByPreseasonRank']); r = np.asarray(rank, float); return np.where(r <= len(c), np.interp(r, np.arange(1, len(c) + 1), c), np.maximum(LOW[pos], c[-1] * np.exp(-.03 * (r - len(c)))))


def superflex_model():
    """DynastyProcess's conversion, position by position, from the weeks in which it published both ranks."""
    v = f.dp_values(); v = v[(v.commit_date >= '2020-04-01') & (v.commit_date < '2020-10-19') & v.pos.isin(f.SKILL)].dropna(subset=['ecr_1qb', 'ecr_2qb'])
    return {p: IsotonicRegression(out_of_bounds='clip').fit(x.ecr_1qb, x.ecr_2qb) for p, x in v.groupby('pos')}


def pages():
    d = pd.concat([f.ecr(['dynasty-overall']), f.ecr(['dynasty-offense'])]); d = d[d.ecr_type.eq('do') & d.pos.isin(f.SKILL)]
    r = pd.concat([f.ecr([f'redraft-{p.lower()}' for p in f.SKILL]), f.ecr(['redraft-offense'])]); r = r[r.ecr_type.eq('rp') & r.pos.isin(f.SKILL)]
    k = lambda x: x[(x.scrape_date >= '2020-09-08') & (x.scrape_date <= '2021-01-08')].drop_duplicates(['scrape_date', 'fp_id'])
    return k(d), k(r)


def main():
    dyn, ros = pages(); model = superflex_model(); ddays, rdays = np.sort(dyn.scrape_date.unique()), np.sort(ros.scrape_date.unique()); born = R._ids().dropna(subset=['fp_id']).drop_duplicates('fp_id').set_index('fp_id')
    # one player table per pair of snapshots
    def table(day):
        a, b = ddays[ddays <= day][-1], rdays[rdays <= day][-1]; x = dyn[dyn.scrape_date == a].set_index('fp_id'); y = ros[ros.scrape_date == b].copy(); y['rk'] = y.groupby('pos').ecr.rank(method='first'); y = y.set_index('fp_id')
        ids = x.index.union(y.index); pos = x.pos.reindex(ids).fillna(y.pos.reindex(ids)); t = pd.DataFrame({'pos': pos, 'one': f.dp_value_from_ecr(x.ecr.reindex(ids)), 'rk': y.rk.reindex(ids)})
        sf = np.concatenate([pd.Series(model[p].predict(x[x.pos == p].ecr), x.index[x.pos == p]) for p in f.SKILL]); sfi = np.concatenate([x.index[x.pos == p] for p in f.SKILL]); t['sf'] = pd.Series(f.dp_value_from_ecr(sf), sfi).reindex(ids)
        t[['one', 'sf']] = t[['one', 'sf']].fillna(0); t['ppg'] = [float(ppg(p, r)) if r == r else LOW[p] for p, r in zip(t.pos, t.rk)]
        t['age'] = (np.datetime64(day) - pd.to_datetime(born.birthdate.reindex(ids), errors='coerce').to_numpy()) / np.timedelta64(1, 'D') / 365.25; return t

    g = f.games(); cal = g[(g.game_type == 'REG') & (g.season == 2020)].groupby('week').gameday.max()
    s = R.starters(2020); s = s[~s.best_ball.astype(bool) & s.dynasty.astype(bool) & s['size'].eq(12)]; s['pos'] = s.pos.astype(str); s['fp_id'] = s.fp_id.astype(object); odd = s[~s.pos.isin(f.SKILL)].groupby('league_id').size(); s = s[~s.league_id.isin(odd[odd > 200].index) & s.pos.isin(f.SKILL)]
    s['key'] = np.where(s.fp_id.notna(), s.fp_id.astype(str), 'm' + s.player_id.astype(str)); st = s[s.started & (s.week <= 13)]
    cnt = st.groupby(['league_id', 'week', 'franchise_id', 'pos']).size().unstack(fill_value=0); full = cnt.sum(axis=1); slots = {}
    for lg, x in cnt.groupby(level=0):
        n = int(full.loc[lg].mode().iloc[0]); x = x[full.loc[x.index] == n]; lo = {p: int(x[p].quantile(.01)) if p in x else 0 for p in f.SKILL}; sf = int(x.QB.max() > 1); strict = {'QB': 1, 'RB': min(lo['RB'], 2), 'WR': min(max(lo['WR'], 2), 3), 'TE': 1}
        slots[lg] = {**strict, 'SF': sf, 'FLEX': n - sum(strict.values()) - sf}
    pts = st.groupby(['league_id', 'week', 'franchise_id']).score.sum().reset_index(); pts['win'] = (pts.groupby(['league_id', 'week']).score.rank() - 1) / 11
    ros_by = {k: v for k, v in s.groupby(['league_id', 'week'])}
    T = R.trades(); T = T[~T.best_ball.astype(bool) & T.dynasty.astype(bool) & T['size'].eq(12)].copy(); T['day'] = T.ts.dt.tz_convert('America/New_York').dt.tz_localize(None).dt.normalize(); T = T[(T.day > cal[1]) & (T.day <= '2021-01-03')]
    bad = T[~T.kind.isin(['player', 'future'])].trade_id.unique(); T = T[~T.trade_id.isin(bad)]; T['key'] = np.where(T.fp_id.notna(), T.fp_id.astype(str), 'm' + T.player_id.astype(str)); T = T[~((T.kind == 'player') & ~T.pos.isin(f.SKILL))]
    lgid = {l: i for i, l in enumerate(sorted(T.league_id.unique()))}; tables, out, why = {}, [], dict(total=int(T.trade_id.nunique()), noRoster=0, notOnRoster=0, kept=0)
    for tid, x in T.groupby('trade_id', sort=False):
        lg, day = x.league_id.iloc[0], x.day.iloc[0]; w = int((cal < day).sum()); ro = ros_by.get((lg, w))
        if ro is None or lg not in slots or x.giver.nunique() != 2: why['noRoster'] += 1; continue
        teams = {int(k): v.key.tolist() for k, v in ro.groupby('franchise_id')}; p = x[x.kind == 'player']
        if any(k not in teams.get(int(gv), []) for k, gv in zip(p.key, p.giver)): why['notOnRoster'] += 1; continue
        if day not in tables: tables[day] = table(day)
        q = pts[(pts.league_id == lg) & (pts.week <= w)]; wins = q.groupby('franchise_id').win.sum(); num = {t: i + 1 for i, t in enumerate(sorted(teams))}
        legs = [[num[int(gv)], [('p', k) if kd == 'player' else ('f', int(ps), int(pr), num.get(int(po), 0)) for k, kd, ps, pr, po in zip(y.key, y.kind, y.pick_season, y.pick_round, y.pick_orig.fillna(0))]] for gv, y in x.groupby('giver')]
        out.append({'league': lgid[lg], 'day': str(day.date()), 'week': w + 1, 'sf': bool(x.sf.iloc[0]), 'tep': bool(x.tep.iloc[0]), 'slots': slots[lg], 'wins': [round(float(wins.get(t, 0)), 2) for t in sorted(teams)], 'rosters': [teams[t] for t in sorted(teams)], 'legs': legs}); why['kept'] += 1
    with open(TMP / 'accept.jsonl', 'w') as fh:
        for r in out: fh.write(json.dumps(r) + '\n')
    rec = {p: BASE[p]['recPerPoint'] for p in f.SKILL}; av = {p: BASE[p]['gamesPlayedRate'] for p in f.SKILL}
    P = {str(d.date()): {k: [r.pos, round(r.ppg, 2), round(r.ppg * rec[r.pos], 2), round(r.one), round(r.sf), None if r.age != r.age else round(r.age, 1), av[r.pos]['top12' if r.rk <= 12 else '13to36' if r.rk <= 36 else 'rest']] for k, r in t.iterrows()} for d, t in tables.items()}
    (TMP / 'accept_players.json').write_text(json.dumps(P)); print(why, 'leagues', len({r['league'] for r in out}), 'days', len(P)); print(pd.Series([json.dumps(r['slots']) for r in out]).value_counts().head(8).to_string())


if __name__ == '__main__':
    main()
