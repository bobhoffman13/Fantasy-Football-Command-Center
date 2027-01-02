// Service worker: one complete copy of one release on the phone, and the app always opens from that copy.
//
// - A release is the list below. Every file is loaded and compared with its fingerprint BEFORE the release can be used. One file that
//   is missing, old or cut off, and the whole new copy is thrown away; the release before it stays in use. So old and new files never
//   mix, and a release that was loaded halfway is never opened.
// - The app opens without asking the network for its own files: a slow or silent connection cannot hold it back.
// - A newer release is found in the background and waits until the page asks for it (js/update.js), or until no page is open.
// - Way back: put the earlier files on the site, including the earlier sw.js. Phones load it like any newer release. The worker used
//   until the end of 2026 (cache "ffcc-v1", network first) takes over by itself and removes these copies.
// - Calls to Sleeper and the other services are not touched here; js/api/ keeps and dates those answers.
//
// The list is written by tools/release-files.mjs. Do not edit it by hand.
// <release>
const RELEASE = 'df4972510e';
const FILES = {
  './app.webmanifest': 'sha256-ct55+/eNXEr0fr/xK8gokAxNxsqoC9g4RVkQxUPjTkk=',
  './css/styles.css': 'sha256-Q4/pslT/qcxSTeryZvHPx3Pl3Nz1JatBCO8FzR1nMZs=',
  './icons/icon-180.png': 'sha256-/8NqtAgG539Fl6tvF+o5ny3lrAA9osrs85Sf/NqoJ/w=',
  './icons/icon-512.png': 'sha256-km+SQiOfV/yphBeyXofI3WmoRuvrJJKy70G1wOe5Wy8=',
  './icons/icon.svg': 'sha256-vlhdxGwcXvaJvx1ZuWEhCYFlqgVZy4GT/KtyNIW6V+Q=',
  './index.html': 'sha256-6rZDydCTq1P8XEbw91ARInrOIf6QFkBs2i2oL2AgF+Q=',
  './js/activity.js': 'sha256-6DbTAZURVbtr07m0PlayA0vDhDt9ocyAR9kq40arECA=',
  './js/api/fantasycalc.js': 'sha256-5S2iYIfckFTAycPu95a6cuRuwaGcaoacqvT4k3lTsW4=',
  './js/api/kept.js': 'sha256-fMyZZPjMqoP5fyzSznNVbX2JBX/i/HfUHu2K13MQwK8=',
  './js/api/sleeper.js': 'sha256-Z4o+QHnD3IZ9s4n5cKHziU6mtJSxJWodOh6Qdv01K9s=',
  './js/data/constants.js': 'sha256-c/U7NylHTp2G7ARkhoWTE+uk+Hhlf9/knpQEDkemeLg=',
  './js/data/templates.js': 'sha256-PXfFL8T/nGFDCiXuhRbozj/rEuao1btrR33irmn8nmM=',
  './js/lib/acrossleagues.js': 'sha256-d8she69gbJM9MqWV4vkgWsLdl3m2/2Jg675uXfcvrrY=',
  './js/lib/actionplan.js': 'sha256-bJESZpX86244mPVlg2WY/Or2NdxJJB0lr/af6IZj4LY=',
  './js/lib/advice.js': 'sha256-e7RKPILkQtHdST+Z6H8otfVGClBMSxNI2tSGzWKIo/I=',
  './js/lib/advicefacts.js': 'sha256-Oi5JKJdgkF3MlvmMEg05fcUoopXQh73w7EbBhY8Laqk=',
  './js/lib/advicetext.js': 'sha256-2Fvyzr3+343p06Ylex6Z8sCpppL7eFycBgP1F/YuYl0=',
  './js/lib/alertconfig.js': 'sha256-Bm1zBNgQ7vMMTiCFQu+j14F6xk5yaqvXf/h3VsNqH5g=',
  './js/lib/asof.js': 'sha256-1O/T7K2IqTsNntOcsfaDSginkubxm9wgRuTKYjAOhjE=',
  './js/lib/autosync.js': 'sha256-yEsVQFEy5RyQVkC5O5N1ZRaRMsYhq787i5/bZ9Sgt6A=',
  './js/lib/clockwatch.js': 'sha256-Puy+cH0i4wJ8VB8towtfz75KmSvATTIPYX1WYdqm/GI=',
  './js/lib/csv.js': 'sha256-xFUP9DmfDXV5DcTmOg0r2u9K9Yoh2JN3XCD49e8B8h8=',
  './js/lib/dom.js': 'sha256-ZgIvfSC6rfy+x78TAPMk/tsE3du52pieWvWKHvN/ElU=',
  './js/lib/draftstrategy.js': 'sha256-NPlOCHIZwdJtutKkGzG6jtGU0fw3JBEXxpgT4DXBisQ=',
  './js/lib/format.js': 'sha256-0NGuDXNRsFBx81YjDgN9wtFJLXEdI2fRr0oI6ugtSdI=',
  './js/lib/freshness.js': 'sha256-ic7LdMlGftNCxd1QFzZmMvL+Asj0UY9xhcmhCGgzJAI=',
  './js/lib/gameclock.js': 'sha256-i08nxvjfiqYJPZDC7cYqHaUiRZ91Q7uyoHn072QUcsw=',
  './js/lib/idb.js': 'sha256-+3TZp2e8XVbzpxAXD/xClo94ump2I9pz5Dx5ggoh2hM=',
  './js/lib/league.js': 'sha256-pZKCDT9a5bjzwlTtk+0q8jZtVkxLLDpHa1LmEc6uKgM=',
  './js/lib/lineup.js': 'sha256-V1Nv38z62/gKAyjDNhzsmWeyLMKo3XSGMFDnnAwoiVY=',
  './js/lib/match.js': 'sha256-hKPiUn3rADIb42b1LbWN+Yrbb/DLicxpKvAyG9a18Dk=',
  './js/lib/maxflow.js': 'sha256-i/bAcOGn60RfnHsDD0eKERpgFOiEiDkJafU8m3BIl90=',
  './js/lib/players.js': 'sha256-egUxhvgHWB7Dg3fC3b7GivqELGhuNJWIWF5eUwQN85A=',
  './js/lib/playoffinsights.js': 'sha256-1D183LPzJgpGiU/S3+3H3eIduorxl4BNQFfpQVBtcaY=',
  './js/lib/playoffmsg.js': 'sha256-y4XH/udkGSOyOjFw0wO8EPjGM5TTXg+CkgGF0Wl6pnQ=',
  './js/lib/playoffs.js': 'sha256-Dule7td2tWbiYgnsirgQWeHIevK8rdYFNiKZTf/13co=',
  './js/lib/playoffsim.js': 'sha256-alIz2tRLfiZMlx+j+EjvLSr/GpBWTpsf02pZ8cBUw5E=',
  './js/lib/refreshflow.js': 'sha256-sNuCuNOnSeYnwTI7ygcpqYKCgPc82+QIRvPGwQlvmHU=',
  './js/lib/rollover.js': 'sha256-TOgugNSdCaX1XdIsLtBjKItUQw/vT8EY2DiXhiIH7Uc=',
  './js/lib/rosterrank.js': 'sha256-u5rtf1qD0s2O8rGRd8rybPgaXMBS1I+tAf0/JSRICAI=',
  './js/lib/session.js': 'sha256-WWzc9l4JUl3F1n1RKIjvN17n0tG4XoMNZ1Gvr6q7YWI=',
  './js/lib/teams.js': 'sha256-uM4W+bn6U0dIa7s48KdN1xC9U4jidy57sUQyDUUIZSU=',
  './js/lib/tradevalue.js': 'sha256-mRPRc4XC/PiShlbHFUqsk10mOvDKuYac7LJYHEFjTCw=',
  './js/lib/weekly.js': 'sha256-4SYTuFYOkJBrrOjqO/9W/EsQVebw9MVHpHgmaq3k/cg=',
  './js/main.js': 'sha256-vnsJy1bupVZ7kM/PtbZ1XRioZLx218AljbVY5xe9MFw=',
  './js/rankingsync.js': 'sha256-ZtdE1vgsddB/xKEJRA2K/tFZZhIg/XBClvZHbqDzVdY=',
  './js/refresh.js': 'sha256-fbFHzT00USscBruFJmNZzCZags8TlNuynotRJN0j/KI=',
  './js/release.js': 'sha256-UtPV38c/MceDNvvncvKJfNQCmfxrS2RTxdShcgAI04Q=',
  './js/rescue.js': 'sha256-/ficjbNoMim7XKD8KkPucp9EJMoASsPpPRRugXe5+vs=',
  './js/router.js': 'sha256-a1E/H3fhojzpGBwsU/Vqx1BveTd6ljfHT1TsOxpGdbg=',
  './js/store.js': 'sha256-Kud1iFJ1eevu3rLu+6/55t9zR37PeOs1uDfE3/saGbU=',
  './js/update.js': 'sha256-zjIjZZQbc9jVxpk9JkUu0tQiz+g33uIRTg8zSHiMtkQ=',
  './js/views/acrossweek.js': 'sha256-PUspv9RV54KMtTfSpuE9fWYjhRaIq2zlHbFEeMA9Rtc=',
  './js/views/commish.js': 'sha256-AVLYKjUzUqAd/DP7gRu8YVNsZMClFJzEqNdgdUp611I=',
  './js/views/components.js': 'sha256-NH1g8/WuhTh0M6Ztl2yxDKOeRAF5d9po8XUsBrynucY=',
  './js/views/draft.js': 'sha256-eicTDwcQT1iqJXNotVnUdfFY7LUQrFq63S8h8EJ8erc=',
  './js/views/freeagents.js': 'sha256-dmKlTqDewqeZhxn6izMsZffGY+uPTj+LCNzrIWM0yXI=',
  './js/views/home.js': 'sha256-nw2B1nYnwAiFg1RSq0OB/ZKEUWfgO2m3VdRUEDGNuJc=',
  './js/views/leagues.js': 'sha256-rrV/QoFuATuS6rMVggQPh6CDcRGKjV70R3g1GYhM46Y=',
  './js/views/lineupview.js': 'sha256-pvNgAxu8kKpXy1dOmBXPxq181xtDh+mhgFxr6mykta4=',
  './js/views/matchup.js': 'sha256-kYdUu+MtuIRG92quKLQVAvXTzvfJUUjxnd0pouC77CY=',
  './js/views/overview.js': 'sha256-XqLrV2rFTWAcNkOFBwryGlfcCmOdnzaecMyxQuGR6oY=',
  './js/views/playoffrace.js': 'sha256-/QPjLAsKW812D7L93uMS+m9RcGd8h8SczJTBD17gmGQ=',
  './js/views/refreshui.js': 'sha256-nRZVJubTaE7kjGkxbxrRY28aHBGIMBbhY8jMbm8FOW4=',
  './js/views/rosterrank.js': 'sha256-qu952dSvevpgIecLmsifJj59wIvMFx0VBL47/yecCvc=',
  './js/views/setup.js': 'sha256-IkiB05gfQ4bJmlWnqQ3hCneHp223RF6QzuZJxkZ+3NY=',
  './js/views/sourcehealth.js': 'sha256-Xa3TTHpfH7hLgAZB48is8vdTlFP/XMYcEtVdMJivg40=',
  './js/views/targets.js': 'sha256-bsSW5HY9YLyMVaZQzilKSTNynwMSziVejoX0fAnXETE=',
  './js/views/tools.js': 'sha256-K2PQ1qjY7TW2fd/xuQSxD22TzQZlnUAbBRsRlyyaz3k=',
  './js/views/tradefinder.js': 'sha256-ZMOrqgvo5jMVEGsgnetp3EwW6hgbVysk0G2/tqLZuA0=',
  './js/views/useadvice.js': 'sha256-Ftly3Hm/BCzxj/f2c+M288d6Cfk/qh2RXA5oE/V6Mu8=',
  './js/views/waivers.js': 'sha256-uIBXOHUHXm5BwryQ4sIqRTkqt2U5Ke8wBP3yotyXo+g=',
};
// </release>

