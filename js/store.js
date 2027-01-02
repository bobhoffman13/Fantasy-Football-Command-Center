// Central observable store.
//
// Design notes addressing prior-build pitfalls:
// - Nested maps (leagueTypes, assignments, thresholds, dues, lastSeen) are ALWAYS
//   updated through updateMap(), an immutable single-key add/update/delete. This makes
//   multi-league assignment additive by construction (assigning one league cannot wipe
//   siblings) and makes deletion unambiguous. (Pitfall #1)
// - Subscriptions are CHANNEL-SCOPED: a poll result that touches the 'activity' channel
//   never notifies 'settings' subscribers, so unrelated screens don't re-render. (#4)
// - Settings persist to localStorage; ranking profiles + player cache live in IndexedDB.

import { idbGet, idbSet, idbClearAll } from './lib/idb.js';
import { mergeWeeklySet, weeklySetUpdatedAt } from './lib/weekly.js';
import { inferDefense } from './lib/csv.js';
import { lineupWeek } from './lib/lineup.js';
import { SEASON_FALLBACK, SNOOZE_DAYS, SNOOZE_LIMIT, SNOOZE_FORGET_DAYS } from './data/constants.js';

const SETTINGS_KEY = 'ffcc:settings';
const PROFILES_IDB_KEY = 'profiles';
const WEEKLY_IDB_KEY = 'weeklyRankings';

function defaultSettings() {
  return {
    username: '',
    userId: '',
    season: SEASON_FALLBACK,
    leagueTypes: {},      // leagueId -> 'dynasty' | 'redraft'
    commishFlags: {},     // leagueId -> true
    assignments: {},      // leagueId -> profileId
    thresholds: {},       // leagueId -> number (waiver alert rank)
    riskMode: 'warn',     // 'start' | 'warn' | 'sit'
    globalLeagueId: '',   // the app-wide "active league" driving every league page
    lastLeagueByView: {}, // viewId -> leagueId
    notifCreds: { pushoverToken: '', pushoverUser: '' },
    duesByLeague: {},     // leagueId -> { amount, paid: { userId: bool } }
    lastSeen: {},         // leagueId -> timestamp
    legacyRankings: { dynasty: null, redraft: null }, // { rows, uploadedAt }
    interestPlayers: [],  // Sleeper player IDs to watch (availability + trade targets)
    forSale: [],          // your player IDs flagged willing-to-sell (prioritized in trade recs)
    snoozes: {},          // leagueId -> { actionKey: { n, until } } for the Home action plan
    marks: {},            // playerId -> { out, at, week }: "out" or "plays", said by the owner before Sleeper's list does
    weeklyDefaultId: '',  // weekly ranking set applied to every league by default
    weeklyAssignments: {}, // leagueId -> setId, or WEEKLY_NONE to opt one league out
    tiebreakers: {},      // leagueId -> 'h2h' | 'pa' (absent = points-for default)
    divisionModes: {},    // leagueId -> 'in' | 'none' (absent = division winners take top seeds)
    autoRankings: { repo: '', applied: {}, held: {}, weeklySetId: '', dynastyProfileId: '', lastCheck: 0, lastResult: null, manifest: null, info: {} }, // see js/rankingsync.js (token stored separately)
  };
}

const state = {
  settings: defaultSettings(),
  profiles: [],            // [{ id, name, type, rows, uploadedAt }]
  weeklySets: [],          // [{ id, name, files: [{ id, label, week, rows, uploadedAt }] }]
  session: {
    leagues: [],           // raw Sleeper league objects
    nflState: null,
    online: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
  },
  activity: { items: [], unseen: 0, lastPoll: 0 },
};

// --- channel pub/sub ---
const listeners = new Map(); // channel -> Set<fn>

function emit(...channels) {
  for (const ch of channels) {
    const set = listeners.get(ch);
    if (set) for (const fn of set) fn(state);
  }
}

export function subscribe(channels, fn) {
  const arr = Array.isArray(channels) ? channels : [channels];
  for (const ch of arr) {
    if (!listeners.has(ch)) listeners.set(ch, new Set());
    listeners.get(ch).add(fn);
  }
  return () => {
    for (const ch of arr) listeners.get(ch)?.delete(fn);
  };
}

export function getState() {
  return state;
}

// --- settings ---

function persistSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
  } catch { /* storage may be full or blocked; app still works in-memory */ }
}

export function setSettings(patch) {
  state.settings = { ...state.settings, ...patch };
  persistSettings();
  // Also emit each changed top-level key as its own channel, so a listener that only
  // cares about e.g. 'legacyRankings' isn't woken by unrelated settings writes.
  emit('settings', ...Object.keys(patch));
}

// Immutable single-key update of a nested settings map.
// value === undefined deletes the key. This is the ONLY way to mutate these maps.
export function updateMap(mapName, key, value) {
  const current = state.settings[mapName] || {};
  const next = { ...current };
  if (value === undefined) delete next[key];
  else next[key] = value;
  state.settings = { ...state.settings, [mapName]: next };
  persistSettings();
  // Also emit the map's own name as a channel (see setSettings above).
  emit('settings', mapName);
}

// --- global active league ---

// The single league all league-scoped pages open for. Falls back to the first
// available league if the stored id is missing or no longer valid.
export function getActiveLeagueId() {
  const leagues = state.session.leagues || [];
  if (!leagues.length) return null;
  const g = state.settings.globalLeagueId;
  return leagues.some((l) => l.league_id === g) ? g : leagues[0].league_id;
}

export function setGlobalLeague(id) {
  state.settings = { ...state.settings, globalLeagueId: id };
  persistSettings();
  emit('globalLeague'); // league pages re-render on this channel
}

// --- targets list (watched players) ---
// Persisted under the legacy `interestPlayers` key so existing saved lists (and the
// already-deployed alert companion's config schema) keep working after the UI rename.

export function getTargets() {
  return state.settings.interestPlayers || [];
}

export function addTarget(id) {
  const cur = state.settings.interestPlayers || [];
  if (cur.includes(id)) return;
  state.settings = { ...state.settings, interestPlayers: [...cur, id] };
  persistSettings();
  emit('settings', 'targets');
}

export function removeTarget(id) {
  const cur = state.settings.interestPlayers || [];
  state.settings = { ...state.settings, interestPlayers: cur.filter((x) => x !== id) };
  persistSettings();
  emit('settings', 'targets');
}

// --- trade block (your players you're willing to sell) ---
// Flagged players are prioritized (not required) when recommending the package you'd
// give up in a trade.

export function getForSale() {
  return state.settings.forSale || [];
}

export function isForSale(id) {
  return (state.settings.forSale || []).includes(id);
}

export function toggleForSale(id) {
  const cur = state.settings.forSale || [];
  const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
  state.settings = { ...state.settings, forSale: next };
  persistSettings();
  emit('settings', 'forSale');
}

// --- action-plan snoozes ---
// A Home action plan recommendation can be dismissed with an X. That doesn't delete it
// — it hides it for a week. Snooze the same recommendation SNOOZE_LIMIT times and it's
// gone for good, on the theory that saying no three times is a real answer.
//
// Stored per league and keyed by the action's stable identity (e.g. "sell:4034"), so a
// snooze survives the plan being recomputed and follows the specific recommendation
// rather than a list position.

const DAY_MS = 24 * 60 * 60 * 1000;

function snoozeMapFor(leagueId) {
  return (state.settings.snoozes || {})[leagueId] || {};
}

export function getSnoozeState(leagueId, key, now = Date.now()) {
  const entry = snoozeMapFor(leagueId)[key];
  if (!entry) return { n: 0, until: 0, dismissed: false, active: false };
  const dismissed = entry.n >= SNOOZE_LIMIT && !key.startsWith('slot:'); // an empty starting slot always comes back
  return { n: entry.n, until: entry.until, dismissed, active: dismissed || entry.until > now };
}

export function isActionSnoozed(leagueId, key, now = Date.now()) {
  return getSnoozeState(leagueId, key, now).active;
}

// Bump a recommendation's snooze count. Returns the resulting state so the caller can
// tell the user whether it was hidden for a week or retired permanently.
export function snoozeAction(leagueId, key, now = Date.now()) {
  const current = snoozeMapFor(leagueId);
  const n = Math.min(SNOOZE_LIMIT, (current[key]?.n || 0) + 1);
  const next = { ...current, [key]: { n, until: now + SNOOZE_DAYS * DAY_MS } };
  updateMap('snoozes', leagueId, next);
  return getSnoozeState(leagueId, key, now);
}

