// node --test adapter/try.test.mjs      SYNTHETIC: an invented Sleeper and FantasyCalc on this machine, no network
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sleeperApp } from './sleeper.mjs';
import { run } from './try.mjs';
import { toLab, comingSeason } from './adapter.mjs';
import { params } from './run.mjs';
import { deskFor } from '../d-trades/node.mjs';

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
  const [f] = await ask(`${name(his).toUpperCase()} + 2029 2nd for ${name(mine)}`),
    [turned] = await ask(`${name(his)} + 2nd 2029 for ${name(mine)}`);
  assert.equal(turned.text, f.text, '"2nd 2029" is the same pick');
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
  assert.match(want.text, new RegExp(`What would ${him} cost you\\? (\\d+ ideas?, cheapest first|Nothing worth sending)\\.`));
  assert.match(want.text, /On price alone about:\n- .+: [+-]\d+\.\d points a week and [+-][\d,]+ next year for you, [+-]\d+\.\d points a week and [+-][\d,]+ next year for them\.|Nothing of yours has that price/);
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

test('rosters above the limit after the rookie draft: says who has to cut, and still finds proposals', async () => {
  const { rosters, consensus } = world.app,
    taken = new Set(rosters.flatMap((r) => r.players)),
    free = [...consensus.keys()].filter((id) => !taken.has(id)),
    was = rosters.map((r) => r.players);
  const [none] = await quiet(['me', '--league', 'old oaks']);
  assert.doesNotMatch(none.text, /Cuts are due/);
  rosters[0].players = [...was[0], ...free.slice(-4)];
  rosters[4].players = [...was[4], ...free.slice(-8, -4)];
  try {
    const [f] = await quiet(['me', '--league', 'old oaks']);
    assert.match(f.text, /Cuts are due\.\*\* The limit is \d+ active players\. You hold \d too many; on value you would drop .*\. Too many hold .* \(\d\):/);
    assert.ok(f.proposals >= 8, `${f.proposals} proposals`);
    assert.match(f.text, /Saves (you|them)/);
  } finally {
    rosters.forEach((r, i) => (r.players = was[i]));
  }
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

// The first real run will meet leagues that are less tidy than invented ones. Every state here happens in real life.
const JANUARY = { season: '2027', league_season: '2027', league_create_season: '2028', season_type: 'post', week: 18, display_week: 18 },
  MARCH = { season: '2028', league_season: '2028', league_create_season: '2028', season_type: 'off', week: 0, display_week: 1 },
  NOVEMBER = { season: '2027', league_season: '2027', season_type: 'regular', week: 9, display_week: 9 },
  OVER = { status: 'complete', season: '2027' },
  RENEWED = { status: 'pre_draft', season: '2028' };
const league = (change = () => {}, { seed = 1, week = 9, id = '951', name = 'Old Oaks', preset = 'dynastySfTep', ...top } = OVER) => {
  const { app } = sleeperApp(preset, { seed, week: top.season === '2028' ? undefined : week });
  Object.assign(app.league, { league_id: id, name, ...top });
  change(app);
  return app;
};
const HOUSE = { pass_td: 6, pass_int: -2, fum: -1, bonus_rush_yd_100: 2, rec_fd: 0.5 };
function withKickers(a) {
  a.league.roster_positions.splice(-2, 2, 'K', 'DEF');
  const clubs = [...new Set(Object.values(a.players).map((p) => p.team).filter(Boolean))].sort();
  a.rosters.forEach((r, i) => {
    const kicker = `90${i}`,
      club = clubs[i];
    a.players[kicker] = { player_id: kicker, full_name: `Kicker ${i + 1}`, first_name: 'Kicker', last_name: String(i + 1), position: 'K', fantasy_positions: ['K'], team: club, active: true };
    a.players[club] = { player_id: club, first_name: club, last_name: 'Defense', position: 'DEF', fantasy_positions: ['DEF'], team: club, active: true };
    const off = new Set([...(r.taxi || []), ...(r.reserve || [])]),
      cheap = r.players.filter((id) => !off.has(id)).sort((x, y) => (a.consensus.get(x)?.value ?? 0) - (a.consensus.get(y)?.value ?? 0));
    let over = cheap.length + 2 - a.league.roster_positions.length; // full to the last spot
    r.players = [...r.players.filter((id) => !cheap.includes(id) || cheap.indexOf(id) >= over), kicker, club];
  });
}
const STATES = {
  'January, the season is over': [league(), JANUARY],
  'March, the league has not been renewed yet': [league(), MARCH],
  'a team without an owner': [
    league((a) => {
      a.rosters[5].owner_id = null;
      a.users = a.users.filter((u) => u.user_id !== 'u6');
    }),
    JANUARY,
  ],
  'renewed, no draft created yet': [league((a) => (a.drafts = []), RENEWED), MARCH],
  'renewed, a draft without an order': [league((a) => a.drafts.forEach((d) => Object.assign(d, { season: '2028', status: 'pre_draft', draft_order: null, slot_to_roster_id: null })), RENEWED), MARCH],
  'the taxi squad shrinks from four spots to two': [league((a) => (a.league.settings.taxi_slots = 2)), JANUARY, /More players on taxi or injured reserve than this league has spots for/],
  'injured reserve is switched off': [
    league((a) => {
      a.league.settings.reserve_slots = 0;
      a.rosters[0].reserve = [a.rosters[0].players[3]];
    }),
    JANUARY,
    /the rest counts as active: .*\(1\)/,
  ],
  'two new teams without players': [
    league((a) => {
      a.league.total_rosters = 14;
      for (const id of [13, 14]) a.rosters.push({ roster_id: id, owner_id: null, players: null, starters: null, reserve: null, taxi: null, settings: {} });
    }, RENEWED),
    MARCH,
  ],
  'nobody has traded a pick': [league((a) => (a.tradedPicks = [])), JANUARY],
  'team names with stars, pipes and line breaks': [league((a) => a.users.forEach((u, i) => (u.metadata = { team_name: ['**Win\nNow**', 'A | B', '# 1 _Team_', '`code`'][i % 4] }))), JANUARY],
  'a kicker and a defence in the line-up': [league((a) => a.league.roster_positions.splice(-2, 2, 'K', 'DEF')), JANUARY],
  // the week before Christmas, when somebody reads the report and tries the script the same evening
  'play-offs are running': [
    league((a) => (a.rosters.forEach((r, i) => Object.assign(r.settings, { wins: 12 - i, losses: 2 + i, ties: 0 })), (a.league.settings.trade_deadline = 12)), { ...OVER, status: 'in_season' }),
    { ...NOVEMBER, week: 16, display_week: 16 },
    /The regular season of 2027 is over\. This is your league as it goes into 2028.*Your play-offs still run, and the deadline was week 12: Sleeper may take no trade until they are over\./,
  ],
  // The case above has the slots but nobody owns a kicker, so it missed that the engine cut him to make room. Real leagues found it.
  'a kicker and a defence on every full roster': [league(withKickers), JANUARY],
  // 12 of 19 real dynasty scorings take two points for an interception; the script used to refuse all of them
  'ordinary house rules': [league((a) => Object.assign(a.league.scoring_settings, HOUSE)), JANUARY, /own scoring rules \(pass_td = 6, pass_int = -2, fum = -1, bonus_rush_yd_100 = 2, rec_fd = 0.5\).*QB \+/],
};
test('full rosters with a kicker: deals of different size stay possible and nobody loses his only kicker', () => {
  const app = league(withKickers),
    l = toLab(comingSeason(app), params),
    D = deskFor(l, { ...l.desk, sims: 60 }),
    kick = (ids) => ids.filter((id) => ['K', 'DEF'].includes(D.who(id).pos)).length;
  let uneven = 0;
  for (const t of l.teams.slice(1)) {
    const bench = (x) => D.playable(x).filter((id) => kick([id]) === 0).sort((a, b) => D.worth(b).price - D.worth(a).price),
      [a, b] = [bench(l.teams[0]), bench(t)],
      after = D.engine.rosterAfter(l.teams[0].rosterId, { add: [b[4], b[6]], drop: [a[2]] });
    assert.equal(kick(after.ids), 2, 'both stay');
    assert.ok(after.ids.length <= D.limit && !after.cuts.some((id) => kick([id])));
    if (after.cuts.length) uneven++;
  }
  assert.ok(uneven > 5, 'the rosters are full, somebody had to go');
});

test('league states of real life: always proposals, never an odd word', async (t) => {
  for (const [name, [app, state, says]] of Object.entries(STATES))
    await t.test(name, async () => {
      world = { leagues: new Map([[app.league.league_id, app]]), state, app };
      const [f] = await quiet(['me'], { home: mkdtempSync(join(home, 'state-')) });
      assert.ok(f.proposals >= 5, `${f.proposals} proposals: ${f.text.slice(0, 300)}`);
      assert.doesNotMatch(f.text, /undefined|NaN|\[object|null/);
      if (says) assert.match(f.text, says);
    });
});

test('nothing to propose: the text says why and does not ask for ten marks', async () => {
  const one = async (app, state, ...argv) => {
    world = { leagues: new Map([[app.league.league_id, app]]), state, app };
    return (await quiet(['me', ...argv], { home: mkdtempSync(join(home, 'state-')) }))[0].text;
  };
  const late = league((a) => (a.league.settings.trade_deadline = 8), { ...OVER, status: 'in_season' }),
    closed = league((a) => (a.league.settings.disable_trades = 1), { ...OVER, status: 'in_season' }),
    usual = league(),
    worst = usual.rosters[0].players.filter((id) => usual.consensus.has(id)).sort((a, b) => usual.consensus.get(a).value - usual.consensus.get(b).value)[0];
  assert.match(await one(late, NOVEMBER), /The trade deadline was week 8/);
  assert.match(await one(closed, NOVEMBER), /Trading is switched off in this league/);
  const sell = await one(usual, JANUARY, '--sell', usual.players[worst].full_name);
  assert.match(sell, /Who pays for .*\? (Nothing worth sending\. A deal has to bring you 2 points|\d+ ideas?\.)/);
  assert.doesNotMatch(sell, /Mark each one/);
});

test('a saved player list from this morning misses a player signed at noon: it is loaded again, once', async () => {
  const app = league(),
    home_ = mkdtempSync(join(home, 'state-')),
    { [app.rosters[2].players[5]]: signed, ...morning } = app.players;
  world = { leagues: new Map([[app.league.league_id, app]]), state: JANUARY, app };
  mkdirSync(join(home_, 'ffcc-try'));
  writeFileSync(join(home_, 'ffcc-try', 'players.json'), JSON.stringify(morning));
  const [f] = await quiet(['me'], { home: home_ });
  assert.ok(signed && f.proposals >= 5, f.text.slice(0, 200));
  assert.ok(JSON.parse(readFileSync(join(home_, 'ffcc-try', 'players.json'), 'utf8'))[signed.player_id]);
});

test('two leagues with the same name get two files', async () => {
  const [a, b] = [league(), league(() => {}, { ...OVER, seed: 2, id: '952' })];
  world = { leagues: new Map([a, b].map((x) => [x.league.league_id, x])), state: JANUARY, app: a };
  const files = await quiet(['me'], { home: mkdtempSync(join(home, 'state-')) });
  assert.deepEqual(files.map((f) => f.file.split('/').at(-1)).sort(), ['oldoaks-951.md', 'oldoaks-952.md']);
});
