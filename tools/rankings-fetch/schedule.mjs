// Pure decisions for the rankings downloader: what is due now, where files go, whether a
// downloaded file is real rankings. No I/O here, so it is unit-tested (test/rankings-fetch.test.mjs).

// Local calendar date YYYY-MM-DD (the PC's time zone: "every day" means the owner's day).
export function localDate(now) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Weekly rankings, local hours from which a download is due, by getDay(): once a day
// Wednesday to Saturday; three times on Sunday morning, because the numbers still change
// shortly before the 10 am (Pacific) kickoffs. The timer fires at about a quarter past.
export const WEEKLY_HOURS = { 3: [7], 4: [7], 5: [7], 6: [7], 0: [7, 8, 9] };

// Start (ms) of the latest download slot that has begun today, or null.
function latestSlot(now) {
  const started = (WEEKLY_HOURS[now.getDay()] || []).filter((h) => h <= now.getHours());
  if (!started.length) return null;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), Math.max(...started)).getTime();
}
// Dynasty rankings: checked once a week, or once a day when the owner has switched that on
// (settings file, `dynastyCadence: "daily"`; needs PlayerProfiler's permission question settled first).
export const DYNASTY_EVERY_MS = 6.5 * 24 * 60 * 60 * 1000;
export const DYNASTY_DAILY_HOUR = 7;

// Daily = once per LOCAL calendar day, so a 23- or 25-hour day neither skips nor doubles a check.
export function dynastyDue(now, checkedAt, cadence = 'weekly') {
  if (!checkedAt || checkedAt > now.getTime() + 60 * 60 * 1000) return true; // never, or a time from the future (clock was wrong)
  if (cadence === 'daily') return localDate(new Date(checkedAt)) !== localDate(now) && now.getHours() >= DYNASTY_DAILY_HOUR;
  return now.getTime() - checkedAt >= DYNASTY_EVERY_MS;
}

export const GROUPS = ['weekly', 'dynasty'];
// Which groups a refresh scope means, or null for anything that is not a known scope.
export function scopeGroups(scope) {
  return { dynasty: ['dynasty'], weekly: ['weekly'], all: GROUPS }[Object.hasOwn({ dynasty: 1, weekly: 1, all: 1 }, scope) ? scope : ''] || null;
}

// state: { weeklyDoneAt: ms | null, dynastyCheckedAt: ms | null }. A missed slot is caught
// up by the next hourly run; several missed slots need only one download.
// only: a list of groups that were asked for by hand; those are due, and nothing else.
export function dueGroups(now, state = {}, { force = false, only = null, cadence = 'weekly' } = {}) {
  if (only) return GROUPS.filter((g) => only.includes(g));
  const due = [];
  const slot = latestSlot(now);
  if (force || (slot != null && (state.weeklyDoneAt || 0) < slot)) due.push('weekly');
  if (force || dynastyDue(now, state.dynastyCheckedAt, cadence)) due.push('dynasty');
  return due;
}

// When the timer (systemd/ffcc-rankings.timer) next finds this group due; it starts up to 5 minutes later. Asked of the
// same rule the run itself uses, so what the phone shows cannot drift from what happens. null = not within ten days.
export const TIMER = { minute: 13, from: 7, to: 22 };
export function nextCheck(group, now, state = {}, cadence = 'weekly') {
  const givenUp = triesToday(state, localDate(now)) >= MAX_TRIES_PER_DAY ? localDate(now) : null;
  for (let day = 0; day < 10; day++) {
    for (let h = TIMER.from; h <= TIMER.to; h++) {
      const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, h, TIMER.minute);
      if (t > now && localDate(t) !== givenUp && dueGroups(t, state, { cadence }).includes(group)) return t.getTime();
    }
  }
  return null;
}

// What is known about each source, apart from its contents. A failed attempt never touches
// checkedAt (the last SUCCESSFUL look at the provider), and a success clears the failure.
// result: { ok, error?, rejected? }; rejected = a file came but was not accepted (held back).
export function recordCheck(prev, result, now) {
  const at = now.toISOString();
  if (result.ok) return { checkedAt: at, attemptAt: at };
  return { ...(prev?.checkedAt ? { checkedAt: prev.checkedAt } : {}), attemptAt: at, error: String(result.error || 'failed').slice(0, 160), ...(result.rejected ? { rejected: true } : {}) };
}

// Check records for a state file from before they existed: only the known time of the last successful check.
export function seedChecks(state, targets) {
  const checks = { ...(state.checks || {}) };
  for (const [group, at] of [['weekly', state.weeklyDoneAt], ['dynasty', state.dynastyCheckedAt]]) {
    for (const t of targets[group] || []) {
      const path = `${group}/${t.name}.csv`;
      if (!checks[path] && at) checks[path] = { provider: 'PlayerProfiler', scoring: t.scoring || null, checkedAt: new Date(at).toISOString() };
    }
  }
  return checks;
}

