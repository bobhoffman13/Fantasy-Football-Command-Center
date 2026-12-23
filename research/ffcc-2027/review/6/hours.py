"""Review 6. Adds up the hours of ROADMAP.md and sets wins against hours.   python3 review/6/hours.py
Wins: the lab's own numbers, all five leagues together (3 dynasty, 2 redraft). My hours: JUDGEMENT, from the size of each part and the pace in pace.py."""
import re, pathlib
lab = pathlib.Path(__file__).resolve().parents[2]; steps = []
for line in (lab / 'ROADMAP.md').read_text().splitlines():
    c = [x.strip() for x in line.split('|')]
    if len(c) > 5 and re.match(r'\*\*\d\. ', c[1]): nums = [float(x) for x in re.findall(r'\d+', c[3])]; steps.append((c[1].strip('*'), sum(nums)))
print('ROADMAP.md, column Hours:'); [print(f'  {h:4.0f}  {n}') for n, h in steps]
total = sum(h for _, h in steps); said = re.search(r'About (\d+) hours of supervised', (lab / 'SUMMARY.md').read_text())
print(f'  sum {total:.0f}; SUMMARY.md says {said[1] if said else "nothing any more"}; "ten hours: steps 0, 1 and 2" add up to {sum(h for n, h in steps if n[0] in "012"):.0f}')
PT = 0.7 / 5  # ROADMAP: five points a week are about 0.7 wins (SYNTHETIC)
rows = [  # part, wins low, middle, high for all five leagues, roadmap hours, my hours, my hours of care a year, evidence
    ('Repairs, starters who cannot play are named', .08 * 5, .10 * 5, .12 * 5, 7, 4, 1.0, 'R2, REAL described, +0.10 a league'),
    ('AutoSub on Saturday, two alarms (same wins)', .08 * 5, .10 * 5, .12 * 5, 0, .5, 0, 'same wins as above, do not add'),
    ('Redraft: free player who would start, on Home', .15 * 2, .20 * 2, .26 * 2, 6, 2, .5, 'I, REAL points, invented rosters, +0.20 a league'),
    ('Trade engine and page, against your own trades', .1 * PT * 3, 1.2 * PT * 3, 2.1 * PT * 3, 39, 22, 3, 'D, REAL 244 teams same day, +1.2 [0.1, 2.1] points; if somebody says yes'),
    ('... against making no trade at all', 0, 4.7 * PT * 3, 5.0 * PT * 3, 39, 22, 3, 'D, REAL points, if every partner says yes; 0 if none does'),
    ('Rookies and picks', 0, 0, 0, 6, 4, 1, 'C, R1: value, no wins measured'),
    ('History job and dated forecasts', 0, 0, 0, 5, 2, 1.5, 'N, J: pays after years at best'),
    ('Offline start', 0, 0, 0, 3, 2, 1, 'seconds, see start.mjs'),
    ('New look for Home, line-ups, team', 0, 0, 0, 16, 16, 2, 'K: nothing measured'),
    ('Draft: will he last', 0, 0, 0, 10, 7, 2, 'G: the engine that used it did not beat the assistant'),
]
print(f'\n{"part":48s} {"wins a season":>20s} {"hours":>6s} {"mine":>5s} {"care":>5s}  wins an hour, three seasons')
for n, lo, mid, hi, h, mine, care, why in rows: print(f'{n:48s} {f"{mid:.2f} [{lo:.2f}, {hi:.2f}]" if hi else "none measured":>20s} {h:6.0f} {mine:5.1f} {care:5.1f}  {3 * mid / (mine + 3 * care):.2f}  {why}')
print(f'my hours for the whole roadmap: {sum(r[5] for i, r in enumerate(rows) if i != 4) + 1:.0f}')
