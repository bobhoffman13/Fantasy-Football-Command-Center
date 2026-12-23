"""What Sleeper's public transactions endpoint really returns, read from recorded responses that other people published on GitHub.

The Sleeper API is not reachable from the lab. Files were found with GitHub code search (`"status_updated" "waiver_bid" "consenter_ids" extension:json`
and two variants) and kept outside the repository. This script prints and stores counts only: no repository, league, user or player.
Run with an isolated interpreter:  python -I sleeper_schema.py <folder with json files> <output json>
"""
import collections, glob, json, statistics as st, sys

def walk(x, out, depth=0):
    if depth > 7: return
    if isinstance(x, dict):
        if 'transaction_id' in x and isinstance(x.get('type'), str) and isinstance(x.get('status'), str) and 'roster_ids' in x: out.append(x)
        else:
            for v in x.values(): walk(v, out, depth + 1)
    elif isinstance(x, list):
        for v in x: walk(v, out, depth + 1)

def main(folder, dst):
    seen, files = {}, 0
    for f in sorted(glob.glob(folder + '/*.json')):
        try: d = json.load(open(f, encoding='utf8', errors='ignore'))
        except Exception: continue
        rows = []; walk(d, rows)
        src = open(f + '.src').read().split('\t')[0] if glob.glob(f + '.src') else f
        files += bool(rows)
        for r in rows: seen[str(r['transaction_id'])] = (r, src)
    T = [r for r, _ in seen.values()]
    year = lambda r: str(1970 + int((r.get('created') or 0) / 1000 / 31556952))
    kinds = collections.Counter((r['type'], r['status']) for r in T)
    W = [r for r in T if r['type'] == 'waiver']
    F = [r for r in W if r['status'] == 'failed']
    bid = lambda r: (r.get('settings') or {}).get('waiver_bid')
    notes = collections.Counter(((r.get('metadata') or {}).get('notes') or 'no note') for r in F)
    # Several rosters in the same file source: are other managers' failed claims listed, or only the uploader's own?
    by_src = collections.defaultdict(lambda: collections.defaultdict(int))
    for r, s in seen.values():
        if r['type'] == 'waiver' and r['status'] == 'failed':
            for k in r.get('roster_ids') or []: by_src[s][k] += 1
    # Contested claims: same player, same processing moment, same source
    groups = collections.defaultdict(list)
    for r, s in seen.values():
        if r['type'] == 'waiver' and bid(r) is not None and r.get('adds'):
            for p in r['adds']: groups[(s, p, int((r.get('status_updated') or 0) / 6e5), r.get('leg'))].append(r)
    con = [(max(bid(r) for r in g if r['status'] == 'complete'), max(bid(r) for r in g if r['status'] == 'failed' and 'claimed by another' in str((r.get('metadata') or {}).get('notes'))), len(g))
           for g in groups.values() if any(r['status'] == 'complete' for r in g) and any(r['status'] == 'failed' and 'claimed by another' in str((r.get('metadata') or {}).get('notes')) for r in g)]
    solo = [bid(g[0]) for g in groups.values() if len(g) == 1 and g[0]['status'] == 'complete']
    trades = [r for r in T if r['type'] == 'trade']
    out = {'_meta': {'label': 'REAL', 'source': 'recorded api.sleeper.app transaction responses in public GitHub repositories, read on 2026-12-23', 'files_with_transactions': files,
                     'repositories': len({s for _, s in seen.values()}), 'transactions': len(T), 'years': dict(sorted(collections.Counter(year(r) for r in T).items()))},
           'type_status': {f'{a}/{b}': n for (a, b), n in sorted(kinds.items(), key=lambda x: -x[1])},
           'waiver': {'claims': len(W), 'failed': len(F), 'failed_share': round(len(F) / max(1, len(W)), 3),
                      'failed_with_bid': round(sum(bid(r) is not None for r in F) / max(1, len(F)), 3), 'failed_from_2024_on': sum(int(year(r)) >= 2024 for r in F), 'failed_with_bid_from_2024_on': sum(int(year(r)) >= 2024 and bid(r) is not None for r in F),
                      'notes_top': [[k[:90], n] for k, n in notes.most_common(6)],
                      'sources_with_failed_claims': len(by_src), 'median_number_of_rosters_with_failed_claims_per_source': st.median(len(v) for v in by_src.values()) if by_src else None},
           'fields': {'creator_present': round(sum(bool(r.get('creator')) for r in T) / len(T), 4), 'creator_present_failed_claims': round(sum(bool(r.get('creator')) for r in F) / max(1, len(F)), 4),
                      'trade_consenters_present': round(sum(bool(r.get('consenter_ids')) for r in trades) / max(1, len(trades)), 4), 'leg_min_max': [min(r.get('leg') or 0 for r in T), max(r.get('leg') or 0 for r in T)]},
           'contested': {'n': len(con), 'sources': len({k[0] for k in groups}),
                         'median_winning_bid': st.median(a for a, b, _ in con) if con else None, 'median_runner_up': st.median(b for a, b, _ in con) if con else None,
                         'runner_up_share_of_winner_median': round(st.median(b / a for a, b, _ in con if a > 0), 3) if con else None,
                         'share_paid_more_than_twice_runner_up': round(sum(a > 2 * b + 1 for a, b, _ in con) / max(1, len(con)), 3),
                         'uncontested_with_positive_bid_share': round(sum(x > 0 for x in solo) / max(1, len(solo)), 3), 'uncontested_n': len(solo)}}
    json.dump(out, open(dst, 'w'), indent=1); print(json.dumps(out)[:2600])
main(*sys.argv[1:3])
