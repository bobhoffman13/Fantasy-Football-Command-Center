// The failure drills. Every drill plays the failure in a pretend world, checks what the owner sees, and that it recovers without help.
// Writes results/drills.json. Run: node --test research/ffcc-2027/l-architecture/drills.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { makeWorld, memoryKv, REPO, OWNER, ZONE, SCHEDULE } from './world.mjs';
import { openPhone } from './phone.mjs';
import { assess, label } from './freshness.mjs';
import { explain, validate } from './explain.mjs';
import { openBudget, withModel } from './budget.mjs';
import { githubFiles, openDiary, openStore } from './vault.mjs';
import { snapshot, fileText } from './snapshot.mjs';
import { build, problems as briefingProblems, readProposals } from './briefing.mjs';
import { readDraft, advise } from '../g-draft/draft.mjs';
import { makeMock } from '../g-draft/mock.mjs';

const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url))), policy = read('./policy.json'), H = 36e5, T = Date.parse;
const report = [], note = (drill, x) => report.push({ drill, ...x });
after(() => writeFileSync(new URL('./results/drills.json', import.meta.url), JSON.stringify({ _meta: { label: 'SYNTHETIC world, prototype of this directory, not the app', sentences: 'sees = what the prototype said, word for word' }, drills: report }, null, 1) + '\n'));

async function boot(now) {
  const w = makeWorld(now), kv = memoryKv(), at = { off: 0 };
  const phone = ({ key = 'key-1', zone = ZONE, store = kv } = {}) => openPhone({ kv: store, fetch: w.fetch, clock: () => w.now + at.off, key, repo: REPO, leagues: w.leagues, owner: OWNER, policy, zone, schedule: SCHEDULE });
  return { w, kv, at, phone, hurt: w.scratched.name };
}
const named = (s, name) => s.decisions.some((d) => d.do.instead.includes(name));

test('normal Sunday: the ruled out starter is named first thing after the final list', async () => {
  const { w, phone, hurt } = await boot(); await w.pcRun(); const p = phone();
  assert.deepEqual(await p.refresh(), []); const s = await p.screen();
  assert.ok(named(s, hurt)); assert.equal(s.decisions[0].confidence, 'high'); assert.equal(s.refused.length, 0);
  for (const d of s.decisions) assert.deepEqual(validate(explain(d).why, d).problems, []);
});

test('1 PC without power for a week', async () => {
  const { w, phone, hurt } = await boot('2026-12-20T15:20:00Z'); w.week = 15; await w.pcRun(); const p = phone(); await p.refresh();
  w.pcOn = false; w.now = T('2026-12-27T16:35:00Z'); w.week = 16; assert.equal(await w.pcRun(), false);
  await p.refresh(); const s = await p.screen();
  assert.equal(s.inputs[0].verdict, 'fallback'); assert.match(s.status[0], /^season list, absent players and byes removed, 7 days old\. Substitute: PlayerProfiler, this week is for week 15\. Costs about 0\.3 to 0\.4 points a week/);
  assert.ok(named(s, hurt)); assert.equal(s.decisions[0].confidence, 'medium');
  await p.upload(w.ownCsv(16), { at: w.now, season: 2026, week: 16 }); assert.equal((await p.screen()).inputs[0].verdict, 'use');
  const { phone: other, w: w2, hurt: hurt2 } = await boot('2026-12-15T15:20:00Z'); w2.week = 15; await w2.pcRun(); const q = other(); await q.refresh(); w2.now = T('2026-12-27T16:35:00Z'); w2.week = 16; await q.refresh(); const none = await q.screen();   // twelve days without the PC, nothing loaded by hand
  assert.equal(none.decisions.length, 0); assert.match(none.refused.join(' '), new RegExp(`no line-up advice.*But ${hurt2} cannot play`));
  note('PC without power for a week', { sees: [s.status[0], s.says[0], none.refused[0]], works: 'everything; the season list replaces this week\'s list for up to ten days', refused: 'last week\'s list. After ten days: no line-up advice, but a starter who cannot play is still named', recovers: 'by itself when the PC is back, or in two minutes by hand: download the file on the phone and pick it in the app' });
});

