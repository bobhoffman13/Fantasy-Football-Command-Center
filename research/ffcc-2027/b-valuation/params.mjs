// Node-only helper: loads the shared JSON parameters. In a browser, fetch the same files and pass them to createEngine().
import { readFileSync, existsSync } from 'node:fs';
import { createEngine, picksFromParams } from './engine.mjs';

const read = (name) => { const u = new URL(`../shared/params/${name}`, import.meta.url); return existsSync(u) ? JSON.parse(readFileSync(u)) : null; };
export const aging = read('aging.json');
export const picks = read('picks.json');

// Engine for a league made by shared/js/fixtures.mjs makeLeague().
export function engineFor(L, opts = {}) {
  const pickValue = opts.pickValue ?? (picks ? picksFromParams(picks, { league: L.league, teams: L.teams, season: L.season }) : null);
  return createEngine({ league: L.league, universe: L.universe, teams: L.teams, freeAgents: L.freeAgents, aging, ...opts, pickValue });
}
