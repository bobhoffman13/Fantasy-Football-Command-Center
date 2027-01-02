// Several invented leagues at once, rendered by the real views (the audit harness knows one league at a time).
import { setWorld, extraRoutes, app, ME, renderView, settle } from '../audit/core/harness.mjs';
import { inSleeper } from './invented.mjs';

const onFocus = new Set(); // what the app does when it comes back to the foreground
globalThis.addEventListener = (type, fn) => { if (type === 'focus') onFocus.add(fn); };
globalThis.removeEventListener = (type, fn) => { if (type === 'focus') onFocus.delete(fn); };
export const comeBack = () => { for (const fn of [...onFocus]) fn(); };
const open = new Set(); // screens of this test; closed before the next one, as the router does
export async function view(path) { const v = await renderView(path), close = v.cleanup; v.cleanup = () => { open.delete(v); close?.(); }; open.add(v); return v; }
let world = 0;

const kept = new Map(); // the phone's small storage
globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, String(v)); }, removeItem: (k) => { kept.delete(k); }, clear: () => kept.clear() };

// leagues, people: see invented.mjs; games: sunday(...)
export async function several({ leagues, people, games, weekly = true, weeklyWeek = 10, nfl = {} }) {
  const base = String(770000 + ++world), s = inSleeper({ leagues, people, me: ME, base });
  for (const v of [...open]) v.cleanup();
  document.body.childNodes = []; extraRoutes.length = 0; // the screen of an earlier test would still load, with the earlier answers
  const { store } = await setWorld({ players: s.players, league: s.leagues[0], isDynasty: !!leagues[0].dynasty, rosters: [{ players: leagues[0].mine, starters: leagues[0].starters }, { players: [] }],
    rankings: s.season, weekly: weekly ? s.week : null, weeklyWeek, nfl });
  const scores = games?.(Date.now()); // not before: setWorld moves the clock
  extraRoutes.push(
    [new RegExp(`/league/${base}0+(\\d)/rosters$`), (i) => s.rosters[i]],
    [new RegExp(`/league/${base}0+(\\d)/users$`), s.users],
    [/api\.sleeper\.com\/scores\/nfl\/regular\/2027\/\d+$/, () => scores?.()],
    [/\/players\/nfl$/, () => s.players],
  );
  store.setSession({ leagues: s.leagues });
  const profile = store.getProfiles()[0].id;
  leagues.forEach((l, i) => { store.updateMap('leagueTypes', s.leagues[i].league_id, l.dynasty ? 'dynasty' : 'redraft'); store.updateMap('assignments', s.leagues[i].league_id, profile); });
  return { ...s, store, id: (n) => s.leagues.find((l) => l.name === n).league_id };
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