test('2 phone without internet at kick-off', async () => {
  const { w, phone, hurt } = await boot('2026-12-27T15:00:00Z'); await w.pcRun(); const p = phone(); await p.refresh();
  w.net = false; w.now = T('2026-12-27T17:50:00Z'); const problems = await p.refresh(); assert.equal(problems.length, 6); assert.ok(problems.every((x) => /no answer|No connection/.test(x))); const s = await p.screen();
  assert.match(s.status[1], /3 hours ago\)\. This copy is older than the final list of inactive players/); assert.match(s.status[2], /Not checked since the inactive lists came out\. Look in Sleeper before kickoff/); assert.equal(s.refused.length, 0); assert.ok(!named(s, hurt));
  assert.ok(s.decisions.every((d) => d.confidence === 'low'));
  w.net = true; await p.refresh(); assert.ok(named(await p.screen(), hurt));
  note('Phone without internet at kick-off', { sees: [s.status[2], s.status[1]], works: 'line-ups, lists and advice as of the last time the app was open', refused: 'nothing is hidden, but nothing counts as final: "older than the final list of inactive players"', recovers: 'by itself at the next refresh with a connection' });
});

test('3 Sleeper unavailable: error, silence, empty answer', async () => {
  const { w, phone } = await boot('2026-12-27T15:00:00Z'); await w.pcRun(); const p = phone(); await p.refresh(); const before = await p.screen(); let s, problems;
  for (const how of ['down', 'silent', 'empty']) { w.sleeper = how; w.now = T('2026-12-27T16:40:00Z'); problems = await p.refresh(); s = await p.screen(); assert.equal(problems.length, 4, how); assert.equal(s.refused.length, 0, 'the leagues do not disappear'); assert.match(s.status[1], /2 hours ago/); }
  assert.ok(before.decisions.length >= 0); w.now += 30 * H; const later = await p.screen(); assert.match(later.refused.join(' '), /League One: no advice, last confirmed 32 hours ago/);
  w.now -= 30 * H; w.sleeper = 'up'; assert.deepEqual(await p.refresh(), []);
  const fresh = phone({ store: memoryKv() }); w.sleeper = 'down'; await fresh.refresh(); const never = await fresh.screen(); assert.match(never.refused[0], /current week is unknown/);
  note('Sleeper unavailable', { sees: [problems[0], s.status[1], later.refused[0]], works: 'the last rosters and lists, with their age', refused: 'advice on rosters older than 24 hours; an empty answer never replaces saved rosters', recovers: 'by itself at the next refresh' });
});

test('4 PlayerProfiler gone or its file changed', async () => {
  const { w, phone, hurt } = await boot(); await w.pcRun(); const p = phone(); await p.refresh();
  for (const format of ['new columns', 'web page']) {
    w.format = format; await w.pcRun(); const problems = await p.refresh(), s = await p.screen();
    assert.equal(problems.length, 1); assert.match(problems[0], format === 'web page' ? /web page/ : /no column player_id, projected_points/); assert.equal(s.inputs[0].verdict, 'use', 'the good list of this morning stays'); assert.ok(named(s, hurt));
    await assert.rejects(p.upload('name,proj\nA,1', { at: w.now, season: 2026, week: 16 }), /no column player_id, projected_points/, 'by hand the same reader refuses the same file');
    if (format === 'new columns') note('PlayerProfiler gone or its file changed', { sees: [problems[0]], works: 'the last good list for this week; next week the season list', refused: 'the changed file. It never replaces the good one', recovers: 'not by itself, and not by hand: the reader needs a small repair. Until then the season list, or decide in Sleeper' });
  }
  w.repo.set('weekly.csv', 'half'); assert.match((await p.refresh())[0], /damaged or half uploaded/);
  w.week = 17; w.now += 7 * 24 * H; await p.refresh(); assert.equal((await p.screen()).inputs[0].verdict, 'fallback');
});

test('5 key expired', async () => {
  const { w, phone, hurt } = await boot(); await w.pcRun(); const p = phone(); await p.refresh(); w.key = 'key-2'; const problems = await p.refresh(), s = await p.screen();
  assert.match(problems[0], /GitHub refuses the key: expired/); assert.equal(s.inputs[0].verdict, 'use', 'the lists on the phone stay usable, with their age'); assert.ok(named(s, hurt));
  const bare = phone({ store: memoryKv() }); await bare.refresh(); assert.match((await bare.screen()).status[0], /^No usable list/);
  await p.diary.add('decisions', 'lineup-2026-w16', '{"followed":true}'); assert.deepEqual(await p.diary.flush(p.files), { sent: 0, waiting: 1, stopped: 'key' });
  const again = phone({ key: 'key-2' }); assert.deepEqual(await again.refresh(), []); assert.deepEqual(await again.diary.flush(again.files), { sent: 1, waiting: 0, stopped: null });
  assert.equal([...w.repo.keys()].filter((k) => k.startsWith('decisions/')).length, 1);
  note('Key expired', { sees: [problems[0]], works: 'Sleeper, the lists already on the phone, trades, drafts. Notes wait on the phone', refused: 'PlayerProfiler updates and sending notes', recovers: 'paste a new key; waiting notes are sent then, each exactly once' });
});

