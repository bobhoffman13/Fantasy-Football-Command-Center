// PART 5 (SYNTHETIC). Trades built to fool a trade calculator, as executable cases. node adversarial.mjs prints the table and writes results/adversarial.json.
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { engineFor } from './params.mjs';
import { makeLeague } from '../shared/js/fixtures.mjs';
import { activeRosterLimit } from '../shared/js/league.mjs';

const pct = (x) => `${x >= 0 ? '+' : ''}${(100 * x).toFixed(1)}`, one = (x) => `${x >= 0 ? '+' : ''}${x.toFixed(1)}`, near = (a, b, e) => Math.abs(a - b) <= e, whole = (x) => `${x >= 0 ? '+' : ''}${x.toFixed(0)}`, tiny = (x) => (Math.abs(x) < 1e-9 ? '0' : x.toExponential(1));
// A synthetic league with hand-made players added. make({pos, ppg, price, ...}) returns an id; give(id, team) puts it on a roster (the worst player leaves).
function lab(key = 'dynastySfTep', seed = 11) {
  const L = structuredClone(makeLeague(key, { seed })); let n = 0; L.universe.byId = new Map(L.universe.players.map((p) => [p.id, p])); const P = (id) => L.universe.byId.get(id), price = (id) => P(id).market.superflex;
  const make = (o) => { const p = { id: `x${++n}`, name: `Case ${n}`, pos: 'WR', team: 'XXX', bye: null, age: 25, exp: 3, posRank: 50, ppg: 10, recPerGame: 0, sdWeek: 7, seasonSd: 2.5, pActive: 0.9, ...o, positions: [o.pos ?? 'WR'], market: { oneQb: o.price ?? 1000, superflex: o.price ?? 1000 } }; L.universe.players.push(p); L.universe.byId.set(p.id, p); return p.id; };
  const active = (t) => t.players.filter((id) => !t.taxi.includes(id) && !t.reserve.includes(id)), worst = (t) => active(t).sort((a, b) => price(a) - price(b))[0];
  const give = (id, t) => { const w = worst(t); t.players = t.players.filter((x) => x !== w).concat(id); return id; }, byStrength = [...L.teams].sort((a, b) => a.strength - b.strength);
  return { L, P, price, make, give, active, worst, weak: byStrength[0], strong: byStrength.at(-1), mid: byStrength[6], engine: (o) => engineFor(L, o) };
}
const top = (x, t, pos, k = 0) => x.active(t).filter((id) => x.P(id).pos === pos).sort((a, b) => x.P(b).ppg - x.P(a).ppg)[k];

