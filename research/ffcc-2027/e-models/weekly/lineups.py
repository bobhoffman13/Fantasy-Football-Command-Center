"""What is a better weekly ranking worth in points per lineup and in wins? (REAL players, REAL points, drawn rosters)

Every week of every test season the players are dealt onto 12 rosters: at each position by rest-of-season expert rank plus
noise, in a snake with random team order. Players on bye, inactive, or whose game starts before the main slate stay on the
roster but cannot be used, so choices are as thin as in real life. Each ranking then fills the same rosters' starting slots
and is paid with the points really scored. Slots nest (position, FLEX, SUPERFLEX), so filling them in that order is optimal.
"""
import numpy as np
import pandas as pd
from numba import njit
from harness import POS

FORMATS = {'superflex_12_teams': dict(teams=12, roster=dict(QB=3, RB=7, WR=9, TE=3), slots=(1, 2, 3, 1, 2, 1)),   # 1 QB 2 RB 3 WR 1 TE 2 FLEX 1 SF
           'one_qb_12_teams': dict(teams=12, roster=dict(QB=2, RB=5, WR=5, TE=2), slots=(1, 2, 2, 1, 1, 0))}


@njit(cache=True)
def fill(rows, PX, Y, pos, slots):
    """rows: (lineups, roster) row numbers, -1 = cannot play. Returns actual and predicted totals per lineup and ranking."""
    L, R = rows.shape
    K = PX.shape[1]
    act, pre = np.zeros((L, K)), np.zeros((L, K))
    used = np.zeros(R, np.bool_)
    for i in range(L):
        for k in range(K):
            used[:] = False
            for s in range(6):                       # QB RB WR TE FLEX SF
                for _ in range(slots[s]):
                    b, bv = -1, -1e18
                    for r in range(R):
                        j = rows[i, r]
                        if j < 0 or used[r]:
                            continue
                        p = pos[j]
                        if s < 4 and p != s:
                            continue
                        if s == 4 and p == 0:
                            continue
                        if PX[j, k] > bv:
                            b, bv = r, PX[j, k]
                    if b >= 0:
                        used[b] = True
                        act[i, k] += Y[rows[i, b]]
                        pre[i, k] += bv
    return act, pre


@njit(cache=True)
def play_out(rows, pred, played, Y, pos, win, slots, looks, late_flex):
    """Points of a lineup set on Sunday morning and checked again before the first `looks` kickoff windows (0 = never).
    A check shows who is inactive in the window about to start. Players whose window has started are locked, in or out.
    late_flex: inside each position the later kickoffs go into FLEX and SUPERFLEX, which keeps more replacements legal."""
    N, R = rows.shape
    kind = np.repeat(np.arange(6), slots)
    S = len(kind)
    out = np.zeros(N)
    for i in range(N):
        use = np.full(S, -1)
        for w in range(max(looks, 1)):
            taken = np.zeros(R, np.bool_)
            for s in range(S):
                r = use[s]
                if r >= 0 and win[rows[i, r]] < w:
                    taken[r] = True
                else:
                    use[s] = -1
            for s in range(S):
                if use[s] >= 0:
                    continue
                b, bv = -1, -1e18
                for r in range(R):
                    j = rows[i, r]
                    if j < 0 or taken[r] or win[j] < w or (looks > 0 and win[j] == w and not played[j]):
                        continue
                    if (kind[s] < 4 and pos[j] != kind[s]) or (kind[s] == 4 and pos[j] == 0):
                        continue
                    if pred[j] > bv:
                        b, bv = r, pred[j]
                if b >= 0:
                    use[s] = b
                    taken[b] = True
            if late_flex:
                for a in range(S):
                    for c in range(a + 1, S):
                        if use[a] >= 0 and use[c] >= 0:
                            x, y = rows[i, use[a]], rows[i, use[c]]
                            if pos[x] == pos[y] and win[x] >= w and win[y] >= w and win[x] > win[y]:
                                use[a], use[c] = use[c], use[a]
        for s in range(S):
            if use[s] >= 0 and played[rows[i, use[s]]]:
                out[i] += Y[rows[i, use[s]]]
    return out


