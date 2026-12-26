// PROTOTYPE, installed nowhere. The daily history job, meant for a PRIVATE repository (never this public one).
//   node job.mjs <folder of the private repository> <Sleeper user id>
// It only reads public answers of Sleeper and FantasyCalc and writes files; committing them is the caller's step.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { snapshot, fileText } from './snapshot.mjs';

const BASE = { sleeper: 'https://api.sleeper.app/v1', fantasycalc: 'https://api.fantasycalc.com' };

export async function runJob(dir, userId, { fetch: go = globalThis.fetch, pause = 5000, now } = {}) {
  let changed = 0;
  const get = async (source, path) => {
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
    const f = join(dir, path), text = fileText(value);
    if (existsSync(f) && readFileSync(f, 'utf8') === text) return;
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(`${f}.part`, text);           // never a half-written file under the real name
    renameSync(`${f}.part`, f);
    changed++;
  };
  let before = [];
  try { before = JSON.parse(readFileSync(join(dir, 'status.json'), 'utf8')).leagues || []; } catch { /* the first run */ }
  const r = await snapshot({ get, save, userId, before, ...(now ? { now } : {}) });
  writeFileSync(join(dir, 'status.json'), JSON.stringify(r, null, 1) + '\n');
  return { ...r, changed };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [dir, user] = process.argv.slice(2);
  if (!dir || !/^\d+$/.test(user || '')) { console.error('usage: node job.mjs <folder> <numeric Sleeper user id>'); process.exit(2); }
  const r = await runJob(dir, user);
  console.log(`${r.leagues.length} leagues, ${r.saved} parts saved, ${r.changed} changed. Failed: ${r.failed.join('; ') || 'nothing'}`);
  if (r.failed.length) process.exit(1);
}
