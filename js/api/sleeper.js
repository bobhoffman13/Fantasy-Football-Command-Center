// Sleeper API client.
// - One shared fetch primitive with in-flight DEDUP (double-tap => single request).
// - 5-minute in-memory cache on normal GETs.
// - The answers the main screens need are also kept on the phone (api/kept.js) and stand in, with their age, when Sleeper is slow or silent.
// - 24-hour IndexedDB + in-memory cache for the ~3MB /players/nfl payload.
// - Graceful errors; offline awareness.

import { idbGet, idbSet } from '../lib/idb.js';
import { GET_CACHE_MS, PLAYERS_CACHE_MS, SEASON_FALLBACK } from '../data/constants.js';
import { readKept, writeKept, askStarted, askEnded, useStandIn, isStandIn, standInUrls, standInStatus, forgetStandIns } from './kept.js';

const BASE = 'https://api.sleeper.app/v1';

const memCache = new Map(); // url -> { ts, data }; ts is when Sleeper gave the answer, also for a copy that was kept
let askAgainAfter = 0; // answers older than this are only a fallback when Sleeper cannot be reached
const inFlight = new Map(); // url -> Promise of what the screen gets
const asks = new Map(); // url -> Promise of Sleeper's own answer (it may come after the screen has used a copy)

// What the home screen, a lineup and a matchup need to appear at all.
const KEPT = /^\/(state\/nfl|user\/[^/]+\/leagues\/nfl\/\d{4}|league\/[^/]+\/(rosters|users|matchups\/\d+))$/;
// A good connection answers well within this, and then no old copy is ever shown. After it, the copy stands in and Sleeper's
// answer replaces it when it comes. Once one answer was this late, the next ones are not waited for until Sleeper has answered.
const PATIENCE_MS = 800;
const REFRESH_PATIENCE_MS = 15 * 1000; // somebody tapped Refresh: wait for the real answer
let lineIsSlow = false;

export class ApiError extends Error {
  constructor(message, { status, offline } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.offline = offline;
  }
}

// When Sleeper gave exactly this answer (the object itself): a screen that is still calculating with an old list must not claim the
// time of a newer one that came in meanwhile. 0: not one of ours.
const readTimes = new WeakMap();
export const whenRead = (data) => readTimes.get(data) || 0;
const stamped = (data, ts) => { if (data && typeof data === 'object') readTimes.set(data, ts); return data; };

const offlineNow = () => typeof navigator !== 'undefined' && navigator.onLine === false;
// The answer, or undefined when it takes longer than the patience of the moment.
function soon(answer) {
  if (lineIsSlow) return Promise.race([answer, Promise.resolve()]);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { lineIsSlow = true; resolve(); }, PATIENCE_MS);
    answer.then((x) => { clearTimeout(timer); resolve(x); }, (e) => { clearTimeout(timer); reject(e); });
  });
}

// A list with nothing in it, or with holes, may be shown but must not replace the good copy on the phone.
const worthKeeping = (x) => (Array.isArray(x) ? x.length > 0 && x.every((e) => e && typeof e === 'object') : !!x && typeof x === 'object');

// Does Sleeper's answer say the same as the copy that stands in for it? Then the screen can stay as it is. Not asked for the list of
// players: 5 MB to compare, and after a day it is never the same.
const saysTheSame = (url, copy, data) => url !== PLAYERS_URL && isStandIn(url) && !!copy && JSON.stringify(copy) === JSON.stringify(data);

// Sleeper's own answer, or an ApiError. One request at a time per address, also when several screens wait for it.
const isList = (x) => Array.isArray(x);
function ask(url, { cacheMs, allow404Null, timeoutMs, usable, keep, store = null }) {
  if (asks.has(url)) return asks.get(url);
  let same = false;
  const promise = (async () => {
    if (offlineNow()) throw new ApiError('You appear to be offline.', { offline: true });
    const ts = Date.now(); // when it was asked: a slow answer must not look newer than what Sleeper knew then
    let res;
    try {
      res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout?.(timeoutMs) });
    } catch (err) {
      throw new ApiError('Network error reaching Sleeper. Check your connection.', { offline: true });
    }
    if (res.status === 404) {
      if (allow404Null) return null;
      throw new ApiError('Not found.', { status: 404 });
    }
    if (!res.ok) throw new ApiError(`Sleeper API error (${res.status}). Try again shortly.`, { status: res.status });
    let data;
    try {
      data = await res.json();
    } catch (err) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError' || err instanceof TypeError) throw new ApiError('Network error reaching Sleeper. Check your connection.', { offline: true });
      throw new ApiError('Sleeper returned an unexpected response.');
    }
    if (!usable(data)) throw new ApiError('Sleeper sent an empty answer. Try again shortly.');
    stamped(data, ts);
    same = saysTheSame(url, memCache.get(url)?.data, data);
    if (cacheMs > 0) memCache.set(url, { ts, data });
    if (keep && worthKeeping(data)) writeKept(url, ts, data); // fire and forget
    store?.(data, ts);
    lineIsSlow = false;
    return data;
  })();
  asks.set(url, promise);
  askStarted(url);
  const done = (answered) => { asks.delete(url); askEnded(url, answered, same); };
  promise.then(() => done(true), () => done(false));
  return promise;
}

