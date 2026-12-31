// The steps of a refresh asked for on the phone, and the words for them. Pure.
//
//   phone --(ask)--> refresh service on the PC --> PlayerProfiler --> checks --> private data repo --> phone syncs
//
// Rankings never come from the service: it only says how the download is going.

export const SCOPES = { dynasty: 'Dynasty Rankings', weekly: 'Weekly Projections', all: 'All Rankings' };

export const PHASES = {
  requesting: 'Requesting refresh',
  waiting: 'Waiting for PC',
  checking: 'Checking source',
  downloading: 'Downloading rankings',
  validating: 'Validating rankings',
  syncing: 'Synchronizing',
  recalculating: 'Recalculating recommendations',
  complete: 'Complete',
  nochange: 'No changes',
  failed: 'Failed',
  unavailable: 'PC unavailable',
};
export const FINAL = new Set(['complete', 'nochange', 'failed', 'unavailable']);
export const EXPIRES_MS = 15 * 60 * 1000; // a request older than this is given up
export const KEPT = 'Your last good rankings stay.';
export const NOT_REACHED = `The PC did not answer. It is off or asleep, or Tailscale is not connected on this phone. ${KEPT}`;
export const LOST = `The PC stopped answering during the refresh. If it finished, the new rankings arrive with a later sync. ${KEPT}`;

// Only the owner's own private network name is accepted: https://<machine>.<tailnet>.ts.net
export function cleanUrl(text) {
  let u;
  try { u = new URL(String(text || '').trim()); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || !/^[a-z0-9-]+\.[a-z0-9-]+\.ts\.net$/.test(u.hostname)) return null;
  return u.origin;
}

// The PC's word for a step -> ours. "publishing" is the PC sending the files to the private repo.
export function phaseOf(job) {
  return { waiting: 'waiting', checking: 'checking', downloading: 'downloading', validating: 'validating', publishing: 'syncing' }[job?.state] || null;
}

// Does this phone now have what the PC says it published? job.files: [{ path, sha256, checkedAt, error? }]; auto = settings.autoRankings.
// The times are both the PC's clock. Returns null when all is there, else the reason it is not (yet).
export function missingOnPhone(job, auto) {
  for (const f of job.files || []) {
    if (f.error || !f.sha256) continue;
    const seen = auto?.manifest?.files?.[f.path];
    if (seen?.sha256 !== f.sha256) return 'GitHub does not show the new files yet.';
    if (auto.applied?.[f.path] !== f.sha256) return auto.held?.[f.path] ? 'The new list is much shorter, so it is held back until the next check confirms it.' : 'The new files are not on this phone yet.';
    if (!(Date.parse(auto.manifest.checks?.[f.path]?.checkedAt) >= Date.parse(f.checkedAt))) return 'GitHub does not show this check yet.';
  }
  return null;
}

// Files of the asked kinds whose contents on this phone are not the ones from before the refresh.
export function changedPaths(scope, before, after) {
  return Object.keys(after || {}).filter((p) => (scope === 'all' || p.startsWith(`${scope}/`)) && after[p] !== before?.[p]);
}

const n = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
// changes: [listChanges() + first]; mine = { players, leagues } or null when the rosters could not be loaded.
export function summary(changes, mine) {
  if (!changes.length) return 'The new rankings are on this phone.';
  const sum = (k) => changes.reduce((a, c) => a + c[k], 0);
  if (changes.every((c) => c.first)) return `First list on this phone: ${n(sum('added'), 'player')}.`;
  const parts = [`${n(sum('changed'), 'player')} changed`];
  if (sum('added')) parts.push(`${sum('added')} new`);
  if (sum('removed')) parts.push(`${sum('removed')} gone`);
  const own = mine ? (mine.players ? `${mine.players} of them on your teams (${n(mine.leagues, 'league')})` : 'none of them on your teams') : 'your teams could not be checked';
  return `${parts.join(', ')}; ${own}.`;
}
