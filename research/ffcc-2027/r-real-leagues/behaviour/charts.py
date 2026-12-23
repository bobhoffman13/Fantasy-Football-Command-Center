"""Two charts from the result files. Run: python charts.py"""
import json, matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, Rectangle
from core import RES
INK, SEC, GRID, AXIS, BLUE, ORANGE, GREY = '#191919', '#666666', '#e7e7e7', '#c2c2c2', '#257de0', '#f47230', '#b3b3b3'
plt.rcParams.update({'font.family': ['Inter', 'DejaVu Sans'], 'font.size': 10, 'text.color': INK, 'axes.edgecolor': AXIS, 'xtick.color': SEC, 'ytick.color': SEC, 'axes.labelcolor': SEC, 'figure.facecolor': 'white', 'axes.linewidth': .8})


def frame(fig, title, sub, note):
    fig.text(.03, .955, title, fontsize=14, fontweight='bold', va='top'); fig.text(.03, .895, sub, fontsize=9.5, color=SEC, va='top', linespacing=1.4); fig.text(.03, .025, note, fontsize=8, color=SEC, va='bottom')


def promise():
    R = json.loads((RES / 'lineups.json').read_text())['gain_by_known_hole']; fig = plt.figure(figsize=(7.4, 5.4)); ax = fig.add_axes([.09, .185, .87, .60]); ax.set_xlim(-.5, 20.5); ax.set_ylim(-7.5, 21); ax.grid(axis='y', color=GRID, lw=.8); ax.set_axisbelow(True); [ax.spines[k].set_visible(False) for k in ('top', 'right', 'left', 'bottom')]; ax.tick_params(length=0)
    ax.axhline(0, color=AXIS, lw=1.2, zorder=1); ax.plot([0, 20], [0, 20], color=SEC, lw=1.5, ls=(0, (6, 4)), zorder=2); ax.text(8.6, 10.6, 'If the promise came true', color=SEC, ha='right', va='bottom'); hs = []
    for n, c, lab in (('known hole', BLUE, 'Starter known to be out, or empty slot'), ('no known hole', ORANGE, 'All starters available')):
        q = list(R[f'{n}, by promise'].values()); x, y = [v['promised'] for v in q], [v['real'] for v in q]; lo, hi = zip(*[v['real_ci_weeks'] for v in q]); ax.vlines(x, lo, hi, color=c, lw=2, zorder=3); hs += ax.plot(x, y, 'o', ms=8, mfc=c, mec='white', mew=1.2, zorder=4, label=f"{lab} ({R[n]['share_of_team_weeks']:.0%} of cases)"); ax.text(x[-1] + .45, y[-1], f'{y[-1]:+.1f}'.replace('-', '\u2212'), va='center', fontweight='bold')
    fig.legend(handles=hs, loc='upper left', bbox_to_anchor=(.018, .87), frameon=False, ncols=2, fontsize=9, handletextpad=.2, columnspacing=1.2, labelcolor=SEC); ax.set_xlabel('Gain the expert ranks promise (points a week)'); ax.set_ylabel('Gain on the field (points a week)'); ax.set_yticks([-5, 0, 5, 10, 15, 20], ['\u22125', '0', '5', '10', '15', '20']); ax.set_xticks([0, 5, 10, 15, 20])
    frame(fig, 'Expert ranks only pay when a starter is known to be out', "Real managers' line-ups changed to Thursday's expert ranks plus the final injury report.", 'REAL. 91,416 team-weeks of 586 leagues, weeks 1 to 13 of 2020. Lines: 95% interval, weeks resampled.\nSource: DynastyProcess MFL archive (CC0), FantasyPros ranks.'); fig.savefig(RES / 'promise_vs_reality.png', dpi=170); plt.close(fig)


def wins():
    S = json.loads((RES / 'sources.json').read_text())['decomposition_2020']; W = S['head-to-head wins']; N = {'schedule luck': 'Schedule: who you happened to face', 'roster outlook since day 1': 'What your day-1 players turned into', 'day-1 roster': 'Day-1 roster by expert ranks', 'scoring luck': 'Weekly scoring luck', 'in-season moves': 'In-season pick-ups and trades', 'own line-up choices': 'Own line-up choices', 'points not turned into all-play': 'Points that changed no result'}
    k = sorted(W, key=lambda q: W[q]['share']); fig = plt.figure(figsize=(7.4, 4.5)); ax = fig.add_axes([.40, .11, .53, .66]); ax.set_xlim(0, .34); ax.set_ylim(-.6, len(k) - .4); [ax.spines[s].set_visible(False) for s in ('top', 'right', 'bottom')]; ax.set_xticks([]); ax.tick_params(length=0)
    for i, q in enumerate(k):
        v = W[q]['share']; c = BLUE if q in ('in-season moves', 'own line-up choices') else GREY; ax.add_patch(FancyBboxPatch((0, i - .25), v, .5, boxstyle='round,pad=0,rounding_size=.0035', mutation_aspect=27, fc=c, ec='none')); ax.add_patch(Rectangle((0, i - .25), v / 2, .5, fc=c, ec='none')); ax.text(v + .006, i, f'{v:.0%}', va='center', fontweight='bold' if c == BLUE else 'normal')
    ax.set_yticks(range(len(k)), [N[q] for q in k], color=INK); frame(fig, 'Rosters and luck decide seasons, not line-ups', 'Share of the difference in wins between teams of the same league.\nBlue: what a manager does after day 1.', f"REAL. {S['teams']:,} teams of 566 dynasty leagues, weeks 1 to 13 of 2020. Source: DynastyProcess MFL archive, FantasyPros ranks."); fig.savefig(RES / 'where_wins_come_from.png', dpi=170); plt.close(fig)


if __name__ == '__main__': promise(); wins(); print('charts written')
