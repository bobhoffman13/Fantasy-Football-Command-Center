// Keeps a screen honest while it stays open across a kick-off: ONE timer for the next moment the picture changes
// (a kick-off, or the scores list turning old), and a re-check whenever the app comes back to the foreground. A timer
// that iOS delayed or suspended does not matter: the visibility / focus / pageshow check compares Date.now() with the
// moment it was waiting for, and fires at once if that has passed. No polling and no request of its own: `onDue` decides
// what to do (the views re-ask the scores list, which has its own 2 minute cache, and repaint only what changed).
//
// watchClock({ next, onDue, host }) -> stop()
//   next(): ms since the epoch of the next boundary, or null (nothing ahead: no timer)
//   onDue(): called once the boundary has passed; the watcher arms itself again afterwards
//   host: the screen's element. Once it is no longer in the page the watcher removes itself.

const MAX_DELAY = 2 ** 31 - 1; // setTimeout's limit; a later boundary is simply re-armed when this one fires
const SLACK_MS = 250; // fire just after the boundary, never just before it

export function watchClock({ next, onDue, host = null }) {
  let timer = null, dueAt = null, stopped = false;
  const doc = typeof document !== 'undefined' ? document : null;
  const win = typeof window !== 'undefined' ? window : null;

  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    doc?.removeEventListener?.('visibilitychange', onVisible);
    win?.removeEventListener?.('focus', check);
    win?.removeEventListener?.('pageshow', check);
  };

  function arm() {
    clearTimeout(timer);
    timer = null;
    if (stopped) return;
    let at = null;
    try { at = next(); } catch { at = null; }
    dueAt = Number.isFinite(at) ? at : null;
    if (dueAt == null) return;
    timer = setTimeout(check, Math.min(MAX_DELAY, Math.max(0, dueAt - Date.now()) + SLACK_MS));
  }

  async function check() {
    if (stopped) return;
    if (host && host.isConnected === false) { stop(); return; }
    if (dueAt != null && Date.now() >= dueAt) {
      dueAt = null;
      try { await onDue(); } catch { /* the screen keeps what it shows */ }
      if (host && host.isConnected === false) { stop(); return; }
    }
    arm();
  }

  function onVisible() { if (!doc || doc.visibilityState === 'visible') check(); }

  doc?.addEventListener?.('visibilitychange', onVisible);
  win?.addEventListener?.('focus', check);
  win?.addEventListener?.('pageshow', check);
  arm();
  return stop;
}
