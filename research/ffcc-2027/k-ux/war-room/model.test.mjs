// node --test k-ux/war-room/model.test.mjs   (from research/ffcc-2027). The rules that decide what the page tells the owner to do.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
new Function('window', read('../shared/demo.js'))(globalThis); new Function(read('./model.js'))();
const { L, D, P } = M, line = Object.fromEntries(L.map((l) => [l.id, M.startLineup(l)])), ids = (S) => S.map((s) => s.id);
const legal = (l, S) => { assert.equal(new Set(ids(S)).size, S.length); for (const s of S) { assert.ok(M.eligible(s.slot, s.id), `${P[s.id].name} at ${s.slot}`); assert.ok(!M.row(l, s.id).taxi); } };

test('a plan is a legal lineup, never touches a man whose game has started, and is worth its swaps', () => {
  for (const l of L) { const p = M.plan(l, line[l.id]); legal(l, p.to);
    for (const r of l.roster.filter(M.locked)) assert.equal(ids(p.from).includes(r.id), ids(p.to).includes(r.id));
    assert.ok(Math.abs(p.points[1] - p.points[0] - M.sum(p.swaps, (s) => s.points)) < 0.11, l.name); assert.ok(p.win[1] >= p.win[0]);
    for (const s of p.swaps) { legal(l, s.to); assert.ok(s.points >= M.NOISE); assert.ok(s.wait || s.sure >= M.COIN); } assert.equal(M.plan(l, p.to).swaps.length, 0); } });
test('no single legal swap is still worth making, except the coin flips the plan names', () => {
  for (const l of L) { const p = M.plan(l, line[l.id]), flips = new Set(p.left.filter((x) => x.why === 'flip').map((x) => x.start));
    for (const s of p.to) if (s.id && !M.locked(M.row(l, s.id))) for (const t of M.takers(l, p.to, s.id)) if (!flips.has(t.id)) assert.ok(M.worth(l, t.to, t.id) - M.worth(l, p.to, s.id) <= 0.06, `${l.name}: ${P[t.id].name} for ${P[s.id].name}`); } });
test('a questionable man counts for less than his projection, and the healthy one goes first', () => {
  const l = M.byId['syn-d2'], p = M.plan(l, line[l.id]), q = l.roster.find((r) => M.pending(r) && r.proj > 20), first = M.row(l, p.swaps[0].start); assert.ok(first.proj < q.proj && first.status === ''); const two = p.swaps.find((s) => s.start === q.id); assert.ok(two && two.points < q.proj - M.row(l, two.sit).proj); assert.ok(two.wait.sub); });
test('a questionable starter nobody can replace after his list is a trap, not advice', () => {
  const l = M.byId['syn-r1'], p = M.plan(l, line[l.id]), t = p.left.find((x) => x.why === 'trap'); assert.ok(t); assert.ok(M.pending(M.row(l, t.start))); assert.ok(t.wait.cost > t.points); assert.ok(!ids(p.to).includes(t.start)); });
test('someone ruled out comes before every other job, and undoing the scene restores the world', () => {
  const before = JSON.stringify(L.map((l) => [l.roster, l.matchup])); M.scratch('p053'); const jobs = M.jobs('sunday', line), hit = L.filter((l) => ids(line[l.id]).includes('p053')).length;
  assert.equal(hit, 3); assert.ok(jobs.slice(0, 3).every((j) => j.out)); assert.ok(!jobs[3].out); for (const j of jobs.slice(0, 3)) assert.ok(!ids(j.p.to).includes('p053')); M.scratch(null); assert.equal(JSON.stringify(L.map((l) => [l.roster, l.matchup])), before); });
test('every win chance carries a range around it', () => { for (const l of L) { const w = M.win(l, line[l.id]), [a, b] = M.band(l, line[l.id]); assert.ok(a < w && w < b && b - a > 5 && b - a < 20); } });
test('takers are legal and exactly as good as the board says', () => { for (const l of L) for (const s of line[l.id]) { if (M.locked(M.row(l, s.id))) continue; for (const t of M.takers(l, line[l.id], s.id)) { legal(l, t.to); assert.ok(Math.abs(M.total(l, t.to) - M.total(l, line[l.id]) - t.d) < 0.11); } } });
test('a trade is zero-sum in price, picks move it by their price, and a first is too much', () => {
  const a = M.deal(['2028.2'], []), b = M.deal(['2028.2'], ['2028.2.hers']), c = M.deal(['2028.1'], []); assert.equal(a.you.market.mid, M.T.you.market.delta); assert.equal(a.you.future.mid, M.T.you.future.delta); assert.equal(a.you.market.mid, -a.them.market.mid);
  assert.equal(b.you.market.mid - a.you.market.mid, M.PICKS.hers.find((p) => p.key === '2028.2.hers').price); for (const m of ['market', 'points', 'title', 'future']) assert.ok(a.you[m].lo < a.you[m].mid && a.you[m].mid < a.you[m].hi);
  for (let w = 0; w <= 1; w += 0.1) assert.equal(M.verdict(c, w).say, 'Leave it'); assert.equal(M.verdict(a, 0).say, 'Send it'); });
test('draft advice: a taken man is gone, waiting never gains value, chances are chances', () => {
  const taken = new Set(D.script.slice(0, 8)), a = M.advise(8, taken, []); assert.ok(a.up); assert.equal(a.pick, 9); assert.ok(a.list.every((x) => !taken.has(x.p.id) && x.next >= 0 && x.next <= 1)); for (const w of Object.values(a.wait)) if (w) assert.ok(w.later <= w.now + 1e-9);
  assert.equal(M.WANT.RB, 'Hole'); assert.equal(a.list[0].p.pos, 'RB'); assert.equal(M.advise(48, new Set(D.script), []).done, true); });
