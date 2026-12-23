"""S1a: ten hypotheses, written down before the corrected panel was run, about which players gain or lose dynasty value. (REAL)

Usage: python3 -W ignore s1_rules.py        -> results/s1_rules.json, results/s1_calendar.json, results/s1_swaps.json, results/s1_age_table.json   (about 25 seconds)

Decision tested: every month buy the 20% of players the rule likes most and sell the 20% it likes least (price level taken out of the
signal first), trade during the following 24 days at the average price of those days, look again h months later.
Yardstick: what the OTHER players at the same price returned (common.same_price_ratio), so "cheap players fall more" is not counted as skill.
Primary test: 12 months, Superflex page, league years 2021 to 2025. The 1QB page (2019 to 2025) is the replication with two more years.
One number per league year goes into a t test; Holm correction over the ten hypotheses. Other horizons and rules are secondary.
"""
import sys
import numpy as np, pandas as pd
from common import *
from s1_panel import HORIZONS

TOP, SHARE = 150, 0.20
# name: (signal column or function, eligible rows, reading). A HIGHER signal means "expected to do better than same-priced players".
HYPOTHESES = {
    'H1 momentum: the price rose over the last 3 months': ('mom3', None, +1),
    'H2 reversal: the price fell over the last 12 months': ('mom12', None, -1),
    'H3 youth for his position': ('youth', None, +1),
    'H4 not a running back': ('not_rb', None, +1),
    'H5 high NFL draft pick, first three seasons': ('lpick', 'early', -1),
    'H6 scored below expected points (last 12 months)': ('fpoe', 'played', -1),
    'H7 more opportunity than the price suggests (expected points per game)': ('xpos', 'played', +1),
    'H8 experts agree about him (low spread)': ('dis', None, -1),
    'H9 did not change teams in the last 6 months': ('moved', 'veteran', -1),
    'H10 same season-phase as the age group\'s better months (calendar)': ('phase', None, +1),
}
EXPLORATORY = {
    'usage rising in the last 4 games': ('trend', 'played', +1),
    'momentum over 1 month': ('mom1', None, +1),
    'momentum over 6 months': ('mom6', None, +1),
    'market far below own production (gap)': ('gap', 'played', -1),
    'scored below expected points, last 8 games': ('fpoe8', 'played', -1),
    'Superflex page likes him more than the 1QB page': ('sfgap', None, +1),
    'last contract year': ('walk', 'veteran', +1),
    'played few games in the last 12 months': ('gp', 'veteran', -1),
    'raw points per game for the price': ('ppos', 'played', +1),
}


def load(kind):
    d = pd.read_parquet(f'{TMP}/s1_panel_{kind}.parquet')
    d = d[(d.rk <= TOP) & d.p_0.notna()].reset_index(drop=True)
    g = d.groupby('pos').age
    d['youth'] = -(d.age - g.transform('median')) / g.transform('std')
    d['not_rb'] = (d.pos != 'RB').astype(float)
    for a, b in (('xpos', 'xppg'), ('ppos', 'ppg')):                    # within position: 18 points mean nothing special for a quarterback
        q = d.groupby(['month', 'pos'])[b]
        d[a] = (d[b] - q.transform('mean')) / q.transform('std').clip(lower=.5)
    d['side'] = d.grp.str.split('_').str[1]
    # H10, fixed in advance: older players are expected to do best when held from summer into the season (Jun to Aug) and worst when held
    # from the season's end through the rookie draft (Dec to Mar); for young players the other way round.
    good = d.cal.isin([6, 7, 8]).astype(float) - d.cal.isin([12, 1, 2, 3]).astype(float)
    d['phase'] = np.where(d.side == 'old', good, np.where(d.side == 'young', -good, 0.0))
    return d


def eligible(d, name):
    played = (d.gp >= 8).to_numpy()
    return {None: np.ones(len(d), bool), 'early': (d.exp <= 3).to_numpy(), 'played': played, 'veteran': (d.exp >= 1).to_numpy()}[name]


def excess(d, h):
    """Gain of every row over the other players at the same price, in value points. Computed inside each month."""
    out = np.full(len(d), np.nan)
    for _, ix in d.groupby('month').indices.items():
        p0, p1 = d.p_0.to_numpy()[ix], d[f'p_{h}'].to_numpy()[ix]
        if np.isfinite(p1).any():
            out[ix] = p1 - same_price_ratio(p0, p1) * p0
    return out


