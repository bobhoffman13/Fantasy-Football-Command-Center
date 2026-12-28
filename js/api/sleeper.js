// Sleeper API client.
// - One shared fetch primitive with in-flight DEDUP (double-tap => single request).
// - 5-minute in-memory cache on normal GETs.
// - 24-hour IndexedDB + in-memory cache for the ~3MB /players/nfl payload.
// - Graceful errors; offline awareness.

import { idbGet, idbSet } from '../lib/idb.js';
import { GET_CACHE_MS, ACTIVITY_CHECK_CACHE_MS, PLAYERS_CACHE_MS, SEASON_FALLBACK } from '../data/constants.js';

const BASE = 'https://api.sleeper.app/v1';

const memCache = new Map(); // url -> { ts, data }
let askAgainAfter = 0; // answers older than this are only a fallback when Sleeper cannot be reached
const inFlight = new Map(); // url -> Promise

export class ApiError extends Error {
  constructor(message, { status, offline } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.offline = offline;
  }
}

// Core GET with dedup + short cache. cacheMs=0 disables caching. usable: an answer of the wrong shape is no answer.
const isList = (x) => Array.isArray(x);
// keep: the answer is also saved on the phone, so a start without a connection still knows it (up to a week old).
const KEEP_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
async function get(path, { cacheMs = GET_CACHE_MS, allow404Null = false, timeoutMs = 10000, usable = () => true, keep = false } = {}) {
  const url = `${BASE}${path}`;

  const cached = memCache.get(url);
  if (cached && cached.ts >= askAgainAfter && Date.now() - cached.ts < cacheMs) return cached.data;

  if (inFlight.has(url)) return inFlight.get(url);

  // The old answer for when Sleeper cannot be reached: the one in memory, else (keep) the one saved on the phone. Its real age stays in memCache.
  const fallback = async () => {
    if (cached) return cached.data;
    if (!keep) return undefined;
    const saved = await idbGet('http:' + url);
    if (!saved || !usable(saved.data) || Date.now() - saved.ts > KEEP_MAX_AGE_MS) return undefined;
    memCache.set(url, { ts: saved.ts, data: saved.data });
    return saved.data;
  };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const old = await fallback(); // stale-but-better-than-nothing
    if (old !== undefined) return old;
    throw new ApiError('You appear to be offline.', { offline: true });
  }

  const promise = (async () => {
    let res;
    try {
      res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout?.(timeoutMs) });
    } catch (err) {
      const old = await fallback();
      if (old !== undefined) return old;
      throw new ApiError('Network error reaching Sleeper. Check your connection.', { offline: true });
    }
    if (res.status === 404) {
      if (allow404Null) return null;
      throw new ApiError('Not found.', { status: 404 });
    }
    if (!res.ok) {
      if (res.status === 429 || res.status >= 500) { const old = await fallback(); if (old !== undefined) return old; }
      throw new ApiError(`Sleeper API error (${res.status}). Try again shortly.`, { status: res.status });
    }
    let data;
    try {
      data = await res.json();
    } catch {
      throw new ApiError('Sleeper returned an unexpected response.');
    }
    if (!usable(data)) {
      const old = await fallback();
      if (old !== undefined) return old;
      throw new ApiError('Sleeper sent an empty answer. Try again shortly.');
    }
    if (cacheMs > 0) memCache.set(url, { ts: Date.now(), data });
    if (keep) idbSet('http:' + url, { ts: Date.now(), data }); // fire and forget
    return data;
  })();

  inFlight.set(url, promise);
  try {
    return await promise;
  } finally {
    inFlight.delete(url);
  }
}

export function clearMemCache() {
  memCache.clear();
  scoresCache.clear();
}

// Refresh: ask Sleeper for everything again, but keep the old answers in case there is no connection.
export function askSleeperAgain() {
  askAgainAfter = Date.now();
}

// When Sleeper last answered for this league's rosters (0 = never).
export function rostersFetchedAt(leagueId) {
  return memCache.get(`${BASE}/league/${leagueId}/rosters`)?.ts || 0;
}

