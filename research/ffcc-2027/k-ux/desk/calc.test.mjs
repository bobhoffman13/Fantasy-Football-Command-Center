// Run: node --test research/ffcc-2027/k-ux/desk/calc.test.mjs
// Loads the shared sample, the shared brain and the Desk without a browser. Screens are plain functions of the state, so their sentences are tested too.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const at = (f) => new URL(f, import.meta.url), code = Object.fromEntries(['../shared/demo.js', '../shared/brain.js', './later.js', './calc.js', './plan.js', './draw.js', './screens.js'].map((f) => [f, readFileSync(at(f), 'utf8')]));
function load(change = '') { const box = {}; box.window = box; vm.createContext(box); for (const [f, t] of Object.entries(code)) { vm.runInContext(t, box, { filename: f }); if (f.endsWith('demo.js') && change) vm.runInContext(change, box); } return box; }
const W = load(), { Calc: C, FFCC: D, Views: V } = W, near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m ?? ''} ${a} vs ${b}`), json = (x) => JSON.parse(JSON.stringify(x));
const desk = (w = W, store = null) => Object.assign(w.Book(store), { screen: 'home', lg: 'syn-d2', tm: 'syn-d1', who: 'p057', pl: 0, w: 350, wide: false, copied: false, tr: { key: 'target', side: 'you', limit: w.Calc.LIMIT, copied: null } });
const text = (h) => String(h).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(), shelf = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; }, tickAll = (S) => { for (let i = 0; i < 40 && S.open(); i++) S.tick(C.LG.flatMap(S.moves)[0].key); };

test('normal quantile and tail', () => {
  for (const p of [0.001, 0.01, 0.2, 0.5, 0.84, 0.975, 0.999]) near(C.cdf(C.inv(p)), p, 2e-5, `p ${p}`);
  assert.equal(C.Z20.filter((z) => z > 0).length, 10); near(C.sum(C.Z20), 0, 1e-9); near(C.logSf(2.4999), C.logSf(2.5), 1e-3, 'both branches of the tail meet');
  near(C.logSf(4), Math.log(3.1671e-5), 1e-3); near(C.logSf(6), Math.log(9.8659e-10), 1e-3); near(C.logSf(9), -43.628, 2e-3);
});
test('win chances, best lineups and moves are those of the shared brain', () => {
  const S = desk();
  for (const l of C.LG) {
    near(C.chance(l, C.now(l)).win, l.matchup.current.win, 0.051, l.name); near(C.chance(l, C.best(l)).win, l.matchup.best.win, 0.051, l.name); assert.deepEqual(json(C.best(l)), json(l.matchup.best.starters.map((s) => s.id)));
    assert.deepEqual(json(S.calls(l).map((c) => [c.start, c.sit, c.points, c.win])), json(l.matchup.changes.map((c) => [c.start, c.sit, c.points, c.win])), l.name);
  }
});
test('dots tell the truth: as many past the line as counted, and the gain itself is rounded', () => {
  const S = desk();
  for (const l of C.LG) for (const line of [S.there(l), S.goal(l)]) { const n = C.count(l, line), w = C.chance(l, line).win, a = C.chance(l, C.now(l)).win; assert.equal(C.past(C.sundays(l, line)), n, l.name); near(5 * (n - C.count(l, C.now(l))), w - a, 2.51, `${l.name}: gain`); near(5 * n, w, 5.01, l.name); }
});
test('a change under two points is never called better', () => {
  const S = desk(); for (const c of S.todo()) assert.ok(c.points >= 2 && c.win > 0, c.key);
  const small = C.LG.flatMap((l) => S.calls(l).filter((c) => c.small)); assert.ok(small.length); const t = text(V.next(S).margin); for (const c of small) assert.match(t, new RegExp(`${C.last(c.start)} for ${C.last(c.sit)}[^.]*\\. About the same`));
});
test('a duel counts the Sundays a questionable man sits', () => {
  const l = C.byId['syn-d1'], a = C.man(l, 'p053'), b = C.man(l, 'p077'); assert.equal(a.plays, 0.76); const fit = C.past(C.duel({ ...a, id: 'x', plays: 1 }, b)), real = C.past(C.duel(a, b)); assert.ok(real < fit, `${real} < ${fit}`); assert.equal(C.duel(a, b).length, 20);
  assert.equal(C.week20(a).filter((x) => x === 0).length, 5); near(C.mean(C.week20({ ...a, plays: 1 })), a.proj, 0.5);
});
test('late swap order keeps the same men and never moves a man who has played', () => {
  for (const l of C.LG) { const a = C.now(l), { line, moves } = C.flexMoves(l, a); assert.deepEqual([...line].sort(), [...a].sort()); line.forEach((id, i) => { assert.ok(C.B.fits(C.slots(l)[i], id)); if (C.man(l, a[i]).played) assert.equal(line[i], a[i]); }); for (const m of moves) assert.ok(m.up.order > m.low.order); }
});

/* change (a): the strict count decides, "favored" only from 12 of 20 */
test('(a) the strict count decides headline and button, and starts at the shared verdict', () => {
  const S = desk(), t = C.OFFERS.find((o) => o.key === 'target'), at0 = C.judge(C.LIMIT, t); assert.equal(at0.word, D.trade.verdict.word); assert.ok(at0.n >= C.BAR); assert.ok(V.trade(S).say.startsWith(D.trade.verdict.word)); assert.match(text(V.trade(S).act), /Copy this offer/);
  let split = 0;
  for (const o of C.OFFERS) for (let x = 0; x <= C.TOP; x += 20) {
    const j = C.judge(x, o); if (j.n < C.BAR && C.kind(x, o) >= C.BAR) split++; assert.ok(j.i > 0 || j.n >= C.BAR, `${o.key} at ${x}: "${j.word}" with ${j.n} of 20`); assert.ok(j.i >= C.rule(x, o), 'never bolder than the shared rule');
    S.tr.key = o.key; S.tr.limit = x; const v = V.trade(S); assert.ok(v.say.startsWith(j.word)); assert.equal(/Copy this offer/.test(text(v.act)), j.i === 0); assert.match(text(v.lede), new RegExp(`\\b${j.n} of 20`));
  }
  assert.ok(split > 0, 'there are weights where only the kinder count clears the bar');
});
test('(a) favored only from 12 of 20', () => {
  assert.equal(C.stand(11), 'even'); assert.equal(C.stand(12), 'favored'); assert.equal(C.stand(8), 'behind');
  const S = desk(), n = C.LG.filter((l) => C.count(l, S.there(l)) >= 12).length, words = ['none', 'one', 'two', 'three', 'four', 'five']; assert.match(text(V.home(S).say), new RegExp(`^Favored in ${words[n]} of five`));
});

/* change (b): the button leads to the list, and nothing claims that Sleeper has changed */
test('(b) "Replace him in all three" opens the Sleeper list, which stays until every row is ticked', () => {
  const store = shelf(), S = desk(W, store), R = D.moments.ruledOut; S.news(); assert.match(text(V.home(S).act), /Replace him in all three/); const before = C.LG.map((l) => C.count(l, S.there(l), S.out));
  for (const h of S.holes()) { const x = R.leagues[h.l.id]; near(C.chance(h.l, S.there(h.l), S.out).win, x.ignored.win, 0.051); near(C.chance(h.l, h.line, S.out).win, x.only.win, 0.051); assert.equal(h.man.id, x.replacement); }
  assert.equal(S.cover(), 'list'); for (const [id, x] of Object.entries(R.leagues)) assert.deepEqual(json(S.moves(C.byId[id]).map(({ slot, at, out, in: i, from }) => ({ slot, at, out, in: i, from }))), json(x.only.moves), id);
  const n = Object.values(R.leagues).reduce((a, x) => a + x.only.moves.length, 0); assert.equal(S.open(), n); assert.match(text(V.list(S).say), /moves to set in Sleeper/); assert.match(text(V.list(S).lede), /Nothing has changed there yet/); assert.match(V.copy(S, 'list'), /in from Flex/);
  assert.match(text(V.home(S).say), /Sleeper still starts him three times/); assert.deepEqual(C.LG.map((l) => C.count(l, S.there(l), S.out)), before, 'the counts do not move before the ticks');
  const again = desk(W, store); assert.equal(again.open(), n, 'after a reload the list is still there'); assert.equal(again.out[0], R.id);
  tickAll(again); assert.equal(again.open(), 0); assert.ok(!C.LG.some(again.zero)); for (const [id, x] of Object.entries(R.leagues)) near(C.chance(C.byId[id], again.there(C.byId[id]), again.out).win, x.only.win, 0.051); assert.doesNotMatch(text(V.home(again).say), /still starts/);
  assert.equal(desk(W, { getItem() { throw new Error('private'); }, setItem() { throw new Error('private'); } }).open(), 0, 'without storage the page still works');
});
test('(b) whatever is decided in whatever order, the list holds net moves only and leads to the plan', () => {
  let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let run = 0; run < 60; run++) {
    const S = desk(); let news = false;
    for (let k = 0; k < 8; k++) { const x = rnd(), all = C.LG.flatMap(S.moves), todo = S.todo(), l = C.LG[Math.floor(rnd() * C.LG.length)]; if (x < 0.15 && !news) { S.news(); news = true; } else if (x < 0.3) S.cover(); else if (x < 0.6 && todo.length) S.accept([todo[Math.floor(rnd() * todo.length)]]); else if (x < 0.8 && all.length) S.tick(all[Math.floor(rnd() * all.length)].key); else if (x < 0.9) S.reorder(l); else if (S.ticked.length) S.tick(S.ticked[Math.floor(rnd() * S.ticked.length)].key); }
    for (const l of C.LG) { const m = S.moves(l), men = S.plan(l).filter(Boolean); assert.equal(new Set(m.map((x) => x.at)).size, m.length, 'one move per spot'); assert.equal(new Set(men).size, men.length, 'nobody twice'); S.plan(l).forEach((id, i) => id && assert.ok(C.B.fits(C.slots(l)[i], id))); for (const x of m) for (const id of [x.in, x.out]) if (id) assert.ok(!C.man(l, id).played, 'nobody whose game has begun is moved'); }
    const want = C.LG.map((l) => json(S.plan(l))); tickAll(S); assert.equal(S.open(), 0); assert.deepEqual(C.LG.map((l) => json(S.there(l))), want, 'ticking everything gives the plan');
  }
});
test('taking the rehearsed news back restores the list', () => { const S = desk(); S.accept([S.todo()[0]]); const was = json(C.LG.map(S.moves)); S.news(); S.cover(); tickAll(S); S.unnews(); assert.deepEqual(json(C.LG.map(S.moves)), was); });

/* change (c): names beside the starters, a page for every name */
test('(c) every starter stands with his name, and every name opens a page', () => {
  const S = desk();
  for (const l of C.LG) {
    S.tm = l.id; const v = V.team(S), all = v.ex + v.more + v.margin; for (const g of C.bench(l)) for (const m of g.start) assert.match(v.ex, new RegExp(`data-do="man:${m.id}"[^>]*>.*?${C.nick(m.id, l)}`), m.id);
    for (const r of l.roster) assert.ok(all.includes(`data-do="man:${r.id}"`), `${l.name}: ${r.id} has no way to his page`);
  }
  for (const id of new Set([...Object.keys(D.players)])) { S.who = id; const v = V.player(S), t = text(v.say + v.lede + v.ex + v.more + v.margin); assert.ok(v.say && v.ex && v.act, id); assert.ok(t.includes(C.last(id)), id); assert.doesNotMatch(t, /undefined|NaN|null|Infinity/, id); if (!D.intel.some((x) => x.id === id)) assert.match(t, /Nothing more is known here/); }
});

test('missing is not zero: one projection less per team', () => {
  for (const cut of ['r => { for (const k of ["proj", "floor", "ceil", "sd"]) r[k] = null; }', 'r => { delete r.proj; }']) {
    const M = load(`for (const l of FFCC.leagues) { const m = l.matchup, s = m.current.starters.find((x) => { const r = l.roster.find((q) => q.id === x.id); return !r.played && !r.status; }), r = l.roster.find((x) => x.id === s.id); [s, r].forEach(${cut}); l.gap = s.id; }`), S = desk(M), K = M.Calc;
    for (const l of K.LG) {
      const id = l.gap, w = K.chance(l, K.now(l)).win; near(w, C.chance(C.byId[l.id], C.now(C.byId[l.id])).win, 8, `${l.name}: the chance does not collapse`); assert.ok(S.goal(l).includes(id) && !S.todo(l).some((c) => c.sit === id || c.start === id), 'he keeps his place'); assert.equal(S.hole(l), null, 'he is not "out"');
      S.lg = l.id; const t = text(M.Views.lineup(S).margin); assert.match(t, new RegExp(`${K.nick(id, l)} counted at his average, \\d+ no projection`)); assert.doesNotMatch(t, /NaN|null|undefined/);
    }
    assert.match(text(M.Views.home(S).more), /No projection for/); assert.doesNotMatch(text(M.Views.home(S).say + M.Views.home(S).ex), /NaN|is out/);
    const n = (X, K2) => K2.LG.filter((l) => K2.stand(K2.count(l, X.there(l))) === 'favored').length; near(n(S, K), n(desk(), C), 1, 'favored leagues');
  }
});
test('no screen says more than is known', () => {
  const S = desk(), dr = { dr: { log: [] }, board: () => ({ over: false, left: D.draft.prospects, c: 9, n: 21, on: true, mine: [9, 21] }), clock: () => '1:30' }; Object.assign(S, dr); S.accept([S.todo()[0]]);
  for (const k of ['home', 'next', 'list', 'lineup', 'team', 'trade', 'draft', 'player']) { const v = V[k](S), t = text(Object.values(v).join(' ')); assert.match(text(v.ctx), /^Sample data/, k); assert.equal((text(v.ctx).match(/Sample data/g) || []).length, 1); assert.doesNotMatch(t, /undefined|NaN|\bnull\b/, k); assert.doesNotMatch(t, /\bshe\b|\bher\b/i, `${k}: managers are "they"`); assert.doesNotMatch(t, /everyone you start can play|is yours\b|chance (that|of) .{0,30}(accept|say yes)/i, k); }
  assert.match(text(V.trade(S).ex), /about 22% now, about 27% with it/); assert.doesNotMatch(text(V.trade(S).ex + V.team(Object.assign(S, { tm: 'syn-d3' })).margin), /title[^.]{0,30}\d\.\d%/i);
});

test('the exhibits of the trade use the shared numbers and real spreads', () => {
  const o = C.OFFERS.find((x) => x.key === 'target'), you = C.deal(o, 'you'), them = C.deal(o, 'them'); near(C.mean(you.price), o.you.price, 1); near(C.mean(you.points), o.you.arrives, 0.01); assert.equal(C.past(you.price), 20 - C.past(them.price)); assert.equal(C.past(you.later), 20 - C.past(them.later));
  for (const x of C.OFFERS) { let was = 0; for (let k = 0; k <= C.TOP; k += 100) { const n = C.strict(k, x); assert.ok(n >= was - 1, `${x.key}: more weight on this season never hurts an offer that adds points`); was = n; } }
  for (const id of ['p181', 'p089', 'p057', 'p001']) { const g = C.like(id); assert.ok(g.n >= 10 && g.q.length === 20 && g.q.every((x, i) => !i || x >= g.q[i - 1]), id); }
});
test('draft: the top of the list is the pick, and dots agree with the exact chances', () => {
  const left = D.draft.prospects.filter((p) => !D.draft.script.slice(0, 8).includes(p.id)); assert.equal(C.listed(left)[0].id, D.draft.top); assert.equal(C.ME, D.leagues[0].standings.find((t) => t.me).name);
  for (const p of left.slice(0, 14)) for (const n of [12, 21, 33]) near(C.past(C.goes(p, 9), n - 0.5), 20 * C.lasts(p, n, 9), 0.55, `${p.name} at ${n}`);
});
test('piles and swarms never overlap', () => {
  const v = C.sundays(C.LG[0], C.now(C.LG[0])), p = C.pile(v, 8); assert.equal(new Set(p.map((q) => `${q.x}|${q.y}`)).size, 20); p.forEach((q, i) => assert.equal(q.x > 0, v[i] > 0));
  const xs = [5, 6, 7, 8, 40, 41, 80], ys = C.swarm(xs, 10, 5); xs.forEach((x, i) => xs.forEach((y, j) => { if (i < j && ys[i] === ys[j]) assert.ok(Math.abs(x - y) >= 10); }));
});
test('leagues keep different short names, and a fair coin is a fair coin', () => {
  const M = load("['The League of Ordinary Uncles', 'Lantern Hill One', 'Lantern Hill Two', 'Copper Yard', 'Work League'].forEach((n, i) => { FFCC.leagues[i].name = n; });"), names = M.Calc.LG.map(M.Calc.short); assert.equal(new Set(names).size, 5, names.join()); assert.deepEqual(json(C.coinRange(20)), [6, 14]);
});
