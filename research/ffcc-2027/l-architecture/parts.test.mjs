import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openStore, openDiary, githubFiles } from './vault.mjs';
import { memoryKv, makeWorld, REPO, OWNER } from './world.mjs';
import { snapshot, valueQuery, historyLine } from './snapshot.mjs';
import { openBudget, cost, PRICES } from './budget.mjs';
import { createSwitches, report, pickParams } from './switches.mjs';
import { build, problems, check, asText, readProposals } from './briefing.mjs';
import { explain, validate, validateStrict, say, checkNews } from './explain.mjs';
import { run, D } from './check_texts.mjs';
const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url)));

// ---- storage
test('storage: two copies, damage is noticed, a failed save is an error', async () => {
  const kv = memoryKv(); let now = 1000; const s = openStore(kv, { now: () => now });
  assert.equal((await s.load('x')).state, 'none'); await s.save('x', { a: 1 }, { source: 'A' }); now = 2000; await s.save('x', { a: 2 }, { source: 'B' });
  assert.deepEqual(await s.load('x'), { value: { a: 2 }, meta: { source: 'B' }, savedAt: 2000, state: 'ok' });
  const r = kv.m.get('x#1'); kv.m.set('x#1', { ...r, meta: { source: 'forged' } }); const old = await s.load('x'); assert.deepEqual([old.value, old.meta, old.state], [{ a: 1 }, { source: 'A' }, 'older copy']);
  await s.save('x', { a: 3 }); assert.equal((await s.load('x')).value.a, 3); assert.equal(await s.lastSeen(), 2000);
  kv.full = true; await assert.rejects(s.save('x', { a: 4 })); kv.full = false; assert.equal((await s.load('x')).value.a, 3);
  const lossy = { ...kv, set: async () => {} }; await assert.rejects(openStore(lossy).save('y', 1), /did not keep/);
});
test('repository: creates only, retries when busy, plain messages, no odd paths', async () => {
  const w = makeWorld(), g = (key = 'key-1', x = {}) => githubFiles({ repo: REPO, key, fetch: w.fetch, wait: async () => {}, ...x });
  await g().create('notes/a.txt', 'Grüße, 日本'); assert.equal(await g().read('notes/a.txt'), 'Grüße, 日本'); await assert.rejects(g().create('notes/a.txt', 'other'), { code: 'exists' }); assert.equal(w.repo.get('notes/a.txt'), 'Grüße, 日本');
  w.busy = 2; await g().create('notes/b.txt', 'b'); w.busy = 9; await assert.rejects(g().create('notes/c.txt', 'c'), { code: 'busy' }); w.busy = 0;
  await assert.rejects(g('old').read('notes/a.txt'), { code: 'key' }); await assert.rejects(g().read('nothing'), { code: 'missing' }); w.github = 'down'; await assert.rejects(g().read('notes/a.txt'), { code: 'down' }); w.net = false; await assert.rejects(g().read('notes/a.txt'), { code: 'offline' });
  for (const p of ['../other/x', 'a//b', './x', '']) await assert.rejects(g().read(p), { code: 'missing' }); assert.throws(() => g('k', { repo: 'https://evil.example' }));
  const limited = githubFiles({ repo: REPO, key: 'k', fetch: async () => new Response('{}', { status: 403, headers: { 'x-ratelimit-remaining': '0' } }) }); await assert.rejects(limited.read('a'), { code: 'limit' });
});
test('notes: sent once even if the answer got lost', async () => {
  const w = makeWorld(), kv = memoryKv(), d = openDiary(kv, { now: () => w.now }); await d.add('decisions', 'a', '1'); await d.add('decisions', 'b', '2'); let lose = true;
  const f = async (...x) => { const r = await w.fetch(...x); if (lose) { lose = false; throw new TypeError('connection lost after the server had saved'); } return r; }, g = githubFiles({ repo: REPO, key: 'key-1', fetch: f, wait: async () => {} });
  assert.deepEqual(await d.flush(g), { sent: 0, waiting: 2, stopped: 'offline' }); assert.deepEqual(await d.flush(g), { sent: 2, waiting: 0, stopped: null }); assert.equal(w.repo.size, 2); assert.equal((await d.list('waiting')).length, 0); await assert.rejects(d.add('Bad Folder', 'a', 'x'));
});

