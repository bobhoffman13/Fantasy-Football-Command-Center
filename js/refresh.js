// "Refresh rankings" from the phone: asks the PC's refresh service (tools/rankings-fetch/service.mjs, reached over
// the owner's private Tailscale network), follows the job, then syncs the phone from the private repo as always.
//
// The request is kept until it has ended, so closing the app does not lose it. The same id is sent again after a
// reload: the PC knows it and does not start twice. The address and the request live outside settings (not in backups).

import { getState, resolveRankingForLeague, resolveWeeklyForLeague } from './store.js';
import { syncRankings, syncConfigured, changesOf } from './rankingsync.js';
import { getPlayers, getRosters } from './api/sleeper.js';
import { buildRankingLookup } from './lib/match.js';
import { mergeWeeklySet } from './lib/weekly.js';
import { SCOPES, FINAL, EXPIRES_MS, KEPT, LOST, cleanUrl, diagnose, phaseOf, missingOnPhone, changedPaths, summary } from './lib/refreshflow.js';

const URL_KEY = 'ffcc:refreshUrl', JOB_KEY = 'ffcc:refreshJob';
export const TIMING = { ask: 10000, probe: 4000, poll: 2000, lost: 6, syncTries: 8, syncWait: 5000 }; // ms and counts; tests shorten them

const load = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const store = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* works without, but not across a restart */ } };

export const getRefreshUrl = () => cleanUrl(load(URL_KEY)) || '';
export const setRefreshUrl = (url) => store(URL_KEY, url || null);
export const refreshReady = () => !!getRefreshUrl() && syncConfigured();