// Undo the most recent snooze of a recommendation (powers the "Undo" toast).
export function unsnoozeAction(leagueId, key) {
  const current = snoozeMapFor(leagueId);
  const entry = current[key];
  if (!entry) return;
  const next = { ...current };
  if (entry.n <= 1) delete next[key];
  else next[key] = { n: entry.n - 1, until: 0 };
  updateMap('snoozes', leagueId, Object.keys(next).length ? next : undefined);
}

export function clearSnoozes(leagueId) {
  updateMap('snoozes', leagueId, undefined);
}

// Count of recommendations currently hidden in a league, for the "N hidden" affordance.
export function snoozedCount(leagueId, now = Date.now()) {
  return Object.keys(snoozeMapFor(leagueId)).filter((k) => isActionSnoozed(leagueId, k, now)).length;
}

// Drop expired, un-dismissed snoozes that nobody has seen in a long time so the stored
// settings blob can't grow without bound. Called once on load.
function pruneSnoozes(now = Date.now()) {
  const all = state.settings.snoozes || {};
  const next = {};
  let changed = false;
  for (const [leagueId, entries] of Object.entries(all)) {
    const kept = {};
    for (const [key, e] of Object.entries(entries || {})) {
      const stale = e.n < SNOOZE_LIMIT && e.until && now - e.until > SNOOZE_FORGET_DAYS * DAY_MS;
      if (stale) { changed = true; continue; }
      kept[key] = e;
    }
    if (Object.keys(kept).length) next[leagueId] = kept;
    else if (Object.keys(entries || {}).length) changed = true;
  }
  if (changed) {
    state.settings = { ...state.settings, snoozes: next };
    persistSettings();
  }
}

// --- what the owner knows before Sleeper's list does ---
// "He is out", "he plays": said once, it counts in every league, for this week's lineup only. An Out from Sleeper always wins
// (lib/advice.js). `week` comes from weekOf(), so that a mark never reaches into the next week or season.

const MARK_DAYS = 8;
const markCounts = (m, week, now) => !!m && typeof m === 'object' && typeof m.out === 'boolean' && m.at <= now && now - m.at < MARK_DAYS * DAY_MS && (week == null || m.week === week);
export const weekOf = (nflState) => (nflState?.season_type === 'regular' ? `${nflState.season}-${lineupWeek(nflState)}` : null);

export function markPlayer(playerId, out, now = Date.now()) {
  updateMap('marks', playerId, { out, at: now, week: weekOf(state.session.nflState) });
}
export const unmarkPlayer = (playerId) => updateMap('marks', playerId, undefined);

// Map playerId -> { out, at }, or null when nothing was said for this week.
export function currentMarks(now = Date.now()) {
  const week = weekOf(state.session.nflState);
  if (!week) return null;
  const list = Object.entries(state.settings.marks || {}).filter(([, m]) => markCounts(m, week, now));
  return list.length ? new Map(list) : null;
}
function pruneMarks(now = Date.now()) {
  const all = Object.entries(state.settings.marks || {}), kept = all.filter(([, m]) => markCounts(m, null, now));
  if (kept.length === all.length) return;
  state.settings = { ...state.settings, marks: Object.fromEntries(kept) };
  persistSettings();
}

// --- profiles (IndexedDB-backed) ---

// The app goes on without storage, but it says so (js/main.js shows it on every screen).
export const NOT_SAVED = 'Not saved: the storage on this device is full or blocked. Your rankings will be gone after a restart.';

const unsaved = new Set(); // lists that did not reach the disk: one that fits must not hide one that does not
// Lists that could not be READ at start. Writing one would replace what is stored with what this session happens to hold,
// so first read again; what is stored and not held here is kept (by id). Until a read works, nothing is written.
const unread = new Set();
// Rankings sync (js/rankingsync.js) keeps ONE automatic profile and ONE automatic weekly set. If it ran while the stored
// list could not be read, it made a second one; after the merge there are two. Keep the first (the stored one: it is the one
// leagues are assigned to), carry the newest data over, and point every setting at the survivor.
// Only what the sync itself creates (js/rankingsync.js): its exact names, or the ids it remembers. A list the owner made
// and named "... (automatic)" is theirs and is never merged or removed.
const AUTO_NAMES = { [PROFILES_IDB_KEY]: 'PlayerProfiler Dynasty (automatic)', [WEEKLY_IDB_KEY]: 'PlayerProfiler (automatic)' };
const isAutomatic = (x, key) => x?.name === AUTO_NAMES[key]
  || (x?.id != null && [state.settings.autoRankings?.dynastyProfileId, state.settings.autoRankings?.weeklySetId].includes(x.id));

