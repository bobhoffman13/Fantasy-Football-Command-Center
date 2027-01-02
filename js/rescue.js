// The way out when the app itself does not start. It opens from a copy on the phone, so a copy that cannot start would fail
// every time. This small file depends on nothing else: if the app has not begun after a while and the site can be reached, it
// removes the copy of the app's files (never rankings, settings or anything else you saved) and opens the app from the network, once.
(function () {
  var WAIT = 12000, KEY = 'ffcc:rescued';
  var PATIENCE = 8000;
  // The header: an app from before this file existed never says that it has started, but it does draw its screen. One that says
  // that it is starting (js/main.js) has to say that it has started too.
  function started() { return window.__ffccStarted === true || (!window.__ffccBooting && !!document.querySelector('.app-header')); }
  function reset(byItself) {
    var late = new Promise(function (_, no) { setTimeout(function () { no(new Error('no answer')); }, PATIENCE); });
    return Promise.race([fetch('./sw.js', { cache: 'no-store' }), late]).then(function (r) {
      if (!r.ok) throw new Error('not reachable');
      if (byItself && started()) throw new Error('it has started after all');
      return navigator.serviceWorker ? navigator.serviceWorker.getRegistration() : null; // this app's own, not those of other apps on the same address
    }).then(function (own) { return own && own.unregister(); }).then(function () { return window.caches ? caches.keys() : []; }).then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k.indexOf('ffcc-') === 0; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { location.reload(); });
  }
  function say() {
    var app = document.getElementById('app');
    if (!app || started()) return;
    var box = document.createElement('div'), text = document.createElement('p'), again = document.createElement('button');
    box.className = 'recovery'; text.textContent = 'The app did not start. Your rankings and settings are still on this phone.';
    again.className = 'btn btn-primary'; again.textContent = 'Load the app again';
    again.onclick = function () { again.disabled = true; text.textContent = 'Trying again…'; reset().catch(function () { location.reload(); }); }; // no connection: the copy may start this time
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
    reset(true).catch(say);
  }
})();
