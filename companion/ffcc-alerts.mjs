#!/usr/bin/env node
// FFCC waiver alert poller. Reads ffcc-alert-config.json, finds newly-available
// highly-ranked free agents in each league, and pushes a Pushover notification.
//
// Usage:  node ffcc-alerts.mjs [path/to/ffcc-alert-config.json]
// Cron it (e.g. every 15 min during the season). State is kept in .ffcc-alert-state.json
// so you only get alerted once per player. The large NFL player list is cached in
// .ffcc-players-cache.json and only refreshed about once a day, so frequent polling
// only does the cheap per-league roster fetch (and stays friendly to Sleeper's API).

import fs from 'node:fs/promises';

const CONFIG_PATH = process.argv[2] || './ffcc-alert-config.json';
const STATE_PATH = './.ffcc-alert-state.json';
const PLAYERS_PATH = './.ffcc-players-cache.json';
const PLAYERS_MAX_AGE_MS = 18 * 60 * 60 * 1000; // refresh the big player list ~once a day
const BASE = 'https://api.sleeper.app/v1';

async function readJson(p, fallback) {
  try { return JSON.parse(await fs.readFile(p, 'utf8')); } catch { return fallback; }
}
async function getJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' -> ' + r.status);
  return r.json();
}
// Sleeper asks that /players/nfl be fetched at most ~once a day (it's multi-MB), so
// cache it to disk and reuse until it ages out.
async function getPlayers() {
  const cached = await readJson(PLAYERS_PATH, null);
  if (cached && cached.players && cached.fetchedAt && (Date.now() - cached.fetchedAt) < PLAYERS_MAX_AGE_MS) {
    return cached.players;
  }
  const players = await getJson(BASE + '/players/nfl');
  await fs.writeFile(PLAYERS_PATH, JSON.stringify({ fetchedAt: Date.now(), players }));
  return players;
}
// The log of a run is public on GitHub: it never carries league names, ranks or player names.
// Returns true when the alert is handled (sent, or no keys so only logged), false when the push service refused or could not be reached.
async function pushover(token, user, title, message) {
  if (!token || !user) { console.log('[no pushover creds] an alert was not sent'); return true; }
  const body = new URLSearchParams({ token, user, title, message });
  try {
    const r = await fetch('https://api.pushover.net/1/messages.json', { method: 'POST', body });
    if (!r.ok) { console.error('Pushover failed: status ' + r.status); return false; }
    return true;
  } catch { console.error('Pushover failed: no answer'); return false; }
}
const MAX_PUSHES = 5; // per league and run: a first run must not send one push for every free player under the limit

async function main() {
  const cfg = await readJson(CONFIG_PATH, null);
  if (!cfg) { console.error('Could not read ' + CONFIG_PATH); process.exit(1); }
  const state = await readJson(STATE_PATH, { alerted: {} });
  const players = await getPlayers();
  const interest = cfg.interest || [];
  const watched = new Set(interest.map((it) => it.id));
  let failed = 0, sent = 0;

  for (const league of cfg.leagues || []) {
   try {
    const rosters = await getJson(BASE + '/league/' + league.leagueId + '/rosters');
    const rostered = new Set();
    for (const r of rosters) for (const id of r.players || []) rostered.add(id);

    const hits = [];

    // Rank-based free-agent alerts (only when this league has rankings + a threshold).
    const rankings = league.rankings || {};
    if (league.threshold && Object.keys(rankings).length) {
      for (const [pid, rank] of Object.entries(rankings)) {
        if (rank > league.threshold) continue;
        if (rostered.has(pid) || watched.has(pid)) continue; // a watched player gets his own Target Alert, once
        const key = league.leagueId + ':' + pid;
        if (state.alerted[key]) continue; // already alerted while available
        const p = players[pid] || {};
        hits.push({ key, rank, name: p.full_name || pid, pos: (p.fantasy_positions || []).join('/'), interest: false });
      }
    }

    // Interest-list alerts: any watched player available in this league.
    for (const it of interest) {
      if (rostered.has(it.id)) continue;
      const key = league.leagueId + ':int:' + it.id;
      if (state.alerted[key]) continue;
      const p = players[it.id] || {};
      hits.push({ key, rank: null, name: it.name || p.full_name || it.id, pos: it.pos || (p.fantasy_positions || []).join('/'), interest: true });
    }

    // Clear "alerted" flags for players who got rostered again, so future drops re-alert.
    for (const key of Object.keys(state.alerted)) {
      if (!key.startsWith(league.leagueId + ':')) continue;
      const pid = key.split(':').pop();
      if (rostered.has(pid)) delete state.alerted[key];
    }

    // Target alerts first, then ranked FAs by rank.
    hits.sort((a, b) => (a.interest === b.interest ? ((a.rank ?? 1e9) - (b.rank ?? 1e9)) : (a.interest ? -1 : 1)));
    // Target Alerts are never capped away: they come first and always get their own push. The cap only limits the ranked free agents after them.
    const targets = hits.filter((h) => h.interest), ranked = hits.filter((h) => !h.interest);
    const room = Math.max(0, MAX_PUSHES - targets.length);
    const singleRanked = ranked.length > room ? ranked.slice(0, Math.max(0, room - 1)) : ranked, rest = ranked.slice(singleRanked.length);
    const single = [...targets, ...singleRanked];
    for (const h of single) {
      const title = league.name + (h.interest ? ' — Target Alert' : ' — FA Alert');
      const msg = (h.interest ? '⭐ ' : '#' + h.rank + ' ') + h.name + ' (' + h.pos + ') is available!';
      if (!(await pushover(cfg.pushover?.token, cfg.pushover?.user, title, msg))) { failed++; continue; } // not marked as sent: it comes again next run
      state.alerted[h.key] = Date.now();
      sent++;
    }
    if (rest.length) { // the rest in one push, so the first run is not a flood
      const best = rest[0];
      const msg = rest.length + ' more free players under your limit, best: ' + (best.rank != null ? '#' + best.rank + ' ' : '') + best.name + '.';
      if (await pushover(cfg.pushover?.token, cfg.pushover?.user, league.name + ' — FA Alert', msg)) { for (const h of rest) state.alerted[h.key] = Date.now(); sent++; } else failed++;
    }
   } catch (e) { failed++; console.error('A league could not be checked: ' + String(e.message).replace(/\/league\/\w+\//, '/league/…/')); }
  }
  console.log(sent + ' alert push(es) sent.');
  // Counts only, no names (this log is public). Not a failed run: the workflow keeps the state only when the job succeeds,
  // and a failed run would send the alerts that did go out again on every later run.
  if (failed) console.log('::warning::' + failed + ' league check(s) or push(es) failed and will be tried again next run.');

  await fs.writeFile(STATE_PATH, JSON.stringify(state, null, 2));
}

main().catch((e) => { console.error('The alert run stopped: ' + (e && e.message)); process.exit(1); });
