"""What changed between two folders of parameter files? python compare.py <old> <new>      Prints the numbers that moved most, file by file."""
import json, pathlib, sys


def leaves(x, path=''):
    if isinstance(x, dict):
        for k, v in x.items():
            if not str(k).startswith('_') and k not in ('n', 'meta'): yield from leaves(v, f'{path}.{k}')
    elif isinstance(x, list):
        for i, v in enumerate(x): yield from leaves(v, f'{path}[{i}]')
    elif isinstance(x, (int, float)) and not isinstance(x, bool): yield path.lstrip('.'), float(x)


def compare(old, new):
    a, b = dict(leaves(old)), dict(leaves(new)); both = [k for k in a if k in b]
    moved = sorted(((abs(b[k] - a[k]) / max(abs(a[k]), abs(b[k]), 0.05), k) for k in both), reverse=True)
    return {'numbers': len(both), 'gone': sorted(set(a) - set(b)), 'added': sorted(set(b) - set(a)), 'over5': sum(m > 0.05 for m, _ in moved), 'top': [(k, a[k], b[k]) for m, k in moved[:6] if m > 1e-9]}


if __name__ == '__main__':
    old, new = map(pathlib.Path, sys.argv[1:3])
    for f in sorted(old.glob('*.json')):
        r = compare(json.loads(f.read_text()), json.loads((new / f.name).read_text()))
        print(f"{f.name}: {r['numbers']} numbers, {r['over5']} moved by more than 5%, {len(r['gone'])} gone, {len(r['added'])} added")
        for k, x, y in r['top']: print(f'    {k}: {x:g} -> {y:g}')
