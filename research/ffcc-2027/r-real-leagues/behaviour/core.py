"""Shared pieces of the R2 behaviour study: raw line-ups, starting rules, exact line-up solver, dated weekly consensus.

Everything player-level or league-level stays in $FFCC_BEHAVIOUR_TMP (default /tmp/behaviour). Only aggregates enter the repository.
"""
from __future__ import annotations
import glob, itertools, json, os, pathlib, sys
import numpy as np, pandas as pd
from numba import njit
HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / 'shared' / 'py'))
import ffdata as f, realleagues as r  # noqa: E402

TMP = os.environ.get('FFCC_BEHAVIOUR_TMP', '/tmp/behaviour'); os.makedirs(TMP, exist_ok=True)
RES = HERE / 'results'; RES.mkdir(exist_ok=True)
POS = ['QB', 'RB', 'WR', 'TE', 'PK']; PC = {p: i for i, p in enumerate(POS)}
WEEKS = 13                     # regular season of these leagues: all 12 teams have a line-up in weeks 1 to 13
TEAMS = 12
OUT_STATUS = {'RES', 'PUP', 'SUS', 'NWT', 'CUT', 'DEV', 'EXE', 'RSN', 'RSR', 'UFA', 'RFA', 'TRC', 'TRD'}
FIX = {'JAC': 'JAX', 'LAR': 'LA', 'WSH': 'WAS', 'OAK': 'LV', 'SD': 'LAC', 'STL': 'LA'}


# ------------------------------------------------------------------ scoring of these leagues (recovered from the data, see build.py check)
SCORING = {'std': f.Scoring(pass_td=6.0, pass_int=-4.0, rec=1.0), 'tep': f.Scoring(pass_td=6.0, pass_int=-4.0, rec=1.0, te_bonus=1.0),
           'r16': f.Scoring(pass_td=4.0, pass_int=-1.0, rec=1.0, fum_lost=-1.0)}


def lineups(year: int) -> pd.DataFrame:
    """Weeks 1 to 13 of every 12-team league without best ball: one row per active player. `pos` is MFL's own position of that year
    (the shared loader uses the id file's position, which decides line-up slots wrongly for a few players)."""
    L = r.leagues().query('year == @year and size == @TEAMS and not best_ball')
    raw = pd.concat([pd.read_parquet(x, columns=['league_id', 'week', 'franchise_id', 'player_id', 'starter_status', 'should_start', 'player_score', 'pos'],
                                     filters=[('week', '<=', WEEKS)]) for x in glob.glob(f'{r.MFL}/safeleagues/starters/year={year}/*.parquet')], ignore_index=True)
    raw = raw[raw.pos.isin(POS)].drop_duplicates(['league_id', 'week', 'franchise_id', 'player_id'])
    d = pd.DataFrame({'lg': raw.league_id.astype('int32'), 'week': raw.week.astype('int8'), 'fr': raw.franchise_id.astype(int).astype('int16'), 'pid': raw.player_id.astype(int).astype('int32'),
                      'pos': raw.pos.map(PC).astype('int8'), 'started': raw.starter_status.eq('starter'), 'best': raw.should_start.eq(1), 'score': raw.player_score.astype('float32')})
    d = d[d.lg.isin(L.league_id)]
    full = d.groupby('lg').apply(lambda g: g.groupby('week').fr.nunique().reindex(range(1, WEEKS + 1), fill_value=0).eq(TEAMS).all(), include_groups=False)
    return d[d.lg.isin(full.index[full])].sort_values(['lg', 'week', 'fr', 'pos', 'pid'], kind='stable').reset_index(drop=True)


def league_info(year: int) -> pd.DataFrame:
    L = r.leagues().query('year == @year').set_index('league_id')
    L['cluster'] = np.where(L.roster_size.eq(16) | L.roster_size.eq(20), 'r16', np.where(L.tep, 'tep', 'std'))
    return L


def offsets(d: pd.DataFrame, keys=('lg', 'week', 'fr')):
    k = d[list(keys)].to_numpy(); new = np.r_[True, (k[1:] != k[:-1]).any(1)]
    off = np.r_[np.flatnonzero(new), len(d)].astype(np.int64)
    return off, d.loc[new, list(keys)].reset_index(drop=True)


