// Ten proposals from your real leagues in a text file, before anybody builds a page for them.
//
//   node research/ffcc-2027/adapter/try.mjs <your Sleeper name>
//     --league "part of its name"   only this league; otherwise all your dynasty leagues
//     --list my-dynasty.csv         your own order; it counts as an opinion (15%), the market's order for the rest
//     --season-list my-2027.csv     your order for this season, once there is one
//     --offer "Jon Doe + 2028 1st for Max Roe"   answers an offer: what they send for what they want from you
//     --out folder                  where the files go, otherwise ffcc-try in your home folder
//
// Read-only: it asks Sleeper's public API and FantasyCalc, needs no key and tells them nothing but your Sleeper name.
// The files name your rivals. So it refuses a folder inside a git repository: this repository is public.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { toLab, check, comingSeason, results } from './adapter.mjs';
import { picks } from '../b-valuation/params.mjs';
import { createPicks } from '../c-picks/picks.mjs';
import { deskFor } from '../d-trades/node.mjs';
import { answer, describeAnswer } from '../d-trades/answer.mjs';
import * as T from '../d-trades/trades.mjs';

const JS = process.env.FFCC_APP ? new URL(`file://${process.env.FFCC_APP}/`) : new URL('../../../js/', import.meta.url);
const [csv, match, calc, rollover] = await Promise.all(
  ['lib/csv', 'lib/match', 'api/fantasycalc', 'lib/rollover'].map((f) => import(new URL(`${f}.js`, JS))),
);
const read = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url)));
const params = {
  base: read('../shared/params/base.json'),
  pickPrices: read('../r-real-leagues/markets/results/pick_prices.json'),
};
const DAY = 864e5,
  EACH = 5; // proposals per goal: more nobody reads

// ---------------------------------------------------------------- what Sleeper and FantasyCalc say

function client(env) {
  const base = {
    sleeper: env.SLEEPER_BASE || 'https://api.sleeper.app/v1',
    calc: env.FANTASYCALC_BASE || 'https://api.fantasycalc.com',
  };
  return async (from, path) => {
    const who = from === 'sleeper' ? 'Sleeper' : 'FantasyCalc';
    let res;
    try {
      res = await fetch(base[from] + path, { headers: { Accept: 'application/json' } });
    } catch (e) {
      throw new Error(`${who} did not answer (${e.cause?.code || e.message}).`);
    }
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`${who} answered with error ${res.status}.`);
    return res.json();
  };
}

// The big player file changes little: one download a day, as in the app.
async function playersOf(get, out) {
  const file = join(out, 'players.json');
  if (existsSync(file) && Date.now() - statSync(file).mtimeMs < DAY) return JSON.parse(readFileSync(file, 'utf8'));
  const players = await get('sleeper', '/players/nfl');
  if (!players || !Object.keys(players).length) throw new Error('Sleeper sent no players.');
  writeFileSync(file, JSON.stringify(players));
  return players;
}

// This year's leagues, and last year's as long as nobody has renewed them.
async function leaguesOf(get, userId, state) {
  const year = Number(rollover.upcomingSeason(state)),
    [now, before] = await Promise.all([year, year - 1].map((y) => get('sleeper', `/user/${userId}/leagues/nfl/${y}`)));
  const renewed = new Set((now || []).map((l) => l.previous_league_id));
  return [...(now || []), ...(before || []).filter((l) => !renewed.has(l.league_id))];
}

async function market(get, league, dynasty) {
  const p = calc.leagueToConsensusParams(league, dynasty),
    q = `isDynasty=${p.isDynasty}&numQbs=${p.numQbs}&numTeams=${p.numTeams}&ppr=${p.ppr}`,
    rows = (await get('calc', `/values/current?${q}`)) || [];
  const isPickRow = (r) => r.player?.position === 'PICK' || /^\d{4} /.test(r.player?.name || '');
  return {
    values: new Map(
      rows
        .filter((r) => r.player?.sleeperId && !isPickRow(r))
        .map((r) => [String(r.player.sleeperId), { value: Number(r.value) || 0 }]),
    ),
    pickRows: rows.filter(isPickRow).map((r) => ({ name: r.player.name, value: r.value })),
  };
}

