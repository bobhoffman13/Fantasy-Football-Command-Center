// Ten proposals from your real leagues in a text file, before anybody builds a page for them.
//
//   node research/ffcc-2027/adapter/try.mjs <your Sleeper name>
//     --league "part of its name"   only this league; otherwise all your dynasty leagues
//     --list my-dynasty.csv         your own order; it counts as an opinion (15%), the market's order for the rest
//     --season-list my-2027.csv     your order for this season, once there is one
//     --offer "Jon Doe + 2028 1st for Max Roe"   answers an offer: what they send for what they want from you
//     --want "Max Roe"              what would he cost me? Offers for him, the cheapest first
//     --sell "Jon Doe"              who pays for him? Offers with him
//     --with "part of a team name"  only ideas with this team
//     --keep "Jon Doe, 2028 1st"    never offer these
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
async function playersOf(get, out, fresh = false) {
  const file = join(out, 'players.json');
  if (!fresh && existsSync(file) && Date.now() - statSync(file).mtimeMs < DAY) return JSON.parse(readFileSync(file, 'utf8'));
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
function report(app, o = {}) {
  const lab = toLab(app, params),
    gate = check(lab),
    head = [`# ${app.league.name}, ${app.league.season}`, ''];
  if (!gate.answers.trades.ok) return { proposals: 0, text: [...head, ...gate.answers.trades.why, ''].join('\n') };
  const dynasty = lab.league.type === 'dynasty',
    board = createPicks({ params: picks, ...lab.board }),
    desk = (more) => deskFor(lab, { ...lab.desk, ...more, sims: 1000, ...(dynasty ? { pickValue: board.pickValue } : {}) });
  const D = o.keep ? desk({ untouchable: mineOf(desk(), o.keep) }) : desk();
  const list = (title, l) => (l.length ? [title, ...l.map((x) => `- ${x}`), ''] : []),
    about = [...list('What it had to work out itself:', gate.derived), ...list('Be careful:', gate.careful)];
  if (o.offer) {
    const trade = readOffer(D, o.offer),
      a = answer(D, trade),
      s = T.sidesOf(trade).get(D.me),
      say = (l) => l.map((x) => T.label(D, x)).join(' + ');
    const text = [`They send ${say(s.gets)} for ${say(s.gives)}.`, '', ...describeAnswer(D, a), ''];
    return { proposals: 0, answer: a.say, text: [...head, ...text, ...about].join('\n') };
  }

  const ask = question(D, o),
    price = (p) => D.priceEdge(p.sides[D.me]),
    found = T.findTrades(D, { show: (o.want ? 4 : 2) * EACH, ...ask?.search }),
    all = o.want ? found.sort((a, b) => price(b) - price(a)) : found, // "what would he cost me": the cheapest first
    now = all.filter((x) => x.goal === 'now').slice(0, EACH),
    later = all.filter((x) => x.goal === 'later').slice(0, EACH),
    chosen = T.refine(D, [...now, ...later]);
  const part = (title, goal, from) => {
    const l = chosen.filter((x) => x.goal === goal);
    return [`## ${title}`, '', ...(l.length ? l.flatMap((p, i) => proposalText(D, p, from + i)) : ['Nothing that is worth sending.', ''])];
  };
  const unsure = 'Nobody knows whether they say yes.',
    intro = !chosen.length
      ? [
          `${ask ? `${ask.title} ` : ''}Nothing worth sending. A deal has to bring you ${D.params.minPoints.value} points a week or clearly more value for next year, give them a reason, and keep both rosters legal.`,
        ]
      : ask
        ? [`${ask.title} ${many(chosen.length, 'idea')}${o.want ? ', cheapest first' : ''}.`, `Every one reaches a goal of yours and gives them a reason. ${unsure}`]
        : [
            `${many(chosen.length, 'proposal')}. Mark each one: would you send it? If fewer than five of ten get a yes, do not build the page.`,
            `${unsure} The gain is what the engine expects if they do.`,
          ];
  if (!ask) intro.push(...cutsDue(D));
  if (ask?.wanted) intro.push('', ...onPriceAlone(D, ask.wanted, ask.search.partners[0]));
  return {
    proposals: chosen.length,
    text: [
      ...head,
      ...intro,
      '',
      ...(chosen.length ? part('To win now', 'now', 1) : []),
      ...(chosen.length && dynasty ? part('For next year', 'later', now.length + 1) : []),
      ...(ask ? [] : ['## Look here first', '', 'Compare this with Sleeper. If something is wrong, forget the proposals and say what.', '', ...lookFirst(lab, D), '']),
      ...about,
    ].join('\n'),
  };
}

/** Between the rookie draft and the season Sleeper lets rosters stand above the limit. Those cuts come anyway: the time for two-for-one. */
function cutsDue(D) {
  const over = D.L.teams.map((t) => ({ id: t.rosterId, name: t.name, due: D.engine.due(t.rosterId) })).filter((x) => x.due.length),
    mine = over.find((x) => x.id === D.me),
    others = over.filter((x) => x !== mine).sort((a, b) => b.due.length - a.due.length);
  if (!over.length) return [];
  const text = [`**Cuts are due.** The limit is ${D.limit} active players.`];
  if (mine) text.push(`You hold ${mine.due.length} too many; on value you would drop ${mine.due.map((x) => T.label(D, x)).join(', ')}. Two of yours for one better player saves you a cut.`);
  if (others.length) text.push(`Too many hold ${others.map((x) => `${x.name} (${x.due.length})`).join(', ')}: two of theirs for one of yours saves them a cut.`);
  return ['', text.join(' ')];
}

/** "What would he cost me?", "Who pays for him?", "What could I do with them?" */
function question(D, { want, sell, with: team }) {
  const { player, pick, isPick, holderOf } = names(D);
  const search = { must: [], variants: 1, repeat: 3 };
  let title = '',
    wanted = null;
  if (team) {
    const l = D.L.teams.filter((t) => t.rosterId !== D.me && plain(t.name).includes(plain(team)));
    if (l.length !== 1) throw new Unclear(l.length ? `"${team}" fits several teams: ${l.map((t) => t.name).join(', ')}.` : `No team is called "${team}".`);
    search.partners = [l[0].rosterId];
    title = `With ${l[0].name}:`;
  }
  if (sell) {
    search.must.push(...mineOf(D, sell));
    search.repeat = 2 * EACH;
    title = `Who pays for ${sell}?`;
  }
  if (want) {
    if (isPick(want)) {
      if (!search.partners) throw new Unclear('Say from whom you want the pick: --with "team".');
      search.must.push(pick(want, search.partners[0]));
    } else {
      const x = player(want, D.L.teams.filter((t) => t.rosterId !== D.me).map((t) => t.rosterId));
      search.must.push(x);
      search.partners = [holderOf(x)];
    }
    Object.assign(search, { variants: 2 * EACH, repeat: 2 }); // several ways to pay for the same player
    wanted = search.must.at(-1);
    title = `What would ${want} cost you?`;
  }
  // One partner instead of eleven leaves time for a longer list of pieces: ideas for 59 instead of 50 of 88 wanted players, a tenth of a second more (SYNTHETIC).
  if (search.partners) Object.assign(search, { size: 22, total: 6, tries: 100, keep: 24 });
  return title ? { title, search, wanted } : null;
}

/** What else of yours has the same price, one piece and one pair, and what such a deal does. Often that is the whole answer: no deal helps both. */
function onPriceAlone(D, wanted, holder) {
  const price = (a) => D.worth(a).price,
    mine = D.offerable(D.team.get(D.me)).filter((a) => price(a) > 0),
    off = (l) => Math.abs(Math.log(sum(l, price) / price(wanted))),
    close = (sets) => sets.sort((a, b) => off(a) - off(b)).filter((l) => off(l) < 0.15)[0];
  const one = close(mine.map((a) => [a])),
    two = close(mine.flatMap((a, i) => mine.slice(i + 1).map((b) => [a, b])).filter((l) => !one || !l.includes(one[0])));
  const points = (e) => `${signed(e.utility.lineupPerWeek * (e.utility.lineupPerWeek >= 0.5 ? D.params.arrives.value : 1))} points a week`,
    effect = (l) => {
      const e = D.evaluate(T.twoTeam(D.me, holder, l, [wanted]));
      return [[D.me, 'you'], [holder, 'them']].map(([id, whom]) => `${points(e[id])}${D.dynasty ? ` and ${signed(e[id].longTerm.price12, 0)} next year` : ''} for ${whom}`).join(', ');
    },
    l = [one, two].filter(Boolean).map((x) => `- ${x.map((a) => T.label(D, a)).join(' + ')}: ${effect(x)}.`);
  return l.length ? ['On price alone about:', ...l] : ['Nothing of yours has that price, not even two pieces together.'];
}
const signed = (x, digits = 1) => `${Number(x.toFixed(digits)) < 0 ? '-' : '+'}${Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;

// ---------------------------------------------------------------- players, picks and offers in words

class Unclear extends Error {}

const plain = (s) =>
  String(s)
    .normalize('NFD')
    .toLowerCase()
    .replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, '')
    .replace(/[^a-z0-9]/g, '');

/** Finds players and picks by the words somebody types. */
function names(D) {
  const teamOf = new Map(D.L.teams.flatMap((t) => t.players.map((id) => [id, t.rosterId]))),
    pickIn = (word) => {
      const a = word.match(/(20\d\d)\D+([1-9])(?:st|nd|rd|th)?/i), // "2028 1st"
        b = word.match(/([1-9])(?:st|nd|rd|th)\D+(20\d\d)/i); // "1st 2028"
      return a ? { season: Number(a[1]), round: Number(a[2]) } : b ? { season: Number(b[2]), round: Number(b[1]) } : null;
    };
  const player = (word, teams) => {
    const among = [...teamOf].filter(([, team]) => teams.includes(team)).map(([id]) => ({ id, name: D.who(id).name })),
      full = among.filter((x) => plain(x.name) === plain(word)),
      last = among.filter((x) => plain(x.name.split(' ').slice(1).join(' ')) === plain(word)),
      l = full.length ? full : last;
    const where = teams.length > 1 ? 'any of these rosters' : 'that roster';
    if (l.length !== 1) throw new Unclear(l.length ? `"${word}" is not clear: ${l.map((x) => x.name).join(', ')}.` : `Nobody called "${word}" is on ${where}.`);
    return l[0].id;
  };
  const pick = (word, holder) => {
    const { season, round } = pickIn(word),
      l = D.team.get(holder).picks.filter((p) => p.season === season && p.round === round),
      named = l.filter((p) => plain(word).includes(plain(D.team.get(p.origRosterId).name))),
      own = l.filter((p) => p.origRosterId === holder);
    const [hit] = named.length ? named : own.length ? own : l;
    if (!hit) throw new Unclear(`${D.team.get(holder).name} has no ${season} pick of round ${round}.`);
    return hit;
  };
  const isPick = (word) => Boolean(pickIn(word));
  return { player, pick, isPick, holderOf: (id) => teamOf.get(id), any: (word, holder) => (isPick(word) ? pick(word, holder) : player(word, [holder])) };
}

/** "Jon Doe, 2028 1st" from the owner's own roster. */
const mineOf = (D, text) =>
  String(text)
    .split(/\s*[,+]\s*/)
    .filter(Boolean)
    .map((w) => names(D).any(w, D.me));

/** "Jon Doe + 2028 1st for Max Roe": first what they send, then what they want from you. */
export function readOffer(D, text) {
  const [theirs, mine, ...rest] = String(text).split(/\s+for\s+/i);
  if (!mine || rest.length) throw new Unclear('Write an offer like this: "Jon Doe + 2028 1st for Max Roe".');
  const { player, isPick, holderOf, any } = names(D),
    parts = (s) => s.split(/\s*\+\s*/).filter(Boolean),
    man = parts(theirs).find((w) => !isPick(w));
  if (!man) throw new Unclear('Name at least one player they send, or it is not clear who sends the offer.');
  const partner = holderOf(player(man, D.L.teams.filter((t) => t.rosterId !== D.me).map((t) => t.rosterId)));
  const side = (s, holder) => parts(s).map((w) => any(w, holder));
  return T.twoTeam(D.me, partner, side(mine, D.me), side(theirs, partner));
}

// ---------------------------------------------------------------- from the command line

const KNOWN = ['league', 'list', 'season-list', 'offer', 'want', 'sell', 'with', 'keep', 'out'];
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
  let players = await playersOf(get, out),
    saved = true; // the list may be up to a day old: a player signed since would stop the whole league
  const listsOf = () => ({
    list: o.list && ownList(o.list, 'dynasty', players),
    seasonList: o['season-list'] && ownList(o['season-list'], 'redraft', players),
  });
  const files = [],
    asked = ['offer', 'want', 'sell', 'with'].find((k) => o[k]),
    not = [];
  for (const league of wanted) {
    const read = () => load(get, league, { userId: user.user_id, state, players, ...listsOf() });
    let app = await read();
    if (saved && app.rosters.some((r) => (r.players || []).some((id) => !players[id]))) {
      players = await playersOf(get, out, true);
      saved = false;
      app = await read();
    }
    let r;
    try {
      r = report(app, o);
    } catch (e) {
      if (!(e instanceof Unclear)) throw e;
      not.push(`${league.name}: ${e.message}`); // a question often fits only one of the leagues
      continue;
    }
    const twin = wanted.some((l) => l !== league && plain(l.name) === plain(league.name)), // two leagues can have the same name
      file = join(out, `${plain(league.name) || 'league'}${twin || !plain(league.name) ? `-${league.league_id}` : ''}${asked ? `-${asked}` : ''}.md`);
    writeFileSync(file, r.text);
    files.push({ file, league: league.name, ...r });
    log(`${league.name}: ${o.offer ? 'answered' : many(r.proposals, asked ? 'idea' : 'proposal')}, ${file}`);
  }
  if (!files.length) throw new Error(not.join('\n'));
  return files;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]))
  run(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
