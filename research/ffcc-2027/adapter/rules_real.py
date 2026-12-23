"""What is a league's own scoring rule worth for a player? REAL weekly statistics (nflverse), player seasons with six games or more.
The points curves know one scoring. For every other rule: how often does it happen per game to a player of this position who scores x points a game?
One straight line per rule and position. Fitted on 2016 to 2020, tested on 2021 to 2025; the table for the app is fitted on 2020 to 2025, like the curves.
    python rules_real.py [file with leagues]      writes results/rules.json and the table inside scoring.mjs
The optional file holds real leagues from public test files ([{league: {scoring_settings, settings}}]); only their number and the size of the errors are kept.
"""
import json, pathlib, re, sys
import numpy as np, pandas as pd

HERE = pathlib.Path(__file__).parent
DATA = '/home/user/ffcc-data/nflverse/stats_player_week_{}.parquet'
POS = ['QB', 'RB', 'WR', 'TE']
BASE = dict(pass_yd=.04, pass_td=4, pass_int=-1, rush_yd=.1, rush_td=6, rec_yd=.1, rec_td=6, fum_lost=-2)  # scoring of the curves, plus half a point a catch

def weeks(first, last):
    d = pd.concat([pd.read_parquet(DATA.format(s)) for s in range(first, last + 1)])
    d = d[(d.season_type == 'REG') & d.position.isin(POS)].fillna(0)
    at = lambda x, lo, hi=1e9: ((x >= lo) & (x < hi)).astype(float)
    ry, cy, py = d.rushing_yards, d.receiving_yards, d.passing_yards
    s = dict(pass_yd=py, pass_td=d.passing_tds, pass_int=d.passing_interceptions, pass_att=d.attempts, pass_cmp=d.completions, pass_inc=d.attempts - d.completions, pass_sack=d.sacks_suffered,
             pass_fd=d.passing_first_downs, pass_cmp_40p=d.passing_40, pass_2pt=d.passing_2pt_conversions, rush_att=d.carries, rush_yd=ry, rush_td=d.rushing_tds, rush_fd=d.rushing_first_downs,
             rush_40p=d.rushing_40, rush_2pt=d.rushing_2pt_conversions, rec=d.receptions, rec_yd=cy, rec_td=d.receiving_tds, rec_fd=d.receiving_first_downs, rec_40p=d.receiving_40,
             rec_2pt=d.receiving_2pt_conversions, fum=d.fumbles_total, fum_lost=d.fumbles_lost_total, bonus_pass_yd_300=at(py, 300, 400), bonus_pass_yd_400=at(py, 400), bonus_pass_cmp_25=at(d.completions, 25),
             bonus_rush_yd_100=at(ry, 100, 200), bonus_rush_yd_200=at(ry, 200), bonus_rush_att_20=at(d.carries, 20), bonus_rec_yd_100=at(cy, 100, 200), bonus_rec_yd_200=at(cy, 200),
             bonus_rush_rec_yd_100=at(ry + cy, 100, 200), bonus_rush_rec_yd_200=at(ry + cy, 200))
    for p in POS:
        s[f'bonus_rec_{p.lower()}'] = d.receptions * (d.position == p); s[f'bonus_fd_{p.lower()}'] = (d.rushing_first_downs + d.receiving_first_downs + (d.passing_first_downs if p == 'QB' else 0)) * (d.position == p)
    x = pd.DataFrame(s); x['ppg'] = sum(x[k] * v for k, v in BASE.items()) + .5 * x.rec
    x[['id', 'season', 'pos']] = d[['player_id', 'season', 'position']]; x = x[(d.attempts + d.carries + d.targets) > 0]
    g = x.groupby(['id', 'season', 'pos']); y = g.mean(numeric_only=True); y['games'] = g.size(); y = y.reset_index()
    return y[(y.games >= 6) & (y.ppg >= 3)], list(s)

def fit(y, keys):  # per game = a + b * points, weighted by games; nothing happens less than never, so the app cuts at zero
    t = {}
    for k in keys:
        for p in POS:
            z = y[y.pos == p]
            if (z[k] * z.games).sum() / z.games.sum() < .0005: continue
            b, a = np.polyfit(z.ppg, z[k], 1, w=np.sqrt(z.games)); t.setdefault(k, {})[p] = [round(float(a), 4), round(float(b), 4)]
    return t

