// What the owner sees next to the engine's numbers: forced roster moves by name, FantasyCalc's own values, and a roster summary. Display only, nothing here
// decides which proposal is made or shown (the thresholds are information, not gates).
import { keyOf, isPick, sidesOf } from './desk.mjs';
import { label } from './trades.mjs';

const whole = (x) => Math.round(x).toLocaleString('en-US'), names = (D, l) => l.map((a) => label(D, a)).join(' and '), idLabel = (D, id) => label(D, id);

// ---- forced roster moves, by name. side: one entry of D.evaluate(), who: 'you' | the team's name
export function rosterNotes(D, side, who = 'you') {
  const u = side.utility, you = who === 'you', out = [], sub = you ? 'You' : who, have = you ? 'you' : 'they', own = you ? 'your' : 'their';
  if (u.cuts.length) out.push(`${sub} must cut ${u.cuts.map((c) => idLabel(D, c)).join(' and ')} to stay at the roster limit of ${D.limit}${D.engine.due(side.rosterId).length ? ' (on top of the cuts that are due anyway)' : ''}.`);
  if (u.taxi?.length) out.push(`${sub} can move ${u.taxi.map((c) => idLabel(D, c)).join(' and ')} to ${own} taxi squad instead of cutting ${u.taxi.length > 1 ? 'them' : 'him'}.`);
  if (u.reserve?.length) out.push(`${sub} would put ${u.reserve.map((c) => idLabel(D, c)).join(' and ')} on injured reserve (${have} ${you ? 'have' : 'has'} a free spot and the league allows ${u.reserve.length > 1 ? 'their marks' : 'his mark'}).`);
  return out;
}

// ---- FantasyCalc's own values next to the engine's. raw: Map or object, key (keyOf: player id, or "season.round.origRosterId" for a pick) -> FantasyCalc value.
// The ratio is only information. The default limit is ASSUMED (a plain 25% gap); the lab's acceptance numbers are not used. Sums add values without the discount real
// managers apply to many-for-one trades, so a package deal can look more even here than the other manager sees it.
export const LOPSIDED_AT = 1.25;
export function marketContext(D, trade, raw, { lopsidedAt = LOPSIDED_AT } = {}) {
  const get = (a) => (raw instanceof Map ? raw.get(keyOf(a)) : raw?.[keyOf(a)]), me = D.me, side = sidesOf(trade).get(me); if (!side) return null;
  const missing = [], total = (l) => l.reduce((s, a) => { const v = Number(get(a)); if (Number.isFinite(v)) return s + v; missing.push(keyOf(a)); return s; }, 0), gives = total(side.gives), gets = total(side.gets), complete = !missing.length;
  const hi = Math.max(gives, gets), lo = Math.min(gives, gets), ratio = lo > 0 ? hi / lo : null, favours = ratio === null || ratio < 1.0001 ? null : gets > gives ? 'you' : 'them', lopsided = complete && ratio !== null && ratio >= lopsidedAt;
  const base = `FantasyCalc values: you send ${whole(gives)}, you get ${whole(gets)}${ratio === null ? '' : ` (${ratio.toFixed(2)} to 1 for ${favours ?? 'neither side'})`}.`;
  const flag = !lopsided ? '' : favours === 'you' ? ' The other manager will likely see this as unfair.' : ' You give clearly more than you get on that list.';
  return { gives, gets, ratio, favours, lopsided, complete, missing, lopsidedAt, text: base + flag + (complete ? '' : ` ${missing.length} asset${missing.length > 1 ? 's' : ''} without a FantasyCalc value, so this is incomplete.`) };
}
// Adds .context to proposals (findTrades results); describe() and describeShort() print it.
export const withContext = (D, proposals, raw, o) => proposals.map((p) => ({ ...p, context: marketContext(D, p.trade, raw, o) }));

// ---- roster summary: "20 active + 4 taxi + 2 IR", and the most valuable players with taxi and injured reserve marked as such.
export function rosterSummary(D, rosterId = D.me, { top = 8 } = {}) {
  const t = D.team.get(rosterId), taxi = new Set(t.taxi ?? []), ir = new Set(t.reserve ?? []), rows = t.players.map((id) => ({ id, price: D.worth(id).price, where: taxi.has(id) ? 'taxi' : ir.has(id) ? 'IR' : 'active' }));
  const count = { active: rows.filter((r) => r.where === 'active').length, taxi: taxi.size, ir: ir.size }, best = [...rows].sort((a, b) => b.price - a.price).slice(0, top);
  return { rosterId, name: t.name, ...count, limit: D.limit, text: `${count.active} active + ${count.taxi} taxi + ${count.ir} IR`, best };
}
export function describeRoster(D, rosterId = D.me, o) {
  const s = rosterSummary(D, rosterId, o);
  return [`${s.name}: ${s.text} (active limit ${s.limit}).`, `Most valuable: ${s.best.map((r) => `${label(D, r.id)}${r.where === 'active' ? '' : ` [${r.where}]`}`).join(', ')}.`];
}