def pick_groups(d, x, ok, share=SHARE):
    """+1 for the rule's favourites, -1 for the other end, 0 otherwise: inside each month, after removing a curve in the price level."""
    out = np.zeros(len(d))
    x = np.asarray(x, float)
    for _, ix in d.groupby('month').indices.items():
        j = ix[ok[ix] & np.isfinite(x[ix])]
        if len(j) < 20:
            continue
        v = x[j]
        if len(np.unique(v)) <= 3:                                     # yes/no signal: the two sides themselves
            if len(np.unique(v)) > 1:
                out[j] = np.where(v == v.max(), 1.0, np.where(v == v.min(), -1.0, 0.0))
            continue
        L = d.lv.to_numpy()[j]
        A = np.column_stack([np.ones(len(j)), L, L * L])
        r = v - A @ np.linalg.lstsq(A, v, rcond=None)[0]
        k = max(1, int(round(share * len(j))))
        o = np.argsort(r, kind='stable')
        out[j[o[-k:]]], out[j[o[:k]]] = 1.0, -1.0
    return out


def age_position_part(d, e):
    """Share of the excess return that position and age alone explain (weighted least squares on all rows)."""
    cols = []
    for p in SKILL:
        m = d.pos.eq(p).to_numpy(float)
        a, b = AGE_CUTS[p]
        cols += [m, m * (d.age - b).clip(lower=0), m * (a - d.age).clip(lower=0), m * (d.age - (a + b) / 2)]
    X = np.column_stack(cols).astype(float)
    ok = np.isfinite(e)
    w = np.sqrt(d.p_0.to_numpy()[ok])
    b = np.linalg.lstsq(X[ok] * w[:, None], (e[ok] / d.p_0.to_numpy()[ok]) * w, rcond=None)[0]
    return X @ b * d.p_0.to_numpy()


def by_year(d, e, g, side):
    """Excess return of one side per league year: value points won over same-priced players / price paid."""
    ok = np.isfinite(e) & (g == side)
    x = pd.DataFrame({'ly': d.ly[ok], 'e': e[ok], 'p': d.p_0[ok]}).groupby('ly').sum()
    n = d[ok].groupby('ly').month.nunique()
    x = x[n.reindex(x.index) >= 3]                                      # a league year needs three decision months
    return x.e / x.p


def test_rule(d, h, x, ok, e, adj, detail=False):
    g = pick_groups(d, x, ok)
    t, b = by_year(d, e, g, 1.0), by_year(d, e, g, -1.0)
    diff = (t - b).dropna()
    s = season_t(diff.to_numpy())
    t2, b2 = by_year(d, e - adj, g, 1.0), by_year(d, e - adj, g, -1.0)
    s2 = season_t((t2 - b2).dropna().to_numpy())
    r = {'buy_minus_sell': s['est'], 'ci95': s['ci95'], 'p': s['p'], 'league_years': s['seasons'], 'years_right_way': s['positive'],
         'after_age_and_position': s2['est'], 'after_age_and_position_ci95': s2['ci95'], 'after_age_and_position_p': s2['p'], 'after_age_and_position_years': s2['positive']}
    if detail:
        fin = np.isfinite(e)
        par = d[f'par_{h}'].to_numpy()
        P = d.p_0.to_numpy()
        q = {}
        for nm, v in (('buy', 1.0), ('sell', -1.0)):
            m = fin & (g == v)
            q[nm] = {'n_rows': int(m.sum()), 'players': int(d.key[m].nunique()), 'mean_price': float(P[m].mean()), 'excess_return': season_t(by_year(d, e, g, v).to_numpy())['est'],
                     'points_above_replacement_per_1000_value': float(1000 * par[m].sum() / P[m].sum()),
                     'share_of_players_doing_better_than_same_price': float(np.mean(e[m] > 0)), 'mix': d.pos[m].value_counts(normalize=True).round(2).to_dict(), 'mean_age': float(d.age[m].mean())}
        r.update(q)
        r['by_league_year'] = {int(k): float(v) for k, v in diff.items()}
    return r


