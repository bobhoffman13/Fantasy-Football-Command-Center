// One Sunday settles whether Sleeper's public player list shows inactive players in time. Run on the desktop, results stay outside the repository.
//   node research/ffcc-2027/j-data/sunday_check.mjs collect <private folder> 08:34 08:50 09:10 09:30 09:50      (local clock, today; five loads, about 13 MB)
//   node research/ffcc-2027/j-data/sunday_check.mjs report <private folder> <inactives.csv>                     (gsis_id or sleeper_id,kickoff per line, made afterwards)
// It keeps five fields per QB, RB, WR, TE, K. inactives.csv: players of nflverse's weekly roster file with status INA, with their kickoff time.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { assertPrivate } from './archive/fs-backend.mjs';
import { OUT } from './ladder.mjs';
const POS = new Set(['QB', 'RB', 'WR', 'TE', 'K']);

export const slim = (players) => Object.values(players).filter((p) => p.active && POS.has(p.position)).map((p) => [p.player_id, p.gsis_id?.trim() || null, p.status ?? null, p.injury_status ?? null, p.news_updated ?? null]);
// snaps: [{ at, rows }], inactives: [{ id, kickoff }]. For every absent player: minutes before kickoff at which the list first showed him as out.
export function compare(snaps, inactives) {
  const s = [...snaps].sort((a, b) => a.at - b.at), rows = inactives.map(({ id, kickoff }) => {
    const hit = s.find((x) => x.at < kickoff && x.rows.some((r) => (r[0] === id || r[1] === id) && (OUT.has(r[2]) || OUT.has(r[3]))));
    return { id, minutes: hit ? Math.round((kickoff - hit.at) / 6e4) : null };
  });
  const share = (m) => rows.filter((r) => r.minutes != null && r.minutes >= m).length / (rows.length || 1);
  return { inactive: rows.length, shown45: share(45), shown10: share(10), never: rows.filter((r) => r.minutes == null).length, pass: rows.length >= 10 && share(45) >= 0.95 };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [mode, dir, ...rest] = process.argv.slice(2); if (!['collect', 'report'].includes(mode) || !dir || !rest.length) throw new Error('usage: see the first lines of this file');
  mkdirSync(dir, { recursive: true }); assertPrivate(dir);
  if (mode === 'collect') for (const hhmm of rest.slice(0, 6)) {
    const [h, m] = hhmm.split(':').map(Number), at = new Date(); at.setHours(h, m, 0, 0); const wait = at - Date.now(); if (wait < -6e4) continue;
    await new Promise((r) => setTimeout(r, Math.max(0, wait)));
    try {
      const res = await fetch('https://api.sleeper.app/v1/players/nfl'); if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const at = Date.now(); writeFileSync(join(dir, `${at}.json`), JSON.stringify({ at, rows: slim(await res.json()) })); console.log(new Date(at).toLocaleTimeString(), 'saved');
    } catch (e) { console.log(hhmm, 'failed:', e.message); }
  } else {
    const snaps = readdirSync(dir).filter((f) => /^\d+\.json$/.test(f)).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
    console.log(compare(snaps, readFileSync(rest[0], 'utf8').trim().split('\n').map((l) => l.split(',')).filter((c) => +new Date(c[1])).map(([id, k]) => ({ id: id.trim(), kickoff: +new Date(k) }))));
  }
}
