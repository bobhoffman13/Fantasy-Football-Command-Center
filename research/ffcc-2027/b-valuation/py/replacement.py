"""PART 3 (REAL + arithmetic). Replacement level, Superflex quarterback scarcity, TE premium.

Replacement level = what the "next man up" actually scored. Every week the whole league's starting slots are filled with the
best available players ranked by what was known BEFORE the week (panel.fc); the first players left out are the replacement.
Byes and injuries are therefore included, and no hindsight ranking inflates the bar.
"""
from common import *
from panel import load

FORMATS = {  # teams, strict starters, flex (RB/WR/TE), superflex
    'sf12_tep': dict(n=12, QB=1, RB=2, WR=3, TE=1, FLEX=2, SF=1, tep=.5),      # main target (preset dynastySfTep)
    'sf12': dict(n=12, QB=1, RB=2, WR=3, TE=1, FLEX=2, SF=1, tep=0),
    'oneqb12_tep': dict(n=12, QB=1, RB=2, WR=3, TE=1, FLEX=2, SF=0, tep=.5),
    'oneqb12': dict(n=12, QB=1, RB=2, WR=3, TE=1, FLEX=2, SF=0, tep=0),
    'sf12_deep': dict(n=12, QB=1, RB=2, WR=2, TE=1, FLEX=3, SF=1, tep=0),      # preset dynastySfDeep
    'oneqb10_tep': dict(n=10, QB=1, RB=2, WR=2, TE=1, FLEX=2, SF=0, tep=.5),   # preset dynasty1QbTep
    'redraft12': dict(n=12, QB=1, RB=2, WR=2, TE=1, FLEX=1, SF=0, tep=0),
    'redraft10_sf': dict(n=10, QB=1, RB=2, WR=2, TE=1, FLEX=1, SF=1, tep=0),
    'sf10_tep': dict(n=10, QB=1, RB=2, WR=3, TE=1, FLEX=2, SF=1, tep=.5),
    'sf14_tep': dict(n=14, QB=1, RB=2, WR=3, TE=1, FLEX=2, SF=1, tep=.5),
}
MARGIN = 6     # how many "next men up" define the level


def fill(x, F, value='fcs'):
    """One week: which players start league-wide. Strict slots, then flex, then superflex is optimal because the slot sets are nested."""
    x = x.sort_values(value, ascending=False); start = pd.Series(False, index=x.index)
    for p in POS: start.loc[x.index[x.pos == p][:F['n'] * F[p]]] = True
    for slot, ok in (('FLEX', ('RB', 'WR', 'TE')), ('SF', POS)):
        if F[slot]: start.loc[x.index[~start & x.pos.isin(ok)][:F['n'] * F[slot]]] = True
    return start


def levels(d, F, margin=MARGIN):
    """Weekly replacement points and number of starters by position. Returns one row per season-week-position."""
    d = d[d.available].copy(); d['p'] = d.pts + np.where(d.pos == 'TE', F['tep'] * d.rec, 0); d['fcs'] = d.fc + np.where(d.pos == 'TE', F['tep'] * d.fc_rec, 0)
    out = []
    for (s, w), x in d.groupby(['season', 'week']):
        x = x.sort_values('fcs', ascending=False); st = fill(x, F)
        for p in POS:
            z = x[x.pos == p]; k = st[z.index]; nx = z[~k].head(margin)
            out.append((s, w, p, int(k.sum()), nx.p.mean(), nx.fcs.mean(), z[k].fcs.min(), z[k].p.mean()))
    return pd.DataFrame(out, columns=['season', 'week', 'pos', 'starters', 'repl', 'repl_fc', 'last_starter_fc', 'starter_pts'])


def level_table(d, F, margin=MARGIN):
    q = levels(d, F, margin); s = q.groupby(['season', 'pos'])[['starters', 'repl', 'repl_fc', 'starter_pts']].mean(); return s


def main():
    d = load(); d = d[d.season.between(2020, 2025)]; res = {}
    for name, F in FORMATS.items():
        s = level_table(d, F); res[name] = {}
        for p in POS:
            z = s.xs(p, level='pos'); se = z.repl.std(ddof=1) / np.sqrt(len(z))
            res[name][p] = {'replacementPpg': round(float(z.repl.mean()), 2), 'ci95': [round(float(z.repl.mean() - 2.57 * se), 2), round(float(z.repl.mean() + 2.57 * se), 2)],
                            'startersPerWeek': round(float(z.starters.mean()), 1), 'avgStarterPpg': round(float(z.starter_pts.mean()), 2)}
        print(name, {p: (v['replacementPpg'], v['startersPerWeek'], v['avgStarterPpg']) for p, v in res[name].items()})
    sens = {str(m): {p: round(float(v), 2) for p, v in level_table(d, FORMATS['sf12_tep'], m).groupby('pos').repl.mean().items()} for m in (3, 6, 12)}
    print('sensitivity to margin', sens)
    save('replacement.json', {'_meta': {'label': 'REAL', 'seasons': [2020, 2025], 'n_seasons': 6, 'what': 'average points scored by the first %d available players at the position who would not be started league-wide that week' % MARGIN,
                                        'interval': 't interval over 6 seasons'}, 'formats': res, 'definitions': FORMATS, 'sensitivityToMargin_sf12_tep': sens})


if __name__ == '__main__':
    main()