// ---- history job
test('history: one failure does not stop the rest, an empty answer is a failure', async () => {
  const w = makeWorld(), files = {}, save = (p, v) => { files[p] = v; }, base = async (from, path) => (await w.fetch(from === 'sleeper' ? `https://api.sleeper.app/v1${path}` : `https://api.fantasycalc.example${path}`)).json();
  const r = await snapshot({ save, userId: OWNER, get: async (f, p) => { if (p.startsWith('/league/L1/rosters')) throw new Error('error 500'); if (f === 'fantasycalc') return []; return base(f, p); } });
  assert.equal(r.week, 16); assert.ok(files['history/L2/rosters.json']); assert.equal(r.failed.length, 3); assert.match(r.failed.join(), /rosters L1: error 500.*fewer than 100 entries/); assert.equal(files['history/L1/rosters.json'], undefined);
  const none = await snapshot({ save, userId: OWNER, get: async (f, p) => (p === '/state/nfl' ? { season: '2026', week: 16 } : []) }); assert.match(none.failed[0], /leagues: empty answer/);
  assert.equal(valueQuery({ settings: { type: 2 }, roster_positions: ['QB', 'SUPER_FLEX'], total_rosters: 12, scoring_settings: { rec: 0.5 } }), 'isDynasty=true&numQbs=2&numTeams=12&ppr=0.5'); assert.equal(valueQuery({ settings: { type: 0 }, roster_positions: ['QB'], total_rosters: 10, scoring_settings: { rec: 1 } }), 'isDynasty=false&numQbs=1&numTeams=10&ppr=1');
  const { runJob } = await import('./examples/history-job.mjs'), { mkdtempSync, existsSync, rmSync } = await import('node:fs'), dir = mkdtempSync('/tmp/l-job-'); w.now = Date.now();
  const f = (u, x) => w.fetch(String(u).replace('api.fantasycalc.com', 'api.fantasycalc.example'), x), a = await runJob(dir, OWNER, { fetch: f, pause: 0 }), b = await runJob(dir, OWNER, { fetch: f, pause: 0 }); assert.deepEqual([a.failed, b.failed], [[], []]); assert.equal(JSON.parse(readFileSync(`${dir}/status.json`)).week, 16); assert.ok(existsSync(`${dir}/history/L1/rosters.json`)); assert.ok(a.changed >= 5); assert.equal(b.changed, 0); rmSync(dir, { recursive: true });
});

// ---- budget
const book = (s = null) => ({ load: async () => s, save: async (x) => { s = structuredClone(x); }, get: () => s });
test('budget: 300 requests at once never go over the limit; a crash counts in full', async () => {
  const b = openBudget({ limitUsd: 0.05, book: book(), now: () => Date.parse('2026-12-27') }), use = { model: 'claude-haiku-5-5', maxInput: 5000, maxOutput: 500 }, r = await Promise.all(Array.from({ length: 300 }, (_, i) => b.reserve(`r${i}`, use))); const s = await b.status();
  assert.ok(s.spentUsd <= 0.05 && s.leftUsd < r[0].reservedUsd); assert.equal(r.filter((x) => x.ok).length, s.requests); assert.ok(r.some((x) => x.why === 'the monthly budget is used up'));
  await b.settle('r0', { input: 100, output: 10 }); assert.ok((await b.status()).spentUsd < s.spentUsd); assert.equal(await b.settle('unknown', {}), false);
});
test('budget: new month, clock going back, unreadable books, unknown model, old prices', async () => {
  let now = Date.parse('2026-12-31T23:00:00Z'); const k = book(), b = openBudget({ limitUsd: 0.001, book: k, now: () => now }), use = { model: 'claude-haiku-5-5', maxInput: 5000, maxOutput: 500 };
  assert.ok((await b.reserve('a', use)).ok); assert.ok(!(await b.reserve('b', use)).ok); now += 2 * 36e5; assert.ok((await b.reserve('b', use)).ok); now -= 40 * 864e5; assert.ok(!(await b.reserve('c', use)).ok, 'an earlier month opens no new budget');
  const one = (o, x = use) => openBudget({ limitUsd: 1, book: book(), now: () => Date.parse('2026-12-27'), ...o }).reserve('x', x); assert.equal((await one({ book: book('rubbish') })).why, 'the books cannot be read'); assert.match((await one({}, { ...use, model: 'other' })).why, /no price/); assert.match((await one({ now: () => Date.parse('2027-12-01') })).why, /too old/); assert.match((await one({}, { model: use.model, maxInput: 10 })).why, /no upper limit/); assert.ok(!(await one({ limitUsd: 0 })).ok);
  assert.equal(cost('claude-haiku-5-5', { input: 1e5 }), 0.01); assert.ok(Math.abs(cost('claude-haiku-5-5', { input: 1e5 + 1 }) - 0.05) < 1e-5, 'long prompts cost five times as much'); assert.equal(cost('claude-opus-5-6', { input: 1e6, output: 1e6, searches: 1000 }, PRICES), 34); assert.throws(() => cost('claude-haiku-5-5', { input: -1 }));
});

