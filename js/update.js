// New versions of the app.
//
// The service worker (sw.js) keeps one complete copy of a release on the phone and opens the app from it, so it opens without
// waiting for a connection. A newer release is loaded in the background and waits. It takes over when that disturbs nobody: when
// the app goes to the background, or when "Update" is tapped. Never while something is being typed, on Setup, or during a refresh.

import { RELEASE } from './release.js';

let waiting = null;   // the worker of a newer release, complete and ready
let taking = false;   // it was asked to take over: open the app again once it has
let tell = () => {};  // repaint the strip
let busy = () => false;

export const updateReady = () => !!waiting;
export const release = RELEASE;

const ask = (worker, what) => new Promise((resolve) => {
  const channel = new MessageChannel(), timer = setTimeout(() => resolve(null), 3000);
  channel.port1.onmessage = (e) => { clearTimeout(timer); resolve(e.data); };
  worker.postMessage(what, [channel.port2]);
});

async function found(worker) {
  // The same release as the one on the screen (the first visit, or the app before this way of working): nothing to open again.
  if (await ask(worker, 'release') === RELEASE) { worker.postMessage('activate'); return; }
  waiting = worker;
  tell();
}

export function takeUpdate() {
  if (!waiting) return;
  // It is in charge already: an earlier version put back on the site takes over by itself, and so does "Update" tapped in another window.
  if (waiting.state !== 'installed') { location.reload(); return; }
  taking = true;
  waiting.postMessage('activate');
}

// Setup, "Check for a new version": 'ready' | 'current' | 'failed' (the site was not reached, or the new copy did not arrive whole) | 'none'.
export async function checkForUpdate() {
  const reg = await navigator.serviceWorker?.getRegistration().catch(() => null);
  if (!reg) return 'none';
  try { await reg.update(); } catch { return 'failed'; }
  const w = reg.installing;
  if (w) await new Promise((done) => { const look = () => { if (w.state !== 'installing') done(); }; w.addEventListener('statechange', look); look(); });
  if (w?.state === 'redundant') return 'failed';
  return reg.waiting || updateReady() ? 'ready' : 'current';
}

export function startUpdates({ onChange, isBusy }) {
  tell = onChange; busy = isBusy;
  const sw = navigator.serviceWorker;
  if (!sw) return;
  sw.addEventListener('controllerchange', () => { if (taking) location.reload(); });
  const begin = async () => {
    try {
      const reg = await sw.register('./sw.js', { updateViaCache: 'none' });
      const watch = (w) => w?.addEventListener('statechange', () => { if (w.state === 'installed' && reg.waiting === w && sw.controller) found(w); });
      if (reg.waiting && sw.controller) found(reg.waiting);
      watch(reg.installing);
      reg.addEventListener('updatefound', () => watch(reg.installing));
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {}); // the phone keeps the app alive for days
        else if (waiting && !busy()) takeUpdate();
      });
    } catch { /* no service worker: the app works from the network */ }
  };
  if (document.readyState === 'complete') begin(); else window.addEventListener('load', begin);
}