// --- Game schedule (kick-offs, who has started) ---
// A different host from the rest and an undocumented list: any failure is "no data" (null), never an error into the
// screen that asked. { games, fetchedAt }: the old answer is kept (with its age) when a refresh fails.
const SCORES_BASE = 'https://api.sleeper.com/scores/nfl';
const SCORES_CACHE_MS = 2 * 60 * 1000;
const scoresCache = new Map(); // url -> { ts, data }
const scoresInFlight = new Map();

// The list must say it is for the week we asked about (the live payload carries week, season and season_type on every game).
export function isThisWeek(list, { type, season, week }) {
  return list.every((g) => g && typeof g === 'object' && Number(g.week) === Number(week) && String(g.season) === String(season) && g.season_type === type);
}

export async function getWeekGames({ type, season, week } = {}) {
  if (!type || !season || !week) return null;
  const url = `${SCORES_BASE}/${type}/${season}/${week}`;
  const cached = scoresCache.get(url);
  const answer = (c) => (c ? { games: c.data, fetchedAt: c.ts } : null);
  if (cached && cached.ts >= askAgainAfter && Date.now() - cached.ts < SCORES_CACHE_MS) return answer(cached);
  if (scoresInFlight.has(url)) return scoresInFlight.get(url);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return answer(cached);
  const promise = (async () => {
    try {
      const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout?.(3000) });
      if (!res.ok) return answer(cached);
      const data = await res.json();
      if (!Array.isArray(data) || !data.length || !isThisWeek(data, { type, season, week })) return answer(cached);
      scoresCache.set(url, { ts: Date.now(), data });
      return answer(scoresCache.get(url));
    } catch {
      return answer(cached);
    }
  })();
  scoresInFlight.set(url, promise);
  try { return await promise; } finally { scoresInFlight.delete(url); }
}

// --- Endpoints ---

export async function getUser(username) {
  const trimmed = (username || '').trim(); // mobile keyboards add trailing spaces
  if (!trimmed) throw new ApiError('Please enter a username.');
  const data = await get(`/user/${encodeURIComponent(trimmed)}`, { allow404Null: true, keep: true });
  if (!data || !data.user_id) throw new ApiError(`No Sleeper user named "${trimmed}".`);
  return data;
}

export function getLeagues(userId, season = SEASON_FALLBACK) {
  return get(`/user/${userId}/leagues/nfl/${season}`, { usable: isList, keep: true });
}

export function getRosters(leagueId) {
  return get(`/league/${leagueId}/rosters`, { usable: (x) => isList(x) && x.length > 0, keep: true });
}

export function getLeagueUsers(leagueId) {
  return get(`/league/${leagueId}/users`, { usable: isList, keep: true });
}

export function getMatchups(leagueId, week) {
  return get(`/league/${leagueId}/matchups/${week}`);
}

export function getTransactions(leagueId, week) {
  return get(`/league/${leagueId}/transactions/${week}`, { cacheMs: ACTIVITY_CHECK_CACHE_MS }); // shorter than the 5-minute poll, or every second check only reads this copy
}

// --- Drafts ---
// All drafts for a league (most recent first). A league may have several over its life
// (startup + yearly rookie drafts); the live one has status 'drafting'/'paused'.
export function getLeagueDrafts(leagueId) {
  return get(`/league/${leagueId}/drafts`, { cacheMs: 60 * 1000 });
}

export function getDraft(draftId) {
  return get(`/draft/${draftId}`, { cacheMs: 60 * 1000 });
}

// Picks made so far. Not cached — during a live draft this changes pick-by-pick and the
// Draft view polls it. In-flight dedup still collapses concurrent calls.
export function getDraftPicks(draftId) {
  return get(`/draft/${draftId}/picks`, { cacheMs: 0 });
}

