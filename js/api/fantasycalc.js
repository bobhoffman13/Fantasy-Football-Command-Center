// Public-consensus values from FantasyCalc.
//
// FantasyCalc derives player values from real trades across a large public pool
// of leagues, so it's a good proxy for "what the average public thinks." Crucially
// each entry carries a Sleeper player id, so we map straight onto rosters with no
// name matching.
//
// This is the app's only third-party dependency. It is treated as strictly
// optional: every caller must handle a null result. If the request fails (network,
// CORS, schema drift), the Trade Finder degrades to your own Lifetime Value only.

import { idbGet, idbSet } from '../lib/idb.js';

const BASE = 'https://api.fantasycalc.com/values/current';
const CACHE_MS = 6 * 60 * 60 * 1000; // 6h — consensus moves slowly; their terms ask for at most one request in 3h per setting

const OLD_BUT_USEFUL_MS = 3 * 24 * 60 * 60 * 1000; // up to this age the last prices are used at once while new ones are fetched for the next time
const TIMEOUT_MS = 8000; // a silent connection must not hold back a plan that needs no prices

const memCache = new Map(); // paramKey -> { ts, map }
const inFlight = new Map(); // paramKey -> Promise
const readTimes = new WeakMap(); // map -> when it was fetched
function remember(key, ts, map) { readTimes.set(map, ts); memCache.set(key, { ts, map }); }

// Map a Sleeper league object + the app's dynasty/redraft flag to FantasyCalc's
// value query. FantasyCalc only accepts ppr of 0 / 0.5 / 1 and numQbs of 1 / 2.
export function leagueToConsensusParams(league, isDynasty) {
  const positions = league?.roster_positions || [];
  const qbSlots = positions.filter((p) => p === 'QB').length;
  const hasSuperflex = positions.includes('SUPER_FLEX') || qbSlots >= 2;
  const rawPpr = Number(league?.scoring_settings?.rec);
  const ppr = !Number.isFinite(rawPpr) ? 1 : rawPpr >= 0.75 ? 1 : rawPpr >= 0.25 ? 0.5 : 0;
  return {
    isDynasty: !!isDynasty,
    numQbs: hasSuperflex ? 2 : 1,
    numTeams: Number(league?.total_rosters) || 12,
    ppr,
  };
}

function paramKey(p) {
  return `${p.isDynasty ? 'dyn' : 'red'}:${p.numQbs}:${p.numTeams}:${p.ppr}`;
}

// TE premium = bonus points per TE reception (Sleeper: scoring_settings.bonus_rec_te).
// FantasyCalc's API has no TE-premium setting, so callers use this to approximate it.
// Returns 0 when the league isn't TE premium.
export function getTePremium(league) {
  const v = Number(league?.scoring_settings?.bonus_rec_te);
  return Number.isFinite(v) && v > 0 ? v : 0;
}

// Do these numbers look like prices? Most are above zero, and the players ranked first cost more than those ranked last.
// Catches a renamed field and a turned order. Wrong prices are worse than none: every tag in the Trade Finder rests on them.
export function pricesLookRight(map) {
  const all = [...map.values()], priced = all.filter((x) => x.value > 0), ranked = priced.filter((x) => x.overallRank).sort((a, b) => a.overallRank - b.overallRank);
  if (all.length < 20) return priced.length > 0;
  const q = Math.floor(ranked.length / 4), mean = (l) => l.reduce((s, x) => s + x.value, 0) / l.length;
  return priced.length >= all.length / 2 && (q < 1 || mean(ranked.slice(0, q)) > mean(ranked.slice(-q)));
}

// Returns Map(sleeperId -> { value, overallRank, positionRank, trend }) or null on
// any failure. Never throws.
export async function getConsensusValues(params) {
  const key = paramKey(params);

  const useful = () => { const c = memCache.get(key); return c && Date.now() - c.ts < OLD_BUT_USEFUL_MS ? c.map : null; };
  if (inFlight.has(key)) return useful() || inFlight.get(key);
  if (!memCache.has(key)) { // the last answer stays on the phone, so opening the app again asks nobody
    const kept = await idbGet(`consensus:${key}`);
    if (kept?.ts <= Date.now() && kept.entries?.length && !memCache.has(key)) remember(key, kept.ts, new Map(kept.entries));
    if (inFlight.has(key)) return useful() || inFlight.get(key);
  }
  const cached = memCache.get(key);
  if (cached && Date.now() - cached.ts < CACHE_MS) return cached.map;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return cached ? cached.map : null;
  }

  const url = `${BASE}?isDynasty=${params.isDynasty}&numQbs=${params.numQbs}`
    + `&numTeams=${params.numTeams}&ppr=${params.ppr}`;

  const promise = (async () => {
    const ts = Date.now(); // when it was asked
    try {
      const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout?.(TIMEOUT_MS) });
      if (!res.ok) return cached ? cached.map : null;
      const data = await res.json();
      if (!Array.isArray(data)) return cached ? cached.map : null;
      const map = new Map();
      for (const entry of data) {
        const sid = entry?.player?.sleeperId;
        if (!sid) continue;
        map.set(String(sid), {
          value: Number(entry.value) || 0,
          overallRank: Number(entry.overallRank) || null,
          positionRank: Number(entry.positionRank) || null,
          trend: Number(entry.trend30Day) || 0,
        });
      }
      if (!map.size || !pricesLookRight(map)) return cached ? cached.map : null;
      remember(key, ts, map);
      idbSet(`consensus:${key}`, { ts, entries: [...map] }); // fire and forget
      return map;
    } catch {
      // Network error / CORS / bad JSON — consensus is optional, so swallow it.
      return cached ? cached.map : null;
    }
  })();

  inFlight.set(key, promise);
  promise.finally(() => inFlight.delete(key)); // it never rejects
  return useful() || promise;
}

// When exactly these prices were fetched (0 = none). Newer ones may have come in since: a screen must not claim their time.
export const pricesReadAt = (map) => readTimes.get(map) || 0;
