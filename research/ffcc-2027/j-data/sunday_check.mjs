// Does Sleeper's public player list show inactive players in time? Run on the desktop on several Sundays, results stay outside the repository.
//   node research/ffcc-2027/j-data/sunday_check.mjs collect <private folder> 08:15 08:36 08:50 09:10 09:30 09:50      (local clock, today; six loads, about 16 MB)
//   node research/ffcc-2027/j-data/sunday_check.mjs report <private folder> <inactives.csv>                            (gsis_id or sleeper_id,kickoff per line, made afterwards)
// The first load must come BEFORE the inactive lists (8:30 Pacific for the early games): only players who were not out by then say anything about Sunday.
// It keeps five fields per QB, RB, WR, TE, K. inactives.csv: players of nflverse's weekly roster file with status INA, with their kickoff time and its zone (2026-12-27T13:00:00-05:00).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { assertPrivate } from './archive/fs-backend.mjs';
import { isOut, statusKind } from './ladder.mjs';
const POS = new Set(['QB', 'RB', 'WR', 'TE', 'K']);

export const slim = (players) => Object.values(players).filter((p) => p.active && POS.has(p.position)).map((p) => [p.player_id, p.gsis_id?.trim() || null, p.status ?? null, p.injury_status ?? null, p.news_updated ?? null]);
// Share that is at least true with 95% confidence, k of n (exact, by halving).
export function atLeast(k, n) {
  if (!n || !k) return 0; const tail = (p) => { let s = 0, c = (1 - p) ** n; for (let i = 0; i < k; i++) { s += c; c *= ((n - i) / (i + 1)) * (p / (1 - p)); } return 1 - s; };
  let lo = 0, hi = 1 - 1e-12; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (tail(m) < 0.05) lo = m; else hi = m; } return lo;
}
// snaps: [{ at, rows }], inactives: [{ id, kickoff }], several Sundays at once. For every absent player: how did Sleeper list him before the inactive lists, and
// how many minutes before kickoff did it first show him as out? Three groups, because only the middle one tests the Sunday check.
export function compare(snaps, inactives) {
  const s = [...snaps].sort((a, b) => a.at - b.at), find = (x, id) => x.rows.find((r) => r[0] === id || r[1] === id), group = { alreadyOut: [], questionable: [], noMark: [], notSeenBefore: [] };
  for (const { id, kickoff } of inactives) {
    const day = s.filter((x) => x.at < kickoff && x.at > kickoff - 12 * 36e5), before = day.filter((x) => x.at < kickoff - 92 * 6e4).map((x) => find(x, id)).filter(Boolean).at(-1);
    const hit = day.find((x) => { const r = find(x, id); return r && (isOut(r[2]) || isOut(r[3])); });
    const k = !before ? 'notSeenBefore' : isOut(before[2]) || isOut(before[3]) ? 'alreadyOut' : statusKind(before[3]) === 'maybe' ? 'questionable' : 'noMark';
    group[k].push(hit ? Math.round((kickoff - hit.at) / 6e4) : null);
  }
  const sum = (g) => ({ players: g.length, shown45: g.filter((m) => m != null && m >= 45).length, shown10: g.filter((m) => m != null && m >= 10).length, never: g.filter((m) => m == null).length });
  const q = sum(group.questionable), least = atLeast(q.shown45, q.players), most = 1 - atLeast(q.players - q.shown45, q.players);
  return { alreadyOut: group.alreadyOut.length, notSeenBefore: group.notSeenBefore.length, questionable: q, noMark: sum(group.noMark), least, verdict: least >= 0.9 ? 'in time' : q.players && most < 0.9 ? 'too late' : 'more Sundays needed' };
}
export function kickoffTime(text) { if (!/(Z|[+-]\d\d:?\d\d)$/.test(text.trim())) throw new Error(`kickoff without a time zone: ${text}`); return Date.parse(text.trim()); }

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
    console.log(compare(snaps, readFileSync(rest[0], 'utf8').trim().split('\n').map((l) => l.split(',')).filter((c) => /\d/.test(c[1] || '')).map(([id, k]) => ({ id: id.trim(), kickoff: kickoffTime(k) }))));
  }
}
