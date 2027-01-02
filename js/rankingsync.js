// Pulls the owner's automatically downloaded rankings from their private GitHub repo and
// applies them: weekly files into a weekly set (replacing same-position files), the dynasty
// file into a ranking profile (rows replaced in place, so league assignments stay).
//
// The token is a fine-grained, read-only token for that one repo. It is stored under its
// own localStorage key, NOT in settings, so backups and the alert config never contain it.

import { getState, NOT_SAVED, setSettings, getWeeklySets, addWeeklySet, addWeeklyFile, removeWeeklyFile, getProfiles, addProfile, updateProfile } from './store.js';
import { parseWeeklyRankingsCsv, parseRankingsCsv } from './lib/csv.js';
import { clearLookupCache } from './lib/players.js';
import { manifestFacts, listChanges } from './lib/freshness.js';
import { SYNC_EVERY_MS, changedFiles, rowsProblem, syncDue, weeklyTarget, dynastyTarget, validRepo, describeApplied, supersededFiles } from './lib/autosync.js';

const SAY_AGAIN_MS = 20 * 60 * 60 * 1000; // an error that stays is shown once a day

const TOKEN_KEY = 'ffcc:rankingsToken';
let running = null;
export const isSyncing = () => !!running; // lists are being replaced, one file after another

// What the newest version of each file changed, for "how many of my players moved" (memory only; the counts are stored).
const lastChanges = new Map(); // path -> { at, sha256, changed, added, removed, has(row) }
export const changesOf = (path) => lastChanges.get(path) || null;

