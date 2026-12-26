// Kick-off clock: who is locked, who can still be moved, and by when.
//
// Sleeper locks each player at his own game's kick-off. A locked player cannot leave a
// starting slot and a locked bench player cannot enter one. The weekly scores list
// (api.sleeper.com/scores/nfl/{type}/{season}/{week}) says when each game starts and
// whether it has. That endpoint is undocumented, so every odd field, a missing list or a
// wrong shape means UNKNOWN: never "not started". Pure and deterministic: callers pass `now`.

import { normalizeTeam } from './teams.js';

const HOUR = 3600 * 1000;
// A game still marked "pre game" this long after its kick-off did not start on time: postponed, or the data is wrong.
export const POSTPONED_AFTER_MS = 4 * HOUR;
// Older than this and the schedule may have moved (a flexed or rescheduled game).
export const STALE_AFTER_MS = 6 * HOUR;
// Fewer valid games than this and a team missing from the list proves nothing about a bye (a week has 13 to 16).
const MIN_GAMES_FOR_BYE = 8;

const team = (t) => normalizeTeam(t) || String(t || '').toUpperCase();

// Kick-off as ms since the epoch, or null. metadata.date_time is ISO UTC; start_time is ms (seconds are tolerated).
function kickoffMs(game) {
  const iso = game?.metadata?.date_time;
  if (typeof iso === 'string') {
    const t = Date.parse(iso);
    if (Number.isFinite(t)) return t;
  }
  const st = Number(game?.start_time ?? game?.metadata?.start_time);
  if (Number.isFinite(st) && st > 0) return st < 1e11 ? st * 1000 : st;
  return null;
}

// A game we can name two teams for. Anything else is ignored.
const validGame = (g) => !!g && typeof g === 'object' && !!g.metadata && typeof g.metadata === 'object'
  && !!g.metadata.home_team && !!g.metadata.away_team;

// Find the game a team plays in, with how many usable games the list holds.
function findGame(scores, t) {
  let valid = 0, found = null, twice = false;
  for (const g of scores) {
    if (!validGame(g)) continue;
    valid++;
    if (team(g.metadata.home_team) === t || team(g.metadata.away_team) === t) { twice = twice || !!found; found = found || g; }
  }
  return { valid, found, twice };
}

// tentative: the time is a placeholder (a flexed or not yet created game), so it may still move.
const PROVISIONAL = new Set(['flex-schedule', 'created']);
const mk = (state, kickoff, locked, reason, game = null) => ({
  state, kickoff: kickoff ? new Date(kickoff) : null, locked, reason, game,
  tentative: !!game && PROVISIONAL.has(game.metadata?.status),
});

// gameStatus(scores, team, now, fetchedAt) -> { state, kickoff: Date|null, locked: boolean|null, reason, game }
//   state: 'upcoming' | 'started' | 'over' | 'bye' | 'postponed' | 'unknown'
//   locked: true (cannot be moved), false (can be moved), null (cannot tell: warn, do not assert)
// now / fetchedAt: ms. fetchedAt may be omitted (then freshness is not judged).
export function gameStatus(scores, teamAbbr, now = Date.now(), fetchedAt = null) {
  const t = team(teamAbbr);
  if (!t) return mk('unknown', null, null, 'no team');
  if (!Array.isArray(scores)) return mk('unknown', null, null, 'no game data');
  const { valid, found, twice } = findGame(scores, t);
  if (twice) return mk('unknown', null, null, 'team listed twice'); // one team plays once a week: the list is wrong
  if (!found) {
    return valid >= MIN_GAMES_FOR_BYE ? mk('bye', null, false, 'not in this week\u2019s games') : mk('unknown', null, null, 'game list incomplete');
  }

  const meta = found.metadata;
  const ko = kickoffMs(found);
  const flag = (v) => v === true;
  if (flag(meta.canceled) || found.status === 'canceled') return mk('postponed', ko, null, 'canceled', found);
  if (found.status === 'complete' || flag(meta.is_over)) return mk('over', ko, true, 'final', found);
  if (found.status === 'in_game' || flag(meta.has_started) || flag(meta.is_in_progress)) return mk('started', ko, true, 'in progress', found);
  if (found.status !== 'pre_game' || ko == null) return mk('unknown', ko, null, ko == null ? 'no kick-off time' : 'odd game status', found);

  // Marked "pre game": believe it only as far as the clock allows.
  if (now >= ko) {
    if (now - ko > POSTPONED_AFTER_MS) return mk('postponed', ko, null, 'past kick-off but not started', found);
    return mk('started', ko, true, 'kick-off has passed', found); // Sleeper locks at kick-off whatever the feed says
  }
  if (fetchedAt != null && now - fetchedAt > STALE_AFTER_MS) return mk('unknown', ko, null, 'game data is old', found);
  return mk('upcoming', ko, false, '', found);
}

// Local, short, for people: "Sun 1:00 PM".
export function formatKickoff(date, locale) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(locale, { weekday: 'short', hour: 'numeric', minute: '2-digit' }).replace(',', '');
}

// Compact label for a row. null = nothing worth saying (unknown stays quiet; the swap advice carries the warning).
export function gameLabel(status) {
  if (!status) return null;
  switch (status.state) {
    case 'upcoming': return status.tentative ? `${formatKickoff(status.kickoff)} (tbc)` : formatKickoff(status.kickoff);
    case 'started': return 'Locked';
    case 'over': return 'Final';
    case 'bye': return 'Bye';
    case 'postponed': return 'Postponed?';
    default: return null;
  }
}

// Earliest upcoming kick-off among these players, or null: { at: Date, players: [names at that time], tentative }.
export function nextLock(players, scores, now = Date.now(), fetchedAt = null) {
  let best = null;
  for (const p of players || []) {
    const s = gameStatus(scores, p?.team, now, fetchedAt);
    if (s.state !== 'upcoming') continue;
    const at = s.kickoff.getTime();
    if (!best || at < best.at.getTime()) best = { at: s.kickoff, players: [p.name], tentative: s.tentative };
    else if (at === best.at.getTime()) { best.players.push(p.name); best.tentative = best.tentative || s.tentative; }
  }
  return best;
}

// The Sleeper scores URL needs the season type 'regular' or 'post'; any other phase has no games to lock.
export function gamesRequest(nflState) {
  if (nflState?._fallback) return null; // an estimated week: asking for its games would invite the wrong week's answer
  const type = nflState?.season_type;
  if (type !== 'regular' && type !== 'post') return null;
  const week = Math.max(Number(nflState?.week) || 0, Number(nflState?.display_week) || 0);
  const season = String(nflState?.season || '');
  return week > 0 && /^\d{4}$/.test(season) ? { type, season, week } : null;
}