// Asked again within 15 minutes of a successful check: the provider is not asked again.
export const COOLDOWN_MS = 15 * 60 * 1000;
export function checkedRecently(state, group, now) {
  const at = (group === 'dynasty' ? state.dynastyCheckedAt : state.weeklyDoneAt) || 0;
  return now.getTime() >= at && now.getTime() - at < COOLDOWN_MS;
}

// The values a column must have in every row, e.g. { Type: '2qbtep' }: the provider's own
// mark for the scoring, checked in the file itself and not only in the download address.
export function columnProblem(text, expect = {}) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim());
  const cells = (l) => (l.match(/("([^"]|"")*"|[^,]*)(,|$)/g) || []).map((c) => c.replace(/,$/, '').replace(/^"|"$/g, '').trim());
  const head = cells(lines[0] || '');
  for (const [name, want] of Object.entries(expect || {})) {
    const i = head.indexOf(name);
    if (i < 0) return `no ${name} column`;
    const bad = lines.slice(1).find((l) => cells(l)[i] !== want);
    if (bad) return `wrong scoring: ${name} is "${cells(bad)[i]}", expected "${want}"`;
  }
  return null;
}

// Where a weekly file goes: a dated copy (history) and latest/ (what you upload or sync).
export function weeklyPaths(root, date, name) {
  return [`${root}/weekly/${date}/${name}.csv`, `${root}/weekly/latest/${name}.csv`];
}

// Dynasty is kept only when it changed since the last kept copy.
export function dynastyPaths(root, date, name) {
  return [`${root}/dynasty/${date}-${name}.csv`, `${root}/dynasty/latest-${name}.csv`];
}

// Dated weekly folders older than keepDays are pruned (latest/ is never touched).
export function weeklyFoldersToPrune(folderNames, now, keepDays = 60) {
  const cutoff = now.getTime() - keepDays * 24 * 60 * 60 * 1000;
  return folderNames.filter((n) => /^\d{4}-\d{2}-\d{2}$/.test(n) && new Date(`${n}T12:00:00`).getTime() < cutoff);
}

// A login wall or error page saved as .csv must never replace good rankings.
// parse: the app's own parser for that kind of file (js/lib/csv.js), so "valid" means
// "the app will accept it".
export function checkCsv(text, parse, minRows) {
  if (!text || /^\s*</.test(text)) return { ok: false, why: 'not a CSV (looks like a web page — logged out?)' };
  const parsed = parse(text);
  if (parsed.error) return { ok: false, why: parsed.error };
  if (parsed.rows.length < minRows) return { ok: false, why: `only ${parsed.rows.length} rows (expected at least ${minRows})` };
  return { ok: true, rows: parsed.rows.length };
}

// --- sync to the private data repository (read by the app on the phone) ---

// What goes in the data repo, from the local folder. Paths are the app's contract.
export function syncFiles(root, targets) {
  const out = [];
  for (const t of targets.weekly || []) out.push({ from: `${root}/weekly/latest/${t.name}.csv`, to: `weekly/${t.name}.csv`, kind: 'weekly' });
  for (const t of targets.dynasty || []) out.push({ from: `${root}/dynasty/latest-${t.name}.csv`, to: `dynasty/${t.name}.csv`, kind: 'dynasty' });
  return out;
}

// manifest.json: one entry per file with its content hash, so the app fetches only what
// changed. An entry keeps its savedAt while its hash is unchanged (= when the contents last changed).
// `checks` (added later; older apps ignore it) says per file when the provider was last looked at,
// also when nothing had changed. updatedAt still means "a file changed", never "all is current".
// entries: [{ path, kind, sha256, rows }]
export function buildManifest(entries, prev, now, checks = null) {
  const files = {};
  for (const e of entries) {
    const old = prev?.files?.[e.path];
    files[e.path] = {
      kind: e.kind, sha256: e.sha256, rows: e.rows,
      savedAt: old && old.sha256 === e.sha256 ? old.savedAt : now.toISOString(),
    };
  }
  const filesChanged = !prev || JSON.stringify(prev.files) !== JSON.stringify(files);
  const known = checks && Object.keys(checks).length ? checks : prev?.checks;
  const changed = filesChanged || JSON.stringify(prev.checks) !== JSON.stringify(known);
  return { changed, filesChanged, manifest: { version: 1, updatedAt: filesChanged ? now.toISOString() : prev.updatedAt, files, ...(known ? { checks: known } : {}) } };
}

// Which expected query parameters ({ name: value }) the download link does not have.
export function missingParams(href, expect = {}) {
  const q = new URL(href || '', 'https://x.invalid').searchParams;
  return Object.entries(expect).filter(([k, v]) => q.get(k) !== v).map(([k, v]) => `${k}=${v}`);
}

// Counts failed runs only (a fully successful run resets it).
// A failing day must not mean a sign-in every hour (that could get the account locked).
export const MAX_TRIES_PER_DAY = 3;
export function triesToday(state, today) {
  return state?.tries?.date === today ? state.tries.n : 0;
}
