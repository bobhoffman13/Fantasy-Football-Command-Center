"""Writes shared/params/picks.json from the result files, so that every number the engines read can be traced to one analysis.

consensusAtDraft  slot_rows.json   what experts say the k-th rookie is worth in mid May (corrected for late experts), classes 2020 on
expectedValue     x worth.json     times the edge to believe for the NEXT class (not the average of the past), slots 1-24, fading to none at 36
sd, outcome       slots.parquet    risk of one single pick around expectedValue after one year
lo95/hi95         window.json      uncertainty of the expected value itself: class strength and the error of the edge
availability      real_drafts.json chance that the N-th player is still there at slot s, from real rookie drafts
slotOutlook       r-real-leagues/behaviour  how well strength today predicts the draft order (measured for two drafts, ASSUMED later)
discount          measured by r-real-leagues/markets (pick_prices.json): what waiting costs (charged) and what it was worth (perYear)
Run: python3 -W ignore research/ffcc-2027/c-picks/10_params.py
"""
import json
import numpy as np
import pandas as pd
from scipy import optimize, stats
import lib as L
from importlib import import_module

prob_there = import_module('06_real_drafts').prob_there
P = L.HERE.parent / 'shared' / 'params' / 'picks.json'
TOP = float(L.value(1))
rd = lambda n: json.loads((L.RESULTS / n).read_text())


def outcome_multiples(t):
    """One-year return of a single pick as a multiple of the average return of its slot group: 10, 25, 50, 75, 90 percent points."""
    out = {}
    for fmt, nm in (('sf', 'superflex'), ('oneqb', 'oneQb')):
        out[nm] = []
        for lo, hi in ((1, 3), (4, 8), (9, 12), (13, 24), (25, 48)):
            q = t[(t.fmt == fmt) & t.slot.between(lo, hi) & t.r1.notna()]; m = q.r1 / q.r1.groupby(q.slot).transform('mean').clip(lower=1) if hi <= 3 else q.r1 / q.r1.mean()
            out[nm].append(dict(slots=[lo, hi], n=len(q), q10=float(m.quantile(.1)), q25=float(m.quantile(.25)), q50=float(m.quantile(.5)), q75=float(m.quantile(.75)), q90=float(m.quantile(.9))))
    return out


def slot_outlook():
    """How well a team's strength today predicts its place in the draft order, as a correlation between two normal scores.
    Measured by r-real-leagues/behaviour (3,300 teams, 275 leagues, 2019 to 2020). In-season values are the correlation that reproduces the measured
    share of bottom-four teams after week w that also finished in the bottom four."""
    p = L.HERE.parent / 'r-real-leagues' / 'behaviour' / 'results' / 'persistence.json'
    if not p.exists():
        return {'evidence': 'ASSUMED', '_note': 'r-real-leagues/behaviour has not delivered yet.', 'assumedFrom': 0, 'standings': [0.75, 0.35, 0.15, 0.0], 'potentialPoints': [0.75, 0.35, 0.15, 0.0], 'afterWeek': {}, 'correlation': [0.75, 0.35, 0.15, 0.0]}
    d = json.loads(p.read_text()); t = d['transitions']; c = stats.norm.ppf(4 / 12); x = stats.norm.ppf((np.arange(2000) + .5) / 2000 * (4 / 12)); stay = lambda r: stats.norm.cdf((c - r * x) / np.sqrt(1 - r * r)).mean()
    week = {k.split()[-1]: optimize.brentq(lambda r: stay(r) - v['bottom4_now_finish_bottom4'], .05, .995) for k, v in d['how_early_the_season_tells'].items()}
    a = [t['preseason_roster_to_record']['latent_correlation'], t['record']['latent_correlation'], .15, 0.]; b = [t['preseason_roster_to_potential_points']['latent_correlation'], t['potential_points']['latent_correlation'], .20, 0.]
    return {'evidence': 'REAL for this season and the next (3,300 teams in 275 real leagues, one pair of seasons, 2019 to 2020), ASSUMED for later drafts', 'assumedFrom': 2, 'source': 'r-real-leagues/behaviour/results/persistence.json',
            '_note': 'Correlation of today\'s strength with the final draft order, by seasons ahead (0 = the season that decides the next draft, seen before week 1). standings = reverse order of wins, potentialPoints = reverse order of the best possible line-up.',
            'standings': a, 'potentialPoints': b, 'afterWeek': week, 'check': {'stay_in_bottom_four_at_0.404': float(stay(.4041)), 'measured': t['all_play']['terciles']['bottom 4']['bottom 4']['p']}, 'correlation': a}