LOOKS = {'never touched': (0, False), 'one look before the early games': (1, False), 'a look before every window': (4, False), 'every window, late games in the flex': (4, True)}


def last_look(d, ros, pred, fmt, reps=10, seed=17):
    """What checking for inactive players is worth. d needs played, pts, window (0 early, 1 late afternoon, 2 Sunday night, 3 Monday)."""
    d = d.reset_index(drop=True)
    rows, A = deal(d, ros, fmt, reps, seed)
    code = d.pos.map({p: i for i, p in enumerate(POS)}).to_numpy(np.int64)
    for k, (n, late) in LOOKS.items():
        A[k] = play_out(rows, d[pred].to_numpy(float), d.played.to_numpy(bool), d.pts.fillna(0).to_numpy(float), code, d.window.to_numpy(np.int64), np.array(FORMATS[fmt]['slots'], np.int64), n, late)
    return A


def deal(d, ros, fmt, reps=10, seed=17):
    """d: usable players of all weeks (index 0..n-1). ros: season, week, pos, gsis_id, ros_rank (everybody, also on bye)."""
    rng = np.random.default_rng(seed)
    f = FORMATS[fmt]
    T = f['teams']
    where = {k: i for i, k in enumerate(zip(d.season, d.week, d.gsis_id))}
    groups = {k: g.sort_values('ros_rank') for k, g in ros.groupby(['season', 'week', 'pos'])}
    rows, meta = [], []
    for (s, w) in sorted(set(zip(d.season, d.week))):
        src = next((x for x in range(w, 0, -1) if (s, x, 'RB') in groups), None)     # last list published in this season
        if src is None:
            continue
        cand = {p: groups[(s, src, p)] for p in POS}
        look = {p: np.array([where.get((s, w, g), -1) for g in cand[p].gsis_id]) for p in POS}
        for rep in range(reps):
            cols = []
            for p in POS:
                n = f['roster'][p]
                rk = cand[p].ros_rank.to_numpy(float)
                o = np.argsort(rk + rng.normal(0, 1, len(rk)) * (2 + 0.15 * rk))[:T * n]
                o = np.r_[look[p][o], np.full(T * n - len(o), -1)].reshape(n, T)
                turn = rng.permutation(T)
                for r in range(n):
                    row = np.empty(T, int)
                    row[turn if r % 2 == 0 else turn[::-1]] = o[r]
                    cols.append(row)
            rows.append(np.array(cols).T)
            meta += [(s, w, rep, t) for t in range(T)]
    return np.concatenate(rows).astype(np.int64), pd.DataFrame(meta, columns=['season', 'week', 'rep', 'team'])


def simulate(d, ros, preds, fmt, reps=10, seed=17, y='pts'):
    """Actual points per lineup for every ranking in `preds`, plus the best possible lineup in hindsight ('best')."""
    d = d.reset_index(drop=True)
    rows, meta = deal(d, ros, fmt, reps, seed)
    PX = d[list(preds)].to_numpy(float)
    PX = np.where(np.isfinite(PX), PX, -50.0)
    Y = d[y].to_numpy(float)
    code = d.pos.map({p: i for i, p in enumerate(POS)}).to_numpy(np.int64)
    act, pre = fill(rows, np.c_[PX, Y], Y, code, np.array(FORMATS[fmt]['slots'], np.int64))
    A = pd.concat([meta, pd.DataFrame(act, columns=[*preds, 'best'])], axis=1)
    A['usable'] = (rows >= 0).sum(1)
    E = pd.DataFrame(pre[:, :len(preds)], columns=list(preds))
    return A, E


def win_rate(A, new, base):
    """Share of head-to-head games won against the other 11 teams of the league when ONE team switches from base to new.
    Returns the change per lineup (ties count half)."""
    key = A.season * 1_000_000 + A.week * 10_000 + A.rep
    T = int(A.groupby(key).size().iloc[0])
    X, B = A[new].to_numpy().reshape(-1, T), A[base].to_numpy().reshape(-1, T)
    out = np.zeros_like(X)
    for t in range(T):
        o = np.delete(B, t, 1)
        w = lambda v: (np.sign(v[:, [t]] - o) / 2 + .5).mean(1)
        out[:, t] = w(X) - w(B)
    return out.ravel()
