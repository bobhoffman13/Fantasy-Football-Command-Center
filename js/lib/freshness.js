// How far a ranking list can be trusted to be current. Pure; the time is always passed in.
//
// Three different times, never mixed up:
//   checkedAt  the PC last looked at the provider and got a valid file (manifest `checks`)
//   changedAt  the contents last changed (manifest `savedAt`; not the provider's own date, which is not known)
//   syncedAt   this phone last read the manifest
// A recent sync says nothing about the check, and a file that did not change can still be current.
// Manifests from before `checks` existed: the check time is unknown, and is shown as unknown.

const HOUR = 3600000, DAY = 24 * HOUR;
const CLOCK_SLACK = 10 * 60000;
export const LEVELS = ['ok', 'unknown', 'warn', 'stale']; // from best to worst

// When a source counts as getting old (warn) and as too old to act on (stale), since the last successful check.
// Dynasty values move a little every day: a day and a half, then a week and
// a half day (the weekly check comes after 6.5 days, so one missed day does not stop all advice). Weekly files are downloaded every morning
// from Wednesday to Sunday, so from Sunday to Wednesday morning nothing new is expected.
export function limits(kind, now = Date.now()) {
  if (kind === 'dynasty') return { warn: 36 * HOUR, stale: 7.5 * DAY };
  const daily = [4, 5, 6, 0].includes(new Date(now).getDay());
  return { warn: (daily ? 30 : 78) * HOUR, stale: 4 * DAY };
}