// Traded draft picks for a draft: [{ season, round, roster_id, previous_owner_id, owner_id }].
// roster_id = the pick's original slot owner; owner_id = who holds it now.
export function getDraftTradedPicks(draftId) {
  return get(`/draft/${draftId}/traded_picks`, { cacheMs: 60 * 1000 });
}

// All traded picks for a league across seasons (same shape as draft traded picks). Used as
// a supplement when the draft-scoped list is incomplete.
export function getLeagueTradedPicks(leagueId) {
  return get(`/league/${leagueId}/traded_picks`, { cacheMs: 60 * 1000 });
}

// NFL state with calendar fallback if the call fails.
export async function getNflState() {
  try {
    const s = await get('/state/nfl', { cacheMs: 30 * 60 * 1000 });
    if (s && s.season) return s;
  } catch { /* fall through to calendar fallback */ }
  return calendarFallbackState();
}

// Rough NFL calendar: week 1 is the week after Labor Day (first Monday of September); a week runs Tuesday to Monday.
// Weeks 17 and 18 fall in early January, so January belongs to the season that began the September before.
export function calendarFallbackState(now = new Date()) {
  const DAY = 24 * 60 * 60 * 1000;
  const weekOne = (y) => { const d = new Date(y, 8, 1); d.setDate(1 + ((8 - d.getDay()) % 7) + 1); return d; }; // Tuesday after Labor Day
  let year = now.getFullYear();
  if (now < weekOne(year)) year -= 1; // before this year's week 1: still last season (January) or its offseason
  const weeks = Math.floor((now - weekOne(year)) / (7 * DAY)) + 1;
  let season_type = 'off', display_week = 1;
  if (weeks <= 18) { season_type = 'regular'; display_week = weeks; }
  else if (weeks <= 23) { season_type = 'post'; display_week = 18; }
  else { year = now.getFullYear(); if (now.getMonth() === 7) season_type = 'pre'; } // February on: the coming season (as before); August is its preseason
  return { season: String(year), display_week, season_type, _fallback: true };
}

// --- Players (3MB) with aggressive caching ---

let playersMem = null; // { data, fetchedAt }
const SHRUNK = 0.8, DOUBT_MS = 3 * 24 * 60 * 60 * 1000; // a list this much smaller than the last one is half an answer; after three days of it, it is the truth
const count = (data) => (data && typeof data === 'object' && !Array.isArray(data) ? Object.keys(data).length : 0);

// After a failed download the old copy is used, and the next try waits: every screen asks, and each try can take a minute.
const PLAYERS_RETRY_MS = 10 * 60 * 1000;
let playersTriedAt = 0;
export async function getPlayers({ force = false, onProgress } = {}) {
  if (!force && playersMem && (Date.now() - playersMem.fetchedAt < PLAYERS_CACHE_MS || Date.now() - playersTriedAt < PLAYERS_RETRY_MS)) {
    return playersMem.data;
  }
  if (!force) {
    const stored = await idbGet('playerCache');
    if (count(stored?.data) && Date.now() - stored.fetchedAt < PLAYERS_CACHE_MS) {
      playersMem = stored;
      return stored.data;
    }
  }
  if (onProgress) onProgress('Downloading NFL player database (~3MB)…');
  // Bypass the short GET cache; this is large and self-cached.
  let data;
  const old = playersMem || await idbGet('playerCache');
  try {
    data = await get('/players/nfl', { cacheMs: 0, timeoutMs: 60000, usable: (x) => count(x) > (Date.now() - old?.fetchedAt < DOUBT_MS ? SHRUNK * count(old.data) : 0) });
  } catch (e) { // an old copy is better than none or half a new one; playersFetchedAt() tells its age
    if (!count(old?.data)) throw e;
    playersMem = old;
    playersTriedAt = Date.now();
    return old.data;
  }
  playersMem = { data, fetchedAt: Date.now() };
  idbSet('playerCache', playersMem); // fire and forget
  return data;
}

export function playersFetchedAt() {
  return playersMem?.fetchedAt || 0;
}

export function getCachedPlayersSync() {
  return playersMem?.data || null;
}