const ownList = (path, type, players) => {
  if (!existsSync(path)) throw new Error(`There is no file ${path}.`);
  const { rows, error } = csv.parseRankingsCsv(readFileSync(path, 'utf8'));
  if (error) throw new Error(`${path}: ${error}`);
  const { byPlayerId, diagnostic } = match.buildRankingLookup(rows, players);
  return { name: path.split(/[\\/]/).at(-1), type, rows, byPlayerId, diagnostic, uploadedAt: statSync(path).mtimeMs };
};

/** Everything the app would hold for this league, in the app's shapes; after the season as next season. */
async function load(get, league, { userId, state, players, list, seasonList }) {
  const id = league.league_id,
    part = (name) => get('sleeper', `/league/${id}/${name}`);
  const [rosters, users, tradedPicks, drafts, dynastyMarket] = await Promise.all([
    part('rosters'),
    part('users'),
    part('traded_picks'),
    part('drafts'),
    market(get, league, Number(league.settings?.type) === 2),
  ]);
  const app = {
    league,
    rosters: rosters || [],
    usersById: Object.fromEntries((users || []).map((u) => [u.user_id, u])),
    myRoster: rosters?.find((r) => r.owner_id === userId || r.co_owners?.includes(userId)),
    nflState: state,
    players,
    tradedPicks: tradedPicks || [],
    drafts: drafts || [],
    consensus: dynastyMarket.values.size ? dynastyMarket.values : null,
    pickRows: dynastyMarket.pickRows,
  };
  if (list) Object.assign(app, { ranking: list, rankingLookup: list.byPlayerId, diagnostic: list.diagnostic });
  const next = comingSeason(app);
  if (next) return next;

  const mine = app.drafts.find((d) => d.season === league.season && d.status !== 'complete');
  if (mine) app.draft = await get('sleeper', `/draft/${mine.draft_id}`);
  if (league.status === 'pre_draft' && league.previous_league_id) {
    const old = await get('sleeper', `/league/${league.previous_league_id}/rosters`);
    if (old) app.lastSeason = results(old);
  }
  // An order for this season exists from August on; before that a dynasty order has to do.
  if (state.season === league.season && ['pre', 'regular'].includes(state.season_type)) {
    app.crowd = (await market(get, league, false)).values;
    const last = (Number(league.settings?.playoff_week_start) || 15) - 1,
      weeks = Array.from({ length: last }, (_, i) => i + 1);
    const games = await Promise.all(weeks.map((w) => part(`matchups/${w}`)));
    app.matchups = Object.fromEntries(weeks.map((w, i) => [w, games[i] || []]));
  }
  if (seasonList) app.season = seasonList;
  return app;
}

// ---------------------------------------------------------------- the text

const fixed = (x, d = 1) => x.toFixed(d),
  sum = (l, f) => l.reduce((a, x) => a + f(x), 0),
  many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The numbers to compare with Sleeper by eye. A wrong one makes every proposal below worthless. */
function lookFirst(lab, D) {
  const { league, teams, universe } = lab,
    me = teams.find((t) => t.rosterId === D.me),
    s = league.scoring_settings;
  const starters = {};
  for (const x of league.roster_positions) if (x !== 'BN') starters[x] = (starters[x] || 0) + 1;
  const mine = D.playable(D.team.get(D.me))
    .map((id) => universe.byId.get(id))
    .sort((a, b) => D.worth(b.id).price - D.worth(a.id).price);
  const lines = [
    `- Starts: ${Object.entries(starters).map(([k, n]) => `${n} ${k}`).join(', ')}. Active roster: ${league.roster_positions.length}.`,
    `- A catch counts ${s.rec ?? 0}, a tight end's catch ${s.bonus_rec_te ? `${s.bonus_rec_te} more` : 'no more'}.`,
    `- You are "${me.name}" with ${many(me.players.length, 'player')}.`,
    `- Your picks: ${me.picks.map((p) => T.label(D, p).replace('your ', '').replace('-round pick', '')).join(', ') || 'none'}.`,
    '- Points a game this engine expects from your twelve dearest players:',
    ...mine.slice(0, 12).map((p) => `  - ${p.name}, ${p.pos}, ${p.age ?? '?'}: ${fixed(D.pointsOf(p.id, D.me))}`),
  ];
  const table = teams.map((t) => {
    const firsts = t.picks.filter((p) => p.round === 1).length,
      who = D.profile(t.rosterId);
    return { t, title: who.title, line: `- ${t.name}: ${many(t.players.length, 'player')}, ${many(firsts, 'first')}, ${WHAT[who.mode]}` };
  });
  return [...lines, '- All teams, by title chance:', ...table.sort((a, b) => b.title - a.title).map((x) => `  ${x.line}`)];
}
const WHAT = { contend: 'plays for the title', middle: 'in the middle', build: 'rebuilds' };

