// Several invented leagues at once, rendered by the real views (the audit harness knows one league at a time).
import { setWorld, person, extraRoutes, app, ME, renderView, settle } from '../audit/core/harness.mjs';
import { game } from './games.mjs';

const onFocus = new Set(); // what the app does when it comes back to the foreground
globalThis.addEventListener = (type, fn) => { if (type === 'focus') onFocus.add(fn); };
globalThis.removeEventListener = (type, fn) => { if (type === 'focus') onFocus.delete(fn); };
export const comeBack = () => { for (const fn of [...onFocus]) fn(); };
const open = new Set(); // screens of this test; closed before the next one, as the router does
export async function view(path) { const v = await renderView(path), close = v.cleanup; v.cleanup = () => { open.delete(v); close?.(); }; open.add(v); return v; }
let world = 0;

export const HOUR = 3600e3;
const kept = new Map(); // the phone's small storage
globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, String(v)); }, removeItem: (k) => { kept.delete(k); }, clear: () => kept.clear() };
// id: [name, position, NFL team, season rank, points this week, extra Sleeper fields]
export const PEOPLE = {
  q1: ['Alden Pryce', 'QB', 'BUF', 20, 21], q2: ['Corin Vale', 'QB', 'SEA', 60, 17],
  star: ['Dario Quill', 'RB', 'PHI', 3, 19, { depth_chart_order: 1 }], next: ['Evan Stroud', 'RB', 'PHI', 140, 9.8, { depth_chart_order: 2 }],
  r2: ['Felix Harrow', 'RB', 'BUF', 30, 13], r3: ['Gideon Marsh', 'RB', 'SEA', 90, 8], r4: ['Hollis Crane', 'RB', 'DEN', 170, 5],
  w1: ['Ivor Lang', 'WR', 'BUF', 12, 16], w2: ['Jonah Reed', 'WR', 'SEA', 45, 12], w3: ['Kellan Frost', 'WR', 'DEN', 110, 7], w4: ['Lorne Abbey', 'WR', 'DAL', 190, 4],
  t1: ['Milo Sayer', 'TE', 'SEA', 70, 9], t2: ['Nolan Birch', 'TE', 'DEN', 160, 6],
  x1: ['Oren Tull', 'WR', 'KC', 100, 8], x2: ['Piers Wynn', 'WR', 'KC', 120, 7],
};
export const name = (id) => PEOPLE[id][0];
const SLOTS = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'BN', 'BN', 'BN'];

// Sunday: BUF, DAL and PHI at `early`, SEA at `mid`, DEN at `late` (hours from the moment the leagues exist: setWorld moves the clock).
export const sunday = ({ early = 2, mid = 5, late = 9 } = {}) => (t0) => {
  const g = (h, a, at) => { const gone = Date.now() >= t0 + at * HOUR; return game(h, a, { at: t0 + at * HOUR, wk: 10, season: '2027', started: gone, live: gone, status: gone ? 'in_game' : 'pre_game' }); };
  return () => [g('PHI', 'DAL', early), g('BUF', 'NE', early), g('GB', 'CHI', early), g('SEA', 'SF', mid), g('LAR', 'ARI', mid), g('DEN', 'KC', late)];
};

