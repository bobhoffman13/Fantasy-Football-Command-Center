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

const memCache = new Map(); // paramKey -> { ts, map }
const inFlight = new Map(); // paramKey -> Promise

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

// Rookie-pick rows of the same answer ("2027 1st (Early)", "2028 2nd"): they carry no Sleeper id. Kept beside the map as map.picks, [{ name, value }],
// so the players' map and everything that reads it stay as they were; only the Trade lab reads them.
const isPickRow = (e) => e?.player?.position === 'PICK' && typeof e.player.name === 'string' && Number(e.value) > 0;
function withPicks(map, picks) { Object.defineProperty(map, 'picks', { value: Array.isArray(picks) ? picks : [], enumerable: false, configurable: true }); return map; }

// Returns Map(sleeperId -> { value, overallRank, positionRank, trend }) or null on
// any failure. Never throws.
export async function getConsensusValues(params) {
  const key = paramKey(params);

  if (inFlight.has(key)) return inFlight.get(key);
  if (!memCache.has(key)) { // the last answer stays on the phone, so opening the app again asks nobody
    const kept = await idbGet(`consensus:${key}`);
    if (kept?.ts <= Date.now() && kept.entries?.length && !memCache.has(key)) memCache.set(key, { ts: Array.isArray(kept.picks) ? kept.ts : 0, map: withPicks(new Map(kept.entries), kept.picks) }); // a copy saved before pick rows existed is stale
    if (inFlight.has(key)) return inFlight.get(key);
  }
  const cached = memCache.get(key);
  if (cached && Date.now() - cached.ts < CACHE_MS) return cached.map;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return cached ? cached.map : null;
  }

  const url = `${BASE}?isDynasty=${params.isDynasty}&numQbs=${params.numQbs}`
    + `&numTeams=${params.numTeams}&ppr=${params.ppr}`;

  const promise = (async () => {
    try {
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) return cached ? cached.map : null;
      const data = await res.json();
      if (!Array.isArray(data)) return cached ? cached.map : null;
      const map = new Map(), picks = [];
      for (const entry of data) {
        const sid = entry?.player?.sleeperId;
        if (!sid || entry?.player?.position === 'PICK') { if (isPickRow(entry)) picks.push({ name: entry.player.name, value: Number(entry.value) }); continue; } // a pick never becomes a player, even with an id
        map.set(String(sid), {
          value: Number(entry.value) || 0,
          overallRank: Number(entry.overallRank) || null,
          positionRank: Number(entry.positionRank) || null,
          trend: Number(entry.trend30Day) || 0,
        });
      }
      if (!map.size || !pricesLookRight(map)) return cached ? cached.map : null;
      withPicks(map, picks);
      memCache.set(key, { ts: Date.now(), map });
      idbSet(`consensus:${key}`, { ts: Date.now(), entries: [...map], picks }); // fire and forget
      return map;
    } catch {
      // Network error / CORS / bad JSON — consensus is optional, so swallow it.
      return cached ? cached.map : null;
    }
  })();

  inFlight.set(key, promise);
  try {
    return await promise;
  } finally {
    inFlight.delete(key);
  }
}
