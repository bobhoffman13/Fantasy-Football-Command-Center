// World v2.1: regenerated, recomputed, and checked by invariants that hold across the whole dataset (a text never contradicts the numbers it sits
// next to, counts equal their lists, one title figure per team and clock, one shape per kind of object). Owner's rule: every displayed calculation
// must be reproducible.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { run, calcsMarkdown } from '../prototypes/design-world/build.mjs';
import { FORMULAS, wordsFor } from '../prototypes/design-world/formulas.mjs';
import { SOURCE } from '../prototypes/design-world/source.mjs';
import { resolveRef, pointer } from '../prototypes/design-world/calc.mjs';
import { SIMS } from '../prototypes/design-world/engine.mjs';
import { changes } from '../prototypes/design-world/changes.mjs';
import { diffWorlds } from '../prototypes/design-world/diff.mjs';
import { PARAMS } from '../prototypes/trade/d-trades/desk.mjs';

const dir = new URL('../prototypes/design-world/', import.meta.url), read = (f) => readFileSync(new URL(f, dir), 'utf8');
const FROZEN_SHA256 = '085af3772e05f38c46246199ad5d38e70899155698ce558f95c6a2faa2a4d7a1';
const file = read('world.v2.1.json'), world = JSON.parse(file), calcFile = JSON.parse(read('world.v2.1.calcs.json'));
const byId = new Map(calcFile.calcs.map((c) => [c.id, c]));
const T = { timeout: 180000 }, d = world.demos, ME = 1;
const pct = (x) => `${Math.round(x * 100)}%`, num = (x) => Math.round(x).toLocaleString('en-US');
const nameOf = (id) => SOURCE.players[id]?.name ?? SOURCE.prospects.find((p) => p.id === id)?.name;

// every string in the world with its JSON pointer; prose = a string with a space in it
const strings = []; (function walk(x, ptr) { if (Array.isArray(x)) x.forEach((y, i) => walk(y, `${ptr}/${i}`)); else if (x && typeof x === 'object') for (const [k, y] of Object.entries(x)) walk(y, `${ptr}/${k}`); else if (typeof x === 'string') strings.push([ptr, x]); })(world, '');
const prose = strings.filter(([p, s]) => / /.test(s) && !p.startsWith('/meta/'));
const evaluations = () => [['L1', 't1', d.incomingTrades.t1.evaluation], ['L2', 't2.A', d.incomingTrades.t2.packages.A.evaluation], ['L2', 't2.B', d.incomingTrades.t2.packages.B.evaluation], ['L3', 't3', d.incomingTrades.t3.evaluation], ['L2', 'counter', d.counteroffer.proposal.evaluation]];

test('world.v2.1.json has the frozen hash and fits in an inline prototype', () => {
  assert.equal(createHash('sha256').update(file).digest('hex'), FROZEN_SHA256);
  assert.ok(file.length < 160000, `${file.length} bytes`);
  assert.equal(world.meta.version, 'v2.1');
});

test('regenerating v2.1 twice gives byte-identical files, CALCS and change list', T, async () => {
  const a = await run('v2.1'), b = await run('v2.1');
  assert.equal(a.text, file); assert.equal(b.text, file);
  assert.equal(a.calcDoc, read('world.v2.1.calcs.json')); assert.equal(b.calcDoc, a.calcDoc);
  assert.equal(calcsMarkdown(JSON.parse(a.calcDoc).calcs, 'v2.1'), read('CALCS.v2.1.md'));
  assert.equal(`${changes()}\n`, read('CHANGES-v2.1.md'));
});

