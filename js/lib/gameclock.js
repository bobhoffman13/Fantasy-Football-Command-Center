// Kick-off clock: who is locked, who can still be moved, and by when.
//
// Sleeper locks each player at his own game's kick-off. A locked player cannot leave a
// starting slot and a locked bench player cannot enter one. The weekly scores list
// (api.sleeper.com/scores/nfl/{type}/{season}/{week}) says when each game starts and
// whether it has. That endpoint is undocumented, so every odd field, a missing list or a
// wrong shape means UNKNOWN: never "not started". Pure and deterministic: callers pass `now`.

import { normalizeTeam } from './teams.js';
import { INACTIVES_BEFORE_MS } from './asof.js';

const HOUR = 3600 * 1000;
// A game still marked "pre game" this long after its kick-off did not start on time: postponed, or the data is wrong.
export const POSTPONED_AFTER_MS = 4 * HOUR;
// Older than this and the schedule may have moved (a flexed or rescheduled game).
export const STALE_AFTER_MS = 6 * HOUR;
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

// Find the game a team plays in (and whether the list names it twice).
function findGame(scores, t) {
  let found = null, twice = false;
  for (const g of scores) {
    if (!validGame(g)) continue;
    if (team(g.metadata.home_team) === t || team(g.metadata.away_team) === t) { twice = twice || !!found; found = found || g; }
  }
  return { found, twice };
}

// tentative: the time is a placeholder (a flexed or not yet created game), so it may still move.
// Words for a game that is not going ahead as scheduled, whatever the other fields say.
const CALLED_OFF = new Set(['postponed', 'suspended', 'delayed', 'rescheduled']);
const PROVISIONAL = new Set(['flex-schedule', 'created']);
const mk = (state, kickoff, locked, reason, game = null) => ({
  state, kickoff: kickoff ? new Date(kickoff) : null, locked, reason, game,
  tentative: !!game && PROVISIONAL.has(game.metadata?.status),
});

// gameStatus(scores, team, now, fetchedAt) -> { state, kickoff: Date|null, locked: boolean|null, reason, game }
//   state: 'upcoming' | 'started' | 'over' | 'postponed' | 'unknown'
//   locked: true (cannot be moved), false (can be moved), null (cannot tell: warn, do not assert)
// now / fetchedAt: ms. fetchedAt may be omitted (then freshness is not judged).
export function gameStatus(scores, teamAbbr, now = Date.now(), fetchedAt = null) {
  const t = team(teamAbbr);
  if (!t) return mk('unknown', null, null, 'no team');
  if (!Array.isArray(scores)) return mk('unknown', null, null, 'no game data');
  const { found, twice } = findGame(scores, t);
  if (twice) return mk('unknown', null, null, 'team listed twice'); // one team plays once a week: the list is wrong
  if (!found) {
    // The list never proves a bye: a list cut short looks the same as a bye week. Unknown, with "no game found" so the advice
    // can say so; a bye the user's own weekly file shows is handled by the action plan from that file, as before the clock.
    const s = mk('unknown', null, null, `No game found for ${t} this week (bye?): check Sleeper`);
    s.noGame = !!normalizeTeam(teamAbbr);
    return s;
  }

  const meta = found.metadata;
  const ko = kickoffMs(found);
  const flag = (v) => v === true;
  const word = String(meta.status || '').toLowerCase();
  if (flag(meta.canceled) || found.status === 'canceled' || word === 'canceled' || word === 'cancelled') return mk('postponed', ko, null, 'canceled', found);
  if (found.status === 'complete' || flag(meta.is_over)) return mk('over', ko, true, 'final', found);
  if (found.status === 'in_game' || flag(meta.has_started) || flag(meta.is_in_progress)) return mk('started', ko, true, 'in progress', found);
  if (CALLED_OFF.has(word)) return mk('postponed', ko, null, word, found); // only a game that has NOT started: a started one is locked whatever else it says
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
    case 'postponed': return 'Postponed?';
    default: return null;
  }
}

// Is there a list of games, and is it recent enough to say who plays when?
export const kickoffsKnown = (scores, now = Date.now(), fetchedAt = null) => Array.isArray(scores) && scores.length > 0 && !(fetchedAt != null && now - fetchedAt > STALE_AFTER_MS);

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