function proposalText(D, p, i) {
  const [deal, worth] = T.describeShort(D, p),
    more = [...T.describe(D, p), ...(p.others.length === 1 ? T.describeDeal(D, T.negotiate(D, p)) : [])];
  return [`### ${i}. ${deal}`, '', worth, '', 'Would you send it? yes / no', '', ...more.map((l) => `> ${l}  `), ''];
}

/** One league as text, and how many proposals it holds. */
function report(app, { offer } = {}) {
  const lab = toLab(app, params),
    gate = check(lab),
    head = [`# ${app.league.name}, ${app.league.season}`, ''];
  if (!gate.answers.trades.ok) return { proposals: 0, text: [...head, ...gate.answers.trades.why, ''].join('\n') };
  const dynasty = lab.league.type === 'dynasty',
    board = createPicks({ params: picks, ...lab.board }),
    D = deskFor(lab, { ...lab.desk, sims: 1000, ...(dynasty ? { pickValue: board.pickValue } : {}) });
  const list = (title, l) => (l.length ? [title, ...l.map((x) => `- ${x}`), ''] : []),
    about = [...list('What it had to work out itself:', gate.derived), ...list('Be careful:', gate.careful)];
  if (offer) {
    const trade = readOffer(D, offer),
      a = answer(D, trade),
      s = T.sidesOf(trade).get(D.me),
      say = (l) => l.map((x) => T.label(D, x)).join(' + ');
    const text = [`They send ${say(s.gets)} for ${say(s.gives)}.`, '', ...describeAnswer(D, a), ''];
    return { proposals: 0, answer: a.say, text: [...head, ...text, ...about].join('\n') };
  }
  const all = T.findTrades(D, { show: 2 * EACH }),
    now = all.filter((x) => x.goal === 'now').slice(0, EACH),
    later = all.filter((x) => x.goal === 'later').slice(0, EACH),
    chosen = T.refine(D, [...now, ...later]);
  const part = (title, goal, from) => {
    const l = chosen.filter((x) => x.goal === goal);
    return [`## ${title}`, '', ...(l.length ? l.flatMap((p, i) => proposalText(D, p, from + i)) : ['Nothing that is worth sending.', ''])];
  };
  return {
    proposals: chosen.length,
    text: [
      ...head,
      `${many(chosen.length, 'proposal')}. Mark each one: would you send it? If fewer than five of ten get a yes, do not build the page.`,
      'Nobody knows whether they say yes. The gain is what the engine expects if they do.',
      '',
      ...part('To win now', 'now', 1),
      ...(dynasty ? part('For next year', 'later', now.length + 1) : []),
      '## Look here first',
      '',
      'Compare this with Sleeper. If something is wrong, forget the proposals and say what.',
      '',
      ...lookFirst(lab, D),
      '',
      ...about,
    ].join('\n'),
  };
}

// ---------------------------------------------------------------- an offer in words

const plain = (s) =>
  String(s)
    .normalize('NFD')
    .toLowerCase()
    .replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, '')
    .replace(/[^a-z0-9]/g, '');