// Core GET with dedup + short cache. cacheMs=0 disables caching. usable: an answer of the wrong shape is no answer.
// mustAsk: only Sleeper's own answer will do (connecting an account).
async function get(path, { cacheMs = GET_CACHE_MS, allow404Null = false, timeoutMs = 10000, usable = () => true, mustAsk = false } = {}) {
  const url = `${BASE}${path}`, keep = KEPT.test(path), how = { cacheMs, allow404Null, timeoutMs, usable, keep };
  if (mustAsk) return ask(url, how);

  const cached = memCache.get(url);
  if (cached && !cached.kept && cached.ts >= askAgainAfter && Date.now() - cached.ts < cacheMs) return cached.data;

  if (inFlight.has(url)) return inFlight.get(url);

  const promise = (async () => {
    const answer = ask(url, how).then((data) => ({ data }), (error) => ({ error }));
    const copy = cached || (keep ? await readKept(url) : null);
    const first = await (copy && keep && Date.now() - askAgainAfter > REFRESH_PATIENCE_MS ? soon(answer) : answer);
    if (first && !first.error) return first.data;
    const status = first?.error?.status;
    if (!copy || (status && status !== 429 && status < 500)) throw first.error; // nothing to fall back on, or a real "no"
    const now = memCache.get(url);
    if (now && !now.kept && now.ts > copy.ts) return now.data; // Sleeper's answer came while the copy was being read
    memCache.set(url, { ts: copy.ts, data: stamped(copy.data, copy.ts), kept: true });
    if (keep) useStandIn(url, copy.ts);
    return copy.data;
  })();

  inFlight.set(url, promise);
  try {
    return await promise;
  } finally {
    inFlight.delete(url);
  }
}

// Ask again for everything on the screen that is an old copy (the connection is back, or "Try again": tapped). By itself the app
// fetches the list of players, 2.6 MB, at most every ten minutes.
export async function renewOldAnswers({ tapped = false } = {}) {
  lineIsSlow = false;
  await Promise.allSettled(standInUrls().filter((url) => url !== PLAYERS_URL || tapped || playersMayBeTried()).map((url) => (url === PLAYERS_URL ? downloadPlayers(playersMem) : url.startsWith(SCORES_BASE) ? askScores(url)
    : ask(url, { cacheMs: GET_CACHE_MS, timeoutMs: 10000, usable: usableFor(url), keep: true }))));
}

// For a screen that is open and asks by itself: the league's rosters from Sleeper, without a copy standing in meanwhile. Whether it
// worked shows in the time of the rosters that the next getRosters() gives.
export const askLeagueNow = (leagueId) => Promise.allSettled([['rosters', notEmpty], ['users', isList]].map(([what, usable]) =>
  ask(`${BASE}/league/${leagueId}/${what}`, { cacheMs: GET_CACHE_MS, timeoutMs: 10000, usable, keep: true })));

// What the strip above the tab bar says: how old the oldest copy on the screen is. On their own: the list of players (injuries),
// because that one is a day old by design, and kick-offs and scores, so that one missing list does not make the rosters look old.
// null: nothing old is in use.
const isGames = (url) => url.startsWith(SCORES_BASE) || /\/matchups\/\d+$/.test(url);
export function sleeperStatus() {
  const answers = standInStatus((url) => url !== PLAYERS_URL && !isGames(url)), players = standInStatus((url) => url === PLAYERS_URL), games = standInStatus(isGames);
  return { since: answers.since, asking: answers.asking, injuriesSince: players.since, injuriesAsking: players.asking, gamesSince: games.since, gamesAsking: games.asking };
}

export function clearMemCache() {
  memCache.clear();
  scoresCache.clear();
  asks.clear();
  lineIsSlow = false;
  forgetStandIns();
}

