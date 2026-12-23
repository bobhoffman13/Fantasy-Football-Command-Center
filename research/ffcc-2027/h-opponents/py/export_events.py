"""Real trades and pick-ups in a form that card_real.mjs can feed to opponents.mjs. Leagues and teams get running numbers. Stays in $FFCC_H_TMP, never in the repository."""
from common import *


def main():
    a = pd.read_parquet(TMP / 'pickups.parquet'); s = pd.read_parquet(TMP / 'trades.parquet'); s = s[s.fr < s.partner].drop_duplicates('trade_id'); ms = lambda c: (c.astype('datetime64[ms]').astype('int64')).tolist(); L = r.leagues(); run = {y: set(L[L.year.eq(y)].league_id) for y in (2020, 2021)}
    ids = [i for i in s.league_id.unique() if i in run[2020]]; out = []
    for i in ids:
        x, p = s[s.league_id.eq(i)], a[a.league_id.eq(i)]; m = {f: j + 1 for j, f in enumerate(sorted(set(x.fr) | set(x.partner) | set(p.fr)))}
        if len(m) > 12 or len(x) < 3: continue
        out.append({'in2021': i in run[2021], 'trades': list(zip(ms(x.ts), x.fr.map(m).tolist(), x.partner.map(m).tolist())), 'adds': list(zip(ms(p.ts), p.fr.map(m).tolist(), p.week.tolist(), [None if v != v else v / b * 100 for v, b in zip(p.amount.where(p.type.eq('BBID_WAIVER')), p.budget)]))})
    (TMP / 'cards.json').write_text(json.dumps(out)); print(len(out), 'leagues')


if __name__ == '__main__': main()
