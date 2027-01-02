// The way out when the app itself does not start. It opens from a copy on the phone, so a copy that cannot start would fail
// every time. This small file depends on nothing else: if the app has not begun after a while and the site can be reached, it
// removes the copy of the app's files (never rankings, settings or anything else you saved) and opens the app from the network, once.
(function () {
  var WAIT = 12000, KEY = 'ffcc:rescued';
  function started() { return window.__ffccStarted === true; }
  function reset() {
    return fetch('./sw.js', { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('not reachable');
      return navigator.serviceWorker ? navigator.serviceWorker.getRegistrations() : [];
    }).then(function (list) {
      return Promise.all(list.map(function (r) { return r.unregister(); }));
    }).then(function () { return window.caches ? caches.keys() : []; }).then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k.indexOf('ffcc-') === 0; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { location.reload(); });
  }
  function say() {
    var app = document.getElementById('app');
    if (!app || started()) return;
    var box = document.createElement('div'), text = document.createElement('p'), again = document.createElement('button');
    box.className = 'recovery'; text.textContent = 'The app did not start. Your rankings and settings are still on this phone.';
    again.className = 'btn btn-primary'; again.textContent = 'Load the app again';
    again.onclick = function () { again.disabled = true; reset().catch(function () { again.disabled = false; text.textContent = 'The site cannot be reached right now. Try again with a connection.'; }); };
    box.appendChild(text); box.appendChild(again);
    app.textContent = ''; app.appendChild(box);
  }
  // Only when the page came from a copy of this kind: a first visit over a weak connection is slow, not broken.
  function fromCopy() {
    if (!navigator.serviceWorker || !navigator.serviceWorker.controller || !window.caches) return Promise.resolve(false);
    return caches.keys().then(function (keys) { return keys.some(function (k) { return /^ffcc-[0-9a-f]{10}$/.test(k); }); });
  }
  setTimeout(function () {
    if (!started()) fromCopy().then(function (yes) { if (yes && !started()) act(); }, function () {});
  }, WAIT);
  function act() {
    var before = null;
    try { before = sessionStorage.getItem(KEY); sessionStorage.setItem(KEY, '1'); } catch (e) { before = '1'; }
    if (before) { say(); return; }
    reset().catch(say);
  }
})();