// Refresh: ask Sleeper for everything again, but keep the old answers in case there is no connection.
export function askSleeperAgain() {
  askAgainAfter = Date.now();
}

// What a Refresh button does: everything again, and the list of players (5 MB, injuries) when it is older than 10 minutes, or when
// the screen has just said that it is too old (injuries: true).
export async function refreshFacts({ injuries = false } = {}) {
  askSleeperAgain();
  if (injuries || Date.now() - playersFetchedAt() > 10 * 60 * 1000) await getPlayers({ force: true }).catch(() => {});
}

// When Sleeper last answered for this league's rosters (0 = never).
export function rostersFetchedAt(leagueId) {
  return memCache.get(`${BASE}/league/${leagueId}/rosters`)?.ts || 0;
}

// Is the list of leagues in use Sleeper's own answer of this session, or the copy from the phone?
export const leaguesAreKept = (userId, season) => memCache.get(`${BASE}/user/${userId}/leagues/nfl/${season}`)?.kept === true;

// --- Game schedule (kick-offs, who has started) ---
// A different host from the rest and an undocumented list: any failure is "no data" (null), never an error into the
// screen that asked. { games, fetchedAt }: the old answer is kept (with its age) when a refresh fails.
const SCORES_BASE = 'https://api.sleeper.com/scores/nfl';
const SCORES_CACHE_MS = 2 * 60 * 1000;
const scoresCache = new Map(); // url -> { ts, data }

// The list must say it is for the week we asked about (the live payload carries week, season and season_type on every game).
export function isThisWeek(list, { type, season, week }) {
  return list.every((g) => g && typeof g === 'object' && Number(g.week) === Number(week) && String(g.season) === String(season) && g.season_type === type);
}

// When the kick-off list in use for that week was given by Sleeper (0 = none).
export const gamesFetchedAt = (req) => (req && scoresCache.get(`${SCORES_BASE}/${req.type}/${req.season}/${req.week}`)?.ts) || 0;

// Sleeper's own answer for that address, or null. The list is kept on the phone too: without a connection the kick-offs are still known.
function askScores(url) {
  if (asks.has(url)) return asks.get(url);
  const [type, season, week] = url.slice(SCORES_BASE.length + 1).split('/');
  let same = false;
  const promise = (async () => {
    if (offlineNow()) return null;
    const ts = Date.now();
    try {
      const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout?.(3000) });
      if (!res.ok) return null;
      const data = await res.json();
      if (!Array.isArray(data) || !data.length || !isThisWeek(data, { type, season, week })) return null;
      same = saysTheSame(url, scoresCache.get(url)?.data, data);
      scoresCache.set(url, { ts, data });
      writeKept(url, ts, data); // fire and forget
      return data;
    } catch {
      return null;
    }
  })();
  asks.set(url, promise);
  askStarted(url);
  promise.then((data) => { asks.delete(url); askEnded(url, !!data, same); });
  return promise;
}

export async function getWeekGames({ type, season, week } = {}) {
  if (!type || !season || !week) return null;
  const url = `${SCORES_BASE}/${type}/${season}/${week}`;
  const answer = (c) => (c ? { games: c.data, fetchedAt: c.ts } : null);
  const cached = scoresCache.get(url);
  if (cached && !cached.kept && cached.ts >= askAgainAfter && Date.now() - cached.ts < SCORES_CACHE_MS) return answer(cached);
  const asked = askScores(url);
  const copy = cached || await readKept(url);
  const usable = copy && isList(copy.data) && copy.data.length && isThisWeek(copy.data, { type, season, week });
  await (usable && Date.now() - askAgainAfter > REFRESH_PATIENCE_MS ? soon(asked) : asked);
  const now = scoresCache.get(url);
  if (now && !now.kept) { if (!usable || now.ts > copy.ts) return answer(now); }
  if (!usable) return null;
  scoresCache.set(url, { ts: copy.ts, data: copy.data, kept: true });
  useStandIn(url, copy.ts);
  return answer(copy);
}

// --- Endpoints ---

export async function getUser(username) {
  const trimmed = (username || '').trim(); // mobile keyboards add trailing spaces
  if (!trimmed) throw new ApiError('Please enter a username.');
  const data = await get(`/user/${encodeURIComponent(trimmed)}`, { allow404Null: true });
  if (!data || !data.user_id) throw new ApiError(`No Sleeper user named "${trimmed}".`);
  return data;
}

