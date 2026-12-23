"""PART 5b (REAL). Does the engine's team utility predict what really happened? Random price-fair trades between real rosters on the last
snapshot before 2020 to 2025. Every method sees only that day's information (redraft consensus as projection, byes, prices). Outcome: change
in the points of the team's best startable lineup over the next season, and in consensus price 12 months later."""
import subprocess
from realleague import *
from cohorts import decision_dates
from aging import value_pairs, smooth_retention, AGES
from scipy.stats import spearmanr, t as tdist

BASE = json.loads((LAB / 'shared/params/base.json').read_text())['pos']; TMP = '/tmp/b-valuation/'
FIX = {'JAC': 'JAX', 'LAR': 'LA', 'WSH': 'WAS', 'KCC': 'KC', 'GBP': 'GB', 'NOS': 'NO', 'SFO': 'SF', 'TBB': 'TB', 'NEP': 'NE', 'LVR': 'LV', 'OAK': 'LV'}


def byes(season):
    g = f.games(); g = g[(g.season == season) & (g.game_type == 'REG')]; w = {}
    for t in set(g.home_team): w[t] = next((k for k in range(4, 15) if not ((g.week == k) & ((g.home_team == t) | (g.away_team == t))).any()), 0)
    return w


def prepare(leagues=4, per=90, tol=.10, seed=8):
    c = pd.read_parquet(TMP + 'features.parquet'); v = add_pid(f.dp_values()); out, store = [], {}
    for name, d, s in decision_dates():
        if not name.startswith('pre'): continue
        C = Cohort(c, name, 1); rng = np.random.default_rng([seed, s]); team = v[v.commit_date == d].drop_duplicates('pid').set_index('pid').team; bw = byes(s); x = C.x; pl = []
        for i, r in enumerate(x.itertuples()):
            b = BASE[r.pos]; ppg = max(.5, r.proj / (1 + .5 * b['recPerPoint']) if r.pos == 'TE' else r.proj); k = r.prank if r.prank == r.prank else 999
            pl.append({'id': str(i), 'pos': r.pos, 'age': round(float(r.age), 1), 'ppg': round(float(ppg), 2), 'recPerGame': round(float(ppg * b['recPerPoint']), 2), 'sdWeek': b['weeklySd']['intercept'] + b['weeklySd']['slope'] * ppg, 'seasonSd': b['seasonPpgSd'],
                       'pActive': b['gamesPlayedRate']['top12' if k <= 12 else '13to36' if k <= 36 else 'rest'], 'bye': int(bw.get(FIX.get(team.get(r.pid), team.get(r.pid)), 0)), 'market': {'superflex': float(r.m_sf), 'oneQb': float(r.m_oneqb)}})
        L = []
        for _ in range(leagues):
            T, free = C.draft(rng); tr = []; shapes = [(1, 1), (2, 1), (1, 2), (2, 2), (3, 1), (1, 3)]
            while len(tr) < per:
                a, b = rng.choice(12, 2, replace=False); ka, kb = shapes[len(tr) % 6]; P = [T[a][C.value[T[a]] > 150], T[b][C.value[T[b]] > 150]]; ga, gb = rng.choice(P[0], ka, replace=False), rng.choice(P[1], kb, replace=False); va, vb = C.value[ga].sum(), C.value[gb].sum()
                if max(va, vb) >= 1500 and abs(va - vb) <= tol * max(va, vb): tr.append({'a': int(a) + 1, 'b': int(b) + 1, 'aGives': [str(q) for q in ga], 'bGives': [str(q) for q in gb]})
            L.append({'teams': [[str(q) for q in t] for t in T], 'free': [str(q) for q in free], 'trades': tr})
        out.append({'name': name, 'players': pl, 'leagues': L}); store[name] = (C, L)
    pathlib.Path(TMP + 'real_in.json').write_text(json.dumps(out)); return store


def interval(v): v = np.asarray([x for x in v if x == x]); n = len(v); h = tdist.ppf(.975, n - 1) * v.std(ddof=1) / np.sqrt(n); return {'mean': round(float(v.mean()), 3), 'ci': [round(float(v.mean() - h), 3), round(float(v.mean() + h), 3)], 'seasons': n}


