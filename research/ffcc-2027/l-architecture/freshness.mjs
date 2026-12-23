// Is this input good enough for this decision, right now? No storage, no network, no surprises: data in, verdict out.
//
// Every input carries:
//   source    who made it                                   'PlayerProfiler'
//   at        when the content last changed at the source   (ISO time with a zone, or milliseconds)
//   checked   when somebody last confirmed that this is still the newest version (default: at)
//   season, week   for lists that are only true for one week
//   problem   set by the loader when the content is damaged or has an unknown layout
//
// Verdicts: use | warn | refuse. choose() adds "fallback": the preferred source was refused and another one is used.
// Which ranking list replaces which, and what the substitute costs, is decided in one place only: ../j-data/ladder.mjs. chooseRanking() asks it.
// Two rules make it impossible for an old list to look current:
//   1. The age counts from the supplier's time, never from the moment the phone received the file.
//   2. Without a believable time there is no "use".

import { chooseList } from '../j-data/ladder.mjs';

const UNIT = { s: 1e3, min: 6e4, h: 36e5, d: 864e5 };
export const span = (t) => { const m = /^(\d+)(s|min|h|d)$/.exec(t); if (!m) throw new Error(`not a time span: ${t}`); return m[1] * UNIT[m[2]]; };

// A time without a zone is not a time: "2026-12-20T07:15" means eight hours more or less, depending on the reader.
export function instant(t) {
  if (typeof t === 'number') return Number.isFinite(t) && t > 0 ? t : NaN;
  if (typeof t !== 'string' || !/T.*(Z|[+-]\d\d:?\d\d)$/.test(t)) return NaN;
  return Date.parse(t);
}

export function ago(ms) {
  if (ms < 90e3) return `${Math.max(0, Math.round(ms / 1e3))} seconds ago`;
  if (ms < 90 * 6e4) return `${Math.round(ms / 6e4)} minutes ago`;
  if (ms < 48 * 36e5) return `${Math.round(ms / 36e5)} hours ago`;
  return `${Math.floor(ms / 864e5)} days ago`;
}
export const clockText = (ms, zone) => new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: zone }).format(ms).replace(/\u202f/g, ' ');

const RANK = { use: 0, warn: 1, refuse: 2 };

// ctx: { now, season, week, kickoff, zone, lastSeen }   lastSeen = newest time this phone itself has written down before
export function assess(kind, input, ctx, policy) {
  const rule = policy.kinds[kind];
  if (!rule) throw new Error(`no freshness rule for "${kind}"`);
  const out = { kind, source: input?.source ?? null, verdict: 'use', why: [], says: [] };
  const add = (verdict, code, text) => { if (RANK[verdict] > RANK[out.verdict]) out.verdict = verdict; out.why.push(code); out.says.push(text); };
  if (!input) { add('refuse', 'missing', `no ${rule.say}`); return out; }
  if (input.problem) { add('refuse', 'damaged', input.problem); return out; }

  const now = instant(ctx.now), at = instant(input.at), checked = input.checked === undefined ? at : instant(input.checked), slack = policy.futureToleranceMin * 6e4;
  if (rule.bound === 'week') {
    if (input.week == null || input.season == null) add('warn', 'no week', 'the list does not say for which week it is');
    else if (ctx.week == null) add('warn', 'week unknown', 'the current week is unknown');
    else if (Number(input.season) !== Number(ctx.season) || Number(input.week) !== Number(ctx.week)) add('refuse', 'other week', `made for week ${input.week}, not for week ${ctx.week}`);
  }
  if (!Number.isFinite(now) || !Number.isFinite(at) || !Number.isFinite(checked)) { add('refuse', 'no date', 'no usable date, so its age is unknown'); return out; }
  if (Number.isFinite(ctx.lastSeen) && now < ctx.lastSeen - slack) add('warn', 'clock', `the clock of this device is wrong: it shows an earlier time than ${ago(0).replace('0 seconds ago', 'the last visit')}`);
  if (Math.max(at, checked) > now + slack) { add('warn', 'future', 'dated in the future, so its age is unknown'); out.age = null; return out; }

  const age = out.age = Math.max(0, now - checked);
  if (age > span(rule.warn)) add('refuse', 'too old', `last confirmed ${ago(age)}`);
  else if (age > span(rule.use)) add('warn', 'old', `last confirmed ${ago(age)}`);
  if (rule.final && Number.isFinite(ctx.kickoff)) {
    const final = ctx.kickoff - policy.finalCheckFromMin * 6e4;
    if (checked < final) add('warn', now < final ? 'not final yet' : 'before the final list', now < final ? 'the final list comes 90 minutes before kick-off' : 'this copy is older than the final list of inactive players');
  }
  return out;
}

// One line that must stand next to everything that was calculated from this input.
export function label(kind, input, ctx, policy) {
  if (!input) return `${policy.kinds[kind].say}: nothing there`;
  const a = assess(kind, input, ctx, policy), checked = instant(input.checked ?? input.at), at = instant(input.at);
  const when = a.age == null ? 'age unknown' : `as of ${clockText(checked, ctx.zone)} (${ago(a.age)})`;
  const same = a.age != null && checked - at > 864e5 ? `, unchanged since ${clockText(at, ctx.zone)}` : '';
  return `${input.source}${input.week != null ? `, week ${input.week}` : ''}, ${when}${same}`;
}