// leagues: [{ name, mine: [ids], starters: [ids], theirs: [ids], dynasty, slots, scoring }]
export async function several({ leagues, people = {}, games = undefined, weekly = true, weeklyWeek = 10, nfl = {} }) {
  const who = { ...PEOPLE, ...people }, players = {};
  for (const [id, [n, pos, team, , , extra]] of Object.entries(who)) players[id] = person(id, n, pos, { team, depth_chart_order: null, ...extra });
  const rows = (pick) => Object.values(who).map(([n, pos, team, rank, proj]) => ({ name: n, pos, team, rank, proj, lifetimeValue: 9000 - 20 * rank })).filter(pick);
  const base = String(770000 + ++world), of = (i) => `${base}00000000000${i}`;
  const L = (l, i) => ({ league_id: of(i), name: l.name, season: '2027', total_rosters: 2, roster_positions: l.slots || SLOTS, status: 'in_season',
    scoring_settings: { rec: 0.5, pass_td: 4, ...l.scoring }, settings: { type: l.dynasty ? 2 : 0, playoff_teams: 6, playoff_week_start: 15, reserve_slots: 1, taxi_slots: 1 } });
  const ids = Object.keys(who);
  const rosters = leagues.map((l) => [{ roster_id: 1, owner_id: ME, players: l.mine, starters: l.starters, taxi: l.taxi || null, reserve: l.reserve || null, settings: { wins: 5, losses: 4, ties: 0, fpts: 900 } },
    { roster_id: 2, owner_id: 'u2', players: l.theirs || [], starters: (l.theirs || []).slice(0, 1), settings: { wins: 4, losses: 5, ties: 0, fpts: 880 } }]);
  const first = L(leagues[0], 0);
  for (const v of [...open]) v.cleanup();
  document.body.childNodes = []; extraRoutes.length = 0; // the screen of an earlier test would still load, with the earlier answers
  const w = await setWorld({ players, league: first, isDynasty: !!leagues[0].dynasty, rosters: [{ players: leagues[0].mine, starters: leagues[0].starters }, { players: [] }],
    rankings: rows((r) => r.rank != null), weekly: weekly ? rows((r) => r.proj != null) : null, weeklyWeek, nfl });
  const all = leagues.map((l, i) => (i ? L(l, i) : w.league)), scores = games?.(Date.now());
  extraRoutes.push(
    [new RegExp(`/league/${base}0+(\\d)/rosters$`), (i) => rosters[i]],
    [new RegExp(`/league/${base}0+(\\d)/users$`), [{ user_id: ME, display_name: 'Manager 1', metadata: {} }, { user_id: 'u2', display_name: 'Manager 2', metadata: {} }]],
    [/api\.sleeper\.com\/scores\/nfl\/regular\/2027\/\d+$/, () => scores?.()],
    [/\/players\/nfl$/, () => players],
  );
  w.store.setSession({ leagues: all });
  const profile = w.store.getProfiles()[0].id;
  leagues.forEach((l, i) => { w.store.updateMap('leagueTypes', all[i].league_id, l.dynasty ? 'dynasty' : 'redraft'); w.store.updateMap('assignments', all[i].league_id, profile); });
  return { store: w.store, leagues: all, rosters, players, ids, id: (n) => all.find((l) => l.name === n).league_id };
}

export const clean = (node) => node.textContent.replace(/\s+/g, ' ');
const pause = () => new Promise((r) => { setTimeout(r, 5); });
// Until the card has its answer: it reads the leagues after the list of leagues is on the screen.
export async function until(what, tries = 400) {
  for (let i = 0; i < tries; i++) { const x = what(); if (x) return x; await pause(); }
  throw new Error('did not happen');
}
export async function home() {
  const v = await view('home');
  const card = () => v.host.querySelector('.week-card');
  const ready = () => until(() => !card() || (!/Going through your/.test(card().textContent) && !card().querySelector('.plan-refresh')?.disabled));
  await ready();
  const groups = () => v.host.querySelectorAll('.week-group').map((g) => ({ el: g, title: clean(g.querySelector('.week-title')), text: clean(g),
    rows: Object.fromEntries(g.querySelectorAll('.week-row').map((r) => [clean(r.querySelector('.week-league')).replace('›', ''), clean(r)])) }));
  const group = (re) => groups().find((g) => re.test(g.title));
  const button = (re, within = card()) => within.querySelectorAll('button').find((b) => re.test(b.textContent));
  return { ...v, card, ready, groups, group, button, text: () => (card() ? clean(card()) : '') };
}
export async function lineupTab(store, leagueId) {
  store.setGlobalLeague(leagueId);
  const v = await view('lineupview');
  const card = (title) => v.host.querySelectorAll('.card').find((c) => title.test(c.textContent));
  return { ...v, card, changes: () => (card(/^Changes to make/) ? card(/^Changes to make/).querySelectorAll('.swap-row').map(clean) : []), ifOut: () => v.host.querySelectorAll('.ifout-row').map(clean),
    pickups: () => v.host.querySelectorAll('.pickup-row').map(clean), slots: () => v.host.querySelectorAll('.slot-row').map(clean) };
}
export async function planOf(v, leagueName) {
  const card = v.host.querySelectorAll('.league-card').find((c) => c.textContent.includes(leagueName));
  await card.querySelector('.lc-toggle').click();
  await settle(card);
  return () => card.querySelectorAll('.plan-action').map((r) => ({ title: clean(r.querySelector('.plan-title')), detail: clean(r.querySelector('.plan-detail')), el: r }));
}