// ---- switches
test('switches: shadow never decides, a broken feature falls back, the comparison asks for enough evidence', () => {
  let t = 0; const log = [], F = { waiver: { mode: 'shadow', version: 3 }, draft: { mode: 'on', version: 1 } }, S = createSwitches(F, { log, now: () => t, clock: () => t }), old = (x) => x.a, key = (r) => String(r);
  assert.equal(S.run('waiver', { a: 1 }, { old, fresh: (x) => { x.a = 99; return 2; }, key }), 1); assert.deepEqual([log[0].same, log[0].old, log[0].fresh], [false, '1', '2']);
  assert.equal(S.run('waiver', { a: 1 }, { old, fresh: () => { throw new Error('boom'); }, key }), 1); assert.equal(S.run('draft', { a: 5 }, { old, fresh: () => 7, key }), 7);
  assert.equal(S.run('draft', { a: 5 }, { old, fresh: () => NaN, key, valid: Number.isFinite }), 5); assert.equal(S.mode('draft'), 'off'); assert.deepEqual(S.tripped(), ['draft']); assert.equal(createSwitches(F, { chosen: { draft: 'off' } }).mode('draft'), 'off'); assert.equal(createSwitches(F, { chosen: { draft: 'yes please' } }).mode('draft'), 'off'); assert.throws(() => S.mode('nothing'));
  assert.equal(report(log, 'waiver').readyToAskTheOwner, false); const many = createSwitches(F, { now: () => (t += 864e5), clock: () => 0 }); for (let i = 0; i < 40; i++) many.run('waiver', { a: i % 10 }, { old, fresh: (x) => (x.a === 3 ? 0 : x.a), key }); const r = report(many.log, 'waiver'); assert.ok(r.readyToAskTheOwner); assert.deepEqual(r.sameAdvice.slice(0, 2), [36, 40]); assert.equal(r.differences.length, 4);
  const p = [null, { _meta: { name: 'aging', version: 3 } }, { _meta: { name: 'aging', version: 2.4 } }]; assert.equal(pickParams(p, { name: 'aging', major: 2 })._meta.version, 2.4); assert.throws(() => pickParams(p, { name: 'aging', major: 1 }));
});

// ---- explanations
test('plain explanations pass their own gate; warnings and deadline always come from plain code', () => {
  for (const d of Object.values(D)) { const e = explain(d); assert.deepEqual(validate(`${e.headline} ${e.why}`, d).problems, []); assert.ok(validateStrict(e.why, d).ok); }
  const s = say(D.lineup, 'Rook Abernale is listed as questionable. Luca Vostrikova projects for 14.2 points, Rook Abernale for 11.8.'); assert.equal(s.whyBy, 'language model'); assert.equal(s.by, 'Decide by Sunday 10:00 AM.'); assert.equal(s.warnings.length, 1);
  const bad = say(D.lineup, 'Start Rook Abernale, trust me.'); assert.equal(bad.whyBy, 'plain code'); assert.equal(bad.why, explain(D.lineup).why); assert.equal(say(D.lineup, '').whyBy, 'plain code');
});
test('all three sets of false texts and all automatic falsifications are rejected', () => {
  for (const f of ['texts', 'texts2', 'texts3']) { const r = run(`./examples/${f}.json`); assert.deepEqual(r.bad.missed, []); assert.deepEqual(r.falsified.missed, []); assert.ok(r.falsified.n > 100); for (const [k, l] of Object.entries(read(`./examples/${f}.json`).bad)) for (const t of l) assert.ok(!validateStrict(t, D[k]).ok); }
});
test('news: only a sentence that stands in the page, names the player and says it without if or not', () => {
  const page = { text: 'Coach: Luca Vostrikova is out on Sunday.  Rook Abernale will not be limited. Kesh Hollinswood is questionable if he misses Friday. Vance Wrenfield was a full participant.' }, ok = (player, status, quote) => checkNews({ player, status, quote }, page, ['Luca Vostrikova', 'Rook Abernale']).ok;
  assert.ok(ok('Luca Vostrikova', 'out', 'Luca Vostrikova is out on Sunday.')); assert.ok(ok('Vance Wrenfield', 'full', 'Vance Wrenfield was a full participant.')); assert.ok(!ok('Luca Vostrikova', 'out', 'Luca Vostrikova is out for the season.')); assert.ok(!ok('Rook Abernale', 'limited', 'Rook Abernale will not be limited.')); assert.ok(!ok('Kesh Hollinswood', 'questionable', 'Kesh Hollinswood is questionable if he misses Friday.')); assert.ok(!ok('Rook Abernale', 'out', 'Luca Vostrikova is out on Sunday.')); assert.ok(!ok('Luca Vostrikova', 'constructor', 'Luca Vostrikova is out on Sunday.'));
});

