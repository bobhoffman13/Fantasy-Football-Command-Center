// Review 6. Does the daily history job notice that leagues are missing after the season change?   node review/6/job-gap.mjs      (invented answers, no network)
// Sleeper's state names the new season; a league exists in it only after its commissioner has renewed it. When that happens cannot be checked here.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { runJob } from '../../l-architecture/examples/history-job.mjs';
const league = (i, season) => ({ league_id: `${season}${i}`, season, total_rosters: 12, roster_positions: ['QB', 'SUPER_FLEX', 'BN'], scoring_settings: { rec: 0.5 }, settings: { type: i < 4 ? 2 : 0 }, status: 'in_season' });
const world = (leagueSeason, renewed) => async (url) => { const u = String(url), json = u.includes('/state/nfl') ? { season: '2026', league_season: leagueSeason, week: 0 }
  : u.includes('/leagues/nfl/2026') ? [1, 2, 3, 4, 5].map((i) => league(i, '2026')) : u.includes('/leagues/nfl/2027') ? renewed.map((i) => league(i, '2027'))
  : u.includes('/rosters') ? Array.from({ length: 12 }, (_, i) => ({ roster_id: i + 1, owner_id: `${i}`, players: ['1'], starters: ['1'], settings: {} })) : u.includes('/traded_picks') ? []
  : Array.from({ length: 200 }, (_, i) => ({ player: { sleeperId: `${i}`, name: `P${i}` }, value: 9000 - i })); return { ok: true, status: 200, json: async () => json }; };
for (const [name, w] of [['December, five leagues', world('2026', [])], ['new season, two of five renewed', world('2027', [1, 4])], ['new season, none renewed', world('2027', [])]]) {
  const dir = mkdtempSync(join(tmpdir(), 'r6-job-')), r = await runJob(dir, 'me', { fetch: w, pause: 1 }), s = JSON.parse(readFileSync(join(dir, 'status.json'), 'utf8'));
  console.log(`${name}: ${r.saved} parts saved, reported as failed: ${s.failed.join('; ') || 'nothing'}, job ends ${r.saved ? 'green' : 'red'}`); rmSync(dir, { recursive: true });
}
