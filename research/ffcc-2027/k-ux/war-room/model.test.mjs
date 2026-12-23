// node --test k-ux/war-room/model.test.mjs   (from research/ffcc-2027). What the page tells the owner to do, and what it may claim.
import test from 'node:test'; import assert from 'node:assert/strict'; import vm from 'node:vm'; import { readFileSync } from 'node:fs';
const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8'), FILES = ['../shared/demo.js', '../shared/brain.js', './model.js', './ui.js', './screens.js'].map((f) => new vm.Script(read(f), { filename: f }));
// The page without a browser: its own scripts on the sample, which a test may change first.
function load(edit = () => {}) {
  const w = { console, matchMedia: () => ({ matches: false, addEventListener() {} }), document: { documentElement: { dataset: {} } } }; w.window = w; vm.createContext(w); FILES.forEach((f, i) => { if (i === 1) edit(w.FFCC); f.runInContext(w); });
  const { M, X } = w, as = () => Object.fromEntries(M.L.map((l) => [l.id, M.sleeper(l)]));
  const S = { scene: 'sunday', league: 'syn-d2', player: 'p001', base: as(), lines: as(), done: new Set(), late: new Set(), noted: new Set(), lens: 'tiers', step: 'target', limits: {}, seasons: 3, draft: { made: 8, log: {}, taken: new Set(M.D.script.slice(0, 8)), got: [], sel: null, asked: null, t: 84 } };
  const fresh = () => { S.all = M.jobs('sunday', S.lines); S.jobs = S.scene === 'draftnight' ? M.jobs('draftnight') : S.all; S.scale = X.span(S); return S; };
  return { w, M, X, S, fresh, moment: (on) => { S.scene = on ? 'scratch' : 'sunday'; M.scratch(on); return fresh(); }, h1: (v) => X[v](fresh()).match(/<h1[^>]*>([\s\S]*?)<\/h1>/)[1].replace(/<[^>]+>/g, ''), decide: (kind) => { for (const j of S.jobs.filter((j) => j.kind === kind)) for (const [l, line] of j.at ? j.at.map((x) => [x.l, x.line]) : [[j.l, j.p.to]]) S.lines[l.id] = line; return fresh(); } };
}
const plainly = (x) => JSON.parse(JSON.stringify(x)), text = (html) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('every number is the shared one: as it stands, everything taken, and the three ways through 8:31', () => {
  const { M, moment } = load(); for (const l of M.L) { const m = l.matchup, line = M.sleeper(l), best = M.B.seats(m.best.starters); assert.equal(M.chance(l, line).win, m.current.win); assert.equal(M.chance(l, best).win, m.best.win); }
  moment(true); const r = M.F.moments.ruledOut; for (const [id, x] of Object.entries(r.leagues)) { const l = M.byId[id], line = M.sleeper(l), y = M.ifOut(l, line, r.id); assert.equal(M.chance(l, line).win, x.ignored.win); assert.equal(y.who, x.replacement); assert.equal(y.only, x.only.win); assert.equal(M.chance(l, y.line).win, x.only.win); assert.equal(M.chance(l, M.plan(l, y.line).to).win, x.all.win); }
  moment(false); assert.equal(M.chance(M.L[0], M.sleeper(M.L[0])).win, M.L[0].matchup.current.win); });