test('every v2.1 calc recomputes and every leaf resolves; no number is untracked', T, async () => {
  for (const c of calcFile.calcs) {
    assert.ok(FORMULAS[c.formula], `unknown formula ${c.formula}`);
    const again = JSON.parse(JSON.stringify(await FORMULAS[c.formula].run(JSON.parse(JSON.stringify(c.inputs)), {})));
    assert.deepEqual(again, c.result, `${c.id} ${c.formula}`);
    for (const [ptr, ref] of Object.entries(c.refs)) assert.deepEqual(pointer(c.inputs, ptr), resolveRef(ref, byId), `${c.id} input ${ptr}`);
  }
  const leaves = calcFile.leaves, covered = (ptr) => { for (let p = ptr; ; p = p.slice(0, p.lastIndexOf('/'))) { if (p in leaves) return true; if (p === '') return false; } };
  for (const [ptr, ref] of Object.entries(leaves)) assert.deepEqual(pointer(world, ptr), resolveRef(ref, byId), `${ptr} ${ref}`);
  const bad = [];
  const walk = (x, ptr) => {
    if (covered(ptr)) return;
    if (Array.isArray(x)) x.forEach((y, i) => walk(y, `${ptr}/${i}`));
    else if (x && typeof x === 'object') for (const [k, y] of Object.entries(x)) walk(y, `${ptr}/${k.replace(/~/g, '~0').replace(/\//g, '~1')}`);
    else if (typeof x === 'number') bad.push(`${ptr}=${x}`);
    else if (typeof x === 'string' && /\s/.test(x) && /\d/.test(x)) bad.push(`${ptr}="${x}"`);
  };
  walk(world, '');
  assert.deepEqual(bad.slice(0, 10), []);
});

test('the change list covers every difference from v2 and keeps ids and names', () => {
  const v2 = JSON.parse(read('world.v2.json')), diff = diffWorlds(v2, world), text = read('CHANGES-v2.1.md');
  for (const e of diff) assert.ok(text.includes(`\`${e.path}\``), `${e.path} not listed`);
  for (const e of diff) assert.ok(!/\/(id|name)$/.test(e.path) || e.kind === 'added', `${e.path} changed an id or name`);
  for (const id of Object.keys(v2.players)) assert.deepEqual(world.players[id], v2.players[id], id);
});

test('lineup status never contradicts a decision text', () => {
  const D = d.urgentSunday.decisions, ids = (l) => l.starters.map((s) => s.id), status = (id) => SOURCE.players[id].injury?.status;
  const m = D.L1, swap = ids(m.lineupIfOut).filter((x) => !ids(m.lineupIfHealthy).includes(x));
  assert.deepEqual(swap, [m.replacementIfOut]);
  assert.ok(ids(m.lineupIfHealthy).includes('p7') && !ids(m.lineupIfOut).includes('p7'));
  assert.ok(m.answers.do.includes(`start ${nameOf(m.replacementIfOut)}`), m.answers.do);
  for (const k of ['L4', 'L5']) {
    const x = D[k], best = x.withPickup.starters.map((s) => s.id);
    assert.ok(x.answers.do.includes(x.pickup) && best.some((id) => nameOf(id) === x.pickup), `${k} pickup not started`);
    assert.ok(!best.some((id) => status(id) === 'out'), `${k} starts an out player`);
    const q = best.filter((id) => status(id) === 'questionable');
    assert.deepEqual(q, x.alsoQuestionable ? [x.alsoQuestionable.id] : [], `${k} questionable starters`);
    if (x.alsoQuestionable) assert.ok(x.answers.couldChange.includes(x.alsoQuestionable.player));
    const set = Object.values(SOURCE.leagues[k].setLineup).flat();
    for (const id of set) if (status(id) === 'questionable') assert.equal(x.alsoQuestionable?.id, id, `${k}: questionable ${id} in the set lineup without figures`);
    assert.ok(SOURCE.leagues[k].roster.includes(x.drop) && !best.includes(x.drop), `${k} drop ${x.drop}`);
    assert.ok(x.answers.givingUp.includes(nameOf(x.drop)), x.answers.givingUp);
  }
});

test('every count equals the length of its list; every pick has an original team or says why not', () => {
  for (const k of ['L1', 'L2', 'L3']) {
    const n = world.leagues[k].teams.length, cap = d.draftCapital[k]['offseason-quiet'];
    for (const a of Object.values(world.assessments[k])) {
      assert.equal(a.signals.picks, a.capital.count); assert.equal(a.signals.firsts, a.capital.firsts); assert.equal(a.signals.capitalRank, a.capital.rank);
      assert.equal(a.capital.of, n); assert.equal(a.lineup.of, n);
    }
    assert.equal(cap.picks.length, world.assessments[k][ME].capital.count, `${k} picks listed vs counted`);
    assert.equal(cap.picks.filter((p) => p.round === 1).length, world.assessments[k][ME].capital.firsts, `${k} firsts`);
    for (const c of Object.values(d.draftCapital[k])) {
      for (const p of [...c.picks, ...c.otherPicks]) {
        assert.ok(p.orig != null || p.status === 'unknown', `${k} ${p.season}.${p.round} has no original team`);
        assert.equal(p.chances == null, p.status !== 'projected', `${k} chances vs status ${p.status}`);
        if (p.status === 'confirmed') assert.ok(p.slot != null);
      }
      assert.ok(c.picks.every((p) => p.holder === ME)); assert.ok(c.otherPicks.every((p) => p.holder !== ME));
      assert.ok(c.tradedAway.every((p) => p.orig === ME && p.holder !== ME && world.leagues[k].teams.find((t) => t.id === p.holder).name === p.holderName));
      const order = c.picks.map((p) => p.season * 10 + p.round); assert.deepEqual(order, [...order].sort((a, b) => a - b), `${k} picks sorted`);
    }
  }
});

