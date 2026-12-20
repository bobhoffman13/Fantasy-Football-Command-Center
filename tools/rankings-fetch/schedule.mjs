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
// Dynasty rankings: checked once a week.
export const DYNASTY_EVERY_MS = 6.5 * 24 * 60 * 60 * 1000;

// state: { weeklyDoneAt: ms | null, dynastyCheckedAt: ms | null }. A missed slot is caught
// up by the next hourly run; several missed slots need only one download.
export function dueGroups(now, state = {}, { force = false } = {}) {
  const due = [];
  const slot = latestSlot(now);
  if (force || (slot != null && (state.weeklyDoneAt || 0) < slot)) due.push('weekly');
  if (force || !state.dynastyCheckedAt || now.getTime() - state.dynastyCheckedAt >= DYNASTY_EVERY_MS) due.push('dynasty');
  return due;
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
// changed. An entry keeps its savedAt while its hash is unchanged.
// entries: [{ path, kind, sha256, rows }]
export function buildManifest(entries, prev, now) {
  const files = {};
  for (const e of entries) {
    const old = prev?.files?.[e.path];
    files[e.path] = {
      kind: e.kind, sha256: e.sha256, rows: e.rows,
      savedAt: old && old.sha256 === e.sha256 ? old.savedAt : now.toISOString(),
    };
  }
  const changed = !prev || JSON.stringify(prev.files) !== JSON.stringify(files);
  return { changed, manifest: { version: 1, updatedAt: changed ? now.toISOString() : prev.updatedAt, files } };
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
