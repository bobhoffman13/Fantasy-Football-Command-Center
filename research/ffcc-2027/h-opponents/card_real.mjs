// REAL: the finished module on real leagues. What did the managers do after the day of the card?  node card_real.mjs   (needs py/export_events.py first) -> results/card_real.json
import { readFileSync, writeFileSync } from 'node:fs';
import { scoutLeague } from './opponents.mjs';
import { rng } from '../shared/js/prng.mjs';
const DAY = 864e5, D = (s) => Date.parse(`${s}T12:00:00Z`), T = process.env.FFCC_H_TMP || '/tmp/h-opponents/cache', L = JSON.parse(readFileSync(`${T}/cards.json`)), S20 = D('2020-09-08'), S19 = D('2019-09-03'), END = D('2020-12-07');
const days = Array.from({ length: 15 }, (_, i) => D('2020-03-01') + i * 28 * DAY), rows = [], first = [];
L.forEach((g, lg) => {
  const rosters = Array.from({ length: 12 }, (_, i) => ({ roster_id: i + 1, owner_id: `u${i + 1}`, players: [], settings: {} })); let id = 0;
  const tr = g.trades.map(([t, a, b]) => ({ transaction_id: `t${id++}`, type: 'trade', status: 'complete', created: t, leg: 1, creator: `u${a}`, roster_ids: [a, b], adds: {} })), ad = g.adds.map(([t, f, w, y]) => ({ transaction_id: `a${id++}`, type: y == null ? 'free_agent' : 'waiver', status: 'complete', created: t, leg: w, creator: `u${f}`, roster_ids: [f], adds: { x: f }, settings: y == null ? null : { waiver_bid: y } }));
  for (const now of days) {
    if (now > D('2020-12-31') && !g.in2021) continue; const inS = now > S20 && now < END;
    const o = scoutLeague({ league: { settings: { waiver_budget: 100, type: 2 }, roster_positions: [] }, rosters, transactions: [...tr, ...ad.filter((t) => t.created >= S20)], previous: [{ rosters, transactions: ad.filter((t) => t.created < S20), seasonStart: S19 }], seasonStart: S20, now });
    const cnt = (list, to) => { const c = Array(13).fill(0); for (const t of list) if (t.created > now && t.created <= to) for (const r of t.roster_ids) c[r]++; return c; }, next = cnt(tr, now + 28 * DAY), half = cnt(tr, now + 168 * DAY), picks = inS ? cnt(ad, END) : null, all = half.reduce((a, b) => a + b, 0);
    first.push([lg, next[o.approachOrder[0]] > 0, next.slice(1).filter((x) => x > 0).length / 12, o.approachOrder.slice(-3).filter((r) => next[r] > 0).length / 3, days.indexOf(now)]);
    for (const c of o.cards) { const h = c.habits, avg = (v, r) => (v.reduce((a, b) => a + b, 0) - v[r]) / 11; if (now < D('2020-12-01') && all) rows.push([lg, 'trades', h.trades.level, h.trades.times, half[c.rosterId], avg(half, c.rosterId)]); if (picks) rows.push([lg, 'pickups', h.pickups.level, h.pickups.times, picks[c.rosterId], avg(picks, c.rosterId)]); }
  }
});
const r = rng(1), n = L.length, W = Array.from({ length: 400 }, () => { const w = new Uint16Array(n); for (let i = 0; i < n; i++) w[Math.floor(r() * n)]++; return w; }), one = new Uint16Array(n).fill(1);
const ratio = (list, a, b) => { const f = (w) => { let x = 0, y = 0; for (const q of list) { x += w[q[0]] * a(q); y += w[q[0]] * b(q); } return x / y; }, v = W.map(f).sort((p, q) => p - q); return [+f(one).toFixed(3), [+v[9].toFixed(3), +v[389].toFixed(3)]]; };
const out = { _meta: { label: 'REAL', what: 'opponents.mjs run on real leagues every 4 weeks from March 2020 to March 2021; trades: next 24 weeks, pick-ups: rest of the season, 1 = average rival', leagues: n, intervals: '95%, leagues resampled' }, approach: { league_dates: first.length, first_choice_trades_in_4_weeks: ratio(first, (q) => +q[1], () => 1), average_manager: ratio(first, (q) => q[2], () => 1), last_three: ratio(first, (q) => q[3], () => 1) } };
for (const k of ['trades', 'pickups']) { out[k] = {}; for (const l of ['more', 'about average', 'not enough evidence', 'less']) { const q = rows.filter((x) => x[1] === k && x[2] === l); if (q.length) out[k][l] = { cards: q.length, card_says: ratio(q, (x) => x[3] * x[5], (x) => x[5])[0], later_true: ratio(q, (x) => x[4], (x) => x[5]) }; } }
writeFileSync(new URL('./results/card_real.json', import.meta.url), JSON.stringify(out, null, 1) + '\n'); console.log(JSON.stringify(out.approach), days.map((d, i) => { const q = first.filter((x) => x[4] === i); return `${new Date(d).toISOString().slice(2, 10)} ${(q.reduce((a, x) => a + x[1], 0) / q.length).toFixed(2)}/${(q.reduce((a, x) => a + x[2], 0) / q.length).toFixed(2)}`; }).join(' '));