export function getToken() {
  try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
}
export function setToken(t) {
  try { if (t) localStorage.setItem(TOKEN_KEY, t.trim()); else localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
}

export function syncConfigured() {
  const cfg = getState().settings.autoRankings || {};
  return validRepo(cfg.repo) && !!getToken();
}

async function fetchRepoFile(repo, path, token) {
  const res = await fetch(`https://api.github.com/repos/${repo.trim()}/contents/${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github.raw+json' },
    cache: 'no-store', signal: AbortSignal.timeout?.(30_000), // a silent connection must not keep every later sync waiting
  }).catch(() => { throw new Error('No connection to GitHub. Your rankings stay as they are.'); });
  if (res.status === 429 || (res.status === 403 && /rate limit/i.test(await res.text()))) throw new Error('GitHub’s hourly limit is reached. Try again later.');
  if (res.status === 401 || res.status === 403) throw new Error('GitHub refused the token (expired, or no read access to the repo).');
  if (res.status === 404) throw new Error(`Not found in ${repo}: ${path} (wrong repo name, or no access).`);
  if (!res.ok) throw new Error(`GitHub error ${res.status}.`);
  return res.text().catch(() => { throw new Error('The connection to GitHub broke off. Your rankings stay as they are.'); });
}

// Returns { applied: [...], message }. force: ignore the 30-minute spacing. only: 'dynasty' | 'weekly' = leave the
// other kind alone (a refresh of one kind); such a sync does not count as the regular one.
export function syncRankings({ force = false, only = null } = {}) {
  if (running) return running;
  running = (async () => {
    const { settings } = getState();
    const cfg = settings.autoRankings || {};
    if (!syncConfigured()) return { applied: [], message: 'Automatic rankings are not set up.' };
    const now = Date.now();
    if (!syncDue(cfg.lastCheck, now, force)) return { applied: [], message: 'Checked recently.' };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return { applied: [], message: 'Offline.' };

    const token = getToken();
    let result;
    let facts = cfg.manifest || null; // what the PC says about each file; a failed read keeps the last answer
    const info = { ...(cfg.info || {}) }; // path -> { at, uploadedAt, label }: which list on this phone came from which file
    const held = { ...(cfg.held || {}) }; // kept even when the run fails later (saved at the end)
    try {
      const manifest = JSON.parse(await fetchRepoFile(cfg.repo, 'manifest.json', token));
      facts = manifestFacts(manifest, now);
      // A file counts as applied only while the list it went into is still on this phone.
      const set = weeklyTarget(cfg, getWeeklySets(), settings.weeklyDefaultId);
      const there = { weekly: !!getWeeklySets().find((x) => x.id === set)?.files?.length, dynasty: !!dynastyTarget(cfg, getProfiles()) };
      const known = Object.fromEntries(Object.entries(cfg.applied || {}).filter(([path]) => there[path.split('/')[0]]));
      const todo = changedFiles(manifest, known).filter((f) => !only || f.kind === only);
      const applied = [], problems = [];
      const appliedHashes = { ...known };
      // A much shorter file is held back once. The same file at a later check is used: a list can really get shorter,
      // and one held file must never stop the sync for good. A file that arrived cut off is simply tried again.
      const hold = (f, odd, incomplete) => {
        if (!incomplete && held[f.path]?.sha === f.sha256 && now - held[f.path].at >= SYNC_EVERY_MS) return false;
        if (!incomplete && held[f.path]?.sha !== f.sha256) held[f.path] = { sha: f.sha256, at: now };
        problems.push(`${f.path} ${odd}.`);
        return true;
      };
      for (const f of todo) {
        const text = await fetchRepoFile(cfg.repo, f.path, token);
        const uploadedAt = Date.parse(f.savedAt) || Date.now(); let label = null, before = []; // the age of the rankings, not of the download
        if (f.kind === 'weekly') {
          const parsed = parseWeeklyRankingsCsv(text);
          if (parsed.error || !parsed.rows.length) throw new Error(`${f.path}: ${parsed.error || 'no rows'}`);
          label = parsed.positions?.length ? parsed.positions.join('/') : f.path.split('/').pop().replace(/\.csv$/, '').toUpperCase();
          let setId = weeklyTarget(getState().settings.autoRankings, getWeeklySets(), getState().settings.weeklyDefaultId);
          if (!setId) {
            const set = await addWeeklySet({ name: 'PlayerProfiler (automatic)', file: null });
            setId = set.id;
            setSettings({ autoRankings: { ...getState().settings.autoRankings, weeklySetId: setId } });
          }
          const current = getWeeklySets().find((x) => x.id === setId), going = supersededFiles(current?.files, parsed.rows, label);
          const odd = rowsProblem(parsed.rows.length, f.rows, Math.max(0, ...(current?.files || []).filter((x) => x.label === label || going.includes(x.id)).map((x) => x.rows.length)));
          if (odd && hold(f, odd, Number.isInteger(f.rows) && parsed.rows.length < f.rows)) continue;
          before = (current?.files || []).filter((x) => x.label === label || going.includes(x.id)).flatMap((x) => x.rows);
          for (const id of going) await removeWeeklyFile(setId, id);
          await addWeeklyFile(setId, { label, rows: parsed.rows, week: parsed.week ?? null, uploadedAt });
          lastChanges.set(f.path, { at: now, sha256: f.sha256, first: !before.length, ...listChanges(before, parsed.rows) });
          applied.push({ kind: 'weekly', label });
        } else {
          const parsed = parseRankingsCsv(text);
          if (parsed.error || !parsed.rows.length) throw new Error(`${f.path}: ${parsed.error || 'no rows'}`);
          const profileId = dynastyTarget(getState().settings.autoRankings, getProfiles());
          const odd = rowsProblem(parsed.rows.length, f.rows, getProfiles().find((x) => x.id === profileId)?.rows?.length || 0);
          if (odd && hold(f, odd, Number.isInteger(f.rows) && parsed.rows.length < f.rows)) continue;
          before = getProfiles().find((x) => x.id === profileId)?.rows || [];
          if (profileId) {
            await updateProfile(profileId, { rows: parsed.rows, uploadedAt });
          } else {
            const p = await addProfile({ name: 'PlayerProfiler Dynasty (automatic)', type: 'dynasty', rows: parsed.rows, uploadedAt });
            setSettings({ autoRankings: { ...getState().settings.autoRankings, dynastyProfileId: p.id } });
          }
          lastChanges.set(f.path, { at: now, sha256: f.sha256, first: !before.length, ...listChanges(before, parsed.rows) });
          applied.push({ kind: 'dynasty', label: 'dynasty' });
        }
        if (getState().session.notSaved) throw new Error(NOT_SAVED);
        appliedHashes[f.path] = f.sha256; // per file: a later failure doesn't redo this one
        delete held[f.path];
        info[f.path] = { at: now, uploadedAt, ...(label ? { label } : {}) };
        setSettings({ autoRankings: { ...getState().settings.autoRankings, applied: appliedHashes, held, info } });
      }
      setSettings({ autoRankings: { ...getState().settings.autoRankings, held } });
      if (applied.length) clearLookupCache();
      const days = Math.floor((now - Date.parse(manifest.updatedAt)) / 86400000); // NaN without a date
      const old = days >= 2 && !manifest.checks ? `. Nothing new from the PC for ${days} days` : '';
      result = problems.length
        ? { applied, error: true, onlyHeld: true, message: [applied.length ? `${describeApplied(applied)}.` : '', ...problems].filter(Boolean).join(' ') }
        : { applied, message: describeApplied(applied) + old, newChecks: JSON.stringify(facts.checks) !== JSON.stringify(cfg.manifest?.checks || {}), manifestUpdatedAt: manifest.updatedAt || null };
    } catch (e) {
      result = { applied: [], error: true, message: e?.message || 'Rankings sync failed.' };
    }
    if (result.error) { // said once a day, not at every return to the app
      const last = cfg.lastResult, said = last?.error && last.message === result.message ? last.saidAt || last.at : 0;
      if (now - said < SAY_AGAIN_MS) result.repeated = true;
      result.saidAt = result.repeated ? said : now;
    }
    // Held files are an answer, not a failure of the check: the 30-minute spacing applies.
    setSettings({ autoRankings: { ...getState().settings.autoRankings, held, manifest: facts, lastCheck: only || (result.error && !result.onlyHeld) ? cfg.lastCheck || 0 : now, lastResult: { at: now, ...result } } });
    return result;
  })();
  return running.finally(() => { running = null; });
}