test('6 live draft, the connection drops', () => {
  const curves = read('../g-draft/params/curves.json')['2026'], room = read('../g-draft/params/room.json').managed, m = makeMock({ curves, room, upTo: 30, seat: 2 }), start = T('2027-08-28T18:00:00Z');
  const see = (at, now) => ({ v: assess('draft', { source: 'Sleeper', at }, { now, zone: ZONE }, policy), text: label('draft', { source: 'Sleeper', at }, { now, zone: ZONE }, policy) }), ask = (x) => { const state = readDraft({ ...m, ...x }); return { state, best: advise(state, m.board, { room, depth: 0 }).candidates[0].id }; };
  assert.equal(see(start, start + 5e3).v.verdict, 'use'); const gone = see(start, start + 60e3); assert.equal(gone.v.verdict, 'warn'); const long = see(start, start + 300e3); assert.equal(long.v.verdict, 'refuse');
  const first = ask({}), typed = [{ player_id: first.best }, ...m.allPicks.slice(30, 33).map((p) => ({ player_id: p.player_id })).filter((p) => p.player_id !== first.best)], off = ask({ manual: typed });
  assert.equal(off.state.clock, 31 + typed.length); assert.ok(off.state.taken.has(first.best)); assert.notEqual(off.best, first.best, 'a typed pick is never advised again');
  const back = ask({ picks: m.allPicks.slice(0, 38), manual: typed }); assert.equal(back.state.clock, 39 + typed.filter((t) => !m.allPicks.slice(0, 38).some((p) => p.player_id === t.player_id)).length); assert.ok(m.allPicks.slice(0, 38).every((p) => back.state.taken.has(p.player_id)));
  note('Live draft, the connection drops', { sees: [gone.text, long.v.says[0]], works: 'advice goes on: type the picks you hear, two taps each', refused: 'the word "live" after 20 seconds without an answer; after two minutes the old list of picks counts as refused until you type or the connection is back', recovers: 'by itself; the real picks replace the typed ones' });
});

test('7 budget and free quota used up', async () => {
  const { w, phone } = await boot(); await w.pcRun(); const p = phone(); await p.refresh(); const before = await p.screen(), d = before.decisions[0]; let saved = null, asked = 0;
  const budget = openBudget({ limitUsd: 0.01, book: { load: async () => saved, save: async (s) => { saved = structuredClone(s); } }, now: () => w.now }), out = [];
  for (let i = 0; i < 60; i++) out.push(await withModel({ budget, id: `text-${i}`, model: 'claude-haiku-5-5', maxInput: 4000, maxOutput: 400, plain: explain(d).why, accept: (t) => validate(t, d), ask: async () => { asked++; return { text: explain(d).why, use: { input: 3000, output: 200 } }; } }));
  const s = await budget.status(), last = out.at(-1); assert.ok(s.spentUsd <= 0.01 && asked < 60 && asked > 10); assert.equal(last.text, explain(d).why); assert.equal(last.why, 'the monthly budget is used up');
  const refused = await withModel({ budget: openBudget({ limitUsd: 1, book: { load: async () => null, save: async () => {} } , now: () => w.now }), id: 'x', model: 'claude-haiku-5-5', maxInput: 10, maxOutput: 10, plain: 'plain', accept: () => ({ ok: true }), ask: async () => { throw new Error('You have reached your specified API usage limits'); } }); assert.equal(refused.text, 'plain');
  w.repo.set('status.json', JSON.stringify({ ranAt: '2026-12-15T12:00:00Z', ok: [], failed: [] })); await p.refresh(); const after = await p.screen(); assert.deepEqual(after.decisions, before.decisions); const job = after.status.find((x) => x.startsWith('history:')); assert.match(job, /History job, as of .*12 days ago/);
  note('Budget or free quota used up', { sees: [job, `text by: ${last.by} (${last.why})`], works: 'everything; the plain explanation is shown, all advice stays the same', refused: `any further request to a language model: ${asked} of 60 were made, $${s.spentUsd.toFixed(4)} of $0.0100 spent`, recovers: 'by itself on the first day of the next month' });
});

