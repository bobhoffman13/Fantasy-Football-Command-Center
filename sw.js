// Service worker for Fantasy Football Command Center.
//
// Strategy: NETWORK-FIRST for same-origin app files. When online, every file is
// fetched fresh from the network in the same load, so you can never get a stale
// mix of old + new ES modules (the cause of post-deploy white screens). A copy
// is cached so the app still launches OFFLINE, falling back to the last good
// version. Cross-origin requests (the Sleeper API) are left untouched — the app
// manages its own API caching/offline handling.

const CACHE = 'ffcc-v1';
// Every file the app needs to start, so the first offline launch after the first visit is not a blank screen.
// Keep this list equal to the modules js/main.js loads (test/audit/platform/static.test.mjs checks it).
const CORE = [
  './',
  './index.html',
  './app.webmanifest',
  './css/styles.css',
  './js/activity.js',
  './js/api/fantasycalc.js',
  './js/api/sleeper.js',
  './js/data/constants.js',
  './js/data/templates.js',
  './js/lib/actionplan.js',
  './js/lib/alertconfig.js',
  './js/lib/autosync.js',
  './js/lib/clockwatch.js',
  './js/lib/csv.js',
  './js/lib/dom.js',
  './js/lib/draftstrategy.js',
  './js/lib/format.js',
  './js/lib/gameclock.js',
  './js/lib/idb.js',
  './js/lib/league.js',
  './js/lib/lineup.js',
  './js/lib/match.js',
  './js/lib/maxflow.js',
  './js/lib/players.js',
  './js/lib/playoffinsights.js',
  './js/lib/playoffmsg.js',
  './js/lib/playoffs.js',
  './js/lib/playoffsim.js',
  './js/lib/rollover.js',
  './js/lib/rosterrank.js',
  './js/lib/teams.js',
  './js/lib/tradevalue.js',
  './js/lib/weekly.js',
  './js/main.js',
  './js/rankingsync.js',
  './js/router.js',
  './js/store.js',
  './js/views/commish.js',
  './js/views/components.js',
  './js/views/draft.js',
  './js/views/freeagents.js',
  './js/views/home.js',
  './js/views/leagues.js',
  './js/views/lineupview.js',
  './js/views/matchup.js',
  './js/views/overview.js',
  './js/views/playoffrace.js',
  './js/views/rosterrank.js',
  './js/views/setup.js',
  './js/views/targets.js',
  './js/views/tools.js',
  './js/views/tradefinder.js',
  './js/views/waivers.js',
];
const savedCopyClients = new Set(); // pages that were answered from the saved copy
const NETWORK_WAIT_MS = 5000; // connected but silent: after this long a saved copy answers instead

self.addEventListener('install', (event) => {
  self.skipWaiting(); // activate the new worker immediately
  event.waitUntil(
    caches.open(CACHE).then((c) => Promise.all(CORE.map((u) => fetch(u, { cache: 'reload' }).then((r) => (r.ok ? c.put(u, r) : null)).catch(() => {})))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim(); // take control of open pages right away
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // let Sleeper API calls pass through

  // The page itself may be answered from the saved copy when the network is silent (NETWORK_WAIT_MS). Then every module that page
  // asks for comes from the saved copy too: a new main.js with an old store.js would be a white screen. Other modules wait for the network.
  const isPage = req.mode === 'navigate';
  const clientId = isPage ? event.resultingClientId : event.clientId;
  event.respondWith((async () => {
    try {
      if (!isPage && clientId && savedCopyClients.has(clientId)) {
        const old = await caches.match(req);
        if (old) return old;
      }
      // 'no-cache': always ask the server, never answer from the browser's own 10-minute copy.
      const network = fetch(req, { cache: 'no-cache' }).then(async (fresh) => {
        if (fresh && fresh.ok) { const cache = await caches.open(CACHE); cache.put(req, fresh.clone()); }
        return fresh;
      });
      network.catch(() => {});
      if (!isPage) return await network; // modules: the network, the saved copy only when it fails outright (below)
      const slow = new Promise((resolve) => setTimeout(() => resolve(null), NETWORK_WAIT_MS));
      const first = await Promise.race([network, slow]);
      if (first) return first;
      const saved = await caches.match(req);
      if (saved) { if (clientId) savedCopyClients.add(clientId); return saved; }
      return await network; // none saved: keep waiting
    } catch {
      const cached = await caches.match(req);
      if (cached) { if (isPage && clientId) savedCopyClients.add(clientId); return cached; }
      if (req.mode === 'navigate') {
        const shell = await caches.match('./index.html');
        if (shell) return shell;
      }
      throw new Error('offline and not cached');
    }
  })());
});
