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

// --- the connection to the PC, in words ---
// seen: what checkConnection() in refresh.js found:
//   { reach: 'offline' }        the phone itself has no internet
//   { reach: 'none', slow }     nothing answers at the address; slow = no answer in time, instead of an immediate error
//   { reach: 'silent' }         something answers there, but not the refresh service (or it refused this page)
//   { reach: 'refused' }        the service answered, and this is not the owner
//   { reach: 'ok', status }     GET /v1/status of tools/rankings-fetch/service.mjs
const MODE = { gaming: 'in Gaming Mode', testing: 'in Testing Mode', unsettled: 'still switching modes', unknown: 'not ready for downloads' };
const CHECKS = ['PC reachable', 'Refresh service running', 'Signed in as you', 'Refreshing switched on', 'PC ready to download'];

// { ready, title, checks: [{ label, ok: true | false | null (not known) }], advice }
export function diagnose(seen) {
  const s = seen.status, none = seen.reach === 'none' || seen.reach === 'offline';
  const pcReady = s ? s.pc?.ready ?? null : null; // null: a service from before it told its mode
  const ok = [!none || (seen.reach === 'offline' ? null : false), none ? null : seen.reach !== 'silent', s ? true : seen.reach === 'refused' ? false : null, s ? s.enabled === true : null, pcReady];
  const [title, advice] = seen.reach === 'offline' ? ['No internet', 'This phone has no internet connection.']
    : none && seen.slow ? ['Not connected', 'The PC did not answer in time. Most likely it is off or asleep: wake it and test again. If it is on, open the Tailscale app on this phone and check that it is connected.']
    : none ? ['Not connected', 'Nothing answers at this address. Most likely Tailscale is not connected on this phone: open the Tailscale app and switch it on. If it is on, the PC may be off or asleep, or the address has a typing error.']
    : seen.reach === 'silent' ? ['Service not answering', 'The PC is on, but its refresh service does not answer. It restarts by itself: wait a minute and test again. If it stays like this, restart the PC.']
    : seen.reach === 'refused' ? ['Not accepted', 'The PC answered but did not accept this phone. Check in the Tailscale app that you are signed in with your own account.']
    : s.enabled !== true ? ['Connected, refreshing is off', 'The connection works, but refreshing on demand is switched off on the PC. The normal schedule goes on.']
    : pcReady === false ? [`Connected, PC ${MODE[s.pc.mode] || MODE.unknown}`, `The connection works, but the PC is ${MODE[s.pc.mode] || MODE.unknown}. Switch it to AI Mode before you refresh.`]
    : ['Connected', 'Everything works. This test downloaded nothing and used none of your refreshes.'];
  return { ready: seen.reach === 'ok' && s.enabled === true && pcReady !== false, title, checks: CHECKS.map((label, i) => ({ label, ok: ok[i] })), advice };
}

// The facts to show beside the buttons, as [label, text]. ago(ms) and when(ms) turn times into words.
export function statusLines(s, now, { ago, when }) {
  if (!s?.allowance) return []; // a service from before it told these
  const { left, perDay, blocked, resetsAt } = s.allowance, out = [];
  out.push(['Refreshes left today', `${left} of ${perDay}${blocked ? `, again ${when(resetsAt)}` : ''}${blocked === 'failures' ? ' (3 failed today)' : ''}`]);
  if (s.lastDone) out.push(['Last refresh from here', `${SCOPES[s.lastDone.scope] || ''}, ${ago(s.lastDone.endedAt)}`]);
  for (const [group, name] of [['dynasty', 'Dynasty'], ['weekly', 'Weekly']]) {
    const g = s.sources?.[group]; if (!g) continue;
    const wait = g.allowedAt > now && !blocked ? `can be refreshed again in ${n(Math.ceil((g.allowedAt - now) / 60000), 'minute')}` : '';
    out.push([name, [g.checkedAt ? `PC checked ${ago(g.checkedAt)}` : 'not checked yet', g.nextAt ? `next automatic check about ${when(g.nextAt)}` : '', wait].filter(Boolean).join('; ')]);
  }
  if (s.unpublished) out.push(['Note', 'The PC has checked files that are not published yet. It sends them within the hour.']);
  return out;
}