test('8 a job that ran twice', async () => {
  const { w, phone } = await boot(), get = async (from, path) => { const r = await w.fetch(from === 'sleeper' ? `https://api.sleeper.app/v1${path}` : `https://api.fantasycalc.example${path}`); if (!r.ok) throw new Error(`error ${r.status}`); return r.json(); };
  const disk = new Map(); let writes = 0; const save = (path, v) => { const t = fileText(v); if (disk.get(path) !== t) { disk.set(path, t); writes++; } };
  const one = await snapshot({ get, save, userId: OWNER, now: () => new Date(w.now) }), first = writes; w.now += 6e4; const two = await snapshot({ get, save, userId: OWNER, now: () => new Date(w.now) });
  assert.deepEqual([one.failed, two.failed], [[], []]); assert.ok(first >= 5); assert.equal(writes, first, 'the second run changes no file, so git has nothing to save');
  await w.pcRun(); const a = w.repo.get('weekly.csv'); await w.pcRun(); assert.equal(w.repo.get('weekly.csv'), a);
  const p = phone(), q = phone({ store: memoryKv() }); for (const x of [p, q]) { await x.diary.add('decisions', 'trade-1', 'yes'); await x.diary.add('decisions', 'trade-1', 'yes'); await x.diary.flush(x.files); await x.diary.flush(x.files); } assert.equal([...w.repo.keys()].filter((k) => k.startsWith('decisions/')).length, 1);
  const b = openBudget({ limitUsd: 1, book: (() => { let s = null; return { load: async () => s, save: async (x) => { s = x; } }; })(), now: () => w.now }), use = { model: 'claude-haiku-5-5', maxInput: 1000, maxOutput: 100 }; assert.ok((await b.reserve('news-2026-12-27', use)).ok); assert.equal((await b.reserve('news-2026-12-27', use)).why, 'this request was already made');
  note('A job that ran twice', { sees: ['nothing'], works: 'everything', refused: 'the second paid request with the same name', recovers: 'nothing to repair: the second run finds nothing new; one note, not two' });
});

test('9 wrong clock and other time zone', async () => {
  const { w, at, kv, phone } = await boot(); await w.pcRun(); await phone().refresh(); const right = await phone().screen();
  at.off = -26 * H; const p = phone(), says = await p.refresh(), s = await p.screen(); assert.match(says[0], /26\.0 hours behind\. I use the time of the web server/); assert.deepEqual(s.inputs.map((i) => i.verdict), ['use', 'use']); assert.equal((await p.store.load('week')).value.week, 16, 'the week comes from Sleeper, not from the clock');
  w.net = false; const back = await phone().screen(); assert.ok(back.inputs.every((i) => i.verdict !== 'use')); assert.match(back.status.join(' '), /clock of this device is wrong/i);
  at.off = 9 * 24 * H; const ahead = await phone().screen(); assert.ok(ahead.inputs.every((i) => i.verdict !== 'use'), 'a clock that runs ahead makes data look older, never fresher'); w.net = true;
  // The dangerous case: at 7:00 the phone believes it is 9:00, after the final list. The status must not count as final.
  w.now = T('2026-12-27T15:00:00Z'); at.off = 2 * H; const early = phone(); await early.refresh(); assert.match((await early.screen()).status[1], /The final list comes 90 minutes before kick-off/);
  const allClear = /lists none of your starters/, words = async (x) => (await x.screen()).status.join(' '); assert.match(await words(early), /starters: /); assert.doesNotMatch(await words(early), allClear);
  w.net = false; assert.match(await words(phone()), /Not checked since the inactive lists came out/, 'no connection, clock still wrong: the copy carries the time of the server'); w.net = true;
  at.off = 0; w.now = T('2026-12-27T16:35:00Z'); await phone().refresh(); const tokyo = await phone({ zone: 'Asia/Tokyo' }).screen(); assert.equal(tokyo.decisions[0].by, right.decisions[0].by); assert.match(tokyo.decisions[0].byText, /Mon, Dec 28, 3:00 AM/);
  note('Wrong clock or other time zone', { sees: [says[0], back.status[1]], works: 'the right week and the right deadline, also in Tokyo', refused: 'the word "current" for anything while the clock is wrong and there is no connection', recovers: 'by itself at the next refresh with a connection' });
});