/** "Jon Doe + 2028 1st for Max Roe": first what they send, then what they want from you. */
export function readOffer(D, text) {
  const [theirs, mine, ...rest] = String(text).split(/\s+for\s+/i);
  if (!mine || rest.length) throw new Error('Write an offer like this: "Jon Doe + 2028 1st for Max Roe".');
  const parts = (s) => s.split(/\s*\+\s*/).filter(Boolean),
    all = D.L.teams.flatMap((t) => t.players.map((id) => ({ id, team: t.rosterId, name: D.who(id).name })));
  const player = (word, among) => {
    const full = among.filter((x) => plain(x.name) === plain(word)),
      last = among.filter((x) => plain(x.name.split(' ').slice(1).join(' ')) === plain(word)),
      l = full.length ? full : last;
    if (l.length !== 1) throw new Error(l.length ? `"${word}" is not clear: ${l.map((x) => x.name).join(', ')}.` : `Nobody called "${word}" is on that roster.`);
    return l[0];
  };
  const pickOf = (word) => word.match(/(20\d\d)\D+([1-9])(?:st|nd|rd|th)?/i);
  const pick = (word, holder) => {
    const [, season, round] = pickOf(word),
      l = D.team.get(holder).picks.filter((p) => p.season === Number(season) && p.round === Number(round)),
      named = l.filter((p) => plain(word).includes(plain(D.team.get(p.origRosterId).name))),
      own = l.filter((p) => p.origRosterId === holder);
    const [hit] = named.length ? named : own.length ? own : l;
    if (!hit) throw new Error(`${D.team.get(holder).name} has no ${season} pick of round ${round}.`);
    return hit;
  };
  const men = parts(theirs).filter((w) => !pickOf(w)),
    partner = men.length ? player(men[0], all.filter((x) => x.team !== D.me)).team : null;
  if (!partner) throw new Error('Name at least one player they send, or it is not clear who sends the offer.');
  const side = (s, holder) => parts(s).map((w) => (pickOf(w) ? pick(w, holder) : player(w, all.filter((x) => x.team === holder)).id));
  return T.twoTeam(D.me, partner, side(mine, D.me), side(theirs, partner));
}

// ---------------------------------------------------------------- from the command line

const KNOWN = ['league', 'list', 'season-list', 'offer', 'out'];
function options(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const name = argv[i].startsWith('--') ? argv[i].slice(2) : null;
    if (name === null) o.user = argv[i];
    else if (KNOWN.includes(name) && argv[i + 1] !== undefined) o[name] = argv[++i];
    else throw new Error(`I do not know "${argv[i]}". Possible: ${KNOWN.map((k) => `--${k}`).join(', ')}, each with a value.`);
  }
  if (!o.user) throw new Error('Which Sleeper name? node research/ffcc-2027/adapter/try.mjs <your Sleeper name>');
  return o;
}

function folder(path) {
  const out = resolve(path);
  for (let d = out; ; d = dirname(d)) {
    if (existsSync(join(d, '.git'))) throw new Error(`${out} is inside a git repository. These files name your rivals: choose another folder with --out.`);
    if (d === dirname(d)) break;
  }
  mkdirSync(out, { recursive: true });
  return out;
}

export async function run(argv, { env = process.env, log = console.log, home = homedir() } = {}) {
  const o = options(argv),
    out = folder(o.out || join(home, 'ffcc-try')),
    get = client(env);
  const [user, state] = await Promise.all([get('sleeper', `/user/${encodeURIComponent(o.user.trim())}`), get('sleeper', '/state/nfl')]);
  if (!user?.user_id) throw new Error(`Sleeper knows nobody called "${o.user}".`);
  const found = await leaguesOf(get, user.user_id, state),
    wanted = found.filter((l) => (o.league ? plain(l.name).includes(plain(o.league)) : Number(l.settings?.type) === 2));
  if (!wanted.length) throw new Error(`No league fits. You have: ${found.map((l) => l.name).join(', ') || 'none'}.`);
  const players = await playersOf(get, out),
    lists = {
      list: o.list && ownList(o.list, 'dynasty', players),
      seasonList: o['season-list'] && ownList(o['season-list'], 'redraft', players),
    };
  const files = [];
  for (const league of wanted) {
    const app = await load(get, league, { userId: user.user_id, state, players, ...lists }),
      r = report(app, o),
      file = join(out, `${plain(league.name) || league.league_id}${o.offer ? '-offer' : ''}.md`);
    writeFileSync(file, r.text);
    files.push({ file, league: league.name, ...r });
    log(`${league.name}: ${o.offer ? 'answered' : many(r.proposals, 'proposal')}, ${file}`);
  }
  return files;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]))
  run(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
