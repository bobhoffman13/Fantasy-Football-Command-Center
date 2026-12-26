// Automatic rankings: the owner's PC downloads their PlayerProfiler files into a PRIVATE
// GitHub repo (tools/rankings-fetch); the app reads them from there with a read-only token
// that lives only on the phone. Pure decisions here; js/rankingsync.js does the I/O.
//
// Data repo layout (written by tools/rankings-fetch/fetch.mjs):
//   manifest.json      { version: 1, updatedAt, files: { 'weekly/qb.csv': { kind, sha256, rows, savedAt } } }
//   weekly/<name>.csv  half-PPR weekly projections (qb, flex, dst, k)
//   dynasty/<name>.csv dynasty rankings

export const SYNC_EVERY_MS = 30 * 60 * 1000; // at most every 30 min (launch + returning to the app)

// Files in the manifest whose content differs from what this phone already applied.
// applied: { path: sha256 }
export function changedFiles(manifest, applied = {}) {
  const files = manifest?.files || {};
  return Object.entries(files)
    .filter(([path, f]) => f && f.sha256 && applied[path] !== f.sha256 && /^(weekly|dynasty)\/[\w.-]+\.csv$/.test(path))
    .map(([path, f]) => ({ path, kind: f.kind || path.split('/')[0], sha256: f.sha256, savedAt: f.savedAt || null, rows: f.rows ?? null }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

// A file that arrived cut off, or is much shorter than the one it would replace, is not used. rows = rows read, promised =
// rows the PC counted, before = rows of the list it would replace (0 = none).
export function rowsProblem(rows, promised, before = 0) {
  if (Number.isInteger(promised) && rows < promised) return `arrived incomplete (${rows} of ${promised} rows). Next try at the next check`;
  if (before && rows < before / 2) return `has only ${rows} rows, the last one had ${before}. Not used yet: if the PC still has the same file at a check 30 minutes or more from now, it is used`;
  return null;
}

export function syncDue(lastCheck, now, force = false) {
  return force || !lastCheck || now - lastCheck >= SYNC_EVERY_MS;
}

// Which weekly set receives the files: the one chosen in Setup, else the weekly default,
// else a new set (null = create).
export function weeklyTarget(cfg, weeklySets, weeklyDefaultId) {
  const ids = new Set((weeklySets || []).map((s) => s.id));
  if (cfg?.weeklySetId && ids.has(cfg.weeklySetId)) return cfg.weeklySetId;
  if (weeklyDefaultId && ids.has(weeklyDefaultId)) return weeklyDefaultId;
  return null;
}

// Which ranking profile the dynasty file replaces: the one chosen in Setup, else null
// (create a new dynasty profile). Replacing rows in place keeps league assignments.
export function dynastyTarget(cfg, profiles) {
  return cfg?.dynastyProfileId && (profiles || []).some((p) => p.id === cfg.dynastyProfileId) ? cfg.dynastyProfileId : null;
}

// Owner/name only; stops a typo from sending the token somewhere odd.
export function validRepo(repo) {
  return typeof repo === 'string' && /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(repo.trim());
}

// Short human summary for the toast / Setup status.
export function describeApplied(items) {
  const weekly = items.filter((i) => i.kind === 'weekly').map((i) => i.label);
  const dyn = items.some((i) => i.kind === 'dynasty');
  const parts = [];
  if (weekly.length) parts.push(`weekly ${weekly.join(', ')}`);
  if (dyn) parts.push('new dynasty rankings');
  return parts.length ? `Rankings updated: ${parts.join(' + ')}` : 'Rankings already up to date';
}

// PlayerProfiler's kicker file has no position column, so a kicker file uploaded by hand is
// labelled by its filename and would not be replaced by label. Finds files without any
// position whose players are mostly the same as the new position-less file's.
export function supersededFiles(files, newRows, newLabel) {
  const names = new Set(newRows.map((r) => r.name.toLowerCase()));
  if (newRows.some((r) => r.pos)) return [];
  return (files || []).filter((f) => {
    const rows = f.rows || [];
    if (f.label === newLabel || !rows.length || rows.some((r) => r.pos)) return false;
    return rows.filter((r) => names.has(r.name.toLowerCase())).length >= rows.length / 2;
  }).map((f) => f.id);
}