def placebo_effects(d, x, ok, e, n=500, seed=3, share=SHARE):
    """The same buy-minus-sell number for signals that cannot know anything: every player receives the signal history of a randomly
    drawn other player (gaps filled with that player's nearest value). Keeps how long a signal sticks to a player, which matters: the
    same names sit in the baskets for years and their 12-month windows overlap, so a plain t test is too optimistic for them."""
    rng = np.random.default_rng(seed)
    ok = ok & np.isfinite(x) & np.isfinite(e)
    m = pd.DataFrame({'m': d.month[ok], 'k': d.key[ok], 'x': x[ok]}).pivot(index='m', columns='k', values='x').ffill().bfill()
    M, cols, binary = m.to_numpy(), pd.Index(m.columns), len(np.unique(x[ok])) <= 3
    perm = np.array([rng.permutation(len(cols)) for _ in range(n)])
    num, den = {}, {}
    P, L, ly = d.p_0.to_numpy(), d.lv.to_numpy(), d.ly.to_numpy()
    for t, ix in d.groupby('month').indices.items():
        j = ix[ok[ix]]
        if t not in m.index or len(j) < 20:
            continue
        v = M[m.index.get_loc(t)][perm[:, cols.get_indexer(d.key.to_numpy()[j])]]                      # draws x players
        if binary:
            top, bot = v == v.max(1, keepdims=True), v == v.min(1, keepdims=True)
            keep = (v.max(1) > v.min(1))[:, None]
            top, bot = top & keep, bot & keep
        else:
            Q = np.linalg.qr(np.column_stack([np.ones(len(j)), L[j], L[j] ** 2]))[0]
            r = (v - (v @ Q) @ Q.T).argsort(1).argsort(1)
            k = max(1, int(round(share * len(j))))
            top, bot = r >= len(j) - k, r < k
        y = int(ly[ix[0]])
        a = num.setdefault(y, np.zeros((2, n)))
        b = den.setdefault(y, np.zeros((2, n)))
        a += np.vstack([top @ e[j], bot @ e[j]])
        b += np.vstack([top @ P[j], bot @ P[j]])
    with np.errstate(invalid='ignore', divide='ignore'):
        z = np.array([num[y][0] / den[y][0] - num[y][1] / den[y][1] for y in num])
    return np.nanmean(z, axis=0)


@functools.lru_cache(maxsize=1)
def replacement():
    """Measured waiver-level points per game (12-team Superflex) from workstream B; the fallback is the same table by hand."""
    try:
        q = json.load(open(os.path.join(HERE, '..', '..', 'b-valuation', 'results', 'replacement.json')))['formats']['sf12']
        return {p: q[p]['replacementPpg'] for p in SKILL}
    except (OSError, KeyError):
        return {'QB': 13.6, 'RB': 7.0, 'WR': 6.5, 'TE': 6.8}


def points_between(d, h):
    """Half-PPR points above replacement scored while holding the player (games better than replacement net of worse ones, floor 0)."""
    g = game_log()
    g = g.assign(x=g.pts - g.position.map(replacement()))
    cs = {k: (x.gameday.to_numpy(), np.concatenate([[0.0], np.cumsum(x.x.to_numpy())])) for k, x in g.groupby('gsis_id')}
    out = np.zeros(len(d))
    for i, (k, a, b) in enumerate(zip(d.key, d.date.to_numpy(), d[f'end_{h}'].to_numpy())):
        if k in cs and not np.isnat(b):
            t, c = cs[k]
            out[i] = max(0.0, c[np.searchsorted(t, b)] - c[np.searchsorted(t, a)])
    return out


