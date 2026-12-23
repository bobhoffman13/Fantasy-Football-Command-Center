"""Step 12. Two charts for REPORT.md, drawn from results/*.json. -> results/next_year_first.png, results/value_after_two_years.png"""
import json
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
import common as c
from balance import BINS, REF

INK, SUB, GRID, AXIS, BLUE, ORANGE = '#191919', '#666666', '#e7e7e7', '#c2c2c2', '#257de0', '#f47230'
plt.rcParams.update({'font.family': 'DejaVu Sans', 'font.size': 10, 'text.color': INK, 'axes.edgecolor': AXIS, 'xtick.color': SUB, 'ytick.color': SUB, 'axes.spines.top': False, 'axes.spines.right': False})
J = lambda n: json.loads((c.RESULTS / f'{n}.json').read_text())


def head(fig, title, sub): fig.text(.02, .955, title, fontsize=13.5, weight='bold', va='top'); fig.text(.02, .895, sub, fontsize=9.5, color=SUB, va='top')


def cycle():
    Q = J('robustness')['nextYearPicksCycle']; order = [BINS[4][2], REF, BINS[3][2], BINS[2][2], BINS[1][2], BINS[0][2]]; lab = ['before 10 April\n(a year ahead)', '10 April to\n9 June', '10 June to\n9 August', '10 August to\n9 October', '10 October to\nend of November', 'January and\nFebruary']
    fig, ax = plt.subplots(figsize=(9.6, 5), dpi=160); fig.subplots_adjust(left=.07, right=.84, top=.80, bottom=.15); head(fig, 'A first-round pick of the next draft costs far more in January than in summer', 'Price paid in real trades. 100 = price from 10 April to 9 June, a year before that draft. Bars: 95 percent interval over leagues.')
    for (y, col, dx) in ((2020, BLUE, -.05), (2021, ORANGE, .05)):
        z = Q[f'draft {y}']; v = [100. if k == REF else 100 * z[k]['index'] for k in order]; lo = [100. if k == REF else 100 * z[k]['ci'][0] for k in order]; hi = [100. if k == REF else 100 * z[k]['ci'][1] for k in order]; x = [i + dx for i in range(6)]
        ax.vlines(x, lo, hi, color=col, lw=1.4, alpha=.55); ax.plot(x, v, color=col, lw=2, marker='o', ms=7, mec='white', mew=1.5); ax.text(5.2, v[-1] + (4 if y == 2021 else -4), f'{v[-1]:.0f}  draft of {y}', va='center', color=INK, fontsize=10)
    ax.set_xticks(range(6), lab, fontsize=9); ax.set_ylim(50, 190); ax.set_yticks([50, 75, 100, 125, 150, 175]); ax.grid(axis='y', color=GRID, lw=.8); ax.set_axisbelow(True); ax.tick_params(length=0); ax.spines['left'].set_visible(False); fig.savefig(c.RESULTS / 'next_year_first.png'); plt.close(fig)


def later():
    V, K = J('base_rates')['valueLater'], J('clock_check'); rows = [("next year's round 1", 'First-round pick of the next draft'), ('known slot, round 1', 'First-round pick with a known slot'), ('rookies, May to August', 'Rookie, May to August'), ('second-year players', 'Second-year player'), ('players 23-24', 'Player aged 23 or 24'), ('players 25-26', 'Player aged 25 or 26'), ('players 27-28', 'Player aged 27 or 28'), ('players 29 and older', 'Player aged 29 or older'), ('RB 27 and older', 'Running back aged 27 or older')]
    fig, ax = plt.subplots(figsize=(9.6, 5.8), dpi=160); fig.subplots_adjust(left=.29, right=.97, top=.76, bottom=.08); head(fig, 'Young assets kept their value for two years, players from 27 on lost most of it', 'Expert consensus value 24 months later, per 100 points at the start. Bars: 95 percent interval.\nPicks come from three or four rookie classes only: their real uncertainty is larger than the bar.')
    for i, (k, t) in enumerate(rows):
        y = len(rows) - 1 - i; two = k in K; pts = [(V[k]['after24']['consensusValue'], V[k]['after24']['ci'], BLUE, y + (.17 if two else 0), 'o')] + ([(K[k]['starts from 2022, 24 months']['left'], K[k]['starts from 2022, 24 months']['ci'], ORANGE, y - .17, 'D')] if two else [])
        for v, ci, col, yy, mk in pts: ax.hlines(yy, 100 * ci[0], 100 * ci[1], color=col, lw=2, alpha=.45); ax.plot(100 * v, yy, mk, color=col, ms=8 if mk == 'o' else 7, mec='white', mew=1.3); ax.text(100 * ci[1] + 3, yy, f'{100 * v:.0f}', va='center', fontsize=9, color=INK)
    ax.plot([], [], 'o', color=BLUE, ms=8, label='assets in real trades, 2019 to 2021'); ax.plot([], [], 'D', color=ORANGE, ms=7, label='all ranked players from 2022 on, no trades (check)'); ax.legend(loc='lower left', bbox_to_anchor=(-.02, 1.0), ncol=2, frameon=False, fontsize=9.5, handletextpad=.3)
    ax.set_yticks(range(len(rows)), [t for _, t in rows][::-1], fontsize=10, color=INK); ax.axvline(100, color=AXIS, lw=1.2); ax.set_xlim(0, 290); ax.set_ylim(-.6, len(rows) - .4); ax.grid(axis='x', color=GRID, lw=.8); ax.set_axisbelow(True); ax.tick_params(length=0); ax.spines['left'].set_visible(False); fig.savefig(c.RESULTS / 'value_after_two_years.png'); plt.close(fig)


if __name__ == '__main__':
    cycle(); later(); print('wrote two charts')
