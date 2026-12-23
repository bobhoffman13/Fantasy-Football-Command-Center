"""Leagues of REAL players on a decision date, and the points their optimal lineups really scored afterwards.
Start decisions use only the pre-week forecast (panel.fc); actual points are then added up. Used by packages.py and trades_real.py."""
from common import *
from panel import load
from replacement import FORMATS
import numba

SIZE = 29                                          # 25 active + 4 taxi in the preset dynastySfTep
WAIVER = {'QB': 6.0, 'RB': 4.7, 'WR': 4.8, 'TE': 5.9}   # RB, WR, TE measured by waiver_level(); QB assumed (spare starters are contested)


WV = np.array([WAIVER[p] for p in POS])


@numba.njit(cache=True)
def _lineup(FC, PT, code, idx, strict, flex, sf, wv):
    """Exact for nested slots: fill strict slots, then flex (RB/WR/TE), then superflex, each time with the best forecast left."""
    W = FC.shape[1]; out = np.zeros(W); M = 12; f = np.empty((4, M)); p = np.empty((4, M)); used = np.zeros(4, np.int64)
    for w in range(W):
        for k in range(4):
            for m in range(M): f[k, m] = wv[k] - 1e-6; p[k, m] = wv[k]
        for q in range(len(idx)):
            i = idx[q]; v = FC[i, w]; k = code[i]
            if v <= f[k, M - 1]: continue
            m = M - 1
            while m > 0 and f[k, m - 1] < v: f[k, m] = f[k, m - 1]; p[k, m] = p[k, m - 1]; m -= 1
            f[k, m] = v; p[k, m] = PT[i, w]
        t = 0.0
        for k in range(4):
            for m in range(strict[k]): t += p[k, m]
            used[k] = strict[k]
        for s in range(flex + sf):
            b = -1; bv = -1e9
            for k in range(1 if s < flex else 0, 4):
                if used[k] < M and f[k, used[k]] > bv: bv = f[k, used[k]]; b = k
            t += p[b, used[b]]; used[b] += 1
        out[w] = t
    return out


class Cohort:
    """Players on the consensus list of one decision date with weekly forecasts and results for `years` seasons."""
    def __init__(self, c, name, years, F=FORMATS['sf12_tep'], fm='sf'):
        x = c[c.cohort == name].sort_values(f'm_{fm}', ascending=False).reset_index(drop=True); self.x, self.F, self.first = x, F, int(x['first'].iloc[0]); self.value = x[f'm_{fm}'].to_numpy(float); self.pos = x.pos.to_numpy()
        d = load(); d = d[d.available & d.season.between(self.first, self.first + years - 1) & d.gsis_id.isin(x.gsis_id)]; te = (d.pos == 'TE').to_numpy()
        W = 17 * years; n = len(x); self.FC, self.PT = np.full((n + 1, W), -1.0), np.zeros((n + 1, W)); row = d.gsis_id.map(pd.Series(x.index, x.gsis_id).groupby(level=0).first()).to_numpy(int); col = ((d.season - self.first) * 17 + d.week - 1).to_numpy(int)
        self.FC[row, col] = (d.fc + np.where(te, F['tep'] * d.fc_rec, 0)).to_numpy(); self.PT[row, col] = (d.pts + np.where(te, F['tep'] * d.rec, 0)).to_numpy()
        self.played = np.array([w % 17 < (16 if self.first + w // 17 < 2021 else 17) for w in range(W)]); self.W = W
        self.code = np.array([POS.index(p) for p in self.pos])

    def lineup(self, idx, by=None, score=None):
        """Weekly points of the best legal lineup (chosen on forecast `by`, scored with `score`). Empty slots fall back to the waiver level."""
        F = self.F; return _lineup(self.FC if by is None else by, self.PT if score is None else score, self.code, np.asarray(idx, np.int64), np.array([F[p] for p in POS], np.int64), F['FLEX'], F['SF'], WV) * self.played

    def draft(self, rng, teams=12, noise=.25):
        """Snake draft on consensus with noise and light roster needs. Returns rosters (index arrays) and the free agents left over."""
        n = len(self.value); free = np.ones(n, bool); T = [[] for _ in range(teams)]; cap = {0: 4, 1: 11, 2: 14, 3: 4}
        for r in range(min(SIZE, n // teams)):
            for t in (range(teams) if r % 2 == 0 else reversed(range(teams))):
                cnt = np.bincount(self.code[T[t]] if T[t] else [], minlength=4) if T[t] else np.zeros(4, int); ok = free & np.array([cnt[k] < cap[k] for k in range(4)])[self.code]
                if not ok.any(): ok = free
                w = self.value * np.exp(noise * rng.normal(size=n)) * np.where((self.code == 0) & (cnt[0] < 2), 1.25, 1) + 1e-3 * rng.random(n); w[~ok] = -1; j = int(np.argmax(w)); T[t].append(j); free[j] = False
        return [np.array(t) for t in T], np.flatnonzero(free)


def waiver_level(c, per_league=12 * SIZE, best=3):
    """What the wire really offers: points of the best 3 available players (by pre-week forecast) outside the top 348 on the August consensus."""
    out = []
    for s in range(2020, 2026):
        x = c[c.cohort == f'pre{s}'].nlargest(per_league, 'm_sf'); d = load(); d = d[d.available & (d.season == s) & ~d.gsis_id.isin(x.gsis_id)]; d = d.assign(p=d.pts + np.where(d.pos == 'TE', .5 * d.rec, 0))
        r = d.groupby(['week', 'pos']).fc.rank(ascending=False, method='first'); out.append(d[r <= best].groupby('pos').p.agg(['mean', 'size']))
    return pd.concat(out).groupby(level=0)['mean'].agg(['mean', 'min', 'max']).round(2)


if __name__ == '__main__':
    import time
    c = pd.read_parquet('/tmp/b-valuation/features.parquet'); print('waiver level', waiver_level(c)); C = Cohort(c, 'pre2022', 3); rng = np.random.default_rng(1); T, fa = C.draft(rng); t0 = time.time()
    s = [C.lineup(t).reshape(3, 17).mean(1).round(1) for t in T]; print(np.array(s)); print('ms per 51-week roster', (time.time() - t0) / 12 * 1000); print(C.x.iloc[T[0][:6]].pos.tolist(), len(fa))
