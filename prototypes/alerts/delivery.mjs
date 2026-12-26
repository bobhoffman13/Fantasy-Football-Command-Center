// Delivery and who runs (prototype). OFF by default: send() only builds the message unless `enabled: true` is passed by a runner the owner switched on.
// Keys are never logged or returned. A feed file (for the app and, later, R2D2) is written whatever happens, so nothing depends on a phone buzz.

export const TITLES = { urgent: 'Now', high: 'Soon', normal: 'FYI', health: 'Alerts problem' };

// One Pushover request body. priority: Pushover's own scale (1 = high, bypasses the phone's quiet hours only if the owner allows it in the app).
export function pushoverBody(c, { token, user }, priority = 'normal') {
  return new URLSearchParams({ token, user, title: `${TITLES[priority] ?? 'FFCC'}: ${c.title ?? c.kind}`, message: String(c.text ?? '').slice(0, 1000), priority: priority === 'urgent' || priority === 'health' ? '1' : '0' });
}

// enabled: false (default) = dry run, nothing leaves the machine. fetch is injected, so tests never touch the network.
export async function send(list, { enabled = false, keys = null, fetch = null, priorityOf = () => 'normal' } = {}) {
  const results = [];
  for (const c of list) {
    if (!enabled || !keys?.token || !keys?.user || !fetch) { results.push({ key: c.key ?? null, sent: false, why: !enabled ? 'dry run: delivery is off' : 'no delivery keys' }); continue; }
    try {
      const r = await fetch('https://api.pushover.net/1/messages.json', { method: 'POST', body: pushoverBody(c, keys, priorityOf(c)) });
      results.push({ key: c.key ?? null, sent: r.ok, why: r.ok ? 'sent' : `Pushover said ${r.status}` }); // never the body: it holds the keys
    } catch (e) { results.push({ key: c.key ?? null, sent: false, why: `network: ${String(e?.message ?? e).slice(0, 80)}` }); }
  }
  return results;
}

// The feed: the last 50 decisions, newest first, without keys. The app shows it on open; R2D2 can read the same file later.
export const feed = (old = [], decided, at) => [...[...decided.now.map((c) => ({ ...c, how: 'now' })), ...decided.later.map((c) => ({ ...c, how: 'after quiet hours' })), ...decided.digest.map((c) => ({ ...c, how: 'digest' }))]
  .map((c) => ({ at, kind: c.kind, league: c.league, text: c.text, how: c.how })), ...old].slice(0, 50);

// Several runners (cloud job, PC, app) must not each send the same alert. One is primary; another takes over only when the primary's heartbeat is late,
// and hands back as soon as it reports again. The shared sent-state then lives in one place (the private repo), written by whoever ran.
export function whoRuns(heartbeats, me, { order = ['cloud', 'pc'], takeoverAfterMin = 45, now }) {
  const last = (s) => Math.max(-Infinity, ...(heartbeats ?? []).filter((h) => h.source === s && h.ok !== false).map((h) => h.at));
  for (const s of order) { if (s === me) return true; if (now - last(s) <= takeoverAfterMin * 6e4) return false; }
  return false;
}