# ------------------------------------------------------------------ exact line-up solver (minimum per position, then best leftovers under the caps)
@njit(cache=True)
def solve(off, pos, val, avail, forced, lo, hi, T, strict, pick):
    """Best legal line-up of every team-week. forced players are already locked in. strict: a minimum that cannot be filled leaves an empty slot."""
    for t in range(len(off) - 1):
        a, b = off[t], off[t + 1]; cnt = np.zeros(5, np.int64); tot = 0
        for i in range(a, b):
            pick[i] = forced[i]
            if forced[i]:
                cnt[pos[i]] += 1; tot += 1
        cap = T[t]
        for p in range(5):
            while cnt[p] < lo[t, p] and tot < cap:
                best = -1; bv = -1e18
                for i in range(a, b):
                    if not pick[i] and avail[i] and pos[i] == p and val[i] > bv:
                        bv = val[i]; best = i
                if best < 0:
                    if strict: cap -= lo[t, p] - cnt[p]
                    break
                pick[best] = True; cnt[p] += 1; tot += 1
        while tot < cap:
            best = -1; bv = -1e18
            for i in range(a, b):
                p = pos[i]
                if not pick[i] and avail[i] and cnt[p] < hi[t, p] and val[i] > bv:
                    bv = val[i]; best = i
            if best < 0: break
            pick[best] = True; cnt[pos[best]] += 1; tot += 1


@njit(cache=True)
def seg_sum(off, x, mask):
    out = np.zeros(len(off) - 1)
    for t in range(len(off) - 1):
        for i in range(off[t], off[t + 1]):
            if mask[i]: out[t] += x[i]
    return out


def lineup(off, pos, val, avail, forced, lo, hi, T, strict=True):
    pick = np.zeros(len(pos), dtype=np.bool_)
    solve(off, pos, np.asarray(val, float), np.asarray(avail, bool), np.asarray(forced, bool), lo, hi, T, strict, pick)
    return pick


def infer_rules(d: pd.DataFrame, info: pd.DataFrame) -> pd.DataFrame:
    """Starting rules per league: the rule whose rebuilt hindsight optimum reproduces the archive's own best line-up most often."""
    off, tw = offsets(d); pos = d.pos.to_numpy(); sc = np.nan_to_num(d.score.to_numpy(float)); true = seg_sum(off, sc, d.best.to_numpy())
    nb = d.best.groupby([d.lg, d.week, d.fr]).sum().groupby('lg').agg(lambda x: x.mode()[0])
    pk = d[d.best & d.pos.eq(4)].groupby('lg').size().reindex(nb.index, fill_value=0) / (WEEKS * TEAMS)
    T = tw.lg.map(nb).to_numpy(np.int64); haspk = tw.lg.map(pk > .5).to_numpy(); sf = tw.lg.map(info.sf).to_numpy(bool)
    out, avail, none = {}, np.ones(len(d), bool), np.zeros(len(d), bool)
    for rl, rh, wl, wh, th in itertools.product((1, 2), (3, 4, 5), (2, 3), (4, 5, 6), (2, 3, 4)):
        lo = np.zeros((len(tw), 5), np.int64); hi = lo.copy()
        lo[:, 0], hi[:, 0] = 1, np.where(sf, 2, 1); lo[:, 1], hi[:, 1], lo[:, 2], hi[:, 2], lo[:, 3], hi[:, 3] = rl, rh, wl, wh, 1, th
        lo[:, 4] = hi[:, 4] = haspk
        m = lineup(off, pos, sc, avail, none, lo, hi, T, False)
        out[(rl, rh, wl, wh, th)] = pd.Series(np.abs(seg_sum(off, sc, m) - true) < .011).groupby(tw.lg).mean()
    m = pd.DataFrame(out); best = m.max(axis=1); pop = (m.ge(best - 1e-9, axis=0)).sum()          # ties: the rule that fits most leagues
    pickr = [max((c for c in m.columns if m.at[g, c] >= best[g] - 1e-9), key=lambda c: (pop[c], c[0] + c[2], -sum(c))) for g in m.index]
    q = pd.DataFrame(pickr, index=m.index, columns=['rb_lo', 'rb_hi', 'wr_lo', 'wr_hi', 'te_hi']); q['match'], q['T'], q['pk'], q['sf'] = best, nb, (pk > .5).astype(int), info.sf.reindex(m.index)
    return q


def rule_arrays(lg, q):
    z = q.reindex(lg); n = len(z); lo = np.zeros((n, 5), np.int64); hi = lo.copy()
    lo[:, 0], hi[:, 0] = 1, np.where(z.sf.to_numpy(bool), 2, 1); lo[:, 3], hi[:, 3] = 1, z.te_hi
    lo[:, 1], hi[:, 1], lo[:, 2], hi[:, 2] = z.rb_lo, z.rb_hi, z.wr_lo, z.wr_hi; lo[:, 4] = hi[:, 4] = z.pk
    return lo, hi, z['T'].to_numpy(np.int64)


