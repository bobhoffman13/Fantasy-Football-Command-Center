// Pulls the owner's automatically downloaded rankings from their private GitHub repo and
// applies them: weekly files into a weekly set (replacing same-position files), the dynasty
// file into a ranking profile (rows replaced in place, so league assignments stay).
//
// The token is a fine-grained, read-only token for that one repo. It is stored under its
// own localStorage key, NOT in settings, so backups and the alert config never contain it.

import { getState, setSettings, getWeeklySets, addWeeklySet, addWeeklyFile, removeWeeklyFile, getProfiles, addProfile, updateProfile } from './store.js';
import { parseWeeklyRankingsCsv, parseRankingsCsv } from './lib/csv.js';
import { clearLookupCache } from './lib/players.js';
import { changedFiles, syncDue, weeklyTarget, dynastyTarget, validRepo, describeApplied, supersededFiles } from './lib/autosync.js';

const TOKEN_KEY = 'ffcc:rankingsToken';
let running = null;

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
    cache: 'no-store',
  });
  if (res.status === 401 || res.status === 403) throw new Error('GitHub refused the token (expired, or no read access to the repo).');
  if (res.status === 404) throw new Error(`Not found in ${repo}: ${path} (wrong repo name, or no access).`);
  if (!res.ok) throw new Error(`GitHub error ${res.status}.`);
  return res.text();
}

// Returns { applied: [...], message } or throws. force: ignore the 30-minute spacing.
export function syncRankings({ force = false } = {}) {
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
    try {
      const manifest = JSON.parse(await fetchRepoFile(cfg.repo, 'manifest.json', token));
      const todo = changedFiles(manifest, cfg.applied || {});
      const applied = [];
      const appliedHashes = { ...(cfg.applied || {}) };
      for (const f of todo) {
        const text = await fetchRepoFile(cfg.repo, f.path, token);
        if (f.kind === 'weekly') {
          const parsed = parseWeeklyRankingsCsv(text);
          if (parsed.error || !parsed.rows.length) throw new Error(`${f.path}: ${parsed.error || 'no rows'}`);
          const label = parsed.positions?.length ? parsed.positions.join('/') : f.path.split('/').pop().replace(/\.csv$/, '').toUpperCase();
          let setId = weeklyTarget(getState().settings.autoRankings, getWeeklySets(), getState().settings.weeklyDefaultId);
          if (!setId) {
            const set = await addWeeklySet({ name: 'PlayerProfiler (automatic)', file: null });
            setId = set.id;
            setSettings({ autoRankings: { ...getState().settings.autoRankings, weeklySetId: setId } });
          }
          const current = getWeeklySets().find((x) => x.id === setId);
          for (const id of supersededFiles(current?.files, parsed.rows, label)) await removeWeeklyFile(setId, id);
          await addWeeklyFile(setId, { label, rows: parsed.rows, week: parsed.week ?? null });
          applied.push({ kind: 'weekly', label });
        } else {
          const parsed = parseRankingsCsv(text);
          if (parsed.error || !parsed.rows.length) throw new Error(`${f.path}: ${parsed.error || 'no rows'}`);
          const profileId = dynastyTarget(getState().settings.autoRankings, getProfiles());
          if (profileId) {
            await updateProfile(profileId, { rows: parsed.rows, uploadedAt: Date.now() });
          } else {
            const p = await addProfile({ name: 'PlayerProfiler Dynasty (automatic)', type: 'dynasty', rows: parsed.rows });
            setSettings({ autoRankings: { ...getState().settings.autoRankings, dynastyProfileId: p.id } });
          }
          applied.push({ kind: 'dynasty', label: 'dynasty' });
        }
        appliedHashes[f.path] = f.sha256; // per file: a later failure doesn't redo this one
        setSettings({ autoRankings: { ...getState().settings.autoRankings, applied: appliedHashes } });
      }
      if (applied.length) clearLookupCache();
      result = { applied, message: describeApplied(applied), manifestUpdatedAt: manifest.updatedAt || null };
    } catch (e) {
      result = { applied: [], error: true, message: e?.message || 'Rankings sync failed.' };
    }
    setSettings({ autoRankings: { ...getState().settings.autoRankings, lastCheck: now, lastResult: { at: now, ...result } } });
    return result;
  })();
  return running.finally(() => { running = null; });
}
