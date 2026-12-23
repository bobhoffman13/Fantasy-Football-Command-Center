// The history job. Runs once a day in the PRIVATE repository (GitHub's free minutes, no extra key, no PC) and saves what nobody can fetch later.
// It writes plain files. Git does the rest: every change is dated, nothing is stored twice, and an old state is one query away
// (see ../j-data/REPORT.md section 7 and ../j-data/archive/git-asof.mjs). So running twice changes nothing.
//   get(source, path) -> JSON      save(path, value) writes a file      before = the leagues of the last run (status.leagues)
// One failed part never stops the others, and an empty answer is a failure: it must not replace a good file.
// After the season change a league gets a new number, but only when its commissioner has renewed it. Until then it is saved on under the old number, and a league that
// disappears is a failure (three days long, then it counts as left). Both were missing until the review of cost and complexity.
const isDynasty = (l) => Number(l.settings?.type) === 2;
export const valueQuery = (l) => {
  const slots = l.roster_positions || [], rec = Number(l.scoring_settings?.rec ?? 1);
  return `isDynasty=${isDynasty(l)}&numQbs=${slots.includes('SUPER_FLEX') || slots.filter((x) => x === 'QB').length > 1 ? 2 : 1}&numTeams=${l.total_rosters}&ppr=${rec >= 0.75 ? 1 : rec >= 0.25 ? 0.5 : 0}`;
};
// Same content, same text: sorted keys, one entry per line, so that a day's change is a few lines and not a new file.
const sorted = (x) => (Array.isArray(x) ? x.map(sorted) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sorted(x[k])])) : x);
export const fileText = (v) => (Array.isArray(v) ? `[\n${v.map((x) => JSON.stringify(sorted(x))).join(',\n')}\n]\n` : `${JSON.stringify(sorted(v), null, 1)}\n`);

export async function snapshot({ get, save, userId, before = [], now = () => new Date() }) {
  const ok = [], failed = [], step = async (name, f) => { try { await f(); ok.push(name); } catch (e) { failed.push(`${name}: ${e.message}`); } };
  const some = (x, n = 1) => { if (!Array.isArray(x) || x.length < n) throw new Error(n > 1 ? `fewer than ${n} entries` : 'empty answer'); return x; };
  let state = null, leagues = [];
  await step('week', async () => { state = await get('sleeper', '/state/nfl'); if (!state?.season) throw new Error('empty answer'); });
  if (state) await step('leagues', async () => {
    const year = Math.max(...['league_create_season', 'league_season', 'season'].map((k) => Number(state[k]) || 0)), lists = []; // the newest season Sleeper has leagues for, as in the app
    for (const y of [year, year - 1]) { const x = await get('sleeper', `/user/${userId}/leagues/nfl/${y}`); if (!Array.isArray(x)) throw new Error('empty answer'); lists.push(x); }
    const done = new Set(lists[0].flatMap((l) => [l.league_id, l.previous_league_id])); leagues = some([...lists[0], ...lists[1].filter((l) => !done.has(l.league_id))]);
  });
  const here = new Set(leagues.flatMap((l) => [l.league_id, l.previous_league_id])), gone = before.filter((b) => !here.has(b.id)).map((b) => ({ ...b, gone: (b.gone || 0) + 1 })).filter((b) => b.gone <= 3);
  for (const b of gone) failed.push(`league ${b.id}: in no list of Sleeper any more`);
  for (const l of leagues) {
    const id = l.league_id;
    await step(`rules ${id}`, () => save(`history/${id}/rules.json`, { roster_positions: l.roster_positions, scoring_settings: l.scoring_settings, settings: l.settings, total_rosters: l.total_rosters, status: l.status, season: l.season }));
    await step(`rosters ${id}`, async () => save(`history/${id}/rosters.json`, some(await get('sleeper', `/league/${id}/rosters`), l.total_rosters || 1).map(({ roster_id, owner_id, players, starters, reserve, taxi, settings }) => ({ roster_id, owner_id, players: [...(players || [])].sort(), starters, reserve, taxi, settings }))));
    if (isDynasty(l)) await step(`picks ${id}`, async () => { const x = await get('sleeper', `/league/${id}/traded_picks`); if (!Array.isArray(x)) throw new Error('empty answer'); await save(`history/${id}/traded-picks.json`, x); });
  }
  for (const q of new Set(leagues.map(valueQuery))) await step(`prices ${q}`, async () => save(`history/prices/${q.replace(/[=&]/g, '-')}.json`, some(some(await get('fantasycalc', `/values/current?${q}`), 100).filter((x) => x.value > 0), 100).map((x) => [x.player?.sleeperId ?? x.player?.name, x.value, x.redraftValue ?? null])));
  return { ranAt: now().toISOString(), season: state?.season ?? null, week: state?.display_week ?? state?.week ?? null, saved: ok.length, failed, leagues: [...leagues.map((l) => ({ id: l.league_id, season: l.season })), ...gone] };
}

// For the app, from status.json. On Home only when `ok` is false; in Settings always.
export function historyLine(status, now = Date.now()) {
  const at = Date.parse(status?.ranAt), days = Math.floor((now - at) / 864e5), n = (status?.leagues || []).filter((l) => !l.gone).length;
  if (!Number.isFinite(at)) return { ok: false, text: 'History: no copy yet.' };
  if (days >= 2) return { ok: false, text: `History stopped: last copy ${days} days ago.` };
  return status.failed?.length ? { ok: false, text: `History is incomplete: ${status.failed.length} part${status.failed.length > 1 ? 's' : ''} missing in the last copy.` } : { ok: true, text: `History: ${n} league${n === 1 ? '' : 's'}, last copy ${days ? 'yesterday' : 'today'}.` };
}
