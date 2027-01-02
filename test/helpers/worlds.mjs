// Random but repeatable leagues for the advice: rosters, slots, injuries, byes, projections, kick-offs, the hour. Invented players only.
import { game, T0, HOUR } from './games.mjs';

export function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const FORMATS = [
  ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'K', 'DEF', 'BN', 'BN', 'BN', 'BN', 'BN'],
  ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'FLEX', 'SUPER_FLEX', 'BN', 'BN', 'BN', 'BN', 'BN', 'BN', 'BN', 'BN'],
  ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX', 'REC_FLEX', 'BN', 'BN', 'BN', 'BN'],
  ['QB', 'RB', 'WR', 'WR', 'TE', 'WRRB_FLEX', 'FLEX', 'BN', 'BN', 'BN'],
];
const ELIGIBLE = { FLEX: ['RB', 'WR', 'TE'], SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'], REC_FLEX: ['WR', 'TE'], WRRB_FLEX: ['WR', 'RB'] };
export const fits = (slot, p) => (ELIGIBLE[slot] || [slot]).some((x) => p.positions.includes(x));
const PAIRS = [['ATL', 'TB'], ['BUF', 'NE'], ['DAL', 'PHI'], ['DEN', 'KC'], ['GB', 'CHI'], ['MIA', 'NYJ'], ['SEA', 'SF'], ['LAR', 'ARI'], ['CAR', 'NO'], ['CIN', 'PIT'], ['DET', 'MIN'], ['HOU', 'IND'], ['LV', 'LAC'], ['BAL', 'NYG']];
const BYES = ['CLE', 'JAX', 'WAS', 'TEN'];
const MEAN = { QB: 17, RB: 10, WR: 10, TE: 8, K: 8, DEF: 7 };

// what: { weekly: 'current'|'old'|'none'|'random', clock: 'on'|'off'|'unknown'|'random' }
export function world(seed, { weekly = 'random', clock = 'random', healthy = false } = {}) {
  const r = rng(seed), pick = (list) => list[Math.floor(r() * list.length)], chance = (p) => r() < p;
  const slots = pick(FORMATS), starting = slots.filter((s) => s !== 'BN');
  const mode = weekly === 'random' ? pick(['current', 'current', 'current', 'old', 'none']) : weekly;
  const ticks = clock === 'random' ? pick(['on', 'on', 'on', 'off', 'unknown']) : clock;
  const now = T0 + (r() * 12 - 5) * HOUR;
  const at = [-66, 0, 0, 0, 3.4, 3.4, 7.3, 31.3];
  const games = PAIRS.map(([h, a]) => { const k = T0 + pick(at) * HOUR, over = now > k + 3.3 * HOUR, started = now >= k;
    return { ...game(h, a, { at: k, started, over, live: started && !over, status: over ? 'complete' : started ? 'in_game' : 'pre_game' }), week: 10 }; });
  const teams = [...PAIRS.flat(), ...PAIRS.flat(), ...BYES], rows = new Map(), fileRows = [];
  let n = 0;
  const person = (pos) => {
    const id = `${pos.toLowerCase()}${++n}`, team = pick(teams), bye = BYES.includes(team);
    const status = healthy ? null : pick([null, null, null, null, null, null, 'Questionable', 'Questionable', 'Out', 'IR']);
    const ranked = ['K', 'DEF'].includes(pos) ? chance(0.15) : chance(0.93);
    const p = { playerId: id, name: id, positions: pos === 'TE' && chance(0.03) ? ['TE', 'WR'] : [pos], team, rank: ranked ? 1 + Math.floor(r() * 400) : null,
      startable: !['Out', 'IR'].includes(status) && !bye, questionable: status === 'Questionable', injuryStatus: status, reason: bye ? 'Bye' : status, onBye: bye,
      byeWeek: bye ? 10 : null, lifetimeValue: null, lifetimeValueChange: null, consensus: null, consensusValueAdj: null, age: 21 + Math.floor(r() * 12) };
    if (!bye && mode !== 'none' && !(['K', 'DEF'].includes(pos) && seed % 3 === 0) && chance(0.94)) {
      const row = { playerId: id, pos, team, proj: Math.max(0.2, Math.round((MEAN[pos] + (r() - 0.5) * 2 * MEAN[pos] * 0.8) * 10) / 10) };
      rows.set(id, row); fileRows.push(row);
    }
    return p;
  };
  for (const t of PAIRS.flat()) fileRows.push({ pos: 'WR', team: t, proj: 1 }); // the file covers the league
  const roster = [], need = { QB: 1, RB: 3, WR: 3, TE: 1, ...(slots.includes('K') ? { K: 1, DEF: 1 } : {}), ...(slots.includes('SUPER_FLEX') ? { QB: 2 } : {}) };
  for (const [pos, k] of Object.entries(need)) for (let i = 0; i < k; i++) roster.push(person(pos));
  while (roster.length < slots.length - (chance(0.2) ? 1 : 0)) roster.push(person(pick(['QB', 'RB', 'RB', 'WR', 'WR', 'TE'])));
  const parked = { taxi: [], reserve: [] };
  if (chance(0.3)) { const p = person('RB'); roster.push(p); parked[pick(['taxi', 'reserve'])].push(p.playerId); }
  // A lineup somebody set by hand: legal, not good.
  const out = new Set([...parked.taxi, ...parked.reserve]), starters = starting.map((s) => {
    const c = roster.filter((p) => !out.has(p.playerId) && fits(s, p));
    if (!c.length || chance(0.03)) return '0';
    const p = pick(c); out.add(p.playerId); return p.playerId;
  });
  rows.forEach((row) => { row.rank = 1 + [...rows.values()].filter((x) => x.proj > row.proj).length; });
  const free = Array.from({ length: 30 }, () => person(pick(['QB', 'RB', 'RB', 'WR', 'WR', 'TE', ...(slots.includes('K') ? ['K', 'DEF'] : [])])));
  const isDynasty = chance(0.5);
  return {
    league: { roster_positions: slots, settings: { playoff_teams: 6 } }, isDynasty, myRoster: { starters, ...parked },
    myPlayers: roster.map((p) => ({ ...p, weekly: rows.get(p.playerId) ?? null })), opponentPlayers: [],
    freeAgents: free.sort((a, b) => (a.rank ?? 1e5) - (b.rank ?? 1e5)), nflState: { season_type: 'regular', week: 10, display_week: 10 },
    weekly: mode === 'none' ? null : { week: mode === 'old' ? 9 : 10, byPlayerId: rows, rows: fileRows },
    scores: ticks === 'off' ? undefined : ticks === 'unknown' ? null : games, scoresAt: ticks === 'on' ? now - 60000 : null, now,
    oldRankings: chance(0.15), injuriesAt: now - 60000,
  };
}