def main():
    rows, worth, win, real = rd('slot_rows.json'), rd('worth.json'), rd('window.json'), rd('real_drafts.json')
    trades = json.loads((L.HERE.parent / 'r-real-leagues/markets/results/pick_prices.json').read_text())
    charged = {f: {k: v['consensusValue'] for k, v in trades[f]['nextYearOverThisYear'].items() if k != '_note'} for f in ('superflex', 'oneQb')}
    t = pd.read_parquet(L.CACHE / 'slots.parquet'); nc = worth['next_class']; k = nc['log_edge']; s_edge = nc['forward_rmse'] * np.sqrt(2); out = {}
    for nm in ('superflex', 'oneQb'):
        cs = win['class_strength'][nm]; res = []
        for r in rows[nm]:
            s = r['slot']; fade = 1 if s <= 24 else max(0., (36 - s) / 12); g = '1-3' if s <= 3 else '4-12' if s <= 12 else '13-24'
            ev = min(r['consensusAtDraft'] * np.exp(k * fade), TOP); ev = min(ev, res[-1]['expectedValue']) if res else ev; w = 1.96 * np.hypot(s_edge * fade, cs[g]['log_sd'])
            q = dict(r); q.update(expectedValue=round(ev), lo95=round(ev * np.exp(-w)), hi95=round(min(TOP, ev * np.exp(w))), sd=round(ev * r['sd'] / r['expectedValue'])); q['pastReturn'] = r['expectedValue']; res.append(q)
        out[nm] = res
    a = real['model']
    d = {'_meta': {
        'owner': 'C picks', 'evidence': 'REAL (historical rookie classes) except where a block says ASSUMED; see research/ffcc-2027/c-picks/REPORT.md',
        'source': 'FantasyPros dynasty consensus via DynastyProcess (dated), nflverse player stats and draft picks, SafeLeagues rookie drafts 2019-2021 (CC0)',
        'n': {'classes_with_price': {'superflex': [2021, 2026], 'oneQb': [2019, 2026]}, 'classes_with_one_year_return': {'superflex': [2021, 2025], 'oneQb': [2019, 2025]}, 'classes_for_tiers': {'superflex': [2016, 2023], 'oneQb': [2016, 2023]}},
        'scoring': 'half-PPR, 4-pt pass TD, +0.5 per TE reception, 12 teams', 'asOf': rows['_meta']['asOf'], 'written_by': 'research/ffcc-2027/c-picks/10_params.py',
        'method': {
            'consensusAtDraft': 'Neutral price: 10376*exp(-0.02343*overall consensus rank) of the k-th rookie two weeks after the NFL Draft, corrected for experts who had not ranked the class yet, smooth curve over the classes since 2020.',
            'expectedValue': f"consensusAtDraft times {np.exp(k):.3f} for slots 1-24, fading to 1 at slot 36. That factor is the rookie edge to believe for the 2027 class: price of the established player that returned the same over the next year. The edge was about 1.5 to 2 for 2019-2023 and only {np.exp(nc['last_class']):.2f} for 2025, so the average of the past would be misleading.",
            'pastReturn': 'What the slot returned on average in 2019/2021-2025 (value plus production). History, NOT a forecast.',
            'sd': "Standard deviation of ONE pick's one-year return around expectedValue (player risk). lo95/hi95 is the uncertainty of the expected value itself (class strength and edge).",
            'marketPrice': 'DynastyProcess exact-slot value on the asOf date. A public FORMULA, not observed trades. Do not use it as evidence of prices.',
            'tiers': 'Best season in years 1-3 by points per game (8+ games): elite QB 1-6 / RB 1-8 / WR 1-12 / TE 1-4; starter QB 7-24, RB 9-32, WR 13-44, TE 5-16; useful QB 25-32, RB 33-48, WR 45-66, TE 17-24; else bust. 1QB uses QB 1-3 / 4-12 / 13-18. The four probabilities are exclusive and sum to 1.',
            'value1y_2y_3y': 'Average consensus value 12, 24, 36 months after the draft (unranked = 0).'},
        'caveats': ['5 to 8 rookie classes. Neighbouring slots are not independent evidence.', 'Values come from expert rankings, not trades. Put a real trade price next to them (picks.mjs, option prices).',
                    'Slot numbers are overall rookie picks 1-48. Other league sizes are converted by overall pick number.']},
        'scaleTop': round(TOP), 'superflex': out['superflex'], 'oneQb': out['oneQb'],
        'edge': {'evidence': 'REAL, forecast for one class', 'ratio': np.exp(k), 'range95': nc['ratio_range'], 'byClass': {c: float(np.exp(v)) for c, v in nc['edge_by_class'].items()}},
        'outcome': {'evidence': 'REAL', '_note': 'One-year return of one pick as a multiple of the average of its slot group', **outcome_multiples(t)},
        'classStrength': {'evidence': 'REAL', '_note': 'Standard deviation of log class value in mid May', **{nm: {g: v['log_sd'] for g, v in win['class_strength'][nm].items()} for nm in ('superflex', 'oneQb')}},
        'availability': {'evidence': 'REAL, rookie drafts of 2019-2021 (12 teams, full PPR, first week after the NFL Draft)', 'form': a['form'], 'experts': {'oneQb': a['experts']['oneqb']['coefficients'], 'superflex': a['experts']['sf']['coefficients']}, 'room': {'oneQb': a['room']['oneqb']['coefficients'], 'superflex': a['room']['sf']['coefficients']},
                         'check': {nm: [[ref, r_, s_, float(prob_there(r_, s_, a[ref][f_]['coefficients']))] for ref in ('experts', 'room') for r_, s_ in ((1, 2), (3, 5), (8, 9), (8, 14), (20, 24))] for nm, f_ in (('superflex', 'sf'), ('oneQb', 'oneqb'))}},
        'discount': {'evidence': 'REAL (three classes)', '_note': 'perYear: what a pick of the next year but one was WORTH in the end, as a share of a known pick of the same round: charged 0.56, two years later 153 of 100 against 108 of 100 for a known first, so about 0.8 (accepted trades 2019 to 2021, three classes, no useful interval). charged: what it COSTS right after the NFL Draft, as a share of a known pick of the same round, by round. Later years are ASSUMED to follow perYear.', 'perYear': 0.8, 'charged': charged},
        'slotOutlook': slot_outlook()}
    P.write_text(json.dumps(L.clean(d), indent=1) + '\n'); print('wrote', P, P.stat().st_size); return d


if __name__ == '__main__':
    d = main()
    for nm in ('superflex', 'oneQb'):
        print(nm, [(r['label'], r['consensusAtDraft'], r['expectedValue'], r['lo95'], r['hi95'], r['sd'], r['pastReturn'], r['pBust']) for r in d[nm] if r['slot'] in (1, 2, 3, 6, 12, 13, 18, 24, 36, 48)])
    print(L.clean(d['edge'])); print(L.clean(d['slotOutlook']))