// Positions a weekly file covers: its rows, or its label ("RB/WR/TE") when the rows say nothing.
const filePositions = (f) => {
  const fromRows = new Set((f.rows || []).map((r) => String(r.pos || '').toUpperCase()).filter(Boolean));
  if (fromRows.size) return fromRows;
  return new Set(String(f.label || '').toUpperCase().split('/').filter((p) => /^[A-Z]{1,3}$/.test(p)));
};
// Newest first: an older file is dropped once newer files cover every position it holds (or carry its label).
function newestFiles(all) {
  const kept = [], covered = new Set();
  for (const f of [...all].sort((a, b) => (b.uploadedAt || 0) - (a.uploadedAt || 0))) {
    const pos = [...filePositions(f)];
    if (kept.some((k) => k.label === f.label) || (pos.length && pos.every((p) => covered.has(p)))) continue;
    kept.push(f);
    pos.forEach((p) => covered.add(p));
  }
  return kept;
}
function mergeAutomatic(list, key) {
  const weekly = key === WEEKLY_IDB_KEY;
  const autos = list.filter((x) => isAutomatic(x, key) && (weekly || x.type === 'dynasty'));
  if (autos.length < 2) return list;
  const keep = autos[0], dropped = autos.slice(1);
  const survivor = weekly
    ? { ...keep, files: newestFiles(autos.flatMap((x) => x.files || [])).sort((a, b) => (a.uploadedAt || 0) - (b.uploadedAt || 0)) }
    : autos.reduce((a, b) => ((b.uploadedAt || 0) > (a.uploadedAt || 0) ? { ...keep, rows: b.rows, uploadedAt: b.uploadedAt } : a), keep);
  const gone = new Set(dropped.map((x) => x.id));
  const point = (id) => (gone.has(id) ? keep.id : id);
  const pointAll = (m) => Object.fromEntries(Object.entries(m || {}).map(([k, v]) => [k, point(v)]));
  const st = state.settings, auto = { ...st.autoRankings };
  const patch = weekly
    ? { autoRankings: { ...auto, weeklySetId: point(auto.weeklySetId) }, weeklyDefaultId: point(st.weeklyDefaultId), weeklyAssignments: pointAll(st.weeklyAssignments) }
    : { autoRankings: { ...auto, dynastyProfileId: point(auto.dynastyProfileId) }, assignments: pointAll(st.assignments) };
  state.settings = { ...st, ...patch };
  persistSettings();
  emit('settings');
  return list.filter((x) => !gone.has(x.id)).map((x) => (x === keep ? survivor : x));
}
async function persist(key, value) {
  if (unread.has(key)) {
    let stored;
    try { stored = await idbGet(key, { strict: true }); } catch { unsaved.add(key); setSession({ notSaved: true }); return; }
    unread.delete(key);
    if (Array.isArray(stored)) {
      const held = new Set(value.map((x) => x?.id));
      value = mergeAutomatic([...stored.filter((x) => !held.has(x?.id)), ...value], key);
      if (key === PROFILES_IDB_KEY) { state.profiles = value; emit('profiles'); } else if (key === WEEKLY_IDB_KEY) { state.weeklySets = value; emit('weekly'); }
    }
  }
  if (await idbSet(key, value)) unsaved.delete(key); else unsaved.add(key);
  setSession({ notSaved: unsaved.size > 0 });
}
const persistProfiles = () => persist(PROFILES_IDB_KEY, state.profiles);

// Your own choice first, then Sleeper's (0 redraft, 1 keeper, 2 dynasty), then the league's name.
export function leagueTypeOf(leagueId) {
  const own = state.settings.leagueTypes[leagueId];
  if (own) return own;
  const league = state.session.leagues.find((l) => l.league_id === leagueId);
  const type = league?.settings?.type;
  if (type != null) return Number(type) === 0 ? 'redraft' : 'dynasty';
  return /(dynasty|keeper)/i.test(league?.name || '') ? 'dynasty' : 'redraft';
}

export function getProfiles() {
  return state.profiles;
}

