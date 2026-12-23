// Prints the proposals with real names, on the screen only: node review/2/show.mjs 2026 week9 1 "1,5,9" 4
import { build, desk, world, findTrades, refine, describe, truth, isPick, keyOf } from './league.mjs';
const [y = '2026', stage = 'week9', seed = '1', who = '1,5,9', show = '4'] = process.argv.slice(2), W = world(+y), B = build(W, { seed: +seed, stage });
const last = 15, dec = B.value('december');
for (const me of who.split(',').map(Number)) {
  const t0 = performance.now(), { D, gate, lab } = desk(B, { me }), p = D.profile(me), t = D.team.get(me), tag = (a) => { const w = D.worth(a); if (isPick(a)) return `${a.season} R${a.round} of team ${a.origRosterId} [${Math.round(w.price)}]`; const k = keyOf(a), q = B.P[k], h = D.who(k); return `${q.name} (${q.pos}${B.posNow.get(k) ?? '-'}, ${B.age(k).toFixed(1)}, dyn ${B.dyn.get(k) ?? '-'}, ${D.pointsOf(k, me).toFixed(1)} ppg, ${Math.round(w.price)}${h.status ? ', ' + h.status : ''}${t.taxi.includes(k) || lab.teams.some((x) => x.taxi.includes(k)) ? ', taxi' : ''})`; };
  if (!gate.answers.trades.ok) { console.log('gate refuses', gate.answers.trades.why); continue; }
  const rec = t.record, list = refine(D, findTrades(D, { show: +show }));
  console.log(`\n=== ${y} ${stage} seed ${seed}: ${t.name}, ${rec.wins}-${rec.losses}, plays for "${p.mode}", title ${(100 * p.title).toFixed(0)}%, playoffs ${(100 * p.playoffs).toFixed(0)}%, line-up ${p.lineup.toFixed(0)} | strength order ${B.line.indexOf(me) + 1} | ${Math.round(performance.now() - t0)} ms`);
  console.log('   QB:', t.players.filter((i) => B.P[i].pos === 'QB').map((i) => `${B.P[i].name} QB${B.posNow.get(i) ?? '-'}`).join(', '), '| TE:', t.players.filter((i) => B.P[i].pos === 'TE').map((i) => `${B.P[i].name} TE${B.posNow.get(i) ?? '-'}`).join(', '));
  for (const x of list) {
    const s = x.sides[me], h = x.sides[x.partner], after = D.engine.rosterAfter(me, { add: s.gets.filter((a) => !isPick(a)).map(keyOf), drop: s.gives.filter((a) => !isPick(a)).map(keyOf) }), act = D.playable(t), was = truth(B, act, B.week, last), is = truth(B, after.ids, B.week, last), v = (l) => l.filter((a) => !isPick(a)).reduce((q, a) => q + dec(keyOf(a)), 0);
    console.log(`  [${x.goal}] with ${D.team.get(x.partner).name} (${D.profile(x.partner).mode}) level: ${D.WORDS[x.level]}`);
    console.log(`     GIVE ${s.gives.map(tag).join(' + ')}\n     GET  ${s.gets.map(tag).join(' + ')}`);
    console.log(`     promised ${s.utility.lineupPerWeek.toFixed(1)} pts/wk, next-year value ${Math.round(s.longTerm.price12)}, price ratio ${s.market.ratio.toFixed(2)}, title ${(100 * s.utility.title).toFixed(1)}; partner ${h.utility.lineupPerWeek.toFixed(1)} pts, later ${Math.round(h.longTerm.price12)}; cuts ${s.utility.cuts.map((c) => B.P[c].name)}; QBs after ${after.ids.filter((i) => B.P[i].pos === 'QB').length} | REAL afterwards ${(is - was).toFixed(1)} pts/wk, players' December price ${Math.round(v(s.gets) - v(s.gives))}`);
    console.log(`     their reasons: ${x.others[0].plus.map((q) => q.text).join('; ')} | against: ${x.others[0].minus.map((q) => q.text).join('; ')}`);
  }
}