// Are there games to lock in this phase at all? True in the regular season and play-offs, ALSO when the week is only estimated
// from the calendar (gamesRequest asks for nothing then): the screens must say "kick-off times unavailable", not stay silent.
export const gamesExpected = (nflState) => nflState?.season_type === 'regular' || nflState?.season_type === 'post';

// The Sleeper scores URL needs the season type 'regular' or 'post'; any other phase has no games to lock.
export function gamesRequest(nflState) {
  if (nflState?._fallback) return null; // an estimated week: asking for its games would invite the wrong week's answer
  const type = nflState?.season_type;
  if (type !== 'regular' && type !== 'post') return null;
  const week = Math.max(Number(nflState?.week) || 0, Number(nflState?.display_week) || 0);
  const season = String(nflState?.season || '');
  return week > 0 && /^\d{4}$/.test(season) ? { type, season, week } : null;
}

// The next moment the picture can change on its own: the earliest kick-off still ahead, the moment its inactive players are due
// (injuries read before that are no longer enough, lib/asof.js), or the moment the list turns old (after which upcoming games
// become unknown). null when nothing is ahead. Callers schedule ONE timer for it.
export function nextBoundary(scores, now = Date.now(), fetchedAt = null) {
  if (!Array.isArray(scores)) return null;
  let best = null;
  const consider = (t) => { if (t > now && (best == null || t < best)) best = t; };
  for (const g of scores) {
    if (!validGame(g) || g.metadata.canceled === true || g.status === 'complete') continue;
    const ko = kickoffMs(g);
    if (ko == null) continue;
    consider(ko);
    consider(ko - INACTIVES_BEFORE_MS);
    if (g.status === 'pre_game') consider(ko + POSTPONED_AFTER_MS + 1); // the clock-locked game turns "postponed?" after 4 h
  }
  if (best != null && fetchedAt != null) consider(fetchedAt + STALE_AFTER_MS + 1); // only matters while a game is still ahead
  return best;
}

// A failed or old list is asked for again: after a minute, then twice as long each time up to 15 minutes, and not at all while the
// page is hidden (coming back to the app checks at once). The state is kept per request (type/season/week), so several watchers on
// the same week do not each poll. A fresh list resets it. The 2-minute cache inside getWeekGames limits the real requests too.
export const RETRY_MS = 60 * 1000;
export const RETRY_MAX_MS = 15 * 60 * 1000;
export const FRESH_MS = 2 * 60 * 1000 + 5000; // a list fetched within the cache time (and a little more) is a good answer
const tries = new Map(); // key -> { fails, at }
export const requestKey = (req) => (req ? `${req.type}/${req.season}/${req.week}` : null);
export function resetRetries() { tries.clear(); }
// Say how an attempt went: `answer` is what getWeekGames returned. A null, an old copy (a failed refresh) or a non-list is a failure.
export function noteFetch(key, answer, now = Date.now()) {
  if (key == null) return;
  if (answer && Array.isArray(answer.games) && answer.games.length && now - answer.fetchedAt <= FRESH_MS) { tries.delete(key); return; }
  const t = tries.get(key) || { fails: 0, at: now };
  tries.set(key, { fails: t.fails + 1, at: now });
}
const hiddenNow = () => typeof document !== 'undefined' && (document.hidden === true || document.visibilityState === 'hidden');
function retryAt(key, now) {
  if (hiddenNow()) return null;
  const t = tries.get(key ?? '') || { fails: 0, at: now };
  tries.set(key ?? '', t);
  return t.at + Math.min(RETRY_MAX_MS, RETRY_MS * 2 ** t.fails);
}

// What the open screen waits for next: undefined scores = no clock this phase; null = the list could not be had (retry);
// an old list with a game that is not yet settled (retry); otherwise the next boundary.
export function nextCheck(scores, now = Date.now(), fetchedAt = null, key = null) {
  if (scores === undefined) return null;
  if (!Array.isArray(scores)) return retryAt(key, now);
  const old = fetchedAt != null && now - fetchedAt > STALE_AFTER_MS;
  if (old && scores.some((g) => validGame(g) && g.status !== 'complete' && g.metadata.canceled !== true && (kickoffMs(g) ?? 0) > now - POSTPONED_AFTER_MS)) return retryAt(key, now);
  tries.delete(key ?? '');
  return nextBoundary(scores, now, fetchedAt);
}