test('one title figure per team, league and clock, used the same way everywhere', () => {
  const sunday = Object.fromEntries(d.home['sunday-urgent'].filter((h) => h.title).map((h) => [h.league, h]));
  for (const k of ['L1', 'L2', 'L3']) {
    const o = world.odds[k][ME].title, h = sunday[k];
    assert.deepEqual(h.title, o, `${k} home vs odds`);
    assert.ok(h.headline.includes(`Title chance about ${pct(o.p)} (range ${pct(o.lo)} to ${pct(o.hi)})`), h.headline);
  }
  for (const [k, name, e] of evaluations()) {
    const p = world.odds[k][ME].title.p;
    assert.equal(e.hold.title, p, `${name} hold`); assert.equal(e.accept.titleBefore, p, `${name} titleBefore`);
    assert.ok(Math.abs(e.accept.titleChange - (e.accept.title - e.accept.titleBefore)) < 0.0015, `${name} titleChange`);
    const line = [e.answers.givingUp].flat().find((s) => s.startsWith('Title chance:'));
    if (line) assert.equal(line, `Title chance: ${pct(e.accept.titleBefore)} now, ${pct(e.accept.title)} after.`, name);
  }
  for (const [x, e] of [['A', d.incomingTrades.t2.packages.A], ['B', d.incomingTrades.t2.packages.B]]) {
    assert.equal(e.titleBefore, e.evaluation.accept.titleBefore, x); assert.equal(e.titleAfter, e.evaluation.accept.title, x); assert.equal(e.titleChange, e.evaluation.accept.titleChange, x);
  }
  assert.equal(d.incomingTrades.t2.hold.title, world.odds.L2[ME].title.p);
  for (const t of ['t1', 't3']) assert.equal(d.incomingTrades[t].hold.title, d.incomingTrades[t].evaluation.hold.title);
  assert.equal(d.scenarioComparison.hold.title, world.odds[d.scenarioComparison.league][ME].title.p);
  for (const p of Object.values(d.scenarioComparison.plans)) {
    const e = p.evaluation; assert.equal(e.titleBefore, d.scenarioComparison.hold.title);
    assert.ok(Math.abs(e.titleChange - (e.titleAfter - e.titleBefore)) < 0.0015);
  }
  (function walk(x, ptr) { if (x && typeof x === 'object') { if ('p' in x && 'lo' in x && 'hi' in x) assert.ok(x.lo <= x.p && x.p <= x.hi, ptr); for (const [k, y] of Object.entries(x)) walk(y, `${ptr}/${k}`); } })(world, '');
  for (const s of strings) assert.ok(!/(\d)\.\d+ (title|chance)/.test(s[1]), s[0]);
});

