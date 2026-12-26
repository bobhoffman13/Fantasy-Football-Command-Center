// Season rollover: Sleeper renews a league each year under a NEW league_id and points
// back with previous_league_id. Every per-league setting here is keyed by league_id, so
// without this a new season would silently lose dynasty/redraft flags, ranking
// assignments, alert thresholds and playoff options for every league.
//
// Pure functions only; main.js and the Home view do the fetching and the prompting.

// Per-league settings maps that describe the LEAGUE (stable across seasons).
// Deliberately excluded: duesByLeague (money is per season), lastSeen and snoozes
// (per-season activity), lastLeagueByView/globalLeagueId (handled separately).
export const CARRIED_MAPS = [
  'leagueTypes', 'commishFlags', 'assignments', 'thresholds',
  'weeklyAssignments', 'tiebreakers', 'divisionModes',
];

// The newest season Sleeper has leagues for. league_create_season moves to the coming
// year first (already in December), then league_season, then season; renewed leagues
// (and dynasty rookie drafts) appear in between. Checking early costs one request per
// launch that finds nothing until a league is renewed.
export function upcomingSeason(nflState) {
  if (!nflState) return null;
  const years = [nflState.league_create_season, nflState.league_season, nflState.season]
    .map((s) => parseInt(s, 10))
    .filter((n) => Number.isFinite(n));
  return years.length ? String(Math.max(...years)) : null;
}

// Is there a newer season than the one the app is set to?
export function newerSeason(nflState, currentSeason) {
  const up = upcomingSeason(nflState);
  const cur = parseInt(currentSeason, 10);
  if (!up) return null;
  if (Number.isFinite(cur) && parseInt(up, 10) <= cur) return null;
  return up;
}

// oldLeagueId -> newLeagueId, for new-season leagues renewed from one we know.
export function mapRenewedLeagues(oldLeagues = [], newLeagues = []) {
  const known = new Set(oldLeagues.map((l) => l.league_id));
  const map = {};
  for (const l of newLeagues) {
    const prev = l && l.previous_league_id;
    if (prev && known.has(prev) && l.league_id !== prev) map[prev] = l.league_id;
  }
  return map;
}

// Every loaded league takes over, once, what its previous season had and it lacks. Runs at each launch and on connect,
// so leagues renewed late, a season typed in Setup and a failed request all end up with their settings.
export function inheritPatch(settings, leagues) {
  const done = settings.inheritedLeagues || [];
  const fresh = (leagues || []).filter((l) => l.previous_league_id && !done.includes(l.league_id));
  if (!fresh.length) return {};
  // The first time this runs, a league with settings of its own has been set up already: what is missing there was removed on purpose.
  const own = (id) => !settings.inheritedLeagues && CARRIED_MAPS.some((name) => id in (settings[name] || {}));
  let next = settings;
  for (const l of fresh) if (!own(l.league_id)) next = { ...next, ...carryOverSettings(next, { [l.previous_league_id]: l.league_id }) };
  return { ...next, inheritedLeagues: [...done, ...fresh.map((l) => l.league_id)] };
}

// Returns a settings PATCH (only the keys that change) that copies each carried map's
// entry from the old league id to the new one. Never overwrites a value the new league
// already has, never deletes the old entries (switching back to the old season still works).
export function carryOverSettings(settings, idMap, season) {
  const patch = {};
  for (const name of CARRIED_MAPS) {
    const cur = settings[name] || {};
    let next = null;
    for (const [oldId, newId] of Object.entries(idMap)) {
      if (!(oldId in cur) || newId in cur) continue;
      next = next || { ...cur };
      next[newId] = cur[oldId];
    }
    if (next) patch[name] = next;
  }
  if (settings.globalLeagueId && idMap[settings.globalLeagueId]) {
    patch.globalLeagueId = idMap[settings.globalLeagueId];
  }
  const views = settings.lastLeagueByView || {};
  if (Object.values(views).some((id) => idMap[id])) {
    patch.lastLeagueByView = Object.fromEntries(
      Object.entries(views).map(([v, id]) => [v, idMap[id] || id]));
  }
  if (season) patch.season = String(season);
  return patch;
}