def rules(kinds=('dsf', 'oneqb')):
    out = {'_meta': {'evidence': 'REAL. Fixed rules, no fitting to the outcome', 'decision': 'monthly: buy the 20% the rule likes most, sell the 20% it likes least; price level removed from the signal',
                     'unit': 'share of the price paid, compared with other players at the same price over the same months; +0.10 = ten percent more value after the holding time',
                     'price': 'mean consensus value over the 24 days after the signal; 24-day mean again at the end', 'interval': 't interval, one number per league year (March to February)',
                     'primary': '12 months, Superflex page, Holm over ten hypotheses', 'after_age_and_position': 'the same test after removing what position and age alone explain',
                     'replacement_ppg': replacement(), 'caveat': 'expert consensus, not trades; 12-month windows of neighbouring league years overlap'},
           'primary': {}, 'exploratory': {}}
    for kind in kinds:
        d = load(kind)
        E = {h: excess(d, h) for h in HORIZONS}
        A = {h: age_position_part(d, E[h]) for h in HORIZONS}
        for h in HORIZONS:
            d[f'par_{h}'] = points_between(d, h)
        for block, rows in (('primary', HYPOTHESES), ('exploratory', EXPLORATORY)):
            o = {}
            for name, (col, el, sign) in rows.items():
                x, ok = sign * d[col].to_numpy(float), eligible(d, el)
                o[name] = {f'{h}m': test_rule(d, h, x, ok, E[h], A[h], detail=h == 12) for h in HORIZONS}
                if kind == 'oneqb' and col == 'sfgap':
                    continue
                for key, e in (('placebo_p', E[12]), ('after_age_and_position_placebo_p', E[12] - A[12])):
                    z = placebo_effects(d, x, ok, e)
                    q = o[name]['12m']
                    ref = q['buy_minus_sell'] if key == 'placebo_p' else q['after_age_and_position']
                    q[key] = float((np.sum(np.abs(z - z.mean()) >= abs(ref)) + 1) / (len(z) + 1))
                    if key == 'placebo_p':
                        q['placebo_95pct_range'] = [float(v) for v in np.percentile(z, [2.5, 97.5])]
            for hz in HORIZONS:
                p = [o[n][f'{hz}m']['p'] for n in o]
                for n, q, a in zip(o, holm_adjust(p), bh(p)):
                    o[n][f'{hz}m']['holm_p'], o[n][f'{hz}m']['fdr10'] = float(q), bool(a)
            out[block][kind] = o
            print('==', kind, block)
            for n, r in o.items():
                q = r['12m']
                print(f'  {n:72s} 12m {q["buy_minus_sell"]:+.3f} [{q["ci95"][0]:+.3f},{q["ci95"][1]:+.3f}] p {q["p"]:.3f} holm {q["holm_p"]:.2f} placebo {q.get("placebo_p", np.nan):.3f} yrs {q["years_right_way"]}/{q["league_years"]}'
                      f' | after age+pos {q["after_age_and_position"]:+.3f} p {q["after_age_and_position_p"]:.3f}/{q.get("after_age_and_position_placebo_p", np.nan):.3f} | 6m {r["6m"]["buy_minus_sell"]:+.3f} 3m {r["3m"]["buy_minus_sell"]:+.3f} 1m {r["1m"]["buy_minus_sell"]:+.3f}'
                      f' | buy {q["buy"]["excess_return"]:+.3f} sell {q["sell"]["excess_return"]:+.3f} | PAR/1000 {q["buy"]["points_above_replacement_per_1000_value"]:.1f} vs {q["sell"]["points_above_replacement_per_1000_value"]:.1f}'
                      f' | right side {q["buy"]["share_of_players_doing_better_than_same_price"]:.2f}/{q["sell"]["share_of_players_doing_better_than_same_price"]:.2f}')
        save('s1_rules.json', out)


MONTHS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2]


def calendar(kinds=('dsf', 'oneqb')):
    """When inside the year do older players lose their value? One-month steps, each measured against same-priced players that month.
    Exploratory: the pre-registered guess (H10) was wrong, this is the description that replaced it."""
    out = {'_meta': {'evidence': 'REAL, descriptive and exploratory (H10, the guess made beforehand, was wrong)', 'unit': 'value won over other players at the same price, share of the price, per month',
                     'interval': 't interval, one number per league year', 'halves': 'offseason = decisions 1 March to 1 August, season = decisions 1 September to 1 February'}}
    for kind in kinds:
        d = load(kind)
        e = excess(d, 1)
        d['par_1'] = points_between(d, 1)
        x = d.assign(e=e)[np.isfinite(e)]
        o = {}
        for side in ('old', 'prime', 'young'):
            t = x[x.side == side].groupby(['ly', 'cal'])[['e', 'p_0', 'par_1']].sum()
            r = (t.e / t.p_0).unstack().reindex(columns=MONTHS)
            full = r[r.notna().sum(axis=1) >= 10]
            off, sea = full[MONTHS[:6]].sum(axis=1), full[MONTHS[6:]].sum(axis=1)
            pp = (1000 * t.par_1 / t.p_0).unstack().reindex(columns=MONTHS).reindex(full.index)
            o[side] = {'by_month': {m: season_t(r[m].to_numpy()) for m in MONTHS}, 'offseason_half': season_t(off.to_numpy()), 'season_half': season_t(sea.to_numpy()),
                       'season_minus_offseason': season_t((sea - off).to_numpy()), 'points_above_replacement_per_1000_value_season_half': season_t(pp[MONTHS[6:]].sum(axis=1).to_numpy())}
            q = o[side]
            print(f'{kind:6s} {side:6s} offseason {q["offseason_half"]["est"]:+.3f} {np.round(q["offseason_half"]["ci95"], 3)} season {q["season_half"]["est"]:+.3f} {np.round(q["season_half"]["ci95"], 3)} '
                  f'difference {q["season_minus_offseason"]["est"]:+.3f} p {q["season_minus_offseason"]["p"]:.3f} years {q["season_minus_offseason"]["positive"]}/{q["season_minus_offseason"]["seasons"]} | PAR/1000 {q["points_above_replacement_per_1000_value_season_half"]["est"]:.1f}')
        out[kind] = o
    save('s1_calendar.json', out)