const CACHE = `ffcc-${RELEASE}`;
const SCOPE = new URL('./', self.location.href).pathname;

self.addEventListener('install', (event) => event.waitUntil((async () => {
  const inUse = await caches.has(CACHE); // the site went back to the release on the screen: that copy is not ours to remove
  const cache = await caches.open(CACHE);
  try {
    await Promise.all(Object.entries(FILES).map(async ([path, integrity]) => {
      const res = await fetch(path, { integrity, cache: 'no-cache' }); // ask the site, not the browser's 10-minute copy
      if (!res.ok) throw new Error(`${path}: ${res.status}`);
      await cache.put(path, res);
    }));
  } catch (e) {
    if (!inUse) await caches.delete(CACHE);
    throw e;
  }
})()));

self.addEventListener('activate', (event) => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('ffcc-') && key !== CACHE) await caches.delete(key);
  await self.clients.claim(); // a page of this same release that came from the network
})()));

self.addEventListener('message', (event) => {
  if (event.data === 'release') event.ports[0]?.postMessage(RELEASE);
  if (event.data === 'activate') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE)) return;
  const path = `./${url.pathname.slice(SCOPE.length) || 'index.html'}`;
  if (!Object.hasOwn(FILES, path)) return; // not part of the app
  // Not caches.open(): that would make the copy again, empty, when the next release has just removed it.
  event.respondWith(caches.match(path, { cacheName: CACHE }).catch(() => null).then((kept) => kept || fetch(req)));
});
