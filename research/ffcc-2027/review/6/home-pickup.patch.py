"""Review 6. The small change instead of a new page: Home uses the pickup rule the Lineup page already has.
python3 review/6/home-pickup.patch.py <folder of a COPY of the repaired app>      A proof on a copy, not a finished patch: the words need the owner's eye."""
import re, sys, pathlib
p = pathlib.Path(sys.argv[1]) / 'js/lib/actionplan.js'; t = p.read_text()
m = re.search(r"import \{([^}]*)\} from '\./lineup\.js';", t); have = [x.strip() for x in m[1].split(',') if x.strip()]
t = t.replace(m[0], "import { %s } from './lineup.js';" % ', '.join(dict.fromkeys(have + ['findPickupUpgrades', 'weeklyOrder'])))
new = '''// 3a. Redraft, with this week's file: a free player who would start for you (the rule of the Lineup page).
function weeklyPickups(ctx) {
  const withWeek = (p) => ({ ...p, weekly: ctx.weekly.byPlayerId.get(p.playerId) ?? null });
  const mine = ctx.myPlayers.map(withWeek), free = ctx.freeAgents.map(withWeek);
  const proj = (p) => p?.weekly?.proj ?? 0;
  const rankOf = weeklyOrder(ctx.weekly, [...mine, ...free], ctx.myRoster.starters);
  return findPickupUpgrades(mine, free, ctx.league.roster_positions, { rankOf, gainOf: (fa, out) => proj(fa) - proj(out) })
    .filter((u) => u.gain >= 2).slice(0, 2)
    .map(({ player, displaced, gain }) => ({
      key: `fa:${player.playerId}`, category: 'freeagent', horizon: 'now', must: true,
      title: `Add ${player.name} (${primaryPos(player)})`,
      detail: `Would start for you this week${displaced ? ` instead of ${displaced.name}` : ''}: ${gain.toFixed(1)} points more.`,
      why: ['Free in this league, by this week\\u2019s projections.'],
      nowImpact: clamp(gain / 10, 0, 1), futureImpact: 0.1, cta: { label: 'Open free agents', view: 'freeagents' },
    }));
}

'''
head = "// 3. A free agent clearly better than someone you're currently starting."
t = t.replace(head, new + head).replace("  if (!ctx.freeAgents.length) return [];\n", "  if (!ctx.freeAgents.length) return [];\n  if (ctx.inSeason && !ctx.isDynasty && ctx.weekly && weeklyIsCurrent(ctx)) return weeklyPickups(ctx);\n", 1)
p.write_text(t); print('changed', p.name)
