// Alert decisions (prototype, sprint 3 item 5). Pure: no network, no clock, no files. Whatever finds a reason to alert (the app on open, the PC, a private
// Actions job, later R2D2) hands its candidates here; this decides what goes out now, what waits for the digest and what is dropped, and why.
// Nothing here sends anything. Delivery is delivery.mjs, which is off unless the owner switches it on.
//
// A candidate: { kind, league, subject, episode, value, deadline, text }
//   kind      one of KINDS
//   league    league id (opaque), subject: player id / offer id / 'lineup'; episode: what makes a repeat new (week, offer id, status)
//   value     how much is at stake, in weekly line-up points (or 0 when not measurable)
//   deadline  ms timestamp after which the alert is useless (kick-off, waiver run, offer expiry), or null
// state: { sent: { [key]: { at, value } }, day: 'YYYY-MM-DD', countToday, perLeague: { [league]: n } }

// Which alerts are worth a buzz. Evidence category in brackets (reviews/F-research-accountability.md).
export const KINDS = {
  'inactive-starter': { priority: 'urgent', why: 'a starter ruled out or on bye before his kick-off: the one alert with measured value, +0.10 wins a season [synthetic]' },
  'trade-offer': { priority: 'high', why: 'a rival sent an offer: rare, time-limited, and the offer card can judge it [no outcome data yet]' },
  'waiver-deadline': { priority: 'high', why: 'your suggested pickup is still open and the waiver run or kick-off is near [pickup +0.2 wins, synthetic]' },
  'starter-injury': { priority: 'normal', why: 'news on one of your starters during the week: useful, not urgent until kick-off' },
  'pickup-idea': { priority: 'digest', why: 'a better free player: worth knowing, rarely urgent; the old 15-minute free-agent alerts were noise' },
  'trade-target': { priority: 'digest', why: 'a buy/sell idea from the trade lab: never urgent' },
  health: { priority: 'high', why: 'the alert system itself missed its schedule or failed: the old alerts failed 361 times and nobody was told' },
};
export const DEFAULTS = {
  quiet: { from: 22, to: 8 },      // local hours; JUDGEMENT
  maxPerDay: 6,                    // non-urgent buzzes a day before the rest goes to the digest; JUDGEMENT (fatigue)
  maxPerLeaguePerDay: 3,
  repeatIfValueUp: 1.5,            // a repeat of the same episode goes out only if what is at stake grew by this many points
  urgentWindowMin: 120,            // an urgent alert breaks quiet hours only if its deadline falls before quiet hours end, or within this many minutes
  minValue: { 'inactive-starter': 0, 'waiver-deadline': 1, 'starter-injury': 0, 'trade-offer': 0, 'pickup-idea': 1, 'trade-target': 0, health: 0 },
};

export const keyOf = (c) => [c.kind, c.league ?? '-', c.subject ?? '-', c.episode ?? '-'].join(':');
const hourOf = (ms, tz) => Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: tz }).format(new Date(ms)));
const dayOf = (ms, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(ms));
export const inQuiet = (ms, { from, to }, tz) => { const h = hourOf(ms, tz); return from > to ? h >= from || h < to : h >= from && h < to; };
function quietEnds(ms, q, tz) { let t = ms; for (let i = 0; i < 48 && inQuiet(t, q, tz); i++) t += 36e5; return t - (t % 36e5); }

// Returns { now: [...], digest: [...], later: [...], dropped: [{ c, reason }], state }. `later` = held for quiet hours, sent by the first run after they end.
export function decide(candidates, state = {}, { now, tz = 'America/Los_Angeles', config = {} } = {}) {
  const C = { ...DEFAULTS, ...config, minValue: { ...DEFAULTS.minValue, ...config.minValue }, quiet: { ...DEFAULTS.quiet, ...config.quiet } };
  const today = dayOf(now, tz), S = { sent: { ...(state.sent ?? {}) }, day: today, countToday: state.day === today ? state.countToday ?? 0 : 0, perLeague: state.day === today ? { ...(state.perLeague ?? {}) } : {} };
  const out = { now: [], digest: [], later: [], dropped: [] }, rank = { urgent: 0, health: 0, high: 1, normal: 2, digest: 3 }, seen = new Set();
  const list = [...candidates].filter(Boolean).sort((a, b) => (rank[KINDS[a.kind]?.priority] ?? 9) - (rank[KINDS[b.kind]?.priority] ?? 9) || (b.value ?? 0) - (a.value ?? 0));
  for (const c of list) {
    const k = KINDS[c.kind], key = keyOf(c), drop = (reason) => out.dropped.push({ c, reason });
    if (!k) { drop('unknown kind'); continue; }
    if (seen.has(key)) { drop('same alert twice in this run'); continue; } seen.add(key);
    if (c.deadline && c.deadline <= now) { drop('too late: the deadline has passed'); continue; }
    if ((c.value ?? 0) < (C.minValue[c.kind] ?? 0)) { drop(`too small: ${c.value ?? 0} points`); continue; }
    const before = S.sent[key]; if (before && !((c.value ?? 0) >= (before.value ?? 0) + C.repeatIfValueUp)) { drop('already sent'); continue; }
    let p = k.priority;
    if (p === 'digest') { out.digest.push(c); continue; }
    if (inQuiet(now, C.quiet, tz)) {
      const urgentEnough = p === 'urgent' && c.deadline && (c.deadline < quietEnds(now, C.quiet, tz) || c.deadline - now <= C.urgentWindowMin * 6e4);
      if (!urgentEnough && c.kind !== 'health') { out.later.push(c); continue; }
    }
    if (p !== 'urgent' && c.kind !== 'health' && (S.countToday >= C.maxPerDay || (S.perLeague[c.league] ?? 0) >= C.maxPerLeaguePerDay)) { out.digest.push(c); continue; }
    out.now.push(c); S.sent[key] = { at: now, value: c.value ?? 0 };
    if (p !== 'urgent') { S.countToday++; S.perLeague[c.league] = (S.perLeague[c.league] ?? 0) + 1; }
  }
  // forget what is more than three weeks old, so the state file stays small
  for (const [key, v] of Object.entries(S.sent)) if (now - v.at > 21 * 864e5) delete S.sent[key];
  return { ...out, state: S };
}

// ---- missed schedules: every runner writes a heartbeat { source, at, ok, error }. A DIFFERENT runner (or the app on open) checks the others, because a
// job that does not run cannot report that it did not run. expected: { [source]: maxGapMinutes } for the sources that should be running right now.
export function missed(heartbeats, expected, now) {
  const last = new Map(); for (const h of heartbeats ?? []) { const p = last.get(h.source); if (!p || h.at > p.at) last.set(h.source, h); }
  return Object.entries(expected).flatMap(([source, gap]) => {
    const h = last.get(source);
    if (!h) return [{ kind: 'health', league: null, subject: source, episode: 'never', value: 0, deadline: null, text: `${source} has never reported.` }];
    if (h.ok === false) return [{ kind: 'health', league: null, subject: source, episode: `fail-${h.at}`, value: 0, deadline: null, text: `${source} failed at its last run: ${String(h.error ?? 'no reason given').slice(0, 120)}` }];
    if (now - h.at > gap * 6e4) return [{ kind: 'health', league: null, subject: source, episode: `late-${Math.floor(h.at / 6e4)}`, value: 0, deadline: null, text: `${source} last ran ${Math.round((now - h.at) / 6e4)} minutes ago (expected every ${gap}).` }];
    return [];
  });
}