// ---- briefing
test('briefing: the example is valid and current; keys, unknown fields and wrong times are refused', () => {
  const schema = read('./briefing.schema.json'), now = Date.parse('2026-12-23T17:00:00Z'), b = build(Object.values(D), [{ kind: 'weekly', verdict: 'fallback', text: 'weekly projections: Public expert list, week 16, as of Tue, Dec 22, 9:00 PM (12 hours ago). PlayerProfiler not used: made for week 15, not for week 16' }], { now, id: 'b-2026-12-23-0900' });
  assert.deepEqual(problems(b, schema), []); assert.deepEqual(b, read('./examples/briefing.example.json'), 'run: node l-architecture/examples/make-example.mjs'); assert.match(asText(b), /you cannot act/); assert.equal(b.decisions[0].id, 'lineup-2026-w16-one');
  for (const [say1, f] of [['key', (x) => { x.decisions[0].why = `github_pat_${'A'.repeat(30)}`; }], ['field', (x) => { x.execute = true; }], ['field', (x) => { x.decisions[0].run = 'now'; }], ['version', (x) => { x.version = 2; }], ['zone', (x) => { x.madeAt = '2026-12-23T17:00:00'; }], ['long', (x) => { x.validUntil = '2027-01-23T17:00:00Z'; }], ['twice', (x) => { x.decisions.push(x.decisions[0]); }], ['missing', (x) => { delete x.inputs; }]]) { const x = structuredClone(b); f(x); assert.ok(problems(x, schema).length, say1); }
  assert.throws(() => check({ type: 'string', maxlength: 3 }, 'abcd'), /not supported/); assert.deepEqual(readProposals([read('./examples/proposal.example.json')], b, read('./proposal.schema.json'), { now }).shown.length, 1);
});