const time = (iso) => { const t = typeof iso === 'number' ? iso : Date.parse(iso); return Number.isFinite(t) && t > 0 ? t : null; };
export function ago(at, now) {
  const m = Math.floor((now - at) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.floor(h / 24)} days ago`;
}

// What the phone keeps of a manifest: the facts per file, no contents.
export function manifestFacts(manifest, now) {
  const files = {};
  for (const [path, f] of Object.entries(manifest?.files || {})) {
    if (f?.sha256) files[path] = { kind: f.kind || path.split('/')[0], sha256: f.sha256, rows: f.rows ?? null, savedAt: f.savedAt || null };
  }
  const checks = {};
  for (const [path, c] of Object.entries(manifest?.checks || {})) {
    if (files[path] && c && typeof c === 'object') checks[path] = { provider: c.provider || null, scoring: c.scoring || null, checkedAt: c.checkedAt || null, attemptAt: c.attemptAt || null, error: c.error || null, rejected: !!c.rejected };
  }
  return { readAt: now, files, checks };
}

// One downloaded file: { level, text, problems: [], ...the times }. cfg = settings.autoRankings.
export function sourceHealth(path, cfg, now = Date.now()) {
  const m = cfg?.manifest, f = m?.files?.[path], c = m?.checks?.[path] || {};
  const kind = f?.kind || path.split('/')[0], lim = limits(kind, now);
  const checkedAt = time(c.checkedAt), changedAt = time(f?.savedAt), syncedAt = time(m?.readAt), attemptAt = time(c.attemptAt);
  const last = cfg?.lastResult;
  const out = {
    path, kind, checkedAt, changedAt, syncedAt, attemptAt, provider: c.provider || null, scoring: c.scoring || null, rows: f?.rows ?? null,
    failed: !!c.error && (!checkedAt || !attemptAt || attemptAt > checkedAt), error: c.error || null, rejected: !!c.rejected,
    held: !!f && cfg?.held?.[path]?.sha === f.sha256,
    onPhone: !!f && cfg?.applied?.[path] === f.sha256,
    syncError: last?.error && !last.onlyHeld && last.at > (syncedAt || 0) ? last.message : null,
    problems: [],
  };
  let level = 'ok';
  const worse = (l, why) => { if (LEVELS.indexOf(l) > LEVELS.indexOf(level)) level = l; if (why) out.problems.push(why); };
  if (!f) {
    worse('unknown', 'This phone has not read the PC’s list of files yet.');
    if (out.syncError) worse('warn', `The last sync failed: ${out.syncError}`);
    return { ...out, level, text: 'Not known when the PC last checked' };
  }
  const future = [checkedAt, changedAt, syncedAt].some((t) => t && t > now + CLOCK_SLACK);
  let text, aged = false;
  if (future) {
    worse('unknown', 'A time is in the future: the clock of the phone or the PC is wrong.');
    text = 'Age not known (a clock is wrong)';
  } else if (checkedAt) {
    const age = now - checkedAt;
    text = `PC checked ${c.provider || 'the source'} ${ago(checkedAt, now)}`;
    if (age > lim.stale) worse('stale');
    else if (age > lim.warn) worse('warn');
    aged = level !== 'ok';
  } else if (changedAt && now - changedAt <= lim.warn) {
    text = `Downloaded ${ago(changedAt, now)}`; // the download itself was a look at the provider
  } else {
    // Without a check record the list may or may not be current. Never called current, never called old for sure.
    text = changedAt ? `List from ${ago(changedAt, now)}, last check not known` : 'Not known when the PC last checked';
    worse('unknown');
  }
  if (out.failed) worse('warn', out.rejected ? `The newest file was not accepted (${out.error.replace(/^rejected: /, '')}). The last good list stays.` : 'The last try to check the source failed. The last good list stays.');
  if (out.held) worse('warn', 'A much shorter new list is held back on this phone until the next check confirms it.');
  else if (!out.onPhone) worse('warn', 'A newer list is published but not on this phone yet.');
  // The PC's check is about its own list. The one on this phone has been out of date since the contents changed.
  if (!out.onPhone && !future && changedAt && now - changedAt > lim.stale) { worse('stale', `The list on this phone is from before ${ago(changedAt, now)}.`); }
  if (out.syncError) worse('warn', `The last sync failed: ${out.syncError}`);
  else if (syncedAt && !future && now - syncedAt > DAY && level !== 'ok') out.problems.push(`This phone last synced ${ago(syncedAt, now)}.`);
  return { ...out, level, text, aged };
}

// The words that go with a level; the icon and the words carry the meaning, not only the colour.
export const ICONS = { ok: '✓', unknown: '?', warn: '⚠', stale: '⛔' };
export function levelLabel(h) {
  return { ok: 'Current', unknown: 'Age unknown', stale: 'Too old', warn: h.aged ? 'Getting old' : 'Needs a look' }[h.level];
}

const worst = (list) => list.reduce((a, b) => (LEVELS.indexOf(b.level) > LEVELS.indexOf(a.level) ? b : a));

// Which downloaded file a stored list came from, or null when the owner loaded it by hand. A list replaced by hand
// has another date than the one the sync gave it. Installs from before `info` compare with the manifest instead.
function cameFrom(path, uploadedAt, cfg) {
  const i = cfg?.info?.[path];
  if (i) return i.uploadedAt === uploadedAt;
  const f = cfg?.manifest?.files?.[path];
  return !!f && cfg?.applied?.[path] === f.sha256 && time(f.savedAt) === uploadedAt;
}

const knownPaths = (cfg, kind) => [...new Set([...Object.keys(cfg?.info || {}), ...Object.keys(cfg?.applied || {})])].filter((p) => p.startsWith(`${kind}/`)).sort();

function manual(uploadedAt, now, staleDays) {
  const at = time(uploadedAt);
  if (!at) return { level: 'unknown', manual: true, text: 'Your own list, date not known', problems: ['It is not known when this list was loaded.'] };
  if (at > now + CLOCK_SLACK) return { level: 'unknown', manual: true, changedAt: at, text: 'Age not known (a clock is wrong)', problems: ['A time is in the future: the clock of this phone is wrong.'] };
  const old = now - at > staleDays * DAY;
  return { level: old ? 'warn' : 'ok', manual: true, changedAt: at, text: `Your own list, loaded ${ago(at, now)}`, aged: old, problems: old ? ['It does not update by itself.'] : [] };
}

// The season/dynasty list a league uses. ranking = resolveRankingForLeague().
export function rankingHealth(ranking, cfg, now = Date.now(), staleDays = 14) {
  if (!ranking) return null;
  if (ranking.id && ranking.id === cfg?.dynastyProfileId) {
    const path = knownPaths(cfg, 'dynasty').find((p) => cameFrom(p, ranking.uploadedAt, cfg));
    if (path) return sourceHealth(path, cfg, now);
  }
  return manual(ranking.uploadedAt, now, staleDays);
}

// The weekly set a league uses: as current as its oldest file. weekly = resolveWeeklyForLeague().
export function weeklyHealth(weekly, cfg, now = Date.now()) {
  if (!weekly?.set) return null;
  const paths = knownPaths(cfg, 'weekly'), parts = [];
  for (const file of weekly.set.files || []) {
    const path = paths.find((p) => cameFrom(p, file.uploadedAt, cfg) && (!cfg?.info?.[p]?.label || cfg.info[p].label === file.label));
    parts.push({ label: file.label, ...(path ? sourceHealth(path, cfg, now) : manual(file.uploadedAt, now, 7)) });
  }
  if (!parts.length) return null;
  const w = worst(parts);
  return { ...w, text: parts.length > 1 && w.level !== 'ok' ? `${w.label}: ${w.text}` : w.text, parts };
}

// Advice that is hard to undo (drop this player, trade this one) is not given on a list this old.
export const tooOldToAct = (health) => health?.level === 'stale';

// Does the list's scoring fit the league? Only says something when both are known. league = Sleeper's league object.
export function scoringMismatch(scoring, league) {
  if (!scoring || !league) return null;
  const pos = league.roster_positions || [], s = league.scoring_settings || {};
  const out = [];
  if (/superflex/i.test(scoring) && pos.length && !pos.includes('SUPER_FLEX') && pos.filter((p) => p === 'QB').length < 2) out.push('the list is for superflex, the league starts one quarterback');
  if (/te premium/i.test(scoring) && !(Number(s.bonus_rec_te) > 0)) out.push('the list is for TE premium, the league has none');
  if (/half ppr/i.test(scoring) && s.rec != null && Number(s.rec) !== 0.5) out.push(`the list is half PPR, the league gives ${Number(s.rec)} per catch`);
  return out.length ? out.join('; ') : null;
}

// What changed between two versions of a list. key: name and position, as the file spells them.
// Rank moves caused only by other players' moves count too: it is what the owner sees in the app.
const rowKey = (r) => `${String(r.name || '').toLowerCase()}|${r.pos || ''}`;
const VALUES = ['rank', 'lifetimeValue', 'proj'];
export function listChanges(before, after) {
  const old = new Map((before || []).map((r) => [rowKey(r), r])), changed = new Set();
  let added = 0;
  for (const r of after || []) {
    const o = old.get(rowKey(r));
    if (!o) { added++; changed.add(rowKey(r)); continue; }
    old.delete(rowKey(r));
    if (VALUES.some((k) => (o[k] ?? null) !== (r[k] ?? null))) changed.add(rowKey(r));
  }
  return { changed: changed.size - added, added, removed: old.size, has: (row) => changed.has(rowKey(row)) };
}
