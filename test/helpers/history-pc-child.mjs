// A small invented Sleeper for the PC-runner tests, and (run as a program) one runner process that can be slowed down or killed at a chosen point.
//   node history-pc-child.mjs <archive folder>      env: REV, DELAY (ms per request), NOW (ISO), DIE_AT (stage), DIE_AT_REQUEST (n)
import { runPc } from '../../tools/history/pc-run.mjs';

export const USER = '900000000000000001';
const league = (id, o = {}) => ({ league_id: id, season: '2026', total_rosters: 2, status: 'in_season', previous_league_id: null, roster_positions: ['QB', 'RB', 'WR', 'SUPER_FLEX'], scoring_settings: { rec: 0.5 }, settings: { type: 2 }, ...o });
const players = Object.fromEntries(Array.from({ length: 1200 }, (_, i) => [`p${i}`, { team: 'AAA', status: 'Active', injury_status: i === 3 ? 'Out' : null }]));

/** rev changes the rosters, so two runs with different rev write different files. */
export function fakeFetch(rev = 1, { delay = 0, onRequest = () => {} } = {}) {
  let n = 0;
  const answer = (path) => {
    if (path === '/state/nfl') return { season: '2026', league_season: '2026', week: 16, display_week: 16 };
    if (path === '/players/nfl') return players;
    let m = path.match(/^\/user\/\d+\/leagues\/nfl\/(\d+)$/); if (m) return m[1] === '2026' ? [league('101'), league('102', { settings: { type: 0 } })] : [];
    m = path.match(/^\/league\/(\w+)\/(rosters|traded_picks)$/);
    if (m) return m[2] === 'traded_picks' ? [] : [{ roster_id: 1, owner_id: USER, players: [`p${rev}`, `p${rev + 10}`, 'p3'], starters: [`p${rev}`], reserve: ['p3'], taxi: null }, { roster_id: 2, owner_id: '9', players: [`p${rev + 20}`, `p${Number(m[1]) + rev}`] }];
    throw new Error(`unknown ${path}`);
  };
  return async (url) => {
    const u = new URL(url); n++;
    onRequest(n, u.pathname);
    if (delay) await new Promise((ok) => setTimeout(ok, delay));
    if (!u.hostname.includes('sleeper')) return { ok: false, status: 500 };
    try { const v = answer(u.pathname.replace(/^\/v1/, '')); return { ok: true, status: 200, json: async () => v }; } catch { return { ok: false, status: 404 }; }
  };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const die = () => process.kill(process.pid, 'SIGKILL');
  const e = process.env, at = e.NOW ? Date.parse(e.NOW) : Date.now(), t0 = Date.now();
  const r = await runPc(process.argv[2], USER, {
    fetch: fakeFetch(Number(e.REV || 1), { delay: Number(e.DELAY || 0), onRequest: (n) => { if (Number(e.DIE_AT_REQUEST) === n) die(); } }),
    pause: 0, now: () => new Date(at + (Date.now() - t0)), onStage: (s) => { if (e.DIE_AT === s) die(); },
  });
  console.log(JSON.stringify(r));
  process.exit(r.code);
}