def extra(y, more, table=None, flat=None):
    out = np.zeros(len(y))
    for k, m in more.items():
        if table is None and flat is None: out += m * y[k].to_numpy()
        elif flat is not None: out += m * y.pos.map(lambda p: flat.get(k, {}).get(p, 0)).to_numpy()
        else: ab = y.pos.map(lambda p: table.get(k, {}).get(p, [0, 0])); out += m * np.maximum(0, ab.str[0].to_numpy() + ab.str[1].to_numpy() * y.ppg.to_numpy())
    return out

old, keys = weeks(2016, 2020); new, _ = weeks(2021, 2025); T = fit(old, keys)
RULES = {'minus 2 for an interception': dict(pass_int=-1), 'six for a passing touchdown': dict(pass_td=2), 'minus 1 for every fumble': dict(fum=-1), 'a first down is a point': dict(rush_fd=1, rec_fd=1),
         'a quarter point a carry': dict(rush_att=.25), 'two for a 100-yard game': dict(bonus_rush_yd_100=2, bonus_rec_yd_100=2, bonus_pass_yd_300=2), 'half a point off for a sack': dict(pass_sack=-.5)}
def score(more):
    good = new[new.ppg >= new.pos.map({'QB': 12, 'RB': 7, 'WR': 7, 'TE': 5})]; true = extra(good, more); w = good.games.to_numpy()
    rms = lambda e: float(np.sqrt(np.average(e ** 2, weights=w)))
    gap = lambda e: (lambda m: max(m) - min(m))([np.average(e[(good.pos == p).to_numpy()], weights=w[(good.pos == p).to_numpy()]) for p in POS])
    return dict(ignored=dict(player=round(rms(true), 2), positions=round(gap(true), 2)), counted=dict(player=round(rms(true - extra(good, more, T)), 2), positions=round(gap(true - extra(good, more, T)), 2)))
test = {k: score(m) for k, m in RULES.items()}
real = None
if len(sys.argv) > 1:
    seen = {}
    for w in json.load(open(sys.argv[1])):
        s, l = w['league']['scoring_settings'], w['league']
        if l['settings'].get('type') != 2 or 'PG' in l['roster_positions']: continue
        more = {k: round(float(s.get(k) or 0) - BASE.get(k, 0), 4) for k in keys if k not in ('rec', 'bonus_rec_te', 'pass_2pt', 'rush_2pt', 'rec_2pt')}; more = {k: v for k, v in more.items() if abs(v) > 1e-3}
        seen[json.dumps(more, sort_keys=True)] = more
    r = [score(m) for m in seen.values() if m]; q = lambda a, b: [round(float(np.quantile([x[a][b] for x in r], z)), 2) for z in (.5, 1)]
    real = dict(scorings=len(seen), withOwnRules=len(r), what='median and largest error in points a game', ignored=dict(player=q('ignored', 'player'), positions=q('ignored', 'positions')), counted=dict(player=q('counted', 'player'), positions=q('counted', 'positions')))
final = fit(weeks(2020, 2025)[0], keys)
note = dict(label='REAL', what='error in points a game of good starters (QB 12+, RB and WR 7+, TE 5+ points a game): "player" = one player, "positions" = between the most and the least favoured position on average', fit='2016 to 2020', test='2021 to 2025', table='2020 to 2025')
(HERE / 'results/rules.json').write_text(json.dumps(dict(_meta=note, rules=test, realLeagues=real, table=final), indent=1) + '\n')
print(json.dumps(dict(rules=test, real=real), indent=1))
js = HERE / 'scoring.mjs'; s = js.read_text(); lines = ',\n'.join('  ' + k + ': { ' + ', '.join(f'{p}: [{a:g}, {b:g}]' for p, (a, b) in v.items()) + ' }' for k, v in final.items() if k != 'rec')
if '// <table>' in s: js.write_text(re.sub(r'// <table>.*?// </table>', lambda _: '// <table>\nconst PER_GAME = {\n' + lines + ',\n};\n// </table>', s, flags=re.S))
