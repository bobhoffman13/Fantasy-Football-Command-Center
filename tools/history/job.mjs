// The daily history job, meant for a PRIVATE repository (never this public one).
//   node job.mjs <folder of the private repository's history branch> <Sleeper user id>
// Reads <folder>/history-config.json ({ leagues, prices }, see snapshot.mjs). It only reads public answers of Sleeper (and of FantasyCalc
// when prices are switched on) and writes files under <folder>/history/ plus <folder>/status.json; committing them is the caller's step.
// It refuses any other path, so it can never touch rankings files, and any other host. It prints counts only, never league content.
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { snapshot, fileText, pricesOn } from './snapshot.mjs';

const BASE = { sleeper: 'https://api.sleeper.app/v1', fantasycalc: 'https://api.fantasycalc.com' };

export const HISTORY_PATH = /^history\/[\w.-]+(\/[\w.-]+)*\.json$/;
export function readConfig(dir) {
  try { return JSON.parse(readFileSync(join(dir, 'history-config.json'), 'utf8')); } catch { return {}; }
}

// A run that was killed between writing a temporary file and renaming it leaves `<file>.part` behind, and the workflow's `git add -A history`
// would commit it. Remove them before anything else. Returns how many were removed.
export function removeStrayParts(dir) {
  let n = 0;
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const f = join(d, name);
      if (statSync(f).isDirectory()) walk(f);
      else if (name.endsWith('.part')) { rmSync(f); n++; }
    }
  };
  if (existsSync(join(dir, 'history'))) walk(join(dir, 'history'));
  rmSync(join(dir, 'status.json.part'), { force: true });
  // And keep them out of the next commit when a run is killed again: `git add -A history` skips ignored files. .git/info/exclude is local to
  // this clone, so no file is added to the archive itself.
  if (existsSync(join(dir, '.git'))) {
    const f = join(dir, '.git', 'info', 'exclude');
    let text = ''; try { text = readFileSync(f, 'utf8'); } catch { /* none yet */ }
    if (!text.split('\n').includes('*.part')) { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, `${text}${text && !text.endsWith('\n') ? '\n' : ''}*.part\n`); }
  }
  return n;
}

// Write under a temporary name, flush it to the disk, rename, flush the folder: after a power cut the real name holds the old file or the whole
// new one, never a short one. `durable: false` skips the flushes (the year simulation writes many thousand files).
export function writeWhole(f, text, durable = true) {
  const fd = openSync(`${f}.part`, 'w');
  try { writeSync(fd, text); if (durable) fsyncSync(fd); } finally { closeSync(fd); }
  renameSync(`${f}.part`, f);
  if (durable) { try { const d = openSync(dirname(f), 'r'); try { fsyncSync(d); } finally { closeSync(d); } } catch { /* a file system that cannot flush a folder */ } }
}

export async function runJob(dir, userId, { fetch: go = globalThis.fetch, pause = 5000, now, config = readConfig(dir), durable = true } = {}) {
  let changed = 0;
  const get = async (source, path) => {
    if (source !== 'sleeper' && !(source === 'fantasycalc' && pricesOn(config))) throw new Error(`${source} is not allowed`);
    for (let i = 1; ; i++) {
      try {
        const r = await go(BASE[source] + path, { signal: AbortSignal.timeout(20000) });
        if (!r.ok) throw new Error(`error ${r.status}`);
        return await r.json();
      } catch (e) {
        if (i === 3) throw e;
        await new Promise((ok) => setTimeout(ok, pause * i));
      }
    }
  };
  const save = (path, value) => {
    if (!HISTORY_PATH.test(path) || path.includes('..')) throw new Error('not a history file');
    const f = join(dir, path), text = fileText(value);
    if (existsSync(f) && readFileSync(f, 'utf8') === text) return;
    mkdirSync(dirname(f), { recursive: true });
    writeWhole(f, text, durable);                // never a half-written file under the real name
    changed++;
  };
  removeStrayParts(dir);
  let before = [], tracked = [];
  try { const s = JSON.parse(readFileSync(join(dir, 'status.json'), 'utf8')); before = s.leagues || []; tracked = s.tracked || []; } catch { /* the first run (or a damaged status.json: the configured leagues and their renewals are found again) */ }
  const r = await snapshot({ get, save, userId, before, tracked, config, ...(now ? { now } : {}) });
  writeWhole(join(dir, 'status.json'), JSON.stringify(r, null, 1) + '\n', durable);
  return { ...r, changed };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [dir, user] = process.argv.slice(2);
  if (!dir || !/^\d+$/.test(user || '')) { console.error('usage: node job.mjs <folder> <numeric Sleeper user id>'); process.exit(2); }
  const r = await runJob(dir, user);
  // Counts only: the Actions log of a private repository is private, but league ids and content still stay out of it.
  console.log(`${r.leagues.length} leagues, ${r.saved} parts saved, ${r.changed} files changed, ${r.failed.length} parts failed, prices ${r.prices ? 'on' : 'off'}.`);
  if (r.failed.length) process.exit(1);
}
