// Installed nowhere yet (see docs/HISTORY.md, "Activation readiness"). One daily copy of what cannot be fetched again later:
// league rules, rosters (with injured reserve and taxi), traded picks, the injury status of rostered players, and (only when switched on) trade prices.
//
// config (history-config.json in the private repository, no secrets):
//   { "leagues": ["<Sleeper league id>", ...], "prices": false }
//   leagues  the only leagues ever saved, plus their renewals (a league of the owner's own list whose previous_league_id is one that is saved).
//            Missing or empty: nothing is saved at all.
//   prices   true asks FantasyCalc once per league format. Anything else (missing, false, "yes"): FantasyCalc is never asked and no price file is written.
// Saved about people: the Sleeper user id of each roster's owner (the id Sleeper itself recommends keeping; it does not change with a username).
// Never saved: usernames, display names, avatars, team names, co-owners, roster metadata.
// Matchups, transactions and statistics are left out: Sleeper and others keep them, so they can be rebuilt.
//
// It writes plain JSON files. Kept in a git repository, every change is dated, nothing is stored twice,
// and "the file as it was on 14 October" is one query (asof.mjs). Running twice on the same day changes nothing.
//
// Rules, each with a test in test/history.test.mjs:
//   - one failed part never stops the others, and an empty or short answer is a failure that never replaces a good file;
//   - when the list of leagues cannot be read, the leagues of the last run are not counted as gone;
//   - after the season change a league is kept under its old number until its commissioner renews it;
//   - a league that disappears is reported for three runs, then counted as left;
//   - only numeric league ids become folder names.
// Adapted from the 2026 research lab (l-architecture/snapshot.mjs), with the first two of those rules added after review.

const isDynasty = (l) => Number(l.settings?.type) === 2;
const safeId = (id) => /^\d{1,24}$/.test(String(id ?? ''));

// The FantasyCalc question for a league's format, as the app asks it.
export function valueQuery(l) {
  const slots = l.roster_positions || [];
  const qbs = slots.includes('SUPER_FLEX') || slots.filter((x) => x === 'QB').length > 1 ? 2 : 1;
  const rec = Number(l.scoring_settings?.rec ?? 1);
  return `isDynasty=${isDynasty(l)}&numQbs=${qbs}&numTeams=${l.total_rosters}&ppr=${rec >= 0.75 ? 1 : rec >= 0.25 ? 0.5 : 0}`;
}

// Same content, same text: sorted keys and one array entry per line, so that a day's change is a few lines in git.
const sorted = (x) => (Array.isArray(x) ? x.map(sorted)
  : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sorted(x[k])])) : x);
export const fileText = (v) => (Array.isArray(v)
  ? `[\n${v.map((x) => JSON.stringify(sorted(x))).join(',\n')}\n]\n`
  : `${JSON.stringify(sorted(v), null, 1)}\n`);

function atLeast(x, n, what = 'entries') {
  if (!Array.isArray(x) || x.length === 0) throw new Error('empty answer');
  if (x.length < n) throw new Error(`fewer than ${n} ${what}`);
  return x;
}

export const pricesOn = (config) => config?.prices === true;
export const configuredLeagues = (config) => [...new Set((Array.isArray(config?.leagues) ? config.leagues : []).map(String).filter(safeId))];

