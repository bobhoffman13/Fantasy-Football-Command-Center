// SYNTHETIC demonstration: made-up league, players and managers. Prints five readable proposals with a negotiation sheet, one three-team deal, one sequence and the answers to three offers that come in.
// Run: node research/ffcc-2027/d-trades/demo.mjs [preset] [seed] [roster id]
import { makeLeague } from '../shared/js/fixtures.mjs';
import { deskFor } from './node.mjs';
import { findTrades, findCycles, findSequences, refine, negotiate, describe, describeDeal, sidesOf, label } from './trades.mjs';
import { answer, describeAnswer } from './answer.mjs';

const [preset = 'dynastySfTep', seed = '4', me = '1'] = process.argv.slice(2), L = makeLeague(preset, { seed: +seed }), D = deskFor(L, { me: +me }), p = D.profile(+me), t0 = performance.now();
console.log(`SYNTHETIC league ${preset}, seed ${seed}. You are ${p.name}: ${{ contend: 'a contender', middle: 'in the middle', build: 'rebuilding' }[p.mode]}, title chance ${Math.round(100 * p.title)}%, value-weighted age ${p.age.toFixed(1)}.\n`);
const all = findTrades(D, { show: 8 }), pick = [], share = (g) => all.filter((x) => x.goal === g); for (let i = 0; pick.length < 5 && i < 8; i++) for (const g of ['now', 'later']) if (share(g)[i] && pick.length < 5) pick.push(share(g)[i]);
for (const [i, x] of refine(D, pick).entries()) {
  console.log(`${i + 1}. ${x.goal === 'now' ? 'Win more now' : 'More value for next year'} (${D.WORDS[x.level]})`); for (const l of describe(D, x)) console.log(`   ${l}`);
  for (const l of describeDeal(D, negotiate(D, x, { others: all.slice(all.indexOf(pick[i]) + 1) }))) console.log(`   > ${l}`); console.log('');
}
const best = Object.fromEntries(['now', 'later'].map((g) => [g, share(g)[0]?.gain ?? 0])), c = refine(D, findCycles(D, { beat: best, show: 1 }))[0];
console.log(c ? `Three-team deal, better than the best two-team deal for the goal "${c.goal}":\n   ${describe(D, c).join('\n   ')}\n` : 'No three-team deal beats the best two-team deal.\n');
const s = findSequences(D, pick, { show: 1 })[0]; if (s) console.log(`Sequence: first proposal ${pick.indexOf(s.first) + 1}. Only if it is accepted, and only after checking again: this second deal ${s.why}.\n   ${describe(D, { ...s.then, rivals: null }).join('\n   ')}`);
// what rivals would send by their own desk: the first offer for each kind of answer
const seen = new Set(), say = (l) => l.map((a) => label(D, a)).join(' + '); for (const t of L.teams) if (t.rosterId !== +me && seen.size < 3) for (const o of findTrades(deskFor(L, { me: t.rosterId }), { partners: [+me], minLevel: 1, show: 4 })) {
  const r = answer(D, o.trade), q = sidesOf(o.trade).get(+me); if (seen.has(r.say)) continue; seen.add(r.say); console.log(`\n${t.name} offers ${say(q.gets)} for ${say(q.gives)}.\n   ${describeAnswer(D, r).join('\n   ')}`);
}
console.log(`\n${Math.round(performance.now() - t0)} ms.`);