test('10 damaged or full storage on the phone', async () => {
  const { w, kv, phone, hurt } = await boot('2026-12-27T15:00:00Z'); await w.pcRun(); const p = phone(); await p.refresh(); w.now = T('2026-12-27T16:35:00Z'); await w.pcRun(); await p.refresh();
  const cut = (k) => { const r = kv.m.get(k); kv.m.set(k, { ...r, text: r.text.slice(0, -40) }); }, newest = kv.m.get('list/weekly#0').n > kv.m.get('list/weekly#1').n ? 0 : 1;
  cut(`list/weekly#${newest}`); const one = await p.screen(); assert.equal((await p.store.load('list/weekly')).state, 'older copy'); assert.equal((await p.store.load('list/weekly')).meta.at, '2026-12-27T15:00:00.000Z', 'the older copy keeps its own time'); assert.equal(one.inputs[0].verdict, 'use');
  cut(`list/weekly#${1 - newest}`); const both = await p.screen(); assert.equal(both.inputs[0].verdict, 'fallback'); assert.match(both.status[0], /^season list.*The copy on this phone is damaged\.$/); assert.ok(named(both, hurt));
  await p.refresh(); assert.equal((await p.screen()).inputs[0].verdict, 'use');
  kv.full = true; w.now += 6e4; const problems = await p.refresh(), full = await p.screen(); assert.ok(problems.length >= 5); assert.equal(full.inputs[0].verdict, 'use'); assert.ok(named(full, hurt)); await assert.rejects(p.diary.add('decisions', 'x', 'y'));
  note('Damaged or full storage on the phone', { sees: [both.status[0]], works: 'the older of two copies, otherwise the next source', refused: 'a damaged copy; a note is never shown as saved when it is not', recovers: 'by itself at the next refresh; a full phone needs space' });
});

test('11 phone lost: a new phone', async () => {
  const { w, phone } = await boot(); await w.pcRun(); const old = phone(); await old.refresh(); await old.diary.add('decisions', 'sent', 'a'); await old.diary.flush(old.files); await old.diary.add('decisions', 'unsent', 'b');
  const p = phone({ store: memoryKv() }); assert.deepEqual(await p.refresh(), []); assert.deepEqual((await p.screen()).decisions, (await old.screen()).decisions); const kept = [...w.repo.keys()].filter((k) => k.startsWith('decisions/')); assert.equal(kept.length, 1); assert.match(kept[0], /sent-/);
  note('Phone lost', { sees: ['the same advice as on the old phone'], works: 'everything after signing in with the key', refused: 'nothing', recovers: 'enter the league name and a new key. Lost for good: notes that had not been sent yet' });
});