export function getProfileById(id) {
  return state.profiles.find((p) => p.id === id) || null;
}

export async function addProfile({ name, type, rows, uploadedAt = Date.now() }) {
  const profile = { id: `p_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, name, type, rows, uploadedAt };
  state.profiles = [...state.profiles, profile];
  await persistProfiles();
  emit('profiles');
  return profile;
}

export async function updateProfile(id, patch) {
  state.profiles = state.profiles.map((p) => (p.id === id ? { ...p, ...patch } : p));
  await persistProfiles();
  emit('profiles');
}

export async function deleteProfile(id) {
  state.profiles = state.profiles.filter((p) => p.id !== id);
  // Also clear any league assignments pointing at it (additive, key-by-key).
  const next = { ...state.settings.assignments };
  let changed = false;
  for (const [lid, pid] of Object.entries(next)) {
    if (pid === id) { delete next[lid]; changed = true; }
  }
  if (changed) {
    state.settings = { ...state.settings, assignments: next };
    persistSettings();
    emit('settings');
  }
  await persistProfiles();
  emit('profiles');
}

// --- weekly ranking sets (IndexedDB-backed) ---
//
// Deliberately a SEPARATE store from ranking profiles. Profiles are assigned per
// league and feed Free Agents, Trade Finder, Draft, Targets and the Home action
// plan; weekly rankings must only ever reach the Lineup tab. Keeping them in their
// own store makes that true by construction instead of by filtering in six views.
//
// A set is a bundle of files, because weekly rankings are published split by
// position group (a flex file and a quarterback file). See lib/weekly.js.

// Sentinel assignment meaning "this league ignores weekly rankings entirely".
export const WEEKLY_NONE = 'none';

const persistWeeklySets = () => persist(WEEKLY_IDB_KEY, state.weeklySets);

export function getWeeklySets() {
  return state.weeklySets;
}

export function getWeeklySetById(id) {
  return state.weeklySets.find((s) => s.id === id) || null;
}

function newId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

// file: { label, rows, week }
export async function addWeeklySet({ name, file }) {
  const set = {
    id: newId('w'),
    name,
    files: file ? [{ id: newId('f'), label: file.label, week: file.week ?? null, rows: file.rows, uploadedAt: Date.now() }] : [],
  };
  state.weeklySets = [...state.weeklySets, set];
  // The first set created becomes the default, so the common case needs no extra tap.
  if (!state.settings.weeklyDefaultId) {
    state.settings = { ...state.settings, weeklyDefaultId: set.id };
    persistSettings();
    emit('settings');
  }
  await persistWeeklySets();
  emit('weekly');
  return set;
}

// Add or replace a file within a set. A file with the same label replaces the
// previous one, so re-uploading this week's flex file updates it in place.
// A stored file's label as it would be computed today — files uploaded before defenses
// were recognized were labelled by filename, and should still be replaced by next
// week's "DEF" upload rather than linger as a stale second copy.
function effectiveLabel(f) {
  const positions = [...new Set((f.rows || []).map((r) => inferDefense({ ...r }).pos).filter(Boolean))].sort();
  return positions.length ? positions.join('/') : f.label;
}

export async function addWeeklyFile(setId, { label, rows, week, uploadedAt = Date.now() }) {
  const entry = { id: newId('f'), label, week: week ?? null, rows, uploadedAt };
  state.weeklySets = state.weeklySets.map((s) => {
    if (s.id !== setId) return s;
    const kept = (s.files || []).filter((f) => f.label !== label && effectiveLabel(f) !== label);
    return { ...s, files: [...kept, entry] };
  });
  await persistWeeklySets();
  emit('weekly');
  return entry;
}

export async function removeWeeklyFile(setId, fileId) {
  state.weeklySets = state.weeklySets.map((s) => (
    s.id === setId ? { ...s, files: (s.files || []).filter((f) => f.id !== fileId) } : s
  ));
  await persistWeeklySets();
  emit('weekly');
}

export async function renameWeeklySet(setId, name) {
  state.weeklySets = state.weeklySets.map((s) => (s.id === setId ? { ...s, name } : s));
  await persistWeeklySets();
  emit('weekly');
}

export async function deleteWeeklySet(id) {
  state.weeklySets = state.weeklySets.filter((s) => s.id !== id);
  // Clear the default and any league assignments pointing at it, key by key.
  let settings = state.settings;
  if (settings.weeklyDefaultId === id) settings = { ...settings, weeklyDefaultId: '' };
  const next = { ...settings.weeklyAssignments };
  let changed = false;
  for (const [lid, sid] of Object.entries(next)) {
    if (sid === id) { delete next[lid]; changed = true; }
  }
  if (changed) settings = { ...settings, weeklyAssignments: next };
  if (settings !== state.settings) {
    state.settings = settings;
    persistSettings();
    emit('settings');
  }
  await persistWeeklySets();
  emit('weekly');
}

export function setWeeklyDefault(id) {
  state.settings = { ...state.settings, weeklyDefaultId: id || '' };
  persistSettings();
  emit('settings', 'weekly');
}

// Resolve which weekly set drives a league's lineup: an explicit per-league
// assignment wins, then the app-wide default. Returns null when weekly rankings
// shouldn't apply, in which case the Lineup tab behaves exactly as it did before.
export function resolveWeeklyForLeague(leagueId) {
  const s = state.settings;
  const assigned = (s.weeklyAssignments || {})[leagueId];
  if (assigned === WEEKLY_NONE) return null;
  const id = assigned || s.weeklyDefaultId;
  // Sets live in IndexedDB but the default pointer lives in localStorage, so the two
  // can drift apart if one store is cleared without the other. With exactly one set
  // there is no ambiguity about what was meant, so use it rather than silently
  // dropping back to season rankings.
  const set = getWeeklySetById(id) || (!id && state.weeklySets.length === 1 ? state.weeklySets[0] : null);
  if (!set || !(set.files || []).length) return null;
  const merged = mergeWeeklySet(set);
  if (!merged.rows.length) return null;
  return {
    set,
    name: set.name,
    source: assigned ? 'league' : 'default',
    uploadedAt: weeklySetUpdatedAt(set),
    ...merged,
  };
}

// --- session (ephemeral) ---

export function setSession(patch) {
  state.session = { ...state.session, ...patch };
  // Emit the specific channels that changed so listeners stay scoped.
  emit(...Object.keys(patch));
  emit('session');
}

// --- activity (isolated channel) ---

export function setActivity(items, unseen) {
  state.activity = { items, unseen, lastPoll: Date.now() };
  emit('activity');
}

export function markActivitySeen() {
  // Record last-seen per league and zero the badge.
  const now = Date.now();
  const lastSeen = { ...state.settings.lastSeen };
  for (const l of state.session.leagues) lastSeen[l.league_id] = now;
  state.settings = { ...state.settings, lastSeen };
  persistSettings();
  state.activity = { ...state.activity, unseen: 0 };
  emit('activity');
  emit('settings');
}

// --- boot / load ---

// Settings of the wrong kind (a damaged backup) would crash Home and Setup at every start.
function checkedSettings(saved) {
  const kind = (v) => (Array.isArray(v) ? 'list' : v === null ? 'nothing' : typeof v);
  const defaults = defaultSettings(), good = { ...saved }, bad = [];
  for (const [key, value] of Object.entries(defaults)) {
    if (good[key] == null) delete good[key]; // empty means the default
    else if (value !== null && kind(good[key]) !== kind(value)) { bad.push(key); delete good[key]; }
  }
  // Kept without a default on purpose (rollover.js: "never set" means the first run), so checked here.
  const id = (v) => typeof v === 'string' || typeof v === 'number';
  if (good.inheritedLeagues != null && !(Array.isArray(good.inheritedLeagues) && good.inheritedLeagues.every(id))) { bad.push('inheritedLeagues'); delete good.inheritedLeagues; }
  if (good.hadLeagues != null && !id(good.hadLeagues)) { bad.push('hadLeagues'); delete good.hadLeagues; }
  return { good, bad };
}

export async function loadPersisted() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) state.settings = { ...defaultSettings(), ...checkedSettings(JSON.parse(raw)).good };
  } catch { /* ignore corrupt settings */ }
  for (const [key, set] of [[PROFILES_IDB_KEY, (v) => { state.profiles = v; }], [WEEKLY_IDB_KEY, (v) => { state.weeklySets = v; }]]) {
    try {
      const v = await idbGet(key, { strict: true });
      if (Array.isArray(v)) set(v);
    } catch { unread.add(key); }   // not "nothing saved": see persist()
  }
  pruneSnoozes();
  pruneMarks();
}

// --- full wipe (Setup -> Clear all data) ---
// Must clear EVERYTHING: localStorage settings + ALL IndexedDB (profiles, player cache,
// dues live in settings/localStorage). (Pitfall #7)
export async function clearAllData() {
  try { localStorage.removeItem(SETTINGS_KEY); } catch { /* ignore */ }
  try { localStorage.clear(); } catch { /* ignore */ }
  try { sessionStorage.clear(); } catch { /* ignore */ }
  await idbClearAll();
  unread.clear();                     // a wipe is meant: nothing stored to keep
  state.settings = defaultSettings();
  state.profiles = [];
  state.weeklySets = [];
  state.session = { leagues: [], nflState: state.session.nflState, online: state.session.online };
  state.activity = { items: [], unseen: 0, lastPoll: 0 };
  emit('settings', 'profiles', 'weekly', 'session', 'activity', 'leagues');
}

// --- backup / restore ---
// A portable snapshot of everything the user configured: settings (account, league
// config, thresholds, dues, targets, credentials) + ranking profiles. The big player
// cache is intentionally excluded — it's just re-downloaded from Sleeper.
export function exportBackup() {
  return {
    app: 'ffcc',
    kind: 'backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    // Keys stay on this phone: a backup file travels (mail, cloud folders), keys must not. Type them again on a new phone.
    settings: { ...state.settings, notifCreds: { pushoverToken: '', pushoverUser: '' } },
    profiles: state.profiles,
    weeklySets: state.weeklySets,
  };
}

// Restore from a parsed backup object. Overwrites current settings + profiles. Settings
// are merged onto defaults so older/newer backups still get every expected key.
export async function importBackup(data) {
  if (!data || data.app !== 'ffcc' || !data.settings || typeof data.settings !== 'object') {
    throw new Error('That doesn’t look like an FFCC backup file.');
  }
  if (Number(data.version || 1) > 1) throw new Error('This backup was made by a newer version of the app.');
  const { good, bad } = checkedSettings(data.settings);
  const lists = [...(data.profiles || []), ...(data.weeklySets || []).flatMap((s) => s?.files || [null])];
  if (bad.length || lists.some((l) => !Array.isArray(l?.rows))) throw new Error('This backup file is damaged. Nothing was changed.');
  const keys = state.settings?.notifCreds;
  state.settings = { ...defaultSettings(), ...good };
  // A backup made before keys were left out may still hold them; a newer one holds none, and must not wipe this phone's.
  if (!good.notifCreds?.pushoverToken && !good.notifCreds?.pushoverUser && keys) state.settings.notifCreds = keys;
  unread.clear();                     // a restore replaces the lists on purpose
  // What this phone has downloaded is not in the file: ask again.
  state.settings.autoRankings = { ...state.settings.autoRankings, applied: {}, held: {}, lastCheck: 0, lastResult: null, manifest: null, info: {} };
  persistSettings();
  state.profiles = Array.isArray(data.profiles) ? data.profiles : [];
  await persistProfiles();
  // Backups predating weekly rankings simply have no sets to restore.
  state.weeklySets = Array.isArray(data.weeklySets) ? data.weeklySets : [];
  await persistWeeklySets();
  emit('settings', 'profiles', 'weekly', 'targets');
}

// Ask the browser to keep our storage durable (resists eviction, esp. on iOS Safari).
// Best-effort: returns whether storage is now persisted. Never throws.
export async function requestPersistentStorage() {
  try {
    if (!navigator.storage?.persist) return false;
    if (navigator.storage.persisted && await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

// Resolve the ranking lookup source for a league: assigned profile, else legacy by type.
export function resolveRankingForLeague(leagueId) {
  const s = state.settings;
  const profileId = s.assignments[leagueId];
  if (profileId) {
    const p = getProfileById(profileId);
    if (p) return { source: 'profile', id: p.id, name: p.name, type: p.type, rows: p.rows, uploadedAt: p.uploadedAt };
  }
  const type = leagueTypeOf(leagueId);
  const legacy = s.legacyRankings[type];
  if (legacy && legacy.rows) {
    return { source: 'legacy', name: `Legacy ${type}`, type, rows: legacy.rows, uploadedAt: legacy.uploadedAt };
  }
  return null;
}