export const CASES = [
  { id: 1, from: 'brief', name: 'Five mediocre players for one elite', fools: 'price sum', run() {
    const x = lab(), star = x.give(x.make({ ppg: 18, price: 8000, recPerGame: 6 }), x.mid), e0 = x.engine({ sims: 200 }), five = Array.from({ length: 5 }, () => x.give(x.make({ ppg: e0.replacement.WR + 0.5, price: 1920 }), x.weak)), e = x.engine(), r = e.trade({ a: x.mid.rosterId, b: x.weak.rosterId, aGives: [star], bGives: five })[x.mid.rosterId];
    return { shown: `price sum says +20% for the side giving the star; its lineup ${one(r.utility.lineupPerWeek)} a week, title ${pct(r.utility.title)} points, ${r.utility.cuts.length} forced cuts`, pass: r.market.ratio > 1.19 && r.utility.title < -3 * r.utility.titleNoise && r.utility.lineupPerWeek < 0 && r.utility.cuts.length === 4 }; } },
  { id: 2, from: 'brief', name: 'Spare quarterback in Superflex', fools: 'price, points above replacement', run() {
    const x = lab(), q = () => x.make({ pos: 'QB', ppg: 17, price: 4500 }), rich = x.strong, poor = x.weak; for (const p of [24, 23]) x.give(x.make({ pos: 'QB', ppg: p, price: 8000 }), rich); poor.players = poor.players.filter((id) => x.P(id).pos !== 'QB'); x.give(x.make({ pos: 'QB', ppg: 18, price: 5000 }), poor);
    const spare = q(), e = x.engine(), a = e.evaluate(spare, rich.rosterId).utility.lineupPerWeek, b = e.evaluate(spare, poor.rosterId).utility.lineupPerWeek;
    return { shown: `same quarterback, same price: ${one(a)} points a week for a team with two better ones, ${one(b)} for a team with one`, pass: b > 3 * a && a > 0 }; } },
  { id: 3, from: 'brief', name: 'Tight end premium counted twice', fools: 'price raised for the premium on top of league points', run() {
    const x = lab(), te = x.make({ pos: 'TE', ppg: 11, recPerGame: 5, price: 3000 }), on = x.engine({ sims: 200 }); const y = structuredClone(x.L.league); x.L.league.scoring_settings.bonus_rec_te = 0; const off = x.engine({ sims: 200 }), a = on.evaluate(te, x.weak.rosterId), b = off.evaluate(te, x.weak.rosterId), bonus = (y.scoring_settings.bonus_rec_te ?? 0) * 5;
    return { shown: `premium of ${bonus} a game enters once: ${one(a.production.ppg - b.production.ppg)} in points per game, ${one(a.utility.lineupPerWeek - b.utility.lineupPerWeek)} in the lineup, 0 in the price`, pass: near(a.production.ppg - b.production.ppg, bonus, 1e-9) && bonus > 0 && a.utility.lineupPerWeek - b.utility.lineupPerWeek <= bonus + 1e-9 && a.market.value === b.market.value }; } },
  { id: 4, from: 'brief', name: 'Contender and rebuilder want the same veteran', fools: 'any single score', run() {
    const x = lab(), vet = x.make({ pos: 'RB', ppg: 17, price: 3000, age: 28 }), e = x.engine(), c = e.evaluate(vet, x.strong.rosterId), r = e.evaluate(vet, x.weak.rosterId);
    return { shown: `title ${pct(c.utility.title)} points for the contender, ${pct(r.utility.title)} for the rebuilder; both lose ${(100 * (1 - c.longTerm.price12 / 3000)).toFixed(0)}% of his price in a year`, pass: c.utility.title > 3 * r.utility.title && c.longTerm.price12 === r.longTerm.price12 && c.longTerm.price12 < 2100 }; } },
  { id: 5, from: 'brief', name: 'Ageing elite for a young player at equal price and points', fools: 'price, points', run() {
    const x = lab(), old = x.give(x.make({ pos: 'RB', ppg: 16, price: 5000, age: 29 }), x.mid), kid = x.give(x.make({ pos: 'RB', ppg: 16, price: 5000, age: 23 }), x.weak), r = x.engine().trade({ a: x.mid.rosterId, b: x.weak.rosterId, aGives: [old], bGives: [kid] })[x.mid.rosterId];
    return { shown: `price 0, this season 0, price in a year ${whole(r.longTerm.price12)}, points above replacement in years 2 to 5 ${whole(r.longTerm.futureAboveReplacement)}`, pass: r.market.value === 0 && near(r.production.points, 0, 1e-9) && near(r.utility.title, 0, 1e-9) && r.longTerm.price12 > 1000 && r.longTerm.futureAboveReplacement > 0 }; } },
  { id: 6, from: 'brief', name: 'Unknown future picks', fools: 'one fixed number per pick', run() {
    const x = lab(), e = x.engine({ sims: 200 }), s = x.L.season, pk = (yr, t) => e.evaluate({ season: yr, round: 1, origRosterId: t.rosterId, ownerRosterId: t.rosterId }, x.mid.rosterId), g = [0, 1, 2, 3].map((h) => [pk(s + h, x.weak), pk(s + h, x.strong)]), gap = g.map(([w, b]) => w.market.value / b.market.value - 1);
    return { shown: `first-round pick of the worst against the best team: ${g[0].map((q) => q.market.value.toFixed(0)).join(' and ')} for the next draft; the gap is ${gap.map((v) => `${(100 * v).toFixed(0)}%`).join(', ')} one, two, three and four drafts ahead; no title value this season`, pass: gap[0] > gap[1] && gap[1] > gap[2] && gap[2] > gap[3] && near(gap[3], 0, 1e-9) && g[0][0].utility.title === 0 && g[1][0].market.value < g[0][0].market.value }; } },
  { id: 7, from: 'brief', name: 'The same three-for-one with a full bench and with open spots', fools: 'price sum', run() {
    const f = (open) => { const x = lab(), star = x.give(x.make({ ppg: 17, price: 7000 }), x.mid), three = [1, 2, 3].map(() => x.give(x.make({ ppg: 12, price: 2400 }), x.weak)); for (let i = 0; i < open; i++) { x.L.league.roster_positions.push('BN'); } const r = x.engine().trade({ a: x.mid.rosterId, b: x.weak.rosterId, aGives: [star], bGives: three })[x.mid.rosterId]; return r; }, full = f(0), deep = f(2);
    return { shown: `full bench: ${full.utility.cuts.length} cuts, net price ${whole(full.market.value)}; two open spots: ${deep.utility.cuts.length} cuts, net price ${whole(deep.market.value)}`, pass: full.utility.cuts.length === 2 && deep.utility.cuts.length === 0 && deep.market.value > full.market.value }; } },
  { id: 8, from: 'brief', name: 'Package that forces out a valuable player', fools: 'price sum', run() {
    const x = lab(), t = x.mid; for (const id of x.active(t)) if (x.price(id) < 900) { x.P(id).market.superflex = 900; } const star = x.give(x.make({ ppg: 16, price: 5000 }), t), three = [1, 2, 3].map(() => x.give(x.make({ ppg: 11, price: 1900 }), x.weak)), r = x.engine().trade({ a: t.rosterId, b: x.weak.rosterId, aGives: [star], bGives: three })[t.rosterId], lost = r.utility.cuts.reduce((s, id) => s + x.price(id), 0);
    return { shown: `received minus given ${whole(r.market.received - r.market.given)}, but players worth ${lost.toFixed(0)} must be dropped: net ${whole(r.market.value)}`, pass: r.market.received > r.market.given && lost >= 1700 && r.market.value < 0 && near(r.market.value, r.market.received - r.market.given - lost, 1e-6) }; } },
  { id: 9, from: 'own', name: 'Swap two identical players', fools: 'nothing may move', run() {
    const x = lab(), o = { pos: 'WR', ppg: 14, price: 4000, bye: 9 }, a = x.give(x.make(o), x.mid), b = x.give(x.make(o), x.weak), r = x.engine().trade({ a: x.mid.rosterId, b: x.weak.rosterId, aGives: [a], bGives: [b] }), z = Object.values(r).flatMap((q) => [q.market.value, q.production.points, q.longTerm.price12, q.utility.title, q.utility.wins, q.utility.lineupPerWeek]);
    return { shown: `largest change in any quantity ${tiny(Math.max(...z.map(Math.abs)))}`, pass: z.every((v) => Math.abs(v) < 1e-9) }; } },
  { id: 10, from: 'own', name: 'One trade split into two', fools: 'path-dependent calculators', run() {
    const x = lab(), [a, b] = [x.mid, x.weak], [w1, w2] = [top(x, a, 'WR', 0), top(x, a, 'RB', 1)], [v1, v2] = [top(x, b, 'RB', 0), top(x, b, 'WR', 1)], all = x.engine().trade({ a: a.rosterId, b: b.rosterId, aGives: [w1, w2], bGives: [v1, v2] })[a.rosterId], first = x.engine().trade({ a: a.rosterId, b: b.rosterId, aGives: [w1], bGives: [v1] })[a.rosterId];
    a.players = a.players.filter((i) => i !== w1).concat(v1); b.players = b.players.filter((i) => i !== v1).concat(w1); const second = x.engine().trade({ a: a.rosterId, b: b.rosterId, aGives: [w2], bGives: [v2] })[a.rosterId], gap = all.utility.title - first.utility.title - second.utility.title;
    return { shown: `title ${pct(all.utility.title)} at once, ${pct(first.utility.title)} and ${pct(second.utility.title)} in two steps, difference ${tiny(100 * gap)}`, pass: Math.abs(gap) < 1e-9 }; } },
  { id: 11, from: 'own', name: 'Everybody rests in the same week', fools: 'points per game', run() {
    const x = lab(), t = x.mid, rb = [top(x, t, 'RB', 0), top(x, t, 'RB', 1)]; for (const id of x.active(t)) x.P(id).bye = null; for (const id of rb) x.P(id).bye = 9; const own = x.give(x.make({ pos: 'RB', ppg: 14, price: 4000, bye: 6 }), t), other = x.give(x.make({ pos: 'RB', ppg: 14, price: 4000, bye: 9 }), x.weak); for (const p of x.L.universe.players) if (x.L.freeAgents.includes(p.id)) p.bye = null;
    const e = x.engine(), ids = x.active(t), w = e.weekly(ids).mean, w2 = e.weekly(ids.filter((i) => i !== own).concat(other)).mean;
    return { shown: `points per game unchanged; week 9 falls by ${(w[8] - w2[8]).toFixed(1)}, week 6 rises by ${(w2[5] - w[5]).toFixed(1)}`, pass: w[8] - w2[8] > w2[5] - w[5] && w[8] > w2[8] }; } },
  { id: 12, from: 'own', name: 'Selling the only quarterback', fools: 'points lost = his points', run() {
    const x = lab(), t = x.mid; t.players = t.players.filter((id) => x.P(id).pos !== 'QB'); const q = x.give(x.make({ pos: 'QB', ppg: 21, price: 8000 }), t), r = x.engine().evaluate(q, t.rosterId).utility;
    return { shown: `lineup loss ${(-r.lineupPerWeek).toFixed(1)} a week, not 21: the wire supplies a streamer; title ${pct(-r.title)} points`, pass: Math.abs(r.lineupPerWeek) > 5 && Math.abs(r.lineupPerWeek) < 21 && Number.isFinite(r.title) }; } },
  { id: 13, from: 'own', name: 'Same average, more uncertainty', fools: 'any score built on averages', run() {
    const f = (who, stack = 0) => { const x = lab(), t = x[who]; for (let i = 0; i < stack; i++) x.give(x.make({ pos: 'RB', ppg: 24, price: 9000, pActive: 1, seasonSd: 1 }), t); const o = { pos: 'WR', ppg: 17, price: 6000, pActive: 1 }, safe = x.give(x.make({ ...o, seasonSd: 1 }), t), wild = x.give(x.make({ ...o, seasonSd: 9 }), x.mid), r = x.engine({ sims: 6000 }).trade({ a: t.rosterId, b: x.mid.rosterId, aGives: [safe], bGives: [wild] })[t.rosterId].utility; return r; }, w = f('weak'), s = f('strong'), d = f('strong', 4), say = (r) => `${(100 * r.titleNow).toFixed(1)} -> ${(100 * (r.titleNow + r.title)).toFixed(1)}`;
    return { shown: `price, points and lineup average unchanged; title odds: weakest team ${say(w)}, strongest ${say(s)}, a dominant team ${say(d)}`, pass: near(w.lineupPerWeek, 0, 1e-9) && w.title > 2 * w.titleNoise && d.titleNow > 0.5 && d.title < -2 * d.titleNoise && w.title / w.titleNow > s.title / s.titleNow }; } },
  { id: 14, from: 'own', name: 'Two teams want the same free agent', fools: 'moves valued one team at a time', run() {
    const x = lab(), [a, b, c] = [x.strong, x.mid, x.weak], two = (t) => [top(x, t, 'WR', 3), top(x, t, 'RB', 3)]; const u = x.engine({ sims: 200 }).utility({ [a.rosterId]: { add: [], drop: two(a) }, [b.rosterId]: { add: [], drop: two(b) }, [c.rosterId]: { add: [...two(a), ...two(b)], drop: [] } }), got = Object.values(u).flatMap((r) => r.pickups);
    return { shown: `${got.length} open spots filled with ${new Set(got).size} different free agents, ${u[c.rosterId].cuts.length} cuts on the receiving side`, pass: got.length === 4 && new Set(got).size === 4 && u[c.rosterId].cuts.length === 4 }; } },
  { id: 15, from: 'own', name: 'Trading a player you do not own, or twice', fools: 'silent nonsense', run() {
    const x = lab(), e = x.engine({ sims: 100 }), [a, b] = [x.mid, x.weak], bad = [{ aGives: [b.players[0]], bGives: [] }, { aGives: [a.players[0], a.players[0]], bGives: [] }, { aGives: ['nobody'], bGives: [] }, { aGives: [{ season: x.L.season + 1, round: 1, origRosterId: b.rosterId, ownerRosterId: b.rosterId }], bGives: [] }], n = bad.filter((m) => { try { e.trade({ a: a.rosterId, b: b.rosterId, ...m }); return false; } catch { return true; } }).length;
    return { shown: `${n} of ${bad.length} impossible trades refused`, pass: n === bad.length }; } },
  { id: 16, from: 'own', name: 'Injured star, and a player on injured reserve', fools: 'points per game x 17', run() {
    const x = lab(), t = x.mid, e0 = x.engine({ sims: 200 }), hurt = x.make({ ppg: 19, price: 6000, pActive: 0.25 }), fit = x.make({ ppg: 19, price: 6000, pActive: 0.95 }), ir = x.make({ ppg: 15, price: 3000 }), e = x.engine(), a = e.evaluate(hurt, t.rosterId).utility.lineupPerWeek, b = e.evaluate(fit, t.rosterId).utility.lineupPerWeek; t.players.push(ir); t.reserve.push(ir);
    const back = x.engine({ sims: 200 }).trade({ a: t.rosterId, b: x.weak.rosterId, aGives: [ir], bGives: [] })[t.rosterId].utility;
    return { shown: `lineup ${one(a)} a week if he plays a quarter of the games, ${one(b)} if healthy; giving away a reserve player opens no active spot (${back.pickups.length} pickups)`, pass: a < 0.4 * b && back.pickups.length === 0 && near(back.lineupPerWeek, 0, 1e-9) && !!e0 }; } },
  { id: 17, from: 'own', name: 'A position the league does not use', fools: 'crash or invented value', run() {
    const x = lab(), k = x.make({ pos: 'LB', ppg: 14, price: 0 }), r = x.engine({ sims: 200 }).evaluate(k, x.mid.rosterId);
    return { shown: `lineup ${one(r.utility.lineupPerWeek)}, title ${pct(r.utility.title)}`, pass: r.utility.lineupPerWeek <= 0 && r.utility.lineupPerWeek > -1 && Number.isFinite(r.utility.title) }; } },
];

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const rows = CASES.map((c) => { let r; try { r = c.run(); } catch (err) { r = { shown: `error: ${err.message}`, pass: false }; } return { id: c.id, from: c.from, name: c.name, fools: c.fools, ...r }; });
  for (const r of rows) console.log(`${r.pass ? 'ok  ' : 'FAIL'} ${String(r.id).padStart(2)} ${r.name}\n        fools: ${r.fools}\n        ${r.shown}`);
  writeFileSync(new URL('results/adversarial.json', import.meta.url), JSON.stringify({ _meta: { label: 'SYNTHETIC', what: 'hand-made trades in a synthetic league (makeLeague seed 11); numbers show the engine\'s answer, not evidence about real football', command: 'node research/ffcc-2027/b-valuation/adversarial.mjs' }, cases: rows }, null, 1) + '\n');
  console.log(`${rows.filter((r) => r.pass).length} of ${rows.length} pass`);
}