test('every recommendation word agrees with the sign and threshold of its numbers', () => {
  const WORDS = ['they should refuse', 'long shot', 'could go either way', 'good reason to say yes'];
  for (const [, name, e] of evaluations()) {
    assert.equal(e.plausibility.words, WORDS[e.plausibility.level], name);
    if (e.sender.ok) assert.ok(e.plausibility.level >= 2, name); else assert.ok(e.sender.why.length > 0, name);
    const doText = e.answers.do;
    if (e.say === 'no') assert.match(doText, /^Say no/); if (e.say === 'take') assert.match(doText, /^Accept/); if (e.say === 'change') assert.match(doText, /counteroffer/i);
    const v = e.values; assert.equal(v.nextYearExpected, e.accept.nextYear, name);
    assert.ok(Math.abs(v.nextYearNet - (v.nextYearExpected > 0 ? 0.6 * v.nextYearExpected : v.nextYearExpected)) <= 1, `${name} counted next year`);
    assert.equal(v.market.net, v.market.get - v.market.give, name);
    const why = e.answers.why.find((s) => s.startsWith('Points:')); if (why) assert.equal(why.includes(`${e.accept.points >= 0 ? '+' : '-'}${Math.abs(e.accept.points).toFixed(1)}`), true, `${name} ${why}`);
    const agree = [e.answers.theyAgree].flat()[0]; for (const reason of e.plausibility.plus) assert.ok(agree.includes(reason), `${name} theyAgree misses "${reason}"`);
  }
  // the action the user is told to take never accepts what the other side should refuse
  for (const a of [d.incomingTrades.t1.answers, d.incomingTrades.t2.answers, d.incomingTrades.t3.answers, d.counteroffer.answers]) assert.ok(!/^Accept/.test(a.do), a.do);
  assert.match(d.counteroffer.answers.do, /expect a refusal/); assert.equal(d.counteroffer.proposal.evaluation.sender.ok, false);
  const k = d.playerIntelligence.kessler, word = { sell: /\bsell\b/, buy: /\bbuy\b/, hold: /\b(hold|keep)\b/ };
  assert.equal(k.stance, k.market > k.sellingFloor ? 'sell' : k.market < k.acquisitionCeiling ? 'buy' : 'hold');
  assert.match(k.answers.do, word[k.stance]); for (const [s, re] of Object.entries(word)) if (s !== k.stance) assert.doesNotMatch(k.answers.do, re);
  for (const L of ['L1', 'L2', 'L3']) {
    const q = d.quietDay[L], v = q.firstBuyValues;
    assert.equal(v.acquisitionCeiling, Math.min(v.valueForYou, v.futureValue)); assert.equal(v.sellingFloor, Math.max(v.valueForYou, v.futureValue));
    assert.ok(q.answers.givingUp.startsWith(`You would pay up to about ${num(v.acquisitionCeiling)} `), q.answers.givingUp);
    assert.ok(q.answers.givingUp.includes(v.market > v.acquisitionCeiling ? 'above it' : 'within it'), `${L} ceiling words`);
    assert.ok(q.answers.do.includes(nameOf(v.id)));
  }
  for (const k2 of ['L4', 'L5']) { const x = d.urgentSunday.decisions[k2]; assert.equal(x.pickupHelps.delta > 0, /^Add /.test(x.answers.do), k2); }
  for (const p of Object.values(d.scenarioComparison.plans)) { const e = p.evaluation; assert.equal(p.marketNet, e.marketGet - e.marketGive); }
});

