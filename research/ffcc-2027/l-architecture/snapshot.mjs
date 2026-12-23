// The history job. Runs once a day in the PRIVATE repository (GitHub's free minutes, no extra key, no PC) and saves what nobody can fetch later.
// It writes plain files. Git does the rest: every change is dated, nothing is stored twice, and an old state is one query away
// (see ../j-data/REPORT.md section 7 and ../j-data/archive/git-asof.mjs). So running twice changes nothing.
//   get(source, path) -> JSON      save(path, value) writes a file
// One failed part never stops the others, and an empty answer is a failure: it must not replace a good file.
const isDynasty = (l) => Number(l.settings?.type) === 2;
export const valueQuery = (l) => {
  const slots = l.roster_positions || [], rec = Number(l.scoring_settings?.rec ?? 1);
  return `isDynasty=${isDynasty(l)}&numQbs=${slots.includes('SUPER_FLEX') || slots.filter((x) => x === 'QB').length > 1 ? 2 : 1}&numTeams=${l.total_rosters}&ppr=${rec >= 0.75 ? 1 : rec >= 0.25 ? 0.5 : 0}`;
};
// Same content, same text: sorted keys, one entry per line, so that a day's change is a few lines and not a new file.
const sorted = (x) => (Array.isArray(x) ? x.map(sorted) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sorted(x[k])])) : x);
export const fileText = (v) => (Array.isArray(v) ? `[\n${v.map((x) => JSON.stringify(sorted(x))).join(',\n')}\n]\n` : `${JSON.stringify(sorted(v), null, 1)}\n`);

export async function snapshot({ get, save, userId, now = () => new Date() }) {
  const ok = [], failed = [], step = async (name, f) => { try { await f(); ok.push(name); } catch (e) { failed.push(`${name}: ${e.message}`); } };
  const some = (x, n = 1) => { if (!Array.isArray(x) || x.length < n) throw new Error(n > 1 ? `fewer than ${n} entries` : 'empty answer'); return x; };
  let state = null, leagues = [];
  await step('week', async () => { state = await get('sleeper', '/state/nfl'); if (!state?.season) throw new Error('empty answer'); });
  if (state) await step('leagues', async () => { leagues = some(await get('sleeper', `/user/${userId}/leagues/nfl/${state.league_season || state.season}`)); });
  for (const l of leagues) {
    const id = l.league_id;
    await step(`rules ${id}`, () => save(`history/${id}/rules.json`, { roster_positions: l.roster_positions, scoring_settings: l.scoring_settings, settings: l.settings, total_rosters: l.total_rosters, status: l.status, season: l.season }));
    await step(`rosters ${id}`, async () => save(`history/${id}/rosters.json`, some(await get('sleeper', `/league/${id}/rosters`), l.total_rosters || 1).map(({ roster_id, owner_id, players, starters, reserve, taxi, settings }) => ({ roster_id, owner_id, players: [...(players || [])].sort(), starters, reserve, taxi, settings }))));
    if (isDynasty(l)) await step(`picks ${id}`, async () => { const x = await get('sleeper', `/league/${id}/traded_picks`); if (!Array.isArray(x)) throw new Error('empty answer'); await save(`history/${id}/traded-picks.json`, x); });
  }
  for (const q of new Set(leagues.map(valueQuery))) await step(`prices ${q}`, async () => save(`history/prices/${q.replace(/[=&]/g, '-')}.json`, some(some(await get('fantasycalc', `/values/current?${q}`), 100).filter((x) => x.value > 0), 100).map((x) => [x.player?.sleeperId ?? x.player?.name, x.value, x.redraftValue ?? null])));
  return { ranAt: now().toISOString(), season: state?.season ?? null, week: state?.display_week ?? state?.week ?? null, saved: ok.length, failed };
}