def swaps(kinds=('dsf', 'oneqb'), h=12, near=.10, floor=1000.0, friction=.10, premium=.20, seed=9):
    """The decision itself: give one player, receive another at the same price (within 10%). Every player given counts once per date, whatever
    the number of possible partners. Friction (ASSUMED) = share of the price lost in the haggling.
    premium = about what real managers paid on top for the younger player in one-for-one trades (s1_realtrades.py: 15% to 22%)."""
    rng = np.random.default_rng(seed)
    plans = {'old for young': lambda a: (a.side == 'old', a.side == 'young'),
             'old running back for young receiver': lambda a: (a.grp == 'RB_old', a.grp == 'WR_young'),
             'falling for rising, same position and age group': lambda a: (a.fall, a.rise),
             'old and falling for young and rising': lambda a: ((a.side == 'old') & a.fall, (a.side == 'young') & a.rise)}
    out = {'_meta': {'evidence': 'REAL prices and points; friction is ASSUMED', 'swap': f'one player for another whose price is within {near:.0%}, both worth {floor:.0f} or more, decided on the first of the month',
                     'gain': 'difference of the two values after 12 months / price paid', 'friction': friction, 'real_premium': premium, 'interval': 't interval over league years', 'five': 'five different players given on the same date'}}
    for kind in kinds:
        d = load(kind)
        d[f'par_{h}'] = points_between(d, h)
        d = d[(d.p_0 >= floor) & d[f'p_{h}'].notna()].reset_index(drop=True)
        r = d.groupby('month').mom3.rank(pct=True)
        d['rise'], d['fall'] = r >= .7, r <= .3
        out[kind] = {}
        for name, plan in plans.items():
            rows, five = [], []
            for m, a in d.groupby('month'):
                g, w = (x.to_numpy() for x in plan(a))
                p0, p1, pt = a.p_0.to_numpy(), a[f'p_{h}'].to_numpy(), a[f'par_{h}'].to_numpy()
                same = (a.grp.to_numpy()[:, None] == a.grp.to_numpy()[None, :]) if 'same position' in name else True
                M = (np.abs(p0[None, :] / p0[:, None] - 1) <= near) & g[:, None] & w[None, :] & same
                k = M.sum(1)
                i = np.where(k > 0)[0]
                if not len(i):
                    continue
                gain = (np.where(M, p1[None, :], 0).sum(1)[i] / k[i] - p1[i]) / p0[i]
                win = np.array([np.mean(p1[M[j]] > p1[j]) for j in i])
                clear = np.array([np.mean(p1[M[j]] - p1[j] > friction * p0[j]) for j in i])
                dear = np.array([np.mean(p1[M[j]] - p1[j] > premium * p0[j]) for j in i])
                pts = (np.where(M, pt[None, :], 0).sum(1)[i] / k[i] - pt[i]) * 1000 / p0[i]
                rows.append(pd.DataFrame({'ly': a.ly.iloc[0], 'cal': a.cal.iloc[0], 'gain': gain, 'win': win, 'clear': clear, 'dear': dear, 'pts': pts, 'key': a.key.to_numpy()[i]}))
                if len(i) >= 5:
                    for _ in range(40):
                        j = rng.choice(i, 5, replace=False)
                        got = np.array([p1[rng.choice(np.where(M[q])[0])] for q in j])
                        five.append((a.ly.iloc[0], (got - p1[j]).sum() / p0[j].sum()))
            t = pd.concat(rows, ignore_index=True)
            y = t.groupby('ly')[['gain', 'win', 'clear', 'dear', 'pts']].mean()
            v = pd.DataFrame(five, columns=['ly', 'g']) if five else pd.DataFrame({'ly': [], 'g': []})
            vy = v.groupby('ly').g.agg([lambda z: (z > 0).mean(), lambda z: (z > friction).mean()])
            o = {'n_swaps': len(t), 'players_given': int(t.key.nunique()), 'gain': season_t(y.gain.to_numpy()), 'gain_by_league_year': {int(a): float(b) for a, b in y.gain.items()},
                 'gain_after_friction': float(y.gain.mean() - friction), 'one_swap_ahead': season_t(y.win.to_numpy()), 'one_swap_ahead_after_friction': season_t(y.clear.to_numpy()),
                 'gain_after_real_premium': float(y.gain.mean() - premium), 'one_swap_ahead_after_real_premium': season_t(y.dear.to_numpy()),
                 'points_above_replacement_given_up_per_1000_value': season_t(-y.pts.to_numpy()),
                 'five_swaps_ahead': season_t(vy.iloc[:, 0].to_numpy()) if len(vy) else None, 'five_swaps_ahead_after_friction': season_t(vy.iloc[:, 1].to_numpy()) if len(vy) else None}
            ann = t[t.cal == 6].groupby('ly').gain.mean()
            o['only_1_june'] = {**season_t(ann.to_numpy()), 'by_league_year': {int(a): float(b) for a, b in ann.items()}}
            sep = t[t.cal == 9].groupby('ly').gain.mean()
            o['only_1_september'] = {**season_t(sep.to_numpy()), 'by_league_year': {int(a): float(b) for a, b in sep.items()}}
            out[kind][name] = o
            f5 = o['five_swaps_ahead_after_friction']
            print(f'{kind:6s} {name:48s} n {len(t):5d} gain {o["gain"]["est"]:+.2f} [{o["gain"]["ci95"][0]:+.2f},{o["gain"]["ci95"][1]:+.2f}] {o["gain"]["positive"]}/{o["gain"]["seasons"]} | ahead {o["one_swap_ahead"]["est"]:.2f}, after 10% {o["one_swap_ahead_after_friction"]["est"]:.2f}, after 20% {o["one_swap_ahead_after_real_premium"]["est"]:.2f}'
                  f' | five ahead {o["five_swaps_ahead"]["est"] if f5 else np.nan:.2f}, after 10% {f5["est"] if f5 else np.nan:.2f} | points given up per 1000 {o["points_above_replacement_given_up_per_1000_value"]["est"]:+.1f} | June only {o["only_1_june"]["est"]:+.2f} [{o["only_1_june"]["ci95"][0]:+.2f},{o["only_1_june"]["ci95"][1]:+.2f}] {o["only_1_june"]["positive"]}/{o["only_1_june"]["seasons"]}')
    save('s1_swaps.json', out)


