// Sleeper's last answers, kept on the phone, and an honest account of which of them are on the screen.
//
// Without them a dead connection is an empty app. With them the danger is the opposite: a quick screen that looks current and is
// not. So an answer from the phone keeps the time at which Sleeper gave it, and until Sleeper has answered again it stays on the
// list below, which the strip above the tab bar reads on every screen (paintStrip in js/main.js).

import { idbGet, idbSet, idbKeys, idbDelete } from '../lib/idb.js';

const PREFIX = 'sleeper:';
const KEEP_MS = 30 * 24 * 60 * 60 * 1000; // leagues of an earlier season or account are not kept for ever

const standIns = new Map(); // url -> when Sleeper gave the copy that is in use instead of a new answer
const asking = new Set();   // urls that Sleeper is being asked for right now
const listeners = new Set();

export const readKept = async (url) => {
  const kept = await idbGet(PREFIX + url);
  return kept && Number.isFinite(kept.ts) && kept.ts <= Date.now() && kept.data != null ? kept : null;
};
export const writeKept = (url, ts, data) => idbSet(PREFIX + url, { ts, data }); // a full or closed database costs the copy, nothing else

export async function pruneKept(now = Date.now()) {
  for (const key of await idbKeys(PREFIX)) {
    const kept = await idbGet(key);
    if (!(kept?.ts > now - KEEP_MS)) await idbDelete(key);
  }
}

// { type: 'status' }: the account below changed. { type: 'fresh' }: a newer answer has replaced a copy that is on the screen.
// { type: 'same' }: it did, and it says the same as the copy: only the time is new.
export function onSleeper(fn) { listeners.add(fn); return () => listeners.delete(fn); }
const tell = (type) => { for (const fn of [...listeners]) { try { fn({ type }); } catch (e) { console.error(e); } } };

export function askStarted(url) { asking.add(url); if (standIns.has(url)) tell('status'); }
export function askEnded(url, answered, same = false) {
  asking.delete(url);
  const replaced = answered && standIns.delete(url);
  tell(replaced ? (same ? 'same' : 'fresh') : 'status');
}
export const isStandIn = (url) => standIns.has(url);
export function useStandIn(url, ts) { if (standIns.get(url) !== ts) { standIns.set(url, ts); tell('status'); } }
export const standInUrls = () => [...standIns.keys()];
export function forgetStandIns() { standIns.clear(); tell('status'); }

// Of the copies in use whose address passes the test: when the oldest was given (null: none), and is Sleeper being asked for one?
export function standInStatus(test = () => true) {
  const urls = [...standIns.keys()].filter(test);
  return { since: urls.length ? Math.min(...urls.map((u) => standIns.get(u))) : null, asking: urls.some((u) => asking.has(u)) };
}
