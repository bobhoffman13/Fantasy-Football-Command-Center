// node --test adapter/try.test.mjs      SYNTHETIC: an invented Sleeper and FantasyCalc on this machine, no network
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sleeperApp } from './sleeper.mjs';
import { run } from './try.mjs';

const asked = [],
  json = (x) => JSON.parse(JSON.stringify(x));
let server, env, home, world;

// One user with a dynasty league that is over, one that is renewed, a running one and a redraft league.
function invent() {
  const make = (seed, preset, o, change) => {
    const { app } = sleeperApp(preset, { seed, ...o });
    app.league.league_id = `90${seed}`;
    change(app.league, app);
    return app;
  };
  const over = make(1, 'dynastySfTep', { week: 9 }, (l) => Object.assign(l, { name: 'Old Oaks', status: 'complete', season: '2027' })),
    before_ = make(3, 'dynastySfTep', { week: 9 }, (l) => Object.assign(l, { name: 'River Town', status: 'complete', season: '2027' })),
    next = make(4, 'dynastySfTep', {}, (l, a) => {
      Object.assign(l, { name: 'River Town', season: '2028', previous_league_id: '903' });
      for (const d of a.drafts) d.season = '2028';
    }),
    redraft = make(5, 'redraftHalf', { week: 9 }, (l) => Object.assign(l, { name: 'Office', status: 'complete', season: '2027' }));
  return { leagues: new Map([over, before_, next, redraft].map((a) => [a.league.league_id, a])), state: { season: '2027', league_season: '2027', league_create_season: '2028', season_type: 'post', week: 18, display_week: 18 }, app: over };
}
function reply(url) {
  const [, first, id, part, week] = url.pathname.split('/'),
    a = world.leagues.get(id);
  if (first === 'user' && !part) return id === 'me' ? { user_id: 'u1' } : null;
  if (first === 'user') return [...world.leagues.values()].map((x) => x.league).filter((l) => l.season === url.pathname.split('/').at(-1));
  if (first === 'state') return world.state;
  if (first === 'players') return Object.assign({}, ...[...world.leagues.values()].map((x) => x.players));
  if (first === 'league') return part === 'matchups' ? a.matchups[week] || [] : { rosters: a.rosters, users: a.users, traded_picks: a.tradedPicks, drafts: a.drafts }[part];
  if (first === 'draft') return [...world.leagues.values()].flatMap((x) => x.drafts).find((d) => d.draft_id === id);
  if (first === 'values') {
    const rows = [...world.app[url.searchParams.get('isDynasty') === 'true' ? 'consensus' : 'crowd']].map(([sleeperId, v]) => ({ player: { sleeperId, name: world.app.players[sleeperId].full_name, position: 'WR' }, value: v.value }));
    return [...rows, ...world.app.pickRows.map((r) => ({ player: { sleeperId: null, name: r.name, position: 'PICK' }, value: r.value }))];
  }
}
before(async () => {
  world = invent();
  home = mkdtempSync(join(tmpdir(), 'ffcc-try-test-'));
  server = createServer((q, a) => {
    asked.push(`${q.method} ${q.url}`);
    const x = reply(new URL(q.url, 'http://x'));
    a.writeHead(x == null ? 404 : 200, { 'content-type': 'application/json' }).end(JSON.stringify(json(x ?? null)));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${server.address().port}`;
  env = { SLEEPER_BASE: base, FANTASYCALC_BASE: base };
});
after(() => {
  server.close();
  rmSync(home, { recursive: true, force: true });
});
const quiet = (argv, more = {}) => run(argv, { env, home, log: () => {}, ...more });

test('one text file per dynasty league: ten proposals at most, each with its two lines, and what to compare first', async () => {
  asked.length = 0;
  const files = await quiet(['me']);
  assert.deepEqual(files.map((f) => f.league).sort(), ['Old Oaks', 'River Town'], 'the renewed league once, no redraft league');
  for (const f of files) {
    assert.ok(f.file.startsWith(join(home, 'ffcc-try')));
    const text = readFileSync(f.file, 'utf8');
    assert.ok(f.proposals >= 5 && f.proposals <= 10, `${f.league}: ${f.proposals}`);
    assert.equal(text.match(/Would you send it\?/g).length, f.proposals);
    assert.equal(text.match(/^### \d+\. Give .*, get .*$/gm).length, f.proposals);
    assert.match(text, /## Look here first/);
    assert.match(text, /plays for the title|in the middle|rebuilds/);
    assert.doesNotMatch(text, /undefined|NaN|\[object/);
  }
  assert.match(readFileSync(files.find((f) => f.league === 'Old Oaks').file, 'utf8'), /The season of 2027 is over/);
  assert.ok(asked.every((x) => x.startsWith('GET ')), 'reads only');
  assert.ok(asked.length < 40, `${asked.length} requests`);
  assert.equal(asked.filter((x) => /players/.test(x)).length, 1);
  await quiet(['me', '--league', 'river']);
  assert.equal(asked.filter((x) => /players/.test(x)).length, 1, 'the big file once a day');
});

test('a redraft league after the season has no proposals and says why', async () => {
  const [f] = await quiet(['me', '--league', 'office']);
  assert.equal(f.proposals, 0);
  assert.match(f.text, /season is over/);
});

test('an own list counts as an opinion', async () => {
  const file = join(home, 'mine.csv'),
    rows = world.app.ranking.rows;
  writeFileSync(file, ['Rank,Player,Position,Team', ...rows.map((r) => `${r.rank},${r.name},${r.pos},${r.team}`)].join('\n'));
  const [f] = await quiet(['me', '--league', 'old oaks', '--list', file]);
  assert.match(f.text, /Your list "mine\.csv" counts as an opinion/);
  await assert.rejects(quiet(['me', '--list', join(home, 'none.csv')]), /There is no file/);
});

test('an offer in words gets an answer', async () => {
  const app = world.app,
    file = JSON.parse(readFileSync(join(home, 'ffcc-try', 'players.json'), 'utf8')),
    name = (id) => file[id].full_name,
    star = (r) => r.players.filter((id) => app.consensus.has(id)).sort((a, b) => app.consensus.get(b).value - app.consensus.get(a).value);
  const [his, mine] = [star(app.rosters[1])[1], star(app.rosters[0])[2]],
    ask = (offer) => quiet(['me', '--league', 'old oaks', '--offer', offer]);
  const [f] = await ask(`${name(his).toUpperCase()} + 2029 2nd for ${name(mine)}`);
  assert.ok(['take', 'ask', 'change', 'no'].includes(f.answer), f.answer);
  assert.match(f.text, /They send .* for .*\./);
  assert.match(f.text, /^(Take it|Worth it, but not yet|Not like this|Say no)/m);
  await assert.rejects(ask('Nobody Atall for ' + name(mine)), /Nobody called "Nobody Atall"/);
  await assert.rejects(ask(name(his)), /Write an offer like this/);
  await assert.rejects(ask(`2029 1st for ${name(mine)}`), /Name at least one player they send/);
});

test('one player wanted, one for sale, one partner, one never offered', async () => {
  const app = world.app,
    file = JSON.parse(readFileSync(join(home, 'ffcc-try', 'players.json'), 'utf8')),
    name = (id) => file[id].full_name,
    seen = Object.values(app.rosters.flatMap((r) => r.players).reduce((m, id) => ({ ...m, [name(id)]: [...(m[name(id)] || []), id] }), {})).filter((l) => l.length === 1).flat(),
    dear = (r) => r.players.filter((id) => app.consensus.has(id) && seen.includes(id)).sort((a, b) => app.consensus.get(b).value - app.consensus.get(a).value),
    ask = async (...argv) => (await quiet(['me', '--league', 'old oaks', ...argv]))[0],
    deals = (f) => [...f.text.matchAll(/^### \d+\. Give (.*), get (.*) \((.*)\)\.$/gm)].map((m) => ({ give: m[1], get: m[2], team: m[3] }));
  const him = name(dear(app.rosters[1])[2]),
    want = await ask('--want', him);
  assert.match(want.file, /oldoaks-want\.md$/);
  assert.match(want.text, new RegExp(`What would ${him} cost you\\? (On price alone about|Nothing of yours)`));
  assert.ok(deals(want).every((d) => d.get.includes(him)));
  for (const part of want.text.split(/^## /m).slice(1, 3)) {
    const price = [...part.matchAll(/You (get|give) ([\d.]+) times the price/g)].map((m) => (m[1] === 'get' ? Number(m[2]) : 1 / Number(m[2])));
    assert.ok(price.every((x, i) => !i || x <= price[i - 1] + 0.02), `cheapest first: ${price}`);
  }
  const plainRun = await ask(),
    mine = deals(plainRun)[0].give.split(' + ')[0].replace(/ \([A-Z/]+\)$/, ''), team = deals(plainRun)[0].team,
    sell = await ask('--sell', mine.replace(/^your /, ''));
  assert.ok(deals(sell).length, 'he was in a proposal, so somebody pays for him');
  assert.ok(deals(sell).every((d) => d.give.includes(mine)));
  const with_ = await ask('--with', team);
  assert.ok(deals(with_).length && deals(with_).every((d) => d.team === team));
  const keep = await ask('--keep', mine.replace(/^your /, ''));
  assert.ok(deals(keep).length && deals(keep).every((d) => !d.give.includes(mine)));
  assert.match(keep.text, /Look here first/, 'still the full list');
  await assert.rejects(ask('--want', mine.replace(/^your /, '')), /Nobody called|Say from whom/);
  await assert.rejects(ask('--with', 'no such team'), /No team is called/);
});

test('nothing is written into a git repository, and mistakes are named', async () => {
  const here = new URL('.', import.meta.url).pathname,
    before_ = readdirSync(here).length;
  await assert.rejects(quiet(['me', '--out', join(here, 'try-output')]), /inside a git repository/);
  assert.equal(readdirSync(here).length, before_);
  await assert.rejects(quiet(['nobody']), /knows nobody called "nobody"/);
  await assert.rejects(quiet([]), /Which Sleeper name/);
  await assert.rejects(quiet(['me', '--leage', 'x']), /I do not know "--leage"/);
  await assert.rejects(quiet(['me', '--league', 'xyz']), /No league fits. You have: .*Old Oaks/);
  await assert.rejects(quiet(['me'], { env: { SLEEPER_BASE: 'http://127.0.0.1:9' } }), /Sleeper did not answer/);
});
