// The engine's shared parameter files (static JSON of the repository). Browser: fetched; tests pass a file reader. No other network access exists in this prototype.
const FILES = ['ppg', 'aging', 'picks'];
let cache = null;
async function defaultFetch(url) { const r = await fetch(url); if (!r.ok) throw new Error(`Could not load ${url.split('/').pop()} (${r.status}).`); return r.json(); }
export async function loadParams(fetchJson = defaultFetch) {
  if (cache && fetchJson === defaultFetch) return cache;
  const got = await Promise.all(FILES.map((n) => fetchJson(new URL(`../trade/shared/params/${n}.json`, import.meta.url).href)));
  const out = { ppg: got[0], aging: got[1], picks: got[2] };
  if (fetchJson === defaultFetch) cache = out;
  return out;
}