test('no text names a player the world lacks, or a player of the wrong roster', () => {
  const names = new Map([...Object.entries(SOURCE.players).map(([id, p]) => [p.name, id]), ...SOURCE.prospects.map((p) => [p.name, p.id])]);
  const re = new RegExp(`\\b(${[...names.keys()].map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'g');
  for (const [ptr, s] of strings) for (const m of s.matchAll(re)) { const id = names.get(m[1]); assert.ok(world.players[id] || world.prospects.some((p) => p.id === id), `${ptr} names ${m[1]} (${id}), not in players`); }
  const roster = (k, team) => SOURCE.leagues[k].teams.find((t) => t.name === team || t.id === team).roster;
  for (const [k, name, e] of evaluations()) for (const [side, team] of [['give', ME], ['get', e.partnerName]]) {
    for (const label of e[side]) { const m = label.match(/^(.+) \([A-Z]+, \d+\)$/); if (!m) { assert.match(label, /^.+'s 20\d\d \d(st|nd|rd|th)-round pick$/, label); continue; } assert.ok(roster(k, team).includes(names.get(m[1])), `${name} ${side} ${m[1]} not on ${team}`); }
  }
  for (const id of [...evaluations().flatMap(([, , e]) => e.legal.pickups ?? [])]) assert.ok(world.players[id], id);
});

test('no display text carries a field path or code identifier', () => {
  const bad = prose.filter(([, s]) => /\b[a-z]+[A-Z][A-Za-z]*\b/.test(s) || /\b[a-z]{2,}\.[a-z]{2,}\b/.test(s) || /[{}]|undefined|NaN|null\b/.test(s)).filter(([, s]) => !/\b(?:[a-z]+\.){0,1}(?:com|org)\b/.test(s));
  assert.deepEqual(bad.slice(0, 5), []);
  assert.ok(!/\ba [aeiou]/.test(prose.map(([, s]) => s).join('\n').replace(/\ba (one|unit|user|uni\w*|euro\w*)/g, '')), 'article before a vowel');
});

test('every constant stated in CALCS equals the one in the code', () => {
  const w = (id) => wordsFor(FORMULAS[id], 'v2.1'), pp = PARAMS.perPoint.value;
  assert.ok(w('eng.player').includes(`contend ${pp.contend}, middle ${pp.middle}, build ${pp.build}`));
  const kessler = calcFile.calcs.find((c) => c.formula === 'eng.player' && c.inputs.id === Object.keys(SOURCE.players).find((id) => SOURCE.players[id].name === 'Andre Kessler'));
  assert.ok(w('eng.player').includes(String(kessler.result.perPoint)), `Kessler perPoint ${kessler.result.perPoint}`);
  assert.ok(Math.abs(kessler.result.perPoint / pp[kessler.result.mode] - 0.454) < 0.0005);
  const o = SOURCE.playOdds; assert.ok(w('injury.playChance').includes(`Full ${o.Full}, Limited ${o.Limited}, DNP ${o.DNP}`));
  assert.ok(w('sim.season').includes(num(world.meta.assumptions.sims)) && w('sim.season').includes(String(world.meta.assumptions.weeklySd)));
  for (const id of ['eng.odds', 'eng.title']) assert.ok(w(id).includes(String(SIMS)), id);
  for (const [id, cut] of [['confidence.gap', [0.15, 0.4]], ['confidence.points', [0.1, 0.25]]]) for (const c of cut) assert.ok(w(id).includes(String(c)), `${id} ${c}`);
  const calcs = read('CALCS.v2.1.md'); for (const id of Object.keys(FORMULAS).filter((f) => !FORMULAS[f].since || calcFile.calcs.some((c) => c.formula === f))) assert.ok(calcs.includes(id), id);
  for (const id of Object.keys(FORMULAS).filter((f) => FORMULAS[f].since === 'v2.1')) assert.ok(calcFile.calcs.some((c) => c.formula === id), `new formula ${id} is never used`); // formulas new in v2.1; later ones are checked by their own version's test
});

test('every total equals the sum of its parts under its formula', () => {
  const sum = (l, f = (x) => x) => l.reduce((s, x) => s + f(x), 0), near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
  const D = d.urgentSunday.decisions;
  for (const l of [D.L1.lineupIfHealthy, D.L1.lineupIfOut]) near(l.total, sum(l.starters, (s) => s.pts), 0.051, 'L1 lineup total');
  near(D.L1.pointsAtStake, D.L1.lineupIfHealthy.total - D.L1.lineupIfOut.total, 0.051, 'L1 at stake');
  for (const k of ['L4', 'L5']) {
    const x = D[k];
    for (const l of [x.withPickup, x.withoutPickup]) { near(l.setTotal, sum(l.setStarters, (s) => s.pts), 0.051, `${k} setTotal`); near(l.bestTotal, sum(l.starters, (s) => s.pts), 0.051, `${k} bestTotal`); near(l.delta, l.bestTotal - l.setTotal, 0.051, `${k} delta`); }
    near(x.pickupHelps.delta, x.withPickup.bestTotal - x.withoutPickup.bestTotal, 0.051, `${k} pickup helps`);
    if (x.alsoQuestionable) near(x.alsoQuestionable.pointsAtStake, x.withPickup.bestTotal - x.alsoQuestionable.bestTotalIfOut, 0.051, `${k} also at stake`);
  }
  const ps = [d.incomingTrades.t1.paperSwap, d.incomingTrades.t3.paperSwap, d.incomingTrades.t2.packages.A.paperSwap, d.incomingTrades.t2.packages.B.paperSwap];
  for (const p of ps) near(p.delta, p.after - p.before, 0.0051, 'paper swap');
  const t2 = d.incomingTrades.t2;
  assert.equal(t2.grossAMinusB, t2.packages.A.grossIncoming - t2.packages.B.grossIncoming);
  assert.equal(t2.netMarketA, t2.packages.A.market.net); assert.equal(t2.netMarketB, t2.packages.B.market.net);
  for (const x of ['A', 'B']) { const p = t2.packages[x]; assert.equal(p.grossIncoming, p.market.get); assert.equal(p.nextYear, p.evaluation.accept.nextYear); assert.equal(p.nextYearCounted, p.evaluation.values.nextYearNet); }
  const td = d.liveDraft.tradeDown; for (const m of Object.keys(td.net)) assert.equal(td.net[m], td.slot[m] - td.give[m] + td.future[m], `trade-down ${m}`);
  for (const p of Object.values(d.scenarioComparison.plans)) {
    const c = p.evaluation.capital;
    near(c.before, sum(c.picksBefore, (x) => x.price), c.picksBefore.length / 2, 'capital before'); near(c.after, sum(c.picksAfter, (x) => x.price), c.picksAfter.length / 2, 'capital after');
  }
});

test('ordering fields are monotone where they claim to be', () => {
  const U = d.urgentSunday, m = U.order.order.map((k) => U.decisions[k.split('-')[0]].minutesToDecision);
  assert.deepEqual(m, [...m].sort((a, b) => a - b));
  for (const [k, lg] of Object.entries(world.leagues)) for (const c of ['sunday-urgent', 'offseason-quiet']) {
    const t = (lg.teams ?? []).filter((x) => x.rank?.[c] != null); if (!t.length) continue;
    assert.deepEqual(t.map((x) => x.rank[c]).sort((a, b) => a - b), t.map((_, i) => i + 1), `${k} ${c} ranks`);
    for (const a of t) for (const b of t) if (a.record[c].w > b.record[c].w) assert.ok(a.rank[c] < b.rank[c], `${k} ${c} ${a.name} above ${b.name}`);
  }
  const L = d.liveDraft; assert.deepEqual(L.mySlots, [...L.mySlots].sort((a, b) => a - b));
  const val = (id) => SOURCE.prospects.find((p) => p.id === id).value, g = L.board.ifGone.map((x) => val(x.ifTaken)); assert.deepEqual(g, [...g].sort((a, b) => b - a));
  assert.ok(L.board.mySlot >= L.board.nextSlot);
});

test('one shape for every trade, package, evaluation and plan; a null always has a reason', () => {
  const keys = (o) => Object.keys(o).sort();
  const t = d.incomingTrades; assert.deepEqual(keys(t.t1), keys(t.t2)); assert.deepEqual(keys(t.t1), keys(t.t3));
  assert.deepEqual(keys(t.t2.packages.A), keys(t.t2.packages.B));
  const ev = evaluations().map(([, , e]) => e); for (const e of ev) { assert.deepEqual(keys(e), keys(ev[0])); for (const k of ['accept', 'values', 'counter', 'legal', 'hold']) assert.deepEqual(keys(e[k]), keys(ev[0][k]), k); }
  const plans = Object.values(d.scenarioComparison.plans); for (const p of plans) { assert.deepEqual(keys(p), keys(plans[0])); assert.deepEqual(keys(p.evaluation), keys(plans[0].evaluation)); }
  const PICK_NULLS = new Set(['orig', 'slot', 'chances']), missing = [];
  (function walk(x, ptr, absent) {
    if (!x || typeof x !== 'object') return;
    const here = !Array.isArray(x) && x.absent && typeof x.absent === 'object' ? x.absent : absent;
    for (const [k, y] of Object.entries(x)) {
      if (y === null && !(PICK_NULLS.has(k) && 'status' in x) && typeof here?.[k] !== 'string') missing.push(`${ptr}/${k}`);
      walk(y, `${ptr}/${k}`, here);
    }
  })(d, '/demos', null);
  assert.deepEqual(missing, []);
  for (const e of ev) for (const k of ['cover', 'near']) if (e.counter[k] === null) assert.ok(e.counter.absent[k]);
});

test('known generator flaw stays pinned: the only free agent any demonstration picks up is Lenno Hoxburn (L3)', () => {
  const pickups = evaluations().flatMap(([, , e]) => e.legal.pickups);
  assert.deepEqual([...new Set(pickups)], ['L3.142']);
  assert.ok(!SOURCE.leagues.L3.teams.some((t) => t.roster.includes('L3.142')));
  assert.ok(world.players['L3.142'].proj > 14, 'documented in WORLD.md as a better free agent than a real league leaves');
});