// ---- the daily job as it would be installed, and two writers in one repository
test('history job: runs with only its two files next to each other, as in the private repository', async () => {
  const { mkdtempSync, copyFileSync, existsSync, rmSync } = await import('node:fs'), dir = mkdtempSync(`${(await import('node:os')).tmpdir()}/job-`);
  try {
    copyFileSync(new URL('./snapshot.mjs', import.meta.url), `${dir}/snapshot.mjs`); copyFileSync(new URL('./examples/history-job.mjs', import.meta.url), `${dir}/history-job.mjs`);
    const { runJob } = await import(`file://${dir}/history-job.mjs`), w = makeWorld(), r = await runJob(dir, OWNER, { fetch: (u, x) => w.fetch(String(u).replace('api.fantasycalc.com', 'api.fantasycalc.example'), x), pause: 0 });
    assert.deepEqual(r.failed, []); assert.ok(existsSync(`${dir}/history/L1/rosters.json`));
  } finally { rmSync(dir, { recursive: true }); }
});
// Found by the review of cost and complexity: in the new season the job saved only the renewed leagues and ended green.
test('history job, change of season: a league is saved under its old number until it is renewed; a league that disappears is a failure for three days', async () => {
  const { runJob } = await import('./examples/history-job.mjs'), { mkdtempSync, existsSync, rmSync } = await import('node:fs'), dir = mkdtempSync(`${(await import('node:os')).tmpdir()}/job-`), ok = (x) => ({ ok: true, status: 200, json: async () => x });
  const league = (i, y) => ({ league_id: `${y}-${i}`, previous_league_id: `${y - 1}-${i}`, season: `${y}`, total_rosters: 2, roster_positions: ['QB'], scoring_settings: { rec: 1 }, settings: { type: 2 } }), prices = Array.from({ length: 120 }, (_, i) => ({ player: { sleeperId: `${i}` }, value: 500 - i }));
  let state = { season: '2026', league_season: '2026', league_create_season: '2027' }, lists = { 2026: [1, 2, 3].map((i) => league(i, 2026)), 2027: [] };
  const go = async (u) => { const m = /leagues\/nfl\/(\d+)/.exec(u); return ok(String(u).includes('/state/') ? state : m ? lists[m[1]] : u.includes('/rosters') ? [1, 2].map((r) => ({ roster_id: r, players: ['1'] })) : u.includes('/traded_picks') ? [] : prices); }, run = () => runJob(dir, 'me', { fetch: go, pause: 0 }), ids = (r) => r.leagues.filter((l) => !l.gone).map((l) => l.id).sort().join();
  try {
    assert.equal(ids(await run()), '2026-1,2026-2,2026-3', 'December: Sleeper already opens the next season, nobody has renewed yet');
    state = { season: '2027', league_season: '2027', league_create_season: '2027' }; lists[2027] = [league(2, 2027)];
    let r = await run(); assert.deepEqual([ids(r), r.failed], ['2026-1,2026-3,2027-2', []]); assert.ok(existsSync(`${dir}/history/2027-2/rosters.json`)); assert.match(historyLine(r).text, /^History: 3 leagues, last copy today/);
    lists[2027] = [1, 2].map((i) => league(i, 2027)); lists[2026] = [1, 2].map((i) => league(i, 2026)); // the third one is not there at all
    for (const day of [1, 2, 3]) { r = await run(); assert.match(r.failed.join(), /league 2026-3: in no list/, `day ${day}`); assert.equal(historyLine(r).ok, false); }
    r = await run(); assert.deepEqual([ids(r), r.failed], ['2027-1,2027-2', []], 'then it counts as left');
    lists[2027] = null; r = await run(); assert.match(r.failed.join('; '), /leagues: empty answer.*league 2027-1/, 'half an answer is no answer'); assert.ok(existsSync(`${dir}/history/2027-1/rosters.json`), 'the good files stay');
  } finally { rmSync(dir, { recursive: true }); }
  assert.match(historyLine({ ranAt: '2027-03-01T12:00:00Z', failed: [], leagues: [] }, Date.parse('2027-03-05T13:00:00Z')).text, /stopped: last copy 4 days ago/); assert.equal(historyLine(null).ok, false); assert.equal(historyLine({ ranAt: 'soon' }).ok, false);
});
// The PC script (tools/rankings-fetch/fetch.mjs, syncToDataRepo) pulls with --ff-only. That is safe only as long as nobody else writes.
test('two writers, real git: after one failed push the PC is stuck for good with --ff-only and recovers with --rebase', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs'), { dirname } = await import('node:path'), { execFileSync } = await import('node:child_process'), dir = mkdtempSync(`${(await import('node:os')).tmpdir()}/git-`);
  const git = (where, ...a) => execFileSync('git', ['-C', `${dir}/${where}`, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: dir, GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 'x', GIT_AUTHOR_EMAIL: 'x@example.invalid', GIT_COMMITTER_NAME: 'x', GIT_COMMITTER_EMAIL: 'x@example.invalid' } });
  const write = (who, file, text) => { mkdirSync(dirname(`${dir}/${who}/${file}`), { recursive: true }); writeFileSync(`${dir}/${who}/${file}`, text); git(who, 'add', '-A'); git(who, 'commit', '-qm', file); }, noInternet = () => assert.throws(() => git('pc', 'push', '-q', 'file:///nowhere', 'main'));
  try {
    git('.', 'init', '-q', '--bare', '-b', 'main', 'hub'); git('.', 'clone', '-q', 'hub', 'pc'); git('pc', 'checkout', '-q', '-B', 'main'); write('pc', 'weekly.csv', '1'); git('pc', 'push', '-q', '-u', 'origin', 'main'); git('.', 'clone', '-q', 'hub', 'job');
    git('pc', 'pull', '-q', '--ff-only'); write('pc', 'weekly.csv', '2'); noInternet(); git('pc', 'pull', '-q', '--ff-only'); git('pc', 'push', '-q');      // alone, the PC repairs a failed push by itself
    write('pc', 'weekly.csv', '3'); noInternet(); git('job', 'pull', '-q', '--rebase'); write('job', 'history/L1/rosters.json', '[]'); git('job', 'push', '-q');       // now the daily job writes in between
    for (let day = 1; day <= 3; day++) assert.throws(() => git('pc', 'pull', '-q', '--ff-only'), /Not possible to fast-forward/);
    git('pc', 'pull', '-q', '--rebase'); git('pc', 'push', '-q'); assert.equal(git('hub', 'show', 'main:weekly.csv'), '3'); assert.equal(git('hub', 'show', 'main:history/L1/rosters.json'), '[]');
  } finally { rmSync(dir, { recursive: true }); }
});
