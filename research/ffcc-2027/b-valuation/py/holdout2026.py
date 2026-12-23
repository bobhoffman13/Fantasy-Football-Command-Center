"""REAL, held out. The 2026 season (weeks 1 to 15) was not looked at while the candidates were chosen. One run, no tuning afterwards.
Year 1 = the August 2026 cohort. Longer horizons add the 2026 season to the cohorts of 2025, 2024, 2023 and 2022."""
from backtest import *
import cohorts as K


def main():
    v = f.dp_values(); d = pd.Series(sorted(v.commit_date.unique())); d26 = d[d < KICK()[2026]].max(); c = add_features(K.build('page', last=2026, extra=[('pre2026', d26, 2026)])); out = {}
    keep = ['market', 'last season', 'production DCF', 'redraft projection', 'blend 50/50 production', 'blend 50/50 projection', 'market + position + age (learned)', 'learned blend with production', 'gradient boosting']
    for fm in FMT:
        for H, S in ((1, 2026), (2, 2025), (3, 2024), (4, 2023), (5, 2022)):
            sc = scores(c, fm, H, learn=H <= 2); k = (c['first'] == S).to_numpy(); q = c[k].reset_index(drop=True); r = run(q, fm, {n: s[k] for n, s in sc.items() if n in keep}, years(q, fm, H)).set_index(['candidate', 'cohort']); m = r.groupby(level=0, sort=False)[['spearman200', 'capture24', 'capture48', 'capture100', 'pairs', 'pairGain']].mean().round(3); key = f'{fm}_years1to{H}_from{S}'
            out[key] = {n: {x: (None if y != y else float(y)) for x, y in w.items()} for n, w in m.to_dict('index').items()}; print(key, 'cohorts', q.cohort.unique().tolist()); print(m.to_string())
    save('holdout2026.json', {'_meta': {'label': 'REAL, held out', 'what': '2026 season weeks 1 to 15 (incomplete), one season only, so no interval; candidates frozen before this run', 'date': str(d26.date())}, **out})


if __name__ == '__main__': main()