export async function snapshot({ get, save, userId, before = [], tracked: trackedBefore = [], config = {}, now = () => new Date() }) {
  const ok = [], failed = [];
  const tracked = new Set([...configuredLeagues(config), ...trackedBefore.map(String).filter(safeId)]);
  if (!configuredLeagues(config).length) {
    return { ranAt: now().toISOString(), season: null, week: null, saved: 0, failed: ['config: no leagues listed, nothing saved'], leagues: before, tracked: [...tracked] };
  }
  const step = async (name, f) => { try { await f(); ok.push(name); } catch (e) { failed.push(`${name}: ${e.message}`); } };

  let state = null, leagues = null;
  await step('week', async () => {
    state = await get('sleeper', '/state/nfl');
    if (!state?.season) { state = null; throw new Error('empty answer'); }
  });

  if (state) await step('leagues', async () => {
    // The newest season Sleeper has leagues for, as the app chooses it, and the one before (leagues not yet renewed).
    const year = Math.max(...['league_create_season', 'league_season', 'season'].map((k) => Number(state[k]) || 0));
    const lists = [];
    for (const y of [year, year - 1]) {
      const x = await get('sleeper', `/user/${userId}/leagues/nfl/${y}`);
      if (!Array.isArray(x)) throw new Error('empty answer');
      lists.push(x);
    }
    const renewed = new Set(lists[0].flatMap((l) => [l.league_id, l.previous_league_id]));
    // Only the owner's chosen leagues and their renewals. Older season first, so a renewal found today is followed in the same run.
    const mine = [];
    for (const l of [...lists[1], ...lists[0]]) {
      const id = String(l.league_id), prev = l.previous_league_id == null ? null : String(l.previous_league_id);
      if (tracked.has(id) || (prev && tracked.has(prev))) { tracked.add(id); mine.push(l); }
    }
    leagues = atLeast(mine.filter((l) => !(lists[1].includes(l) && renewed.has(l.league_id))), 1, 'chosen leagues');
  });

  // Gone leagues: only judged on a good list. A failed list says nothing about which leagues still exist.
  let carried;
  if (leagues) {
    const here = new Set(leagues.flatMap((l) => [l.league_id, l.previous_league_id]));
    carried = before.filter((b) => !here.has(b.id)).map((b) => ({ ...b, gone: (b.gone || 0) + 1 })).filter((b) => b.gone <= 3);
    for (const b of carried) failed.push(`league ${b.id}: in no list of Sleeper any more`);
  } else {
    carried = before;
  }

  const kept = [], rostered = new Set(), rosteredFrom = new Set();
  for (const l of leagues || []) {
    const id = l.league_id;
    if (!safeId(id)) { failed.push(`league ${String(id).slice(0, 30)}: not a Sleeper league number`); continue; }
    kept.push(l);
    await step(`rules ${id}`, () => save(`history/${id}/rules.json`, {
      roster_positions: l.roster_positions, scoring_settings: l.scoring_settings, settings: l.settings,
      total_rosters: l.total_rosters, status: l.status, season: l.season, previous_league_id: l.previous_league_id ?? null,
    }));
    await step(`rosters ${id}`, async () => {
      const rosters = atLeast(await get('sleeper', `/league/${id}/rosters`), l.total_rosters || 1, 'rosters');
      // Valid-looking but wrong shapes (a null entry, players as a string) would be saved as garbage and replace a good file.
      if (!rosters.every((r) => r && typeof r === 'object' && Number.isFinite(Number(r.roster_id)) && (r.players == null || Array.isArray(r.players)))) throw new Error('malformed rosters');
      for (const r of rosters) for (const p of r.players || []) rostered.add(p);
      rosteredFrom.add(id);
      await save(`history/${id}/rosters.json`, rosters
        .map(({ roster_id, owner_id, players, starters, reserve, taxi, settings }) => ({
          roster_id, owner_id, players: [...(players || [])].sort(), starters, reserve: reserve || [], taxi: taxi || [], settings,
        }))
        .sort((a, b) => a.roster_id - b.roster_id));
    });
    if (isDynasty(l)) await step(`picks ${id}`, async () => {
      const x = await get('sleeper', `/league/${id}/traded_picks`);
      if (!Array.isArray(x)) throw new Error('empty answer');           // no traded picks is a real answer: []
      await save(`history/${id}/traded-picks.json`, x);
    });
  }

  // Injury status as it was that day, for rostered players only (the full list is about 5 MB and can be fetched again).
  // Sleeper asks for this list at most once a day; the job runs once a day.
  // Only when every collected league's rosters were read: otherwise the file would drop that league's players and replace a good file with a narrower one.
  if (rostered.size && rosteredFrom.size < kept.length) failed.push('players: skipped, a league\'s rosters could not be read');
  else if (rostered.size) await step('players', async () => {
    const all = await get('sleeper', '/players/nfl');
    if (!all || typeof all !== 'object' || Object.keys(all).length < 1000) throw new Error('fewer than 1000 players');
    await save('history/players-status.json', [...rostered].sort().map((id) => {
      const p = all[id] || {};
      return [id, p.team ?? null, p.status ?? null, p.injury_status ?? null, p.injury_body_part ?? null];
    }));
  });

  const priceFiles = [];
  if (pricesOn(config)) for (const q of new Set(kept.map(valueQuery))) { priceFiles.push(q.replace(/[=&]/g, '-')); await step(`prices ${q}`, async () => {
    const rows = atLeast(atLeast(await get('fantasycalc', `/values/current?${q}`), 100).filter((x) => x.value > 0), 100);
    await save(`history/prices/${q.replace(/[=&]/g, '-')}.json`,
      rows.map((x) => [x.player?.sleeperId ?? x.player?.name, x.value, x.redraftValue ?? null])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
  }); }

  return {
    ranAt: now().toISOString(), season: state?.season ?? null, week: state?.display_week ?? state?.week ?? null,
    saved: ok.length, failed,
    leagues: leagues ? [...kept.map((l) => ({ id: l.league_id, season: l.season })), ...carried] : carried,
    tracked: [...tracked].sort(), prices: pricesOn(config), priceFiles,
  };
}

// One line for the app, from status.json. On Home only when `ok` is false; in Settings always.
export function historyLine(status, now = Date.now()) {
  const at = Date.parse(status?.ranAt);
  if (!Number.isFinite(at)) return { ok: false, text: 'History: no copy yet.' };
  const days = Math.floor((now - at) / 864e5), n = (status.leagues || []).filter((l) => !l.gone).length;
  if (days >= 2) return { ok: false, text: `History stopped: last copy ${days} days ago.` };
  if (status.failed?.length) return { ok: false, text: `History is incomplete: ${status.failed.length} part${status.failed.length > 1 ? 's' : ''} missing in the last copy.` };
  return { ok: true, text: `History: ${n} league${n === 1 ? '' : 's'}, last copy ${days ? 'yesterday' : 'today'}.` };
}