const notEmpty = (x) => isList(x) && x.length > 0;
const usableFor = (url) => (/\/(rosters|leagues\/nfl\/\d{4})$/.test(url) ? notEmpty : /\/users$/.test(url) ? isList : () => true); // for an address of which a copy is in use

// mustAsk: connecting an account, where the copy on the phone is no answer. An empty list where there were leagues before is no answer either.
export async function getLeagues(userId, season = SEASON_FALLBACK, { mustAsk = false } = {}) {
  const path = `/user/${userId}/leagues/nfl/${season}`, had = !mustAsk && (await readKept(BASE + path))?.data?.length > 0;
  return get(path, { usable: had ? notEmpty : isList, mustAsk });
}

export function getRosters(leagueId) {
  return get(`/league/${leagueId}/rosters`, { usable: notEmpty });
}

export function getLeagueUsers(leagueId) {
  return get(`/league/${leagueId}/users`, { usable: isList });
}

export function getMatchups(leagueId, week) {
  return get(`/league/${leagueId}/matchups/${week}`);
}

export function getTransactions(leagueId, week) {
  return get(`/league/${leagueId}/transactions/${week}`);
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

// NFL state with calendar fallback if the call fails. The copy on the phone counts only until the week turns: Sleeper moves on to the
// next week on Tuesday, so a copy from before the last Wednesday morning may name a week that is over, and the calendar knows better.
export async function getNflState() {
  try {
    const s = await get('/state/nfl', { cacheMs: 30 * 60 * 1000 });
    const entry = memCache.get(`${BASE}/state/nfl`);
    if (s && s.season && !(entry?.kept && entry.ts < lastWeekTurn())) return s;
  } catch { /* fall through to calendar fallback */ }
  return calendarFallbackState();
}

// The last Wednesday 12:00 UTC (early morning in America).
export function lastWeekTurn(now = Date.now()) {
  const d = new Date(now);
  d.setUTCHours(12, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 4) % 7));
  return d.getTime() > now ? d.getTime() - 7 * 24 * 60 * 60 * 1000 : d.getTime();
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

// A list older than a day is still shown at once, with its age, while the new one is on its way: 2.6 MB take 15 seconds on a weak
// connection. After a failed download the old list stays, and the next try waits: every screen asks, and each try can take a minute.
const PLAYERS_RETRY_MS = 10 * 60 * 1000;
const PLAYERS_URL = `${BASE}/players/nfl`;
let playersTriedAt = 0, triedInVain = false; // in vain: refused at once, which cost no data
const playersMayBeTried = () => triedInVain || Date.now() - playersTriedAt >= PLAYERS_RETRY_MS;

function downloadPlayers(old) {
  const shrunk = Date.now() - old?.fetchedAt < DOUBT_MS ? SHRUNK * count(old.data) : 0;
  const tried = playersTriedAt = Date.now();
  triedInVain = false;
  const list = ask(PLAYERS_URL, { cacheMs: 0, timeoutMs: 60000, usable: (x) => count(x) > shrunk,
    store: (data, ts) => { playersMem = { data, fetchedAt: ts }; idbSet('playerCache', playersMem); } }); // fire and forget
  list.catch((e) => { triedInVain = !!(e?.offline || e?.status) && Date.now() - tried < 3000; });
  return list;
}

// Read from the phone once, however many leagues ask at the same moment: each reading of this list keeps the screen busy for a third of a second.
let readingKept = null;
const keptPlayers = () => (readingKept ||= idbGet('playerCache').finally(() => { readingKept = null; }));

export async function getPlayers({ force = false, onProgress } = {}) {
  const old = playersMem || await keptPlayers();
  if (!playersMem && count(old?.data)) { playersMem = old; stamped(old.data, old.fetchedAt); }
  if (!force && count(old?.data)) {
    const age = Date.now() - playersMem.fetchedAt;
    if (age >= PLAYERS_CACHE_MS && Date.now() - playersTriedAt >= PLAYERS_RETRY_MS) {
      useStandIn(PLAYERS_URL, playersMem.fetchedAt);
      downloadPlayers(old).catch(() => {});
    }
    return playersMem.data;
  }
  if (onProgress) onProgress('Downloading NFL player database (~3MB)…');
  try {
    return await downloadPlayers(old);
  } catch (e) { // an old copy is better than none or half a new one; playersFetchedAt() tells its age
    if (!count(old?.data)) throw e;
    return old.data;
  }
}

export function playersFetchedAt() {
  return playersMem?.fetchedAt || 0;
}

export function getCachedPlayersSync() {
  return playersMem?.data || null;
}
