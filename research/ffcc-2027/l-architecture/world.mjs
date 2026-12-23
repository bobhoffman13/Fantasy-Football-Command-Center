// A pretend world for the drills: Sleeper, GitHub, a home PC and the storage of a phone. Everything is synthetic.
import { makeLeague } from '../shared/js/fixtures.mjs';
import { optimalLineup } from '../shared/js/lineup.mjs';
import { newYork } from './freshness.mjs';
import { sha } from './vault.mjs';

export const REPO = 'someone/private-data', OWNER = 'me', ZONE = 'America/Los_Angeles';
export const slotsOf = (l) => l.roster_positions.filter((s) => !['BN', 'IR', 'TAXI'].includes(s));
const SUNDAYS = { 14: '2026-12-13', 15: '2026-12-20', 16: '2026-12-27', 17: '2027-01-03' };
export const SCHEDULE = Object.fromEntries(Object.entries(SUNDAYS).map(([w, d]) => [w, newYork(d, '13:00')]));

export function memoryKv() {
  const m = new Map();
  return { m, full: false, get: async (k) => structuredClone(m.get(k)), async set(k, v) { if (this.full) throw new Error('QuotaExceededError'); m.set(k, structuredClone(v)); }, delete: async (k) => { m.delete(k); }, keys: async () => [...m.keys()] };
}

export function makeWorld(now = '2026-12-27T16:35:00Z') {
  const one = makeLeague('dynastySfTep', { seed: 4 }), two = makeLeague('redraftHalf', { seed: 5, universe: one.universe }), players = one.universe.players, byId = new Map(players.map((p) => [p.id, p]));
  const points = (p, week) => Math.round(10 * p.ppg * (1 + 0.12 * Math.sin(week * 7 + Number(p.id.slice(1))))) / 10;
  const leagues = [one, two].map((L, i) => {
    const mine = L.teams[0], active = mine.players.filter((id) => ![...(mine.taxi || []), ...(mine.reserve || [])].includes(id)).map((id) => byId.get(id));
    return { id: `L${i + 1}`, others: L.teams.slice(1).map((x, k) => ({ roster_id: k + 2, owner_id: `u${k + 2}`, players: x.players, starters: [], settings: {} })), name: ['League One', 'League Two'][i], slots: slotsOf(L.league), league: { ...L.league, league_id: `L${i + 1}` }, players: active.map((p) => p.id), starters: optimalLineup(active, slotsOf(L.league), (p) => points(p, 16)).starters.map((s) => s.player?.id ?? '0') };
  });
  const w = { now: Date.parse(now), net: true, sleeper: 'up', github: 'up', pcOn: true, key: 'key-1', format: 'normal', week: 16, repo: new Map(), busy: 0, calls: [], leagues, byId, players };
  // The best starter of league one is declared inactive at 8:30 in Los Angeles; he was questionable before.
  w.scratched = leagues[0].starters.map((id) => byId.get(id)).filter((p) => p && ['RB', 'WR'].includes(p.pos)).sort((a, b) => b.ppg - a.ppg)[0];
  const status = (id) => (id !== w.scratched.id ? null : w.now >= Date.parse('2026-12-27T16:30:00Z') ? 'Out' : 'Questionable');

  w.ownCsv = (week) => (w.format === 'web page' ? '<!doctype html><title>Sign in</title>' : [w.format === 'new columns' ? 'id,name,pts' : 'player_id,player,projected_points', ...players.map((p) => `${p.id},${p.name},${points(p, week)}`)].join('\n'));
  w.seasonCsv = () => ['player_id,player,projected_points', ...players.map((p) => `${p.id},${p.name},${Math.round(10 * p.ppg) / 10}`)].join('\n');
  // The home PC: downloads this week's list and the season list and puts them into the private repository. The manifest also says for which week a list is.
  w.pcRun = async (week = w.week) => {
    if (!w.pcOn) return false;
    const csv = w.ownCsv(week), at = new Date(w.now).toISOString();
    w.repo.set('weekly.csv', csv); w.repo.set('season.csv', w.seasonCsv());
    w.repo.set('manifest.json', JSON.stringify({ version: 1, updatedAt: at, files: { 'weekly.csv': { kind: 'weekly', season: 2026, week, sha256: await sha(csv), savedAt: at }, 'season.csv': { kind: 'season', season: 2026, sha256: await sha(w.seasonCsv()), savedAt: at } } }));
    return true;
  };
  const answer = (body, code = 200, headers = {}) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status: code, headers });
  w.fetch = async (url, init = {}) => {
    const u = new URL(url), method = init.method || 'GET'; w.calls.push(`${method} ${u.host}${u.pathname}`);
    if (!w.net) throw new TypeError('Failed to fetch');
    if (u.host === 'app.example') return answer('', 200, { date: new Date(w.now).toUTCString() });      // the app's own web server tells the time
    if (u.host === 'api.sleeper.app') {
      if (w.sleeper === 'down') return answer('<html>502 Bad Gateway</html>', 502); if (w.sleeper === 'silent') throw new DOMException('timed out', 'TimeoutError'); if (w.sleeper === 'empty') return answer([]);
      const p = u.pathname.replace('/v1', '');
      if (p === '/state/nfl') return answer({ season: '2026', league_season: '2026', week: w.week, display_week: w.week, season_type: 'regular' });
      if (p === '/players/nfl') return answer(Object.fromEntries(players.map((x) => [x.id, { full_name: x.name, position: x.pos, team: x.team, injury_status: status(x.id), news_updated: w.now - 3e5 }])));
      if (p.startsWith('/user/')) return answer(leagues.map((l) => l.league));
      const l = leagues.find((x) => p.startsWith(`/league/${x.id}/`));
      return l && p.endsWith('/rosters') ? answer([{ roster_id: 1, owner_id: OWNER, players: l.players, starters: l.starters, settings: { waiver_budget_used: 39 } }, ...l.others]) : answer([]);
    }
    if (u.host === 'api.fantasycalc.example') return answer(players.slice(0, 150).map((p) => ({ player: { sleeperId: p.id }, value: p.market.superflex })));
    if (u.host === 'api.github.com') {
      if (w.github === 'down') return answer('{}', 503); if (init.headers.Authorization !== `Bearer ${w.key}`) return answer('{"message":"Bad credentials"}', 401);
      const path = decodeURIComponent(u.pathname.split('/contents/')[1]);
      if (method === 'GET') return w.repo.has(path) ? answer(w.repo.get(path)) : answer('{}', 404);
      if (method === 'PUT') { if (w.busy > 0) { w.busy--; return answer('{}', 409); } if (w.repo.has(path)) return answer('{"message":"sha wasn\'t supplied"}', 422); w.repo.set(path, new TextDecoder().decode(Uint8Array.from(atob(JSON.parse(init.body).content), (c) => c.charCodeAt(0)))); return answer('{}', 201); }
    }
    return answer('{}', 404);
  };
  return w;
}