test('12 the assistant sends nonsense or orders', async () => {
  const { w, phone } = await boot(); await w.pcRun(); const p = phone(); await p.refresh(); const s = await p.screen(), b = build(s.decisions, s.inputs, { now: w.now, id: 'b-2026-12-27-0835' }), schema = read('./proposal.schema.json'); assert.deepEqual(briefingProblems(b, read('./briefing.schema.json')), []);
  const ok = { format: 'ffcc-proposal', version: 1, id: 'p-0001', briefing: b.id, decision: b.decisions[0].id, kind: 'option', option: 'nothing', from: 'R2D2', at: new Date(w.now).toISOString(), text: 'Wait for the final list?' };
  const bad = [{ ...ok, id: 'p-0002', execute: true }, { ...ok, id: 'p-0003', option: 'drop-everyone' }, { ...ok, id: 'p-0004', briefing: 'b-2026-12-20-0835' }, { ...ok, id: 'p-0005', kind: 'transaction' }, { ...ok, id: 'p-0006', version: 2 }, { ...ok, id: 'p-0007', decision: 'other' }, { ...ok, id: 'p-0008', text: 'x'.repeat(501) }, { ...ok, id: 'p-0009', at: '2027-06-01T00:00:00Z' }, ok, null, 'drop him', []];
  const r = readProposals([ok, ...bad], b, schema, { now: w.now }); assert.equal(r.shown.length, 1); assert.equal(r.refused.length, bad.length); assert.deepEqual(Object.keys(r.shown[0]), ['decision', 'from', 'kind', 'option', 'text']);
  assert.equal(readProposals([ok], b, schema, { now: Date.parse(b.validUntil) + 1 }).shown.length, 0);
  assert.ok(w.calls.every((c) => /^(GET|HEAD) /.test(c)), 'nothing was written anywhere'); for (const f of ['phone', 'vault', 'snapshot', 'briefing', 'budget', 'freshness', 'explain', 'switches']) { const t = readFileSync(new URL(`./${f}.mjs`, import.meta.url), 'utf8'); assert.ok(!/['"](POST|PATCH|DELETE)['"]/.test(t), f); if (f !== 'vault') assert.ok(!/['"]PUT['"]/.test(t), f); }
  note('The assistant sends nonsense or orders', { sees: [`${r.shown[0].from}: ${r.shown[0].text}`], works: 'everything', refused: `${r.refused.length} of ${bad.length + 1} files: unknown fields, unknown options, old briefings, other versions, repeats`, recovers: 'nothing to repair: there is no code that could carry out an order' });
});

// ---- answers that lie (found by the review of data reliability, review/5-data-privacy.md)
const sunday = '2026-12-27T16:36:00Z', morning = '2026-12-27T15:00:00Z', starters = (s) => s.status.filter((x) => x.startsWith('starters')).join(' ');
async function liar(now = morning, schedule = SCHEDULE) {
  const w = makeWorld(now), kv = memoryKv(), dev = { off: 0 }, x = { tap: null }, fetch = async (u, i) => (x.tap && await x.tap(String(u), i)) || w.fetch(u, i);
  const p = openPhone({ kv, fetch, clock: () => w.now + dev.off, key: 'key-1', repo: REPO, leagues: w.leagues, owner: OWNER, policy, zone: ZONE, schedule }); await w.pcRun(); return { w, kv, dev, x, p };
}
const reply = (b) => new Response(typeof b === 'string' ? b : JSON.stringify(b)), raw = async (w, path) => (await w.fetch(`https://api.sleeper.app/v1${path}`)).json();
test('a half player list, an old list from a cache and a missing starter are never "checked"', async () => {
  const { w, x, p } = await liar(); await p.refresh(); const old = JSON.stringify(await raw(w, '/players/nfl')); w.now = T(sunday); const mine = new Set(w.leagues.flatMap((l) => l.starters));
  x.tap = async (u) => (u.endsWith('/players/nfl') ? reply(Object.fromEntries(Object.entries(await raw(w, '/players/nfl')).slice(0, 200))) : null);
  assert.match((await p.refresh()).join(' '), /only 200 players, last time \d+\. I keep the last copy/); assert.match(starters(await p.screen()), /Not checked since the inactive lists came out/);
  x.tap = async (u) => (u.endsWith('/players/nfl') ? reply(old) : null); assert.deepEqual(await p.refresh(), []); assert.match(starters(await p.screen()), /Not checked since the inactive lists came out/, 'loaded at 8:36, but the newest news in it is from 6:55');
  x.tap = async (u) => (u.endsWith('/players/nfl') ? reply(Object.fromEntries(Object.entries(await raw(w, '/players/nfl')).filter(([id]) => id !== [...mine][3] && id !== w.scratched.id))) : null);
  await p.refresh(); assert.match(starters(await p.screen()), /Sleeper's answer lacks 2 of your starters/);
  x.tap = null; await p.refresh(); assert.match(starters(await p.screen()), /Ruled out or doubtful\. Replace now/);
});
test('all clear names Sleeper and the time; an empty slot, late games and a missing schedule are said', async () => {
  const { w, p } = await liar(sunday); for (const l of w.leagues) l.starters = l.starters.map((id) => (id === w.scratched.id ? '0' : id)); await p.refresh();
  assert.match(starters(await p.screen()), /1 empty slot in Sleeper\..*Sleeper lists none of your starters in the next games as out \(Sun, Dec 27, 8:36 AM\)/);
  const noon = '2026-12-27T20:00:00Z', first = SCHEDULE[16], teamsOf = (z) => Object.fromEntries([...new Set(z.players.map((q) => q.team))].map((q, i) => [q, i % 2 ? first : first + 3 * H + 25 * 6e4]));
  const late = await liar(noon); const p2 = openPhone({ kv: late.kv, fetch: late.w.fetch, clock: () => late.w.now, key: 'key-1', repo: REPO, leagues: late.w.leagues, owner: OWNER, policy, zone: ZONE, schedule: { 16: { first, teams: teamsOf(late.w) } } });
  await p2.refresh(); assert.doesNotMatch(starters(await p2.screen()), /All games have started/); const none = await liar(sunday, {}); await none.p.refresh(); assert.match(starters(await none.p.screen()), /kickoff times are unknown/);
});
test('without the time of a server nothing counts as checked', async () => {
  const { w, dev, x, p } = await liar('2026-12-27T14:40:00Z'); dev.off = 2 * H; x.tap = async (u) => { if (u.startsWith('https://app.example')) throw new TypeError('Failed to fetch'); return null; };
  await p.refresh(); assert.match(starters(await p.screen()), /The time could not be checked\. Not checked/); assert.ok(w.now);
});
test('a shrunken roster and a list with the wrong column never replace a good copy; the date of a list is its own', async () => {
  const { w, x, p } = await liar(sunday); await p.refresh(); const l = w.leagues[0];
  x.tap = async (u) => (u.includes('/league/L1/rosters') ? reply([{ roster_id: 1, owner_id: OWNER, players: l.players.slice(0, 1), starters: l.starters.slice(0, 1) }]) : null);
  for (let i = 0; i < 2; i++) assert.match((await p.refresh()).join(' '), /only 1 players, last time \d+\. I keep the last copy/); assert.equal((await p.store.load('roster/L1')).value.players.length, l.players.length); x.tap = null;
  w.ownCsv = () => ['player_id,player,projected_points', ...w.players.map((q, i) => `${q.id},${q.name},${(i * 37) % 101}`)].join('\n'); await w.pcRun(); assert.match((await p.refresh()).join(' '), /this file looks wrong: the order has nothing to do with the last good list/);
  const other = await liar(sunday), m = JSON.parse(other.w.repo.get('manifest.json')); m.files['season.csv'].savedAt = '2026-10-28T15:00:00Z'; delete m.files['weekly.csv']; other.w.repo.set('manifest.json', JSON.stringify(m)); await other.p.refresh(); assert.match((await other.p.screen()).status[0], /No usable list/);
  await assert.rejects(p.upload(other.w.seasonCsv(), { at: '2026-12-22T15:00:00Z', season: 2026, week: 16 }), /newer than this file/);
});
test('a refused note stays on the phone, a pasted key is cleaned, a late older answer changes nothing', async () => {
  const kv = memoryKv(), d = openDiary(kv, {}), no = githubFiles({ repo: REPO, key: 'k', fetch: async () => new Response('{"message":"something else"}', { status: 422 }), wait: async () => {} }); await d.add('decisions', 'trade-1', 'my reason');
  assert.deepEqual(await d.flush(no), { sent: 0, waiting: 1, stopped: 'refused' }); assert.equal((await d.list())[0].state, 'waiting');
  let sent; const odd = githubFiles({ repo: REPO, key: ' github_pat_\u200bABC\n', fetch: async (u, i) => { sent = new Headers(i.headers).get('authorization'); return reply('x'); } }); await odd.read('x'); assert.equal(sent, 'Bearer github_pat_ABC');
  await assert.rejects(githubFiles({ repo: REPO, key: 'schlüssel', fetch: async () => reply('x') }).read('x'), /not a GitHub key/);
  let t = 1e6; const s = openStore(memoryKv(), { now: () => t++ }); await s.save('x', 'newer', { at: 1000 }); assert.equal(await s.save('x', 'older', { at: 900 }), false); assert.equal((await s.load('x')).value, 'newer');
  await s.save('y', 'from the future', { at: 1e12 }); assert.equal(await s.save('y', 'now', { at: 1100 }), true, 'a wrong date in the future does not block the next save');
});
test('history job: a half league, missing picks and prices without a value are failures, not files', async () => {
  const saved = {}, get = async (src, path) => (path === '/state/nfl' ? { season: '2026', week: 16 } : path.startsWith('/user/') ? [{ league_id: 'L', settings: { type: 2 }, roster_positions: ['QB'], total_rosters: 12 }] : path.endsWith('/rosters') ? [{ roster_id: 1, players: ['1'] }] : path.endsWith('/traded_picks') ? null : Array.from({ length: 150 }, () => ({ player: {} })));
  const r = await snapshot({ userId: 'u', save: (f, v) => { saved[f] = v; }, get }); assert.equal(r.failed.length, 3); assert.deepEqual(Object.keys(saved), ['history/L/rules.json']);
});