// Candidates in the owner's order of preference. The first one that is not refused is used, and the text says what was skipped and why.
export function choose(kind, candidates, ctx, policy) {
  const skipped = [];
  for (const input of candidates) {
    const a = assess(kind, input, ctx, policy);
    if (a.verdict === 'refuse') { if (input) skipped.push({ source: input.source, why: a.why, says: a.says }); continue; }
    return { ...a, verdict: skipped.length ? 'fallback' : a.verdict, input, skipped, text: [`${policy.kinds[kind].say}: ${label(kind, input, ctx, policy)}`, ...a.says, ...skipped.map((s) => `${s.source} not used: ${s.says.join('; ')}`)].join('. ') };
  }
  return { kind, verdict: 'refuse', input: null, why: ['nothing usable'], says: [], skipped, text: [`${policy.kinds[kind].say}: nothing usable`, ...skipped.map((s) => `${s.source} not used: ${s.says.join('; ')}`)].join('. ') };
}

// Rankings. inputs = { 'pp-week': input, season: input, ... } with the names of the ladder. Damaged copies and unbelievable dates never reach the ladder.
export function chooseRanking(use, inputs, ctx, policy) {
  const have = {}, broken = [], now = instant(ctx.now), clock = Number.isFinite(ctx.lastSeen) && now < ctx.lastSeen - policy.futureToleranceMin * 6e4;
  for (const [id, x] of Object.entries(inputs)) {
    const at = x ? instant(x.at) : NaN;                                           // the age of the content: a list nobody changed for 60 days is 60 days old, even if it was looked at today
    if (x?.problem) broken.push(x.problem); else if (Number.isFinite(at) && (x.season == null || ctx.season == null || Number(x.season) === Number(ctx.season))) have[id] = { at, week: x.week };
  }
  const pick = chooseList(use, have, { now, week: ctx.week }), says = [...broken, ...(clock ? ['the clock of this device is wrong'] : [])];
  return { kind: use, verdict: pick.id === null ? 'refuse' : clock ? 'warn' : pick.fallback ? 'fallback' : 'use', id: pick.id, input: pick.id ? inputs[pick.id] : null, says, substitute: pick.fallback ? pick.label : null, text: [pick.label, ...says.map((x) => `${x[0].toUpperCase()}${x.slice(1)}.`)].join(' ') };
}

// Kick-off times are published in New York time. Turns "2026-11-01", "13:00" into an instant, daylight saving included.
export function newYork(date, time) {
  const wall = Date.parse(`${date}T${time.padStart(5, '0')}:00Z`);
  if (!Number.isFinite(wall)) return NaN;
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const shown = (ms) => { const p = Object.fromEntries(f.formatToParts(ms).map((x) => [x.type, x.value])); return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`); };
  let t = wall; for (let i = 0; i < 3; i++) t += wall - shown(t);
  return t;
}

// Has the provider changed the file? Compared with what this list looked like before.
export function layoutProblem(csv, { need, minRows }) {
  if (!csv || /^\s*</.test(csv)) return 'not a list but a web page (signed out?)';
  const lines = csv.trim().split(/\r?\n/), head = lines[0].toLowerCase().split(',').map((x) => x.replace(/"/g, '').trim());
  const gone = need.filter((c) => !head.includes(c));
  if (gone.length) return `the provider changed the file: no column ${gone.join(', ')}`;
  if (lines.length - 1 < minRows) return `only ${lines.length - 1} rows, expected at least ${minRows}`;
  const col = head.indexOf(need[0]), ids = new Set(lines.slice(1).map((l) => l.split(',')[col]));
  return ids.size < 0.9 * (lines.length - 1) ? `the same players several times: ${ids.size} different ones in ${lines.length - 1} rows` : null;
}

// Do the numbers make sense? values and last (the last good list): { player: number }. Catches a wrong column, not another scoring.
const ranks = (v) => { const s = v.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]), r = []; for (let i = 0; i < s.length;) { let j = i; while (j < s.length && s[j][0] === s[i][0]) j++; for (let k = i; k < j; k++) r[s[k][1]] = (i + j - 1) / 2; i = j; } return r; };
export function oddNumbers(values, last = null) {
  const ids = Object.keys(values), many = new Map(); for (const i of ids) many.set(values[i], (many.get(values[i]) || 0) + 1);
  if (Math.max(...many.values()) > ids.length / 2) return 'more than half of the players have the same number';
  const both = last ? ids.filter((i) => Number.isFinite(last[i])) : []; if (both.length < 40) return null;
  const a = ranks(both.map((i) => values[i])), b = ranks(both.map((i) => last[i])), m = (both.length - 1) / 2; let ab = 0, aa = 0, bb = 0; for (let i = 0; i < a.length; i++) { ab += (a[i] - m) * (b[i] - m); aa += (a[i] - m) ** 2; bb += (b[i] - m) ** 2; }
  return ab / Math.sqrt(aa * bb) < 0.5 ? 'the order has nothing to do with the last good list' : null;
}