def age_table(kinds=('dsf', 'oneqb')):
    """The table an app would use: what happens to the value of a player by position and age group. Relative = against the same price."""
    out = {'_meta': {'evidence': 'REAL, descriptive, decisions every month', 'age_groups': {p: f'young under {a}, old from {b}' for p, (a, b) in AGE_CUTS.items()}, 'interval': 't interval, one number per league year',
                     'relative': 'value won over other players at the same price / price', 'kept': 'value 12 months later per 1.00 paid', 'points': 'half-PPR points above replacement in the 12 months per 1000 value'}}
    for kind in kinds:
        d, o = load(kind), {}
        E = {h: excess(d, h) for h in (3, 6, 12)}
        d['par_12'] = points_between(d, 12)
        for g in sorted(d.grp.unique()):
            m = (d.grp == g).to_numpy() & np.isfinite(E[12])
            if d.key[m].nunique() < 8:
                continue
            o[g] = {'n_rows': int(m.sum()), 'players': int(d.key[m].nunique()), 'kept_after_12_months': float(d.p_12[m].sum() / d.p_0[m].sum()), 'points_per_1000': float(1000 * d.par_12[m].sum() / d.p_0[m].sum()),
                    **{f'relative_{h}m': season_t(by_year(d, E[h], (d.grp == g).to_numpy() * 1.0, 1.0).to_numpy()) for h in E}}
        out[kind] = o
        print(kind, {g: f'{v["relative_12m"]["est"]:+.2f} [{v["relative_12m"]["ci95"][0]:+.2f},{v["relative_12m"]["ci95"][1]:+.2f}] {v["relative_12m"]["positive"]}/{v["relative_12m"]["seasons"]} kept {v["kept_after_12_months"]:.2f} pts {v["points_per_1000"]:.0f}' for g, v in o.items()})
    save('s1_age_table.json', out)


if __name__ == '__main__':
    rules()
    calendar()
    swaps()
    age_table()