# ------------------------------------------------------------------ dated weekly consensus
def weekly_pages(first: int, last: int) -> pd.DataFrame:
    """Weekly positional consensus (full PPR) of every season-week: season, week, fp_id, pos, prank, snap. Adds what the shared loader misses:
    weeks 1 to 5 of 2020 sit under page_type 'weekly-offense' (ecr_type 'wp')."""
    import duckdb
    e = duckdb.connect().sql(f"""select id fp_id, pos, team, ecr, page_type, fp_page, scrape_date from '{f.DATA}/dp/db_fpecr.parquet' where
        (page_type in ('weekly-qb','weekly-rb','weekly-wr','weekly-te') or (page_type='weekly-offense' and ecr_type='wp')) and scrape_date between '{first}-08-30' and '{last + 1}-01-20'""").df()
    e['snap'] = pd.to_datetime(e.scrape_date); e['pg'] = e.page_type.where(e.page_type.ne('weekly-offense'), e.fp_page).str[-2:].str.upper()
    g = f.games(); g = g[(g.game_type == 'REG') & g.season.between(first, last)]; out = []
    for (s, w), x in g.groupby(['season', 'week']):
        sun = x.gameday[x.gameday.dt.dayofweek.eq(6)].min()
        z = e[(e.snap >= sun - pd.Timedelta(days=4)) & (e.snap < sun)]
        if len(z): out.append(z[z.snap == z.snap.max()].assign(season=s, week=w))
    d = pd.concat(out, ignore_index=True).dropna(subset=['ecr', 'fp_id']).sort_values(['season', 'week', 'pg', 'ecr'])
    d = d.drop_duplicates(['season', 'week', 'pg', 'fp_id']); d['prank'] = d.groupby(['season', 'week', 'pg']).cumcount() + 1
    return d[['season', 'week', 'fp_id', 'pg', 'prank', 'ecr', 'snap']]


def curve(rank, y, top=150):
    """Expected points by positional rank: monotone (isotonic) fit, lightly smoothed, no assumed shape. A smooth parametric curve is wrong for
    quarterbacks: it hides the cliff after about rank 32 and undervalues ranks 15 to 30, which decides Superflex slots."""
    from sklearn.isotonic import IsotonicRegression
    rank = np.asarray(rank, float); hi = int(min(rank.max(), top)); g = np.arange(1, hi + 1)
    v = IsotonicRegression(increasing=False, out_of_bounds='clip').fit(rank, np.asarray(y, float)).predict(g)
    k = np.array([1, 2, 3, 2, 1.]); v = np.convolve(np.r_[v[0], v[0], v, v[-1], v[-1]], k / k.sum(), 'valid') - 1e-3 * g          # tiny slope: no ties
    return np.maximum(np.r_[v, np.linspace(v[-1], v[-1] * .5, top - hi)] if hi < top else v, .3)


# ------------------------------------------------------------------ all-play and intervals
def allplay(actual: np.ndarray, own: np.ndarray) -> np.ndarray:
    """actual, own: [league-week, team]. Share of the other teams' ACTUAL scores that `own` beats: one team changes, the rest stay."""
    o = own[:, :, None]; a = actual[:, None, :]; w = (o > a + 1e-6) + .5 * (np.abs(o - a) <= 1e-6)
    n = actual.shape[1]; w[:, np.arange(n), np.arange(n)] = 0
    return w.sum(2) / (n - 1)


def few(draws, mid, k):
    """95% interval from bootstrap draws over k weeks. With few weeks the plain percentile interval is too narrow, so it is widened by the t quantile and k/(k-1)."""
    from scipy.stats import t
    g = t.ppf(.975, k - 1) / 1.96 * np.sqrt(k / (k - 1)); lo, hi = np.percentile(draws, [2.5, 97.5]); return [round(float(mid - (mid - lo) * g), 4), round(float(mid + (hi - mid) * g), 4)]


def two_way(m: np.ndarray, n=2000, seed=5, plain=False):
    """m: [league, week] means. Interval that resamples leagues AND weeks (all leagues share the same NFL week)."""
    rng = np.random.default_rng(seed); L, W = m.shape
    a = rng.multinomial(L, np.ones(L) / L, n) @ m; b = (a * rng.multinomial(W, np.ones(W) / W, n)).sum(1) / (L * W)
    return list(np.percentile(b, [2.5, 97.5])) if plain else few(b, m.mean(), W)


def save(name, obj):
    def c(o):
        if isinstance(o, dict): return {str(k): c(v) for k, v in o.items()}
        if isinstance(o, (list, tuple, np.ndarray)): return [c(v) for v in o]
        if isinstance(o, (np.integer,)): return int(o)
        if isinstance(o, (float, np.floating)): return None if not np.isfinite(o) else round(float(o), 4)
        return bool(o) if isinstance(o, np.bool_) else o
    (RES / f'{name}.json').write_text(json.dumps(c(obj), indent=1))