let current = load(JOB_KEY); // { id, jobId, scope, startedAt, before, phase, message, endedAt }
let running = null;
const listeners = new Set();
export const refreshState = () => current;
export const isRefreshing = () => !!current && !FINAL.has(current.phase);
export function onRefresh(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function set(patch) {
  current = { ...current, ...patch };
  if (FINAL.has(current.phase)) current.endedAt = Date.now();
  store(JOB_KEY, current);
  for (const fn of [...listeners]) { try { fn(current); } catch (e) { console.warn('refresh listener', e); } }
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
class Refused extends Error {}

// An answer from the PC, or null when it could not be reached. A refusal is an answer (Refused, with the PC's words).
async function call(path, body) {
  let res, data;
  try {
    res = await fetch(getRefreshUrl() + path, { signal: AbortSignal.timeout(TIMING.ask), cache: 'no-store',
      ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    data = await res.json();
  } catch { return null; }
  if (res.ok && data?.job) return data.job;
  if (res.status >= 502 && res.status <= 504) return null; // Tailscale answers, the service behind it does not
  if (data?.error === 'unknown_job') throw new Refused(`The PC no longer knows this refresh. ${KEPT}`);
  throw new Refused(data?.message || 'The PC refused the request. Check that this phone is signed in to Tailscale as you.');
}

// Is the PC there, and what does it say? Only a question: starts no download and uses up no refresh. The answer is for diagnose().
// url: also one that is typed in but not saved yet.
export async function checkConnection(url = getRefreshUrl()) {
  if (navigator.onLine === false) return { reach: 'offline' };
  const get = (ms, o) => fetch(`${url}/v1/status`, { signal: AbortSignal.timeout(ms), cache: 'no-store', ...o });
  let res;
  try { res = await get(TIMING.ask); } catch (e) {
    if (e?.name === 'TimeoutError') return { reach: 'none', slow: true };
    // The browser does not say why. An answer it may not show us (Tailscale's own error page when the service is
    // stopped) still counts as an answer when nothing is asked to be shown.
    try { await get(TIMING.probe, { mode: 'no-cors' }); return { reach: 'silent' }; } catch { return { reach: 'none', slow: false }; }
  }
  if (res.status === 403) return { reach: 'refused' };
  const status = res.ok ? await res.json().catch(() => null) : null;
  return status?.ok === true ? { reach: 'ok', status } : { reach: 'silent' };
}
async function whyNot() {
  const d = diagnose(await checkConnection());
  return `${d.ready ? 'The request did not get through, but the PC answers now. Try again: it never downloads twice.' : d.advice} ${KEPT}`;
}

// Start one, or join the one that is running. scope: 'dynasty' | 'weekly' | 'all'.
export function startRefresh(scope) {
  if (running) return running;
  current = { id: crypto.randomUUID(), scope, startedAt: Date.now(), before: { ...(getState().settings.autoRankings?.applied || {}) } };
  return go();
}
// After the app was closed or reloaded in the middle of one.
export function resumeRefresh() {
  if (running || !isRefreshing()) return running;
  return go();
}
function go() {
  running = follow().catch((e) => giveUp({ phase: 'failed', message: e instanceof Refused ? e.message : `The refresh failed on this phone. ${KEPT}` })).finally(() => { running = null; });
  return running;
}

// The end without a result. The PC may have published all the same, and the normal sync was left out for this refresh.
async function giveUp(end) {
  try { await syncRankings(); } catch { /* the message below says what matters */ }
  set(end);
}

async function follow() {
  const expired = () => Date.now() - current.startedAt > EXPIRES_MS;
  if (!refreshReady()) return set({ phase: 'failed', message: 'Refreshing is not set up on this phone.' });
  if (!current.jobId && expired()) return giveUp({ phase: 'failed', message: `The request is too old and was given up. ${KEPT}` });

  let job = null;
  if (!current.jobId) {
    set({ phase: 'requesting', message: '' });
    const ask = { scope: current.scope, id: current.id };
    job = await call('/v1/refresh', ask) || await call('/v1/refresh', ask); // same id: asking twice starts one
    if (!job) return giveUp({ phase: 'unavailable', message: await whyNot() });
    if (phaseOf(job)) set({ jobId: job.id, scope: SCOPES[job.scope] ? job.scope : current.scope }); // another one may have been running already: follow that, with what it covers
  }
  let silent = 0;
  while (!job || phaseOf(job)) {
    if (job) { set({ phase: phaseOf(job) }); await wait(TIMING.poll); }
    job = await call(`/v1/jobs/${current.jobId}`);
    // Too old is decided only after asking: the app may have been closed for an hour while the PC finished long ago.
    if (job) {
      silent = 0;
      if (phaseOf(job) && expired()) return giveUp({ phase: 'failed', message: `The refresh took too long and was given up. ${KEPT}` });
    } else if (++silent >= TIMING.lost || expired()) return giveUp({ phase: 'unavailable', message: LOST });
    else await wait(TIMING.poll);
  }
  if (job.state === 'unavailable') return giveUp({ phase: 'unavailable', message: `${job.message || 'The PC cannot refresh now.'} ${KEPT}` });

  // The PC is finished, also when only some files worked: fetch what it published.
  set({ phase: 'syncing' });
  const only = current.scope === 'all' ? null : current.scope;
  let why = null;
  for (let i = 0; i < TIMING.syncTries; i++) {
    if (i) await wait(TIMING.syncWait);
    const r = await syncRankings({ force: true, only });
    why = missingOnPhone(job, getState().settings.autoRankings) || (r.error ? r.message : null);
    if (!why || job.state === 'failed' || r.onlyHeld) break;
  }
  if (job.state === 'failed') {
    const some = changedPaths(current.scope, current.before, getState().settings.autoRankings?.applied || {}).length;
    return set({ phase: 'failed', message: `${job.message || `The download on the PC failed. ${KEPT}`}${some ? ' The other new files are on this phone.' : ''}` });
  }
  if (why) return set({ phase: 'failed', message: `The PC is finished, but this phone could not sync: ${why} “Sync phone” in Setup tries again.` });

  const paths = changedPaths(current.scope, current.before, getState().settings.autoRankings.applied);
  if (!paths.length) return set({ phase: 'nochange', message: job.state === 'recent' ? `${job.message} Your rankings are the newest it found.` : 'The PC checked PlayerProfiler just now. The rankings are the same as before.' });
  set({ phase: 'recalculating' });
  const changes = paths.map(changesOf).filter(Boolean);
  const mine = await onMyTeams(changes);
  set({ phase: 'complete', message: summary(changes, mine) });
}

// How many players on the owner's rosters have a changed rank, value or projection in the list their league uses.
async function onMyTeams(changes) {
  if (!changes.length) return null;
  try {
    const { settings, session } = getState(), players = await getPlayers();
    const hit = new Set(); let leagues = 0;
    await Promise.all(session.leagues.map(async (l) => {
      const mine = (await getRosters(l.league_id)).find((r) => r.owner_id === settings.userId || (r.co_owners || []).includes(settings.userId));
      const lists = [resolveRankingForLeague(l.league_id)?.rows, (() => { const w = resolveWeeklyForLeague(l.league_id); return w && mergeWeeklySet(w.set).rows; })()].filter(Boolean);
      const found = new Set();
      for (const rows of lists) {
        const { byPlayerId } = buildRankingLookup(rows, players);
        for (const id of mine?.players || []) { const row = byPlayerId.get(id); if (row && changes.some((c) => c.has(row))) found.add(id); }
      }
      if (found.size) leagues++;
      for (const id of found) hit.add(id);
    }));
    return { players: hit.size, leagues };
  } catch { return null; }
}
