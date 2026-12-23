// EXAMPLE, installed nowhere. The daily history job for the PRIVATE repository; there it needs only snapshot.mjs next to it.
//   node history-job.mjs <folder of the private repository> <Sleeper user id>
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
const { snapshot, fileText } = await import(existsSync(new URL('./snapshot.mjs', import.meta.url)) ? './snapshot.mjs' : '../snapshot.mjs');
const BASE = { sleeper: 'https://api.sleeper.app/v1', fantasycalc: 'https://api.fantasycalc.com' };

export async function runJob(dir, userId, { fetch: go = globalThis.fetch, pause = 5000 } = {}) {
  let changed = 0;
  const get = async (source, path) => {
    for (let i = 1; ; i++) {
      try { const r = await go(BASE[source] + path, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`error ${r.status}`); return await r.json(); } catch (e) { if (i === 3) throw e; await new Promise((ok) => setTimeout(ok, pause * i)); }
    }
  };
  const save = (path, value) => { const f = join(dir, path), text = fileText(value); if (existsSync(f) && readFileSync(f, 'utf8') === text) return; mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, text); changed++; };
  let before = []; try { before = JSON.parse(readFileSync(join(dir, 'status.json'), 'utf8')).leagues || []; } catch { /* the first run */ }
  const r = await snapshot({ get, save, userId, before });
  writeFileSync(join(dir, 'status.json'), JSON.stringify(r, null, 1) + '\n');            // the app reads this: historyLine() in snapshot.mjs
  return { ...r, changed };
}
if (process.argv[1] === new URL(import.meta.url).pathname) { const r = await runJob(process.argv[2], process.argv[3]); console.log(`${r.leagues.length} leagues, ${r.saved} parts saved, ${r.changed} changed. Failed: ${r.failed.join('; ') || 'nothing'}`); if (r.failed.length) process.exit(1); }
