// Answers to offers: rivals send offers, the owner's desk answers (d-trades/answer.mjs). Rows with real names go to /tmp only; the summary (offers_report.mjs) has no names.
// node review/2/offers.mjs week9 2021,2022,2023,2024,2025 31 /tmp/rev2/o_week9.json
// Offers: 'desk' = the five best trades per goal of every rival's own desk, also long shots (minLevel 1); the other kinds are lowballs made up here.
import { writeFileSync } from 'node:fs';
import { findTrades, isPick, keyOf, twoTeam } from './league.mjs';
import { played } from './arrived.mjs';
import { leagueOf, deskOf } from './second.mjs';
import { sidesOf } from '../../d-trades/desk.mjs';
import { rng, hashSeed } from '../../shared/js/prng.mjs';
// ANSWER=/path/to/a/changed/copy.mjs tests another version of answer.mjs. `first`: for a "take" under the price at which the page itself says "open at the full price", what the answer would ask for first.
const { answer, describeAnswer } = await import(process.env.ANSWER || '../../d-trades/answer.mjs');
const [stage = 'week9', seasons = '2021', seeds = '31', out = ''] = process.argv.slice(2), rows = [], own = [], sum = (l, f) => l.reduce((a, q) => a + f(q), 0), top = (l) => l.reduce((x, z) => (z.price > x.price ? z : x));
for (const y of seasons.split(',').map(Number)) for (const seed of seeds.split(',').map(Number)) {
  const { B, nextYear } = leagueOf(y, seed, stage), r = rng(hashSeed('offers', y, seed, stage)), desks = new Map(); for (let i = 1; i <= 12; i++) desks.set(i, deskOf(B, i).D);
  const was = new Map([...desks].map(([i, D]) => [i, played(B, D.playable(D.team.get(i)), B.week, 15)]));
  const facts = (D, a) => { const w = D.worth(a), k = keyOf(a); if (isPick(a)) return { key: k, pick: `${a.season} R${a.round}`, round: a.round, season: Number(a.season), orig: a.origRosterId, place: B.line.indexOf(a.origRosterId) + 1, price: w.price, later: w.later, real: nextYear(a) }; const q = B.P[k]; return { key: k, name: q.name, pos: q.pos, age: B.age(k), pr: B.posNow.get(k) ?? 99, dyn: B.dyn.get(k) ?? 999, st: B.app.players[k].injury_status, price: w.price, later: w.later, real: nextYear(a), ppg: D.who(k).ppg }; };
  const result = (D, me, trade, sides) => { const s = sides[me]; return { promised: s.utility.lineupPerWeek, later: s.longTerm.price12, arrived: played(B, D.after(me, sidesOf(trade).get(me)), B.week, 15) - was.get(me), laterReal: sum(s.gets, nextYear) - sum(s.gives, nextYear) - sum(s.utility.cuts, nextYear), ratio: s.market.ratio }; };
  const offers = []; for (const [j, D] of desks) for (const x of findTrades(D, { show: 5, minLevel: 1 })) offers.push({ kind: 'desk', from: j, me: x.partner, goalHis: x.goal, levelHis: x.level, trade: x.trade });
  for (const [me, D] of desks) {
    for (const x of findTrades(D, { show: 10 })) own.push({ y, seed, stage, me, goal: x.goal, gain: x.gain, level: x.level, mine: x.mine, head: x.head, mode: D.profile(me).mode, ...result(D, me, x.trade, x.sides) });
    const stock = (id) => [...D.team.get(id).players, ...(D.L.teams.find((t) => t.rosterId === id).picks ?? [])].map((a) => ({ a, ...facts(D, a) })).filter((x) => x.price > 0).sort((p, q) => q.price - p.price), mine = stock(me), star = mine.find((x) => x.name), others = [...desks.keys()].filter((x) => x !== me).sort(() => r() - 0.5), mix = (l) => [...l].sort(() => r() - 0.5);
    const send = (kind, make) => { for (const j of others) { const t = make(stock(j)); if (t) { offers.push({ kind, from: j, me, trade: twoTeam(me, j, t[0].map((x) => x.a), t[1].map((x) => x.a)) }); return; } } }, near = (l, p, a, b) => mix(l).find((x) => x.price > a * p && x.price < b * p);
    send('three pieces for my star', (his) => { const l = mix(his.filter((x) => x.price > 0.15 * star.price && x.price < 0.4 * star.price)).slice(0, 3), s = sum(l, (x) => x.price) / star.price; return l.length === 3 && s > 0.6 && s < 0.9 ? [[star], l] : null; });
    send('injured man for a healthy one', (his) => { const h = his.find((x) => ['IR', 'Out', 'PUP'].includes(x.st) && x.price > 700), m = h && near(mine.filter((x) => x.name && !x.st), h.price, 0.85, 1.1); return m ? [[m], [h]] : null; });
    send('old producer for young talent', (his) => { const h = mix(his.filter((x) => x.name && x.pos !== 'QB' && x.age >= 28 && x.pr <= 20 && x.price > 300))[0], m = h && near(mine.filter((x) => x.name && x.age < 25), h.price, 1.1, 1.45); return m ? [[m], [h]] : null; });
    send('second and third for my first', (his) => { const f = mine.find((x) => x.round === 1 && x.season === y + 1 && x.orig === me), a = his.find((x) => x.round === 2 && x.season === y + 1), b = his.find((x) => x.round === 3 && x.season === y + 1); return f && a && b ? [[f], [a, b]] : null; });
    send('my second quarterback', (his) => { const q = mine.filter((x) => x.pos === 'QB' && x.pr <= 26)[1], h = q && near(his.filter((x) => x.name && x.pos !== 'QB'), q.price, 0.95, 1.2); return h ? [[q], [h]] : null; });
    send('too good to be true', (his) => { const m = mix(mine.filter((x) => x.name && x.pos !== 'QB' && x.age >= 28 && x.price > 300))[0], h = m && near(his.filter((x) => x.name && x.age < 26), m.price, 1.25, 1.6); return h ? [[m], [h]] : null; });
    send('a step down at the same position', (his) => { const h = near(his.filter((x) => x.pos === star.pos), star.price, 0.65, 0.82), f = his.find((x) => x.round === 3); return h && f ? [[star], [h, f]] : null; });
  }
  for (const o of offers) { const D = desks.get(o.me), t0 = performance.now(), a = answer(D, o.trade), ms = performance.now() - t0, s = sidesOf(o.trade).get(o.me), P = D.profile(o.me), gives = s.gives.map((x) => facts(D, x)), gets = s.gets.map((x) => facts(D, x));
    const row = { y, seed, stage, kind: o.kind, from: o.from, me: o.me, goalHis: o.goalHis, levelHis: o.levelHis, say: a.say, ms, mode: P.mode, title: P.title, rec: B.rec.get(o.me), hisMode: D.profile(o.from).mode, gives, gets, mine: top(gives).key, head: top(gets).key }; rows.push(row); if (a.say === 'impossible') { row.why = a.problems[0].code; continue; }
    const version = (x) => { const g = sidesOf(x.trade).get(o.me); return { changes: x.changes, his: x.his, level: x.level, gain: x.gain, ...result(D, o.me, x.trade, x.sides), gives: g.gives.map((z) => facts(D, z)), gets: g.gets.map((z) => facts(D, z)), wish: g.gives.some((z) => keyOf(z) === row.mine), theirs: g.gets.some((z) => keyOf(z) === row.head), hisNow: x.sides[o.from].utility.lineupPerWeek, hisLater: x.sides[o.from].longTerm.price12, plus: x.others[0].plus.map((q) => q.code) }; };
    if (a.say === 'take' && a.edge < Math.log(D.params.openAt.value)) { const keep = D.params.maxRatio; D.params.maxRatio = { ...keep, value: 1 / D.params.openAt.value }; const b = answer(D, o.trade); D.params.maxRatio = keep; row.dearTake = true; row.first = b.say === 'change' ? { goal: b.counters[0].goal, ...version(b.counters[0].ask) } : null; }
    Object.assign(row, result(D, o.me, o.trade, a.sides), { edge: a.edge, goal: a.goal ?? a.counters?.[0]?.goal ?? null, goals: a.goals, gain: a.gain, warn: (a.warnings ?? []).map((w) => w.code), short: a.short, dear: a.dear, hisNow: a.sides[o.from].utility.lineupPerWeek, hisLater: a.sides[o.from].longTerm.price12, hisGoal: ['now', 'later'].some((g) => D.ownerGain(a.sides[o.from], g) !== null), text: describeAnswer(D, a), counters: (a.counters ?? []).map((c) => ({ goal: c.goal, ask: version(c.ask), settle: c.settle.key === c.ask.key ? null : version(c.settle) })) }); }
  console.log(y, seed, stage, 'offers', offers.length, 'rows', rows.length, 'own', own.length);
}
if (out) writeFileSync(out, JSON.stringify({ rows, own }));