test('a plan is legal, never moves a man who has played, and pushes nothing under 2 points', () => {
  const { M } = load(); for (const l of M.L) { const line = M.sleeper(l), p = M.plan(l, line), s = M.slots(l); assert.equal(new Set(p.to).size, p.to.length); p.to.forEach((id, i) => { assert.ok(M.B.fits(s[i], id)); assert.ok(!M.row(l, id).taxi); if (M.row(l, line[i]).played) assert.equal(id, line[i]); });
    assert.ok(p.then >= p.now); for (const x of p.swaps) assert.ok(x.points >= M.SAME); for (const x of p.same) assert.ok(x.points < M.SAME); assert.equal(M.plan(l, p.to).swaps.length, 0); }
  // The sample line-ups already hold the safer man, since the shared line-up looks at the chance to win. Put the man who may not play back in:
  for (const l of M.L) for (const c of M.close(l, M.sleeper(l))) assert.notEqual(c.why, 'safer', `${l.name}: nothing safer is left`);
  const l = M.L.find((x) => x.roster.some((r) => r.plays > 0 && r.plays < 0.6 && !r.taxi)), risky = l.roster.find((r) => r.plays > 0 && r.plays < 0.6 && !r.taxi).id, line = M.sleeper(l), now = M.chance(l, line).win;
  const worse = line.flatMap((id) => { const x = id && !M.row(l, id).played && M.B.seat(l, line, [...line.filter((y) => y && y !== id), risky]); return x && M.chance(l, x).win < now ? [x] : []; }).filter((x) => M.close(l, x).some((c) => c.why === 'safer' && c.points < 0 && c.win > 0));
  assert.ok(worse.length > 0, 'the safer start is offered as a call, not as a swap'); });

// ---------- the three changes ----------
test('(a) one verdict: the slider starts at the shared limit and the title says the shared word', () => {
  const { M, X, S, h1 } = load(), v = M.T.verdict; assert.equal(h1('trade'), v.word); assert.equal(X.because(S), v.because); assert.equal(X.flips(S), v.flips); assert.match(X.trade(S), new RegExp(`id="limit-now">${v.limit}<`));
  const [low, high] = M.flips(v.costPerPoint); for (const [limit, word] of [[low - 5, 'Leave it'], [low + 5, 'Too close to call'], [high - 5, 'Too close to call'], [high + 5, 'Offer it'], [v.limit, v.word]]) { S.limits = { [M.T.league]: limit }; assert.equal(h1('trade'), word); }
  assert.equal(X.limitAt(Math.round(100 * Math.sqrt(v.limit / M.TOP))), v.limit, 'an untouched slider does not move the limit'); });
test('(b) after "Take all" the Sleeper list goes slot by slot above the chart, survives a reload, and only a tick changes the chance', () => {
  const { M, X, S, fresh, moment, decide } = load(); fresh(); decide('lineup'); let rows = M.todo(S); assert.deepEqual(plainly(rows.map((m) => [m.l.id, m.at, m.in])), plainly(M.L.flatMap((l) => M.B.moves(l, M.sleeper(l), S.lines[l.id]).map((m) => [l.id, m.at, m.in]))));
  const page = X.home(S); assert.ok(page.indexOf('data-act="entered"') < page.indexOf('class="wall')); assert.match(page, new RegExp('Enter five changes in Sleeper')); for (const l of M.L) assert.equal(M.chance(l, M.real(S, l)).win, l.matchup.current.win);
  const back = M.unpack(plainly(M.pack(S))); assert.deepEqual(plainly(back.lines), plainly(S.lines)); assert.equal(M.unpack({ ...plainly(M.pack(S)), week: 3 }), null); assert.equal(M.unpack(undefined), null);
  Object.assign(S, { lines: Object.fromEntries(M.L.map((l) => [l.id, M.sleeper(l)])) }); moment(true); const kept = S.jobs.filter((j) => j.kind === 'lineup').length; decide('out'); rows = M.todo(S); assert.equal(rows.length, 4); assert.equal(S.jobs.filter((j) => j.kind === 'lineup').length, kept, 'the other swaps stay optional');
  const slide = rows.filter((m) => m.l.id === 'syn-d2').map((m) => M.rowSay(m)); assert.deepEqual(plainly(slide.map((s) => [s.from, s.out])), [['from Flex', 'Verholt out'], ['', 'Kettleburn moves to RB']]);
  for (const order of [rows, [...rows].reverse()]) { S.done = new Set(); for (const m of order) S.done.add(m.key); for (const l of M.L) { const line = order.filter((m) => m.l === l).reduce((x, m) => M.enter(l, x, m), M.sleeper(l)); assert.deepEqual(plainly(line), plainly(S.lines[l.id])); assert.deepEqual(plainly(M.real(S, l)), plainly(S.lines[l.id])); } } });
