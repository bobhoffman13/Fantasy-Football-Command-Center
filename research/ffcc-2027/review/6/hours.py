"""Review 6. Adds up the hours of ROADMAP.md and sets wins against hours.   python3 review/6/hours.py
Wins: the lab's own numbers, all five leagues together (3 dynasty, 2 redraft). My hours: JUDGEMENT, from the size of each part (weigh.mjs) and the pace in pace.py."""
import re, pathlib
lab = pathlib.Path(__file__).resolve().parents[2]; steps = []
for line in (lab / 'ROADMAP.md').read_text().splitlines():
    c = [x.strip() for x in line.split('|')]
    if len(c) > 5 and re.match(r'\*\*\d\. ', c[1]): nums = [float(x) for x in re.findall(r'\d+', c[3])]; steps.append((c[1].strip('*'), sum(nums)))
print('ROADMAP.md, column Hours:'); [print(f'  {h:4.0f}  {n}') for n, h in steps]
total = sum(h for _, h in steps); said = re.search(r'About (\d+) hours of supervised', (lab / 'SUMMARY.md').read_text())
print(f'  sum {total:.0f}; SUMMARY.md says {said[1] if said else "nothing any more"}; "ten hours: steps 0, 1 and 2" add up to {sum(h for n, h in steps if n[0] in "012"):.0f}')
mine = {'1': 6.5, '2': 4, '3': 1, '4': 14, '5': 10, '6': 4, '7': 15, '8': 7, '9': 5}  # JUDGEMENT, every step as it is written
print(f'  my own estimate for the same steps: {sum(mine.values()):.0f}')
care = {'app (L)': 4, 'daily job and repositories (L)': 2.5, 'home PC (L)': 6}; more = {'repairs': 1, 'free player on Home': .5, 'trade check': 2, 'picks page': .5, 'draft, new source each August': 2, 'version number at each release': 1, 'yearly numbers': 2}
print(f'care a year, everything: {sum(care.values()) + sum(more.values()):.1f}; short version without PC and job: {4 + 1 + .5 + 2:.1f}')
PT = 0.7 / 5  # ROADMAP: five points a week are about 0.7 wins (SYNTHETIC)
rows = [  # part, wins low, middle, high for all five leagues, roadmap hours, my hours, evidence
    ('1 AutoSub on Saturday, two alarms', 0, .10 * 5, .12 * 5, 0, .5, 'at most; the same wins as 2, do not add'),
    ('2 Repairs: starters who cannot play are named', .08 * 5, .10 * 5, .12 * 5, 7, 4.5, 'R2, REAL described, +0.10 a league'),
    ('3 Redraft: free player who would start, on Home', .15 * 2, .20 * 2, .26 * 2, 6, 2, 'I, REAL points, invented rosters, +0.20 a league'),
    ('4 Trade check, against your own trades', .1 * PT * 3, 1.2 * PT * 3, 2.1 * PT * 3, 39, 22, 'D, REAL, 244 teams same day, +1.2 [0.1, 2.1] points; if somebody says yes'),
    ('  ... against making no trade at all', 0, 4.7 * PT * 3, 5.0 * PT * 3, 39, 22, 'D, REAL points; 0 if nobody says yes'),
]
for n, lo, mid, hi, h, m, why in rows: print(f'{n:50s} {mid:.2f} [{lo:.2f}, {hi:.2f}] wins, roadmap {h} h, mine {m} h: {why}')
w = [rows[i][2] for i in (1, 2, 3)]; print(f'parts 2 to 4: {sum(w):.1f} wins a season in 70 games; parts 1 to 3 alone {100 * (w[0] + w[1]) / sum(w):.0f}% of it; my hours for parts 1 to 5: {.5 + 4.5 + 2 + 22 + 1:.0f}')
