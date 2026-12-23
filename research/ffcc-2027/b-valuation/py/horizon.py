"""PART 1b (REAL). How fast does predictive power fade, by position? Writes results/horizon_decay.json for the multi-season simulator.
Year 1 is the season that starts next. Every year is scored on its own (not cumulatively); players who left the league count as 0."""
from cohorts import *
from scipy.stats import spearmanr

TOPN = {'QB': 32, 'RB': 60, 'WR': 72, 'TE': 28}
rng = np.random.default_rng(11)


def boot_mean(v, B=4000):
    v = np.asarray(v, float); return [round(float(x), 3) for x in np.percentile(v[rng.integers(0, len(v), (B, len(v)))].mean(1), [2.5, 97.5])] if len(v) > 2 else None


def by_tier(c, fm='sf'):
    """Average value above replacement in year h by today's consensus tier, as a share of that tier's year 1: the production discount curve."""
    out = {}; x = c[c.kind == 'pre'].copy(); x['r'] = x.groupby(['cohort', 'pos'])[f'm_{fm}'].rank(ascending=False)
    for pos in POS:
        out[pos] = {}
        for nm, a, b in (('top', 1, {'QB': 8, 'RB': 12, 'WR': 12, 'TE': 5}[pos]), ('next', {'QB': 9, 'RB': 13, 'WR': 13, 'TE': 6}[pos], {'QB': 24, 'RB': 36, 'WR': 48, 'TE': 14}[pos])):
            z = x[(x.pos == pos) & x.r.between(a, b)]; y1 = z[f'y_{fm}_started_1']; o = {}
            for h in range(1, 6):   # same cohorts in numerator and denominator, so a weak first season does not distort the ratio
                y = z[f'y_{fm}_started_{h}']; k = y.notna(); o[str(h)] = {'seasonValue': round(float(y[k].mean()), 1), 'shareOfYear1': round(float(y[k].mean() / y1[k].mean()), 2), 'stillAboveZero': round(float((y[k] > 0).mean()), 2), 'n': int(k.sum())}
            out[pos][f'{nm} ({a}-{b})'] = o
    return out


def consensus(c, fm='sf'):
    out = {}
    for pos in POS + ('ALL',):
        out[pos] = {}
        for h in range(1, 6):
            r, r2, rp, n = [], [], [], 0
            for q, x in c[c.kind == 'pre'].groupby('cohort'):
                x = (x if pos == 'ALL' else x[x.pos == pos]).nlargest(150 if pos == 'ALL' else TOPN[pos], f'm_{fm}'); y = x[f'y_{fm}_started_{h}']
                if y.isna().any(): continue
                r.append(spearmanr(x[f'm_{fm}'], y).statistic); r2.append(np.corrcoef(x[f'm_{fm}'], y)[0, 1]); rp.append(spearmanr(x[f'w3_{fm}'], y).statistic); n += len(x)
            out[pos][str(h)] = {'spearman': round(float(np.mean(r)), 3), 'ci': boot_mean(r), 'pearson': round(float(np.mean(r2)), 3), 'samePlayersRankedByProduction': round(float(np.mean(rp)), 3), 'n': n, 'seasons': len(r)}
    return out


def long_history():
    """1999-2025: projection = weighted, shrunken points per game of the last three seasons; targets = the next five seasons."""
    s = season_table(1999, LAST_FULL).set_index(['gsis_id', 'season']); base = s[s.relevant].reset_index(); rows = base[['gsis_id', 'season', 'pos', 'age', 'env']].copy(); num = den = 0
    for j, w in ((0, 1), (1, .6), (2, .3)):
        q = s.reindex(pd.MultiIndex.from_arrays([base.gsis_id, base.season - j])); g = q.gp.fillna(0).to_numpy() * w; num = num + g * q.ppg.fillna(0).to_numpy(); den = den + g
    lvl = base.pos.map({p: UNRANKED[p] * (1.0 if p == 'QB' else 1.6) for p in POS}).to_numpy(); rows['proj'] = (num + 4 * lvl) / (den + 4)
    cut = s.reset_index(); cut = cut[(cut.rk_ppg == cut.pos.map(RELEVANT_N))].set_index(['season', 'pos']).ppg
    for h in range(1, 6):
        q = s.reindex(pd.MultiIndex.from_arrays([base.gsis_id, base.season + h])); ok = (base.season + h <= LAST_FULL).to_numpy()
        rep = cut.reindex(pd.MultiIndex.from_arrays([base.season + h, base.pos])).to_numpy()
        ppg, gp = q.ppg.to_numpy(float), q.gp.fillna(0).to_numpy(float); rows[f'ppg{h}'] = np.where(ok & (gp >= 6), ppg, np.nan)
        rows[f'val{h}'] = np.where(ok, gp * np.clip(np.nan_to_num(ppg) - rep, 0, None), np.nan); rows[f'rel{h}'] = np.where(ok, (q.relevant.fillna(False).astype(bool) & (gp > 0)).astype(float), np.nan); rows[f'gp{h}'] = np.where(ok, gp, np.nan)
    return rows