test('(c) the titles of Team, Trade and Draft are the answer; the bench is an outline and all tags are one height', () => {
  const { M, S, h1 } = load(); for (const l of M.L) { S.league = l.id; assert.match(h1('team'), new RegExp(`^${M.short(l)} (is (short|thin) at|has no weak spot)`)); } S.league = 'syn-d1'; assert.equal(h1('team'), 'Granite is short at receiver'); assert.equal(h1('trade'), M.T.verdict.word); assert.equal(h1('draft'), `Take ${M.pros[M.D.top].name}`);
  const css = read('./style.css'), page = load(); assert.match(css, /\.strip\.back \{ background: none;[^}]*inset 0 0 0 1\.5px/); assert.doesNotMatch(page.X.home(page.fresh()).match(/class="strip ours tag"[^>]*>/)[0], /height/); assert.deepEqual(plainly(M.needs(M.byId[M.D.league])), plainly(M.D.needs)); });
test('missing is not zero: a man without a projection is not out, keeps his seat and is counted at his average', () => {
  const gone = {}, { M, X, S, fresh, h1 } = load((F) => { for (const l of F.leagues) { const s = l.matchup.current.starters[3], r = l.roster.find((x) => x.id === s.id); gone[l.id] = s.id; for (const o of [s, r]) for (const k of ['proj', 'floor', 'ceil', 'sd']) o[k] = null; } }); fresh();
  assert.doesNotMatch(h1('home'), / is out/); assert.ok(!S.jobs.some((j) => j.kind === 'out')); assert.match(X.home(S), /No projection for /);
  for (const l of M.L) { const line = M.sleeper(l), at = line.indexOf(gone[l.id]), p = M.plan(l, line); assert.equal(p.to[at], gone[l.id]); assert.ok(Math.abs(M.chance(l, line).win - l.matchup.current.win) < 12, `${l.name} ${M.chance(l, line).win} against ${l.matchup.current.win}`); S.league = l.id; assert.match(X.lineup(fresh()), /no projection/); } });

test('the draft takes the top of the list, and nothing is picked by a button', () => {
  const { M, X, S, h1 } = load(), a = M.advise(8, S.draft.taken); assert.ok(a.up); assert.equal(a.list[0].id, M.D.top); assert.ok(a.list.every((p) => a.then(p) >= 0 && a.then(p) <= 1)); assert.match(X.draft(S), /Copy his name/); S.draft.asked = M.D.top; assert.match(h1('draft'), /^Now pick .* in Sleeper$/); assert.equal(S.draft.made, 8); assert.equal(M.advise(48, new Set(M.D.script)).done, true); });
test('every screen in every moment: no holes in the text, the sample label once at the top, no chance of a yes', () => {
  const { M, X, S, fresh, moment } = load(); for (const scene of ['sunday', 'scratch', 'draftnight']) { if (scene === 'draftnight') { moment(false); S.scene = scene; fresh(); } else moment(scene === 'scratch'); for (const v of ['home', 'next', 'lineup', 'team', 'trade', 'draft', 'player']) for (const l of M.L) { S.league = l.id; const page = X[v](S), t = text(page); assert.doesNotMatch(page, /NaN|undefined|null|Infinity/, `${scene} ${v}`); assert.equal(t.match(/Sample data(?!\.)/g)?.length, 1, `${scene} ${v}`); assert.doesNotMatch(t, /\b(she|her|hers)\b|% (chance|likely) (of|to) (a )?(yes|accept)/i); } }
  for (const j of M.jobs('sunday', S.lines)) { S.job = j.id; assert.doesNotMatch(X.next(moment(false)), /NaN|undefined|null/); } });
