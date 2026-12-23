"""Two figures from results/*.json. Everything in them is SYNTHETIC. Usage: /home/user/ffcc-venv/bin/python charts.py"""
import json, os
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'results'); L = lambda f: json.load(open(os.path.join(R, f)))
BLUE, ORANGE, AQUA, INK, INK2, GRID = '#257de0', '#f47230', '#00b894', '#1f1f1f', '#6b6b6b', '#e6e6e6'
plt.rcParams.update({'font.family': 'DejaVu Sans', 'font.size': 10, 'text.color': INK, 'axes.labelcolor': INK2, 'xtick.color': INK2, 'ytick.color': INK2, 'axes.edgecolor': GRID, 'axes.spines.top': False, 'axes.spines.right': False, 'axes.spines.left': False})

d = L('long.json'); fig, ax = plt.subplots(1, 3, figsize=(11.5, 4.3), sharey=True); x = list(range(1, 9))
for a, (st, name) in zip(ax, (('strong', 'Strong start (rank 1 to 3)'), ('middle', 'Middling start (rank 5 to 8)'), ('weak', 'Weak start (rank 10 to 12)'))):
    a.axvspan(5.5, 8.4, color='#f5f5f5', zorder=0); a.grid(axis='y', color=GRID, lw=.8); a.set_axisbelow(True); a.axhline(100 / 12, color=GRID, lw=1.6)
    for k, c, ls in (('hold', '#8a8a8a', (0, (4, 2))), ('consolidate', BLUE, '-'), ('rebuild', ORANGE, '-'), ('picks', AQUA, '-')):
        y = [100 * v for v in d[st][k]['bySeason']]; a.plot(x, y, color=c, lw=2, ls=ls, solid_capstyle='round', label={'hold': 'Hold: no trades', 'consolidate': 'Consolidate into elites', 'rebuild': 'Rebuild two years, then buy', 'picks': 'Collect picks three years'}[k]); a.plot(x[-1], y[-1], 'o', color=c, ms=6, mec='white', mew=1.5)
    a.set_title(name, loc='left', fontsize=10.5, color=INK); a.set_xticks(x); a.set_xlabel('season'); a.set_xlim(.7, 8.4); a.set_ylim(0, 40.5); a.tick_params(length=0); a.text(6.95, 40, 'plan over,\nno more trades', ha='center', va='top', fontsize=8.5, color=INK2)
ax[0].set_ylabel('title chance of the season, %')
h, l = ax[0].get_legend_handles_labels(); fig.legend(h, l, loc='upper left', bbox_to_anchor=(.045, .905), ncol=4, frameon=False, fontsize=9.5, handlelength=2.2, columnspacing=1.8)
fig.suptitle('The best plan depends on how far you look', x=.05, y=.985, ha='left', fontsize=13.5, fontweight='bold'); fig.text(.05, .012, f"SYNTHETIC: {d['worlds']} simulated leagues, same players and same luck for every plan. Real data can check only the first year. Light line: 1 in 12.", fontsize=8.5, color=INK2)
fig.tight_layout(rect=(.01, .035, 1, .86)); fig.savefig(os.path.join(R, 'plans_by_season.png'), dpi=150); plt.close(fig)

e = L('exchange.json'); fig, ax = plt.subplots(1, 2, figsize=(11.5, 4.5), gridspec_kw={'width_ratios': [1, 1.02]}); S = (('this season', BLUE, 'o', lambda r: r['bySeason'][0]), ('sum of 3 seasons', ORANGE, 's', lambda r: r['sum3']), ('sum of 5 seasons', AQUA, 'D', lambda r: r['sum5']))
g = e['may']['sellOldStarterForYounger']; a = ax[0]
for j, (nm, c, m, f) in enumerate(S): a.errorbar([100 * r['chanceNow'] + (j - 1) * .36 for r in g], [100 * f(r)[0] for r in g], yerr=[196 * f(r)[1] for r in g], fmt=m, color=c, ms=7, lw=1.4, mec='white', mew=1, label=nm)
a.set_title('May: sell an old starter for a younger player', loc='left', fontsize=10.5); a.set_xlabel('title chance of the seller before the trade, %'); a.set_ylabel('change in title chance, points')
rows = [r for r in e['deadline']['payNextYearsFirstForOlderPlayer'] if 'strong' in r['group'] or 'average' in r['group']]; pick = lambda p, s: next(r for r in rows if r['group'].startswith(p) and s in r['group']); b = ax[1]; lab = []
for i, (p, s) in enumerate((('place 1 to 2', 'strong'), ('place 3 to 4', 'average'), ('place 5 to 6', 'average'), ('place 7 to 8', 'average'), ('place 9 to 12', 'average'))):
    r = pick(p, s); lab.append(f"{p.replace('place ', '').replace(' to ', '–')}\n{100 * r['chanceNow']:.0f}% now" if r['chanceNow'] > .01 else f"{p.replace('place ', '').replace(' to ', '–')}\nunder 1%")
    for j, (nm, c, m, f) in enumerate(S): b.errorbar(i + (j - 1) * .17, 100 * f(r)[0], yerr=196 * f(r)[1], fmt=m, color=c, ms=7, lw=1.4, mec='white', mew=1)
b.set_xticks(range(5)); b.set_xticklabels(lab); b.set_title("Deadline: pay next year's first for an older producer", loc='left', fontsize=10.5); b.set_xlabel('place after week 11 (1–2: strong line-up, others: average)')
for q in ax: q.axhline(0, color='#9a9a9a', lw=1); q.grid(axis='y', color=GRID, lw=.8); q.set_axisbelow(True); q.tick_params(length=0); q.set_ylim(-10.5, 8.5)
h, l = ax[0].get_legend_handles_labels(); fig.legend(h, l, loc='upper left', bbox_to_anchor=(.045, .905), ncol=3, frameon=False, fontsize=9.5); fig.suptitle('One trade at market price: selling age costs titles for three seasons, a first at the deadline buys some', x=.05, y=.985, ha='left', fontsize=13, fontweight='bold')
fig.text(.05, .012, f"SYNTHETIC: {e['worlds']} leagues; each team that finds such a deal trades once and then holds, 10% friction. Bars: 95% intervals. Points = percentage points of title chance.", fontsize=8.5, color=INK2); fig.tight_layout(rect=(.01, .035, 1, .86)); fig.savefig(os.path.join(R, 'exchange_rate.png'), dpi=150)
