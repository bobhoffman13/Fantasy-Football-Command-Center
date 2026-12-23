"""E8 (REAL): how fast should a jump in role be believed? Target share (WR, TE, RB), carry share (RB) and snap share, 2014-2026.

For every player-season: base = his average over the 4 games before the change, new = the next 1, 2 or 3 games, future = the 3
games after that (at least 2). "Believed" = how much of the jump is still there in the future games.
Players whose jump came while a teammate at the position was out are shown apart. Interval: 95% t over seasons.
"""
import numpy as np
import pandas as pd
import build_panel as b
import harness as H

USE = [('WR', 'target_share', .10), ('TE', 'target_share', .08), ('RB', 'cshare', .20), ('RB', 'target_share', .06), ('WR', 'snap', .20), ('TE', 'snap', .20), ('RB', 'snap', .20)]
NAME = {'target_share': 'target share', 'cshare': 'carry share', 'snap': 'snap share'}
FLOOR = {'target_share': .08, 'cshare': .20, 'snap': .35}       # role worth caring about, before or after


def cube(h, pos, col):
    x = h[(h.position == pos) & (h.season >= 2014) & h[col].notna()].sort_values(['gsis_id', 'season', 'week']).copy()
    x['g'] = x.gsis_id + x.season.astype(str) + x.team                 # a new team is a new role
    x['i'] = x.groupby('g').cumcount()
    row, u = pd.factorize(x.g)
    A = np.full((len(u), int(x.i.max()) + 1), np.nan); V = np.zeros_like(A)
    A[row, x.i] = x[col]; V[row, x.i] = x.vac_same
    season = x.groupby('g').season.first().reindex(u).to_numpy()
    return A, V, season


def windows(A, V, season, k):
    """(season, base, new, future, a teammate was out) for every change point i: games i-4..i-1, i..i+k-1, i+k..i+k+2"""
    out = []
    for i in range(4, A.shape[1] - k - 1):
        base, new, f = A[:, i - 4:i], A[:, i:i + k], A[:, i + k:i + k + 3]
        ok = np.isfinite(base).all(1) & np.isfinite(new).all(1) & (np.isfinite(f).sum(1) >= 2)
        out.append(np.column_stack([season[ok], base[ok].mean(1), new[ok].mean(1), np.nanmean(f[ok], 1), V[ok, i:i + k].max(1) >= 5]))
    return pd.DataFrame(np.concatenate(out), columns=['season', 'base', 'new', 'future', 'out'])


def kept(q):
    s = [(z.future - z.base).mean() / (z.new - z.base).mean() for _, z in q.groupby('season') if len(z) >= 5]
    return {**H.season_ci(s), 'n': int(len(q))}


def main():
    raw = pd.read_pickle(f'{H.WORK}/raw.pkl')
    h = b.game_history(raw)
    h = h.merge(H.load()[['season', 'week', 'gsis_id', 'vac_same']], how='left', on=['season', 'week', 'gsis_id'])
    h['vac_same'] = h.vac_same.fillna(0)
    R = {'stability': {}, 'belief_in_a_change': {}}
    for pos in H.POS:                                 # how well do 4 games predict the next 4?
        for col in ('target_share', 'cshare', 'snap', 'xfp', 'pts'):
            if (pos == 'QB') != (col in ('xfp', 'pts') and pos == 'QB') and pos == 'QB' or (col == 'cshare' and pos != 'RB'):
                continue
            A, V, s = cube(h, pos, col)
            r = []
            for i in range(0, A.shape[1] - 7):
                x, y = A[:, i:i + 4], A[:, i + 4:i + 8]
                ok = np.isfinite(x).all(1) & np.isfinite(y).all(1)
                r.append(np.column_stack([s[ok], x[ok].mean(1), y[ok].mean(1)]))
            t = pd.DataFrame(np.concatenate(r), columns=['season', 'a', 'b'])
            fl = {'xfp': 4, 'pts': 4}.get(col, FLOOR.get(col))
            t = t[t.a >= fl]
            R['stability'][f"{pos} {NAME.get(col, {'xfp': 'expected points', 'pts': 'points'}.get(col))}"] = {**H.season_ci(t.groupby('season').apply(lambda z: z.a.corr(z.b))), 'n': int(len(t))}
    for pos, col, jump in USE:
        A, V, s = cube(h, pos, col)
        o = {}
        for k in (1, 2, 3):
            w = windows(A, V, s, k)
            w = w[w[['base', 'new']].max(axis=1) >= FLOOR[col]]
            reg = []
            for _, z in w.groupby('season'):
                X = np.c_[np.ones(len(z)), z.base, z.new - z.base]
                reg.append(np.linalg.lstsq(X, z.future, rcond=None)[0][2])
            up, dn = w[w.new - w.base >= jump], w[w.new - w.base <= -jump]
            o[f'{k} game' + 's' * (k > 1)] = {'believe': H.season_ci(reg), 'n': int(len(w)), f'share_kept_after_jump_of_{jump}': kept(up), 'jump_while_teammate_out': kept(up[up.out == 1]), 'jump_with_everybody_healthy': kept(up[up.out == 0]), 'share_kept_after_drop': kept(dn)}
        R['belief_in_a_change'][f'{pos} {NAME[col]}'] = o
    R['params'] = {'believe': {k: {g: v['believe']['mean'] for g, v in o.items()} for k, o in R['belief_in_a_change'].items()}, 'how': 'new expectation = old share + believe * (share since the change - old share)', 'label': 'REAL, 2014-2026'}
    H.save('e8_roles', R, {'label': 'REAL', 'base': 'average of the 4 games before', 'future': 'average of the 3 games after', 'intervals': '95% t interval over 13 seasons'})
    f3 = lambda c: f"{c['mean']:.2f} [{c['lo']:.2f},{c['hi']:.2f}]" if c['mean'] is not None else '-'
    print({k: f3(v) for k, v in R['stability'].items()})
    for k, o in R['belief_in_a_change'].items():
        print(k, ' | '.join(f"{g}: believe {f3(v['believe'])} jump kept {f3(v[[x for x in v if x.startswith('share_kept_after_jump')][0]])} out {f3(v['jump_while_teammate_out'])} healthy {f3(v['jump_with_everybody_healthy'])} (n {v['jump_with_everybody_healthy']['n']}) drop {f3(v['share_kept_after_drop'])}" for g, v in o.items()))


if __name__ == '__main__':
    main()