def main():
    store = prepare(); subprocess.run(['node', str(HERE.parent / 'bench/trades_real.mjs'), TMP + 'real_in.json', TMP + 'real_out.json'], check=True); r = pd.DataFrame(json.loads(pathlib.Path(TMP + 'real_out.json').read_text())); base, xs = {}, value_pairs('sf')
    keep = {}
    for name in store:                                                    # price kept after 12 months by age, fitted without the year being tested
        s = int(name[3:]); q = xs[(xs.m < pd.Period(f'{s - 1}-10')) | (xs.m > pd.Period(f'{s + 1}-08'))]; keep[name] = {p: dict(zip(range(AGES[p][0], AGES[p][1] + 1), smooth_retention(q[q.pos == p], np.arange(AGES[p][0], AGES[p][1] + 1).astype(float))[1])) for p in POS}
    real, p12, r12, weeks = [], [], [], {n: C.played.sum() for n, (C, _) in store.items()}
    for z in r.itertuples():
        C, L = store[z.cohort]; before = [int(q) for q in L[z.league]['teams'][z.team - 1]]; after = [int(q) for q in z.ids]; k = (z.cohort, z.league, z.team)
        if k not in base: base[k] = C.lineup(before).sum() / weeks[z.cohort]
        real.append(C.lineup(after).sum() / weeks[z.cohort] - base[k]); new, old = [q for q in after if q not in before], [q for q in before if q not in after]; x = C.x
        ex = lambda ids: sum(x.m_sf[q] * keep[z.cohort][x.pos[q]][int(np.clip(np.floor(x.age[q]), *AGES[x.pos[q]]))] for q in ids); p12.append(ex(new) - ex(old)); r12.append(x.v12_sf[new].sum() - x.v12_sf[old].sum())
    r['real'], r['price12'], r['real12'] = real, p12, r12; r['season'] = r.cohort.str[3:].astype(int); r['received'] = r['shape']; out = {}
    names = {'price': 'summed market price', 'vor': 'summed value over replacement', 'lineup': 'expected lineup points (engine)', 'titleLinear': 'title odds, linear (engine)', 'title': 'title odds, simulated (engine)'}
    def table(z, tgt, cols):
        o = {}
        for k, nm in cols.items():
            g = z[z[tgt].notna()].groupby('season'); o[nm] = {'rankCorrelation': interval([spearmanr(q[k], q[tgt]).statistic for _, q in g]), 'signCorrect': interval([(np.sign(q[k]) == np.sign(q[tgt]))[(q[tgt] != 0) & (q[k].abs() > 1e-9)].mean() for _, q in g]), 'gainOfBestTenth': interval([q.nlargest(len(q) // 10, k)[tgt].mean() for _, q in g]), 'n': int(z[tgt].notna().sum())}
        a, b = 'lineup' if 'lineup' in cols else 'price12', 'vor' if 'vor' in cols else 'price'; g = z[z[tgt].notna()].groupby('season'); o[f'{names.get(a, a)} minus {names.get(b, b)}'] = {'rankCorrelation': interval([spearmanr(q[a], q[tgt]).statistic - spearmanr(q[b], q[tgt]).statistic for _, q in g]), 'signCorrect': interval([(np.sign(q[a]) == np.sign(q[tgt]))[q[tgt] != 0].mean() - (np.sign(q[b]) == np.sign(q[tgt]))[q[tgt] != 0].mean() for _, q in g]), 'gainOfBestTenth': interval([q.nlargest(len(q) // 10, a)[tgt].mean() - q.nlargest(len(q) // 10, b)[tgt].mean() for _, q in g])}
        return o
    out['lineupPointsPerWeek_allTrades'] = table(r, 'real', names)
    for nm, k in (('evenSwaps_1for1_2for2', r['shape'].isin(['1for1', '2for2'])), ('unevenTrades', ~r['shape'].isin(['1for1', '2for2']))): out[f'lineupPointsPerWeek_{nm}'] = table(r[k], 'real', names)
    out['priceAfter12Months'] = table(r, 'real12', {'price': 'summed market price', 'price12': 'price kept by age (fitted without that year)', 'lineup': 'expected lineup points (engine)'})
    dis = r[(np.sign(r.price) != np.sign(r.lineup)) & (r.lineup.abs() > .5)]; out['whenPriceAndLineupDisagree'] = {'n': len(dis), 'lineupRight': interval([(np.sign(q.lineup) == np.sign(q.real)).mean() for _, q in dis.groupby('season')])}
    for k, v in out.items():
        print(k)
        for a, b in v.items(): print('   ', a, {q: (w['mean'], w['ci']) if isinstance(w, dict) else w for q, w in b.items()} if isinstance(b, dict) and 'mean' not in b else b)
    save('trades_real.json', {'_meta': {'label': 'REAL', 'design': '4 leagues x 90 random trades per August cohort 2020-2025, price gap at most 10 percent, 29 roster spots, SF half-PPR 0.5 TE bonus; both sides counted', 'interval': 't interval over 6 seasons (5 for the price outcome)', 'projection': 'redraft consensus rank -> points curve fitted without the test season', 'gainOfBestTenth': 'average realised gain (points per week, or price) of the tenth of trade sides the method liked most'}, **out})


if __name__ == '__main__': main()