def production(d):
    out, sim = {}, {}
    for pos in POS:
        x = d[(d.pos == pos) & (d.season >= 2001)]; out[pos], sim[pos] = {}, {}; tier = pd.qcut(x.groupby('season').proj.rank(ascending=False, pct=True), [0, .25, .6, 1], labels=['top', 'middle', 'rest'])
        for h in range(1, 6):
            z = x[x[f'val{h}'].notna()]; r = z.groupby('season').apply(lambda k: spearmanr(k.proj, k[f'val{h}']).statistic)
            out[pos][str(h)] = {'spearman': round(float(r.mean()), 3), 'ci': boot_mean(r), 'n': int(len(z)), 'seasons': int(len(r))}
            p = x[x[f'ppg{h}'].notna()]; mu = x.proj.mean(); b, a = np.polyfit(p.proj - mu, p[f'ppg{h}'] - mu, 1); res = p[f'ppg{h}'] - mu - a - b * (p.proj - mu); t = tier.reindex(z.index)
            sim[pos][str(h)] = {'slope': round(float(b), 3), 'meanShift': round(float(a), 2), 'residualSdPpg': round(float(res.std()), 2), 'pRelevant': round(float(z[f'rel{h}'].mean()), 3),
                                'pRelevantByTier': {k: round(float(z[t == k][f'rel{h}'].mean()), 3) for k in ('top', 'middle', 'rest')}, 'pPlays6': round(float((z[f'gp{h}'] >= 6).mean()), 3), 'n': int(len(p))}
        sim[pos]['positionMeanPpg'] = round(float(x.proj.mean()), 2)
    return out, sim


def main():
    c = pd.read_parquet('/tmp/b-valuation/features.parquet'); con, one = consensus(c), consensus(c, 'oneqb'); prod, sim = production(long_history())
    ret = {p: {h: round(max(0, con[p][h]['spearman']) / con[p]['1']['spearman'], 2) for h in con[p]} for p in con}; retp = {p: {h: round(prod[p][h]['spearman'] / prod[p]['1']['spearman'], 2) for h in prod[p]} for p in prod}
    for p in con: print(p, 'consensus', {h: (v['spearman'], v['ci'], v['samePlayersRankedByProduction']) for h, v in con[p].items()})
    for p, z in by_tier(c).items(): print(p, {k: [(v['shareOfYear1'], v['stillAboveZero']) for v in o.values()] for k, o in z.items()})
    for p in prod: print(p, 'history', {h: (v['spearman'], v['ci']) for h, v in prod[p].items()})
    save('horizon_decay.json', {'_meta': {'label': 'REAL', 'year': 'year 1 = the season that starts next; each later year is scored on its own', 'consensus': 'last dynasty Superflex consensus before Week 1 of 2020-2025, top %s by position, rank correlation with points above replacement in weeks the player would have started (12-team Superflex, half-PPR, 0.5 TE bonus)' % TOPN,
                                          'history': 'players relevant in season t (2001-2024), projection from their last three seasons, rank correlation with value above the relevance line in year h', 'simulator': 'for players with 6+ games in year h: ppg_h - mean = slope x (projection - mean) + meanShift + noise(residualSdPpg); exits are in pRelevant and pPlays6, half-PPR without TE bonus',
                                          'interval': 'bootstrap over seasons; none when fewer than 3 seasons', 'caveat': 'consensus years 4 and 5 rest on 3 and 2 seasons; use the shape of the history curve there'},
                                'consensus': con, 'consensus_oneqb': one, 'valueByTier': by_tier(c), 'valueByTier_oneqb': by_tier(c, 'oneqb'), 'history': prod, 'retentionVsYear1': {'consensus': ret, 'history': retp}, 'simulator': sim})


if __name__ == '__main__': main()
