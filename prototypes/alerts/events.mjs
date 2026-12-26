// Event interface for a future personal assistant (R2D2) or any other reader (prototype, sprint 4 item 3). Pure: no network, no clock, no files.
// FFCC writes a feed of events; a reader pulls it. No reader is wired, nothing is sent, and neither project depends on the other: the feed is a
// plain JSON document with a version, so either side can change its insides without breaking the other.
//
//   const feed = buildFeed(decide(candidates, state, { now }), { now, baseUrl });
//   validateFeed(feed) -> [] (or a list of problems)
//
// Rules carried over from the reader's own design: urgency is decided by FFCC's RULES (core.mjs KINDS), never by a language model; a lock-screen
// line names no league, team or player (`neutral`); every action is something the owner does by hand (Sleeper is read-only for FFCC);
// an event expires, so an old feed can never cause a late interruption.
import { KINDS, keyOf } from './core.mjs';

export const SCHEMA = 'ffcc.events/1';
export const URGENCY = ['interrupt', 'today', 'digest', 'info']; // what the reader may do: interrupt = may buzz now; today = show before the deadline; digest = next briefing
const DAY = 864e5, MAX_TITLE = 90, MAX_ACTION = 160, MAX_NEUTRAL = 60;

// Where in FFCC the owner lands. The app's router has areas and views only (#/leagues/lineup); it cannot yet open a given league from the link,
// so `league` is carried as a hint the app would need to learn (not built: needs approval as an app change).
const ROUTE = {
  'inactive-starter': '#/leagues/lineup', 'starter-injury': '#/leagues/lineup', 'waiver-deadline': '#/leagues/freeagents', 'pickup-idea': '#/leagues/freeagents',
  'trade-offer': '#/leagues/transactions', 'trade-target': '#/leagues/targets', health: '#/setup',
};
const ACTION = {
  'inactive-starter': 'Swap the starter in Sleeper before his kick-off', 'starter-injury': 'Check the starter before kick-off',
  'waiver-deadline': 'Make the claim in Sleeper before the deadline', 'pickup-idea': 'Look at the free agent in FFCC',
  'trade-offer': 'Open the offer in FFCC, then answer in Sleeper', 'trade-target': 'Look at the idea in FFCC', health: 'Open FFCC Setup and check the alert system',
};
const NEUTRAL = { 'inactive-starter': 'A lineup decision is due', 'starter-injury': 'Lineup news', 'waiver-deadline': 'A pickup deadline is near', 'pickup-idea': 'A pickup idea',
  'trade-offer': 'A trade offer is waiting', 'trade-target': 'A trade idea', health: 'FFCC alerts need a look' };

const clip = (s, n) => { const t = String(s ?? '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const hhmm = (ms, tz) => new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz }).format(new Date(ms));

/** One candidate plus the bucket decide() put it in -> one event. bucket: 'now' | 'later' | 'digest'. */
export function toEvent(c, bucket, { now, baseUrl, tz = 'America/Los_Angeles' }) {
  const k = KINDS[c.kind]; if (!k) return null;
  const deadline = Number.isFinite(c.deadline) ? c.deadline : null;
  const urgency = bucket === 'digest' ? 'digest' : bucket === 'later' ? 'today'
    : k.priority === 'urgent' || c.kind === 'health' ? 'interrupt' : deadline && deadline - now <= DAY ? 'today' : 'info';
  const expiresAt = deadline ?? now + (urgency === 'digest' ? 7 : 3) * DAY;
  return {
    id: keyOf(c), kind: c.kind, urgency, createdAt: now, deadline, expiresAt,
    title: clip(c.text ?? NEUTRAL[c.kind], MAX_TITLE),
    neutral: clip(NEUTRAL[c.kind] + (deadline ? ` by ${hhmm(deadline, tz)}` : ''), MAX_NEUTRAL),
    action: { text: clip(c.action ?? ACTION[c.kind], MAX_ACTION), byHand: true, where: /Sleeper/.test(c.action ?? ACTION[c.kind]) ? 'sleeper' : 'ffcc' },
    link: baseUrl.replace(/\/$/, '') + '/' + ROUTE[c.kind], league: c.league ?? null,
    stake: Number.isFinite(c.value) ? Math.round(c.value * 10) / 10 : null, why: k.why.split(':')[0],
  };
}

/** decide()'s result -> the feed document. Dropped candidates are not events; their count is kept so silence can be explained. */
export function buildFeed(decision, { now, baseUrl, tz, health = null }) {
  const events = [];
  for (const bucket of ['now', 'later', 'digest']) for (const c of decision[bucket] ?? []) { const e = toEvent(c, bucket, { now, baseUrl, tz }); if (e) events.push(e); }
  const order = Object.fromEntries(URGENCY.map((u, i) => [u, i]));
  events.sort((a, b) => order[a.urgency] - order[b.urgency] || (a.deadline ?? Infinity) - (b.deadline ?? Infinity));
  return { schema: SCHEMA, source: 'ffcc', generatedAt: now, validUntil: now + DAY, health, dropped: (decision.dropped ?? []).length, events };
}

/** What a reader must check before trusting a feed. Returns a list of problems; [] = fine. */
export function validateFeed(feed, { now, baseUrl } = {}) {
  const bad = [];
  if (feed?.schema !== SCHEMA) bad.push(`unknown schema ${feed?.schema}`);
  if (!Array.isArray(feed?.events)) return [...bad, 'events missing'];
  if (now && feed.validUntil <= now) bad.push('feed is stale: generatedAt ' + new Date(feed.generatedAt).toISOString());
  const ids = new Set();
  for (const e of feed.events) {
    const p = (m) => bad.push(`${e?.id ?? '?'}: ${m}`);
    if (!e?.id) { p('no id'); continue; }
    if (ids.has(e.id)) p('duplicate id'); ids.add(e.id);
    if (!URGENCY.includes(e.urgency)) p('unknown urgency');
    if (!KINDS[e.kind]) p('unknown kind');
    if (!(e.expiresAt > e.createdAt)) p('expires before it was made');
    if (e.deadline != null && e.expiresAt > e.deadline) p('outlives its deadline');
    if (now && e.expiresAt <= now) p('expired');
    if (!e.action?.byHand) p('action not marked as by hand');
    if (baseUrl && !String(e.link).startsWith(baseUrl.replace(/\/$/, '') + '/#/')) p('link leaves FFCC');
    if ((e.title ?? '').length > MAX_TITLE || (e.neutral ?? '').length > MAX_NEUTRAL || (e.action?.text ?? '').length > MAX_ACTION) p('text too long');
    if (/[<>]/.test(e.title + e.neutral + e.action?.text)) p('markup in text');
  }
  return bad;
}
