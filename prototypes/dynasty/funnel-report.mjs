// Prints the measured numbers behind OPPORTUNITIES.md (node prototypes/dynasty/funnel-report.mjs > numbers.json). Invented leagues, no network.
import { readFileSync } from 'node:fs';
import { loadParams } from './params.mjs';
import { openLeague } from './analysis.mjs';
import { runInbox } from './scenarios.mjs';
import { funnel, GATES, SHAPES } from './funnel.mjs';
import { opportunitiesFor, incomingFor, verdictOf } from './opportunities.mjs';
import { answer } from '../trade/d-trades/answer.mjs';
import { sidesOf, keyOf } from '../trade/d-trades/trades.mjs';
import { evaluateOffer } from './analysis.mjs';

const params = await loadParams(async (u) => JSON.parse(readFileSync(new URL(u))));
const LEAGUES = [['sf-tep', 12], ['oneqb', 10]], out = { funnel: {}, breadth: {}, before: [], after: [], counters: {}, verdicts: {} };
const zero = () => Object.fromEntries(GATES.map((g) => [g, 0]));
const add = (a, b) => { for (const g of GATES) a[g] += b[g]; };
for (const [key, n] of LEAGUES) {
  const tot = { all: zero(), contend: zero(), other: zero() }, why = { minPoints: 0, minLater: 0, spend: 0, giveUp: 0, fairRatio: 0, level0: 0, level1: 0 }, shapes = { 11: {}, 16: {} }, teams = [];
  for (let me = 1; me <= n; me++) {
    const c = openLeague(key, { me, params }), f = funnel(c.D, { size: 11 }), g = c.mode === 'contend' ? 'contend' : 'other';
    add(tot.all, f.gate); add(tot[g], f.gate); for (const k of Object.keys(f.why.owner)) why[k] += f.why.owner[k]; for (const k of Object.keys(f.why.partner)) why[k] += f.why.partner[k];
    for (const s of SHAPES) shapes[11][s] = { generated: (shapes[11][s]?.generated ?? 0) + f.byShape[s].generated, partner: (shapes[11][s]?.partner ?? 0) + f.byShape[s].partner, legal: (shapes[11][s]?.legal ?? 0) + f.byShape[s].legal };
    teams.push({ me, label: c.dir.label, legal: f.gate.legal, partner: f.gate.partner, owner: f.gate.owner });
    const w = funnel(c.D, { size: 16 });
    for (const s of SHAPES) shapes[16][s] = { generated: (shapes[16][s]?.generated ?? 0) + w.byShape[s].generated, partner: (shapes[16][s]?.partner ?? 0) + w.byShape[s].partner, legal: (shapes[16][s]?.legal ?? 0) + w.byShape[s].legal };
  }
  out.funnel[key] = { tot, why, teams }; out.breadth[key] = shapes;
  // before (rule-built inbox) and after (both-sides pool), per team
  const verdicts = {}, ctr = { offers: 0, no: 0, change: 0, variants: 0, partnerLevel: 0, ownerGoal: 0, fairRatio: 0, exactTried: 0, exactOk: 0 };
  for (let me = 1; me <= n; me++) {
    const c = openLeague(key, { me, params }), inbox = await runInbox(c), o = await opportunitiesFor(c);
    out.before.push({ key, me, label: c.dir.label, inbox: inbox.length, inboxSay: inbox.map((x) => x.evaluation.say), counters: inbox.filter((x) => ['ask', 'change'].includes(x.evaluation.say)).length });
    out.after.push({ key, me, label: c.dir.label, candidates: o.searched.candidates, pool: o.acceptedByBoth ?? o.searched.acceptedByBoth, shown: o.searched.shown, none: !!o.none, refused: o.searched.refused });
    for (const x of await incomingFor(c, { perSender: 3 })) {
      const st = {}, a = answer(c.D, x.from.trade, { stats: st }); ctr.offers++;
      const v = a.say === 'take' ? 'accept' : null; verdicts[a.say] = (verdicts[a.say] ?? 0) + 1;
      if (a.say === 'no' || a.say === 'change') { ctr[a.say]++; for (const k of ['variants', 'partnerLevel', 'ownerGoal', 'fairRatio', 'exactTried', 'exactOk']) ctr[k] += st[k] ?? 0; }
    }
  }
  out.verdicts[key] = verdicts; out.counters[key] = ctr;
}
console.log(JSON.stringify(out, null, 1));
