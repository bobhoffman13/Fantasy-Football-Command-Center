// Runs inside a copy of the repository (see states.sh). League states that happen in real life, through all 15 screens of the app in
// Chromium: does a screen crash, stay empty or show an odd word? Everything is synthetic.
//   node states.mjs <name> [part of a state's name]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { openLab, go, settle, LEAGUES, ROOT, SCREENS, screenText } from '../platform/browser/lab.mjs';

const [name, only] = process.argv.slice(2);
const read = (p) => JSON.parse(readFileSync(`${ROOT}test/smoke/fixtures/${p}`, 'utf8'));
const [DYN, RED] = LEAGUES,
  NEW = '1100000000000000009'; // the league after its renewal
const OFF = { week: 0, leg: 0, display_week: 1, season_type: 'off', season: '2027', league_season: '2027', previous_season: '2026', season_has_scores: false };

const base = () => {
  const w = { state: read('state.json'), lists: { 2026: read('leagues-2026.json') }, parts: {} };
  for (const id of [DYN, RED]) {
    w.parts[id] = {};
    for (const f of ['rosters', 'users', 'drafts', 'traded_picks']) w.parts[id][f] = read(`league-${id}/${f}.json`);
  }
  w.league = (id) => Object.values(w.lists).flat().find((l) => l.league_id === id);
  return w;
};
const over = (w) => {
  for (const l of w.lists[2026]) l.status = 'complete';
};
// The league of the new season. A dynasty keeps its players, a redraft starts empty.
const renewed = (w, from, change = () => {}) => {
  over(w);
  Object.assign(w.state, OFF);
  const old = w.league(from),
    l = { ...structuredClone(old), league_id: NEW, previous_league_id: from, season: '2027', status: 'pre_draft', draft_id: '1100000000000000599' },
    part = structuredClone(w.parts[from]);
  delete l.settings.leg;
  delete l.settings.last_scored_leg;
  for (const r of part.rosters) {
    Object.assign(r, { league_id: NEW, settings: { wins: 0, losses: 0, ties: 0, fpts: 0 }, starters: from === RED ? null : r.starters });
    if (from === RED) r.players = null;
  }
  part.drafts = [{ ...part.drafts[0], draft_id: l.draft_id, league_id: NEW, season: '2027', status: 'pre_draft', settings: { teams: 12, rounds: 4 }, start_time: null }];
  w.lists[2027] = [l];
  w.parts[NEW] = { ...part, transactions: [], matchups: [] };
  change(w.parts[NEW], l);
};
const me = '900000000000000001';
const free = (w, id) => {
  const taken = new Set(w.parts[id].rosters.flatMap((r) => r.players || []));
  return Object.values(read('players.json')).filter((p) => p.team && ['QB', 'RB', 'WR', 'TE'].includes(p.position) && !taken.has(p.player_id)).map((p) => p.player_id);
};

const STATES = {
  'as it is': () => {},
  'a team without an owner': (w) => {
    const p = w.parts[DYN];
    p.users = p.users.filter((u) => u.user_id !== p.rosters[5].owner_id);
    p.rosters[5].owner_id = null;
  },
  'two new teams without players': (w) => {
    w.league(DYN).total_rosters = 14;
    for (const id of [13, 14]) w.parts[DYN].rosters.push({ roster_id: id, owner_id: null, co_owners: null, league_id: DYN, players: null, starters: null, reserve: null, taxi: null, metadata: null, settings: {} });
  },
  'January, the season is over': (w) => {
    over(w);
    Object.assign(w.state, { week: 18, leg: 18, display_week: 18, season_type: 'post' });
  },
  'February, nothing renewed yet': (w) => {
    over(w);
    Object.assign(w.state, OFF);
  },
  'dynasty renewed, rookie draft to come': (w) => renewed(w, DYN),
  'dynasty renewed, no draft created': (w) => renewed(w, DYN, (p) => (p.drafts = [])),
  'dynasty renewed, draft without an order': (w) => renewed(w, DYN, (p) => Object.assign(p.drafts[0], { draft_order: null, slot_to_roster_id: null })),
  'dynasty renewed, rookie draft running': (w) => renewed(w, DYN, (p, l) => (l.status = p.drafts[0].status = 'drafting')),
  'dynasty after the rookie draft, six players too many': (w) =>
    renewed(w, DYN, (p, l) => {
      l.status = 'in_season';
      p.drafts[0].status = 'complete';
      const f = free(w, DYN);
      for (const r of p.rosters) r.players = [...r.players, ...f.splice(0, 6)];
    }),
  'redraft renewed, rosters empty': (w) => renewed(w, RED),
  'preseason, no schedule yet': (w) => {
    renewed(w, DYN, (p, l) => (l.status = 'in_season'));
    Object.assign(w.state, { season_type: 'pre', week: 1, leg: 1 });
  },
  'taxi squad and injured reserve switched off': (w) => {
    Object.assign(w.league(DYN).settings, { taxi_slots: 0, reserve_slots: 0 });
    for (const r of w.parts[DYN].rosters) Object.assign(r, { taxi: r.players.slice(-2), reserve: r.players.slice(-4, -2) });
  },
  'the owner is only a co-owner': (w) => {
    const r = w.parts[DYN].rosters.find((x) => x.owner_id === me);
    Object.assign(r, { owner_id: '900000000000000099', co_owners: [me] });
  },
  'the owner has left the league': (w) => {
    w.parts[DYN].rosters.find((x) => x.owner_id === me).owner_id = '900000000000000099';
  },
  'players that are not in the player file': (w) => {
    for (const r of w.parts[DYN].rosters) r.players = [...r.players.slice(0, -2), `9${r.roster_id}77001`, `9${r.roster_id}77002`];
  },
  'odd team names, users without details': (w) => {
    w.parts[DYN].users.forEach((u, i) => Object.assign(u, { metadata: i % 3 ? { team_name: ['<b>Bold</b> & "Co"', 'A | B '.repeat(14), '🏈'][i % 3] } : null, display_name: i % 4 ? u.display_name : null }));
  },
  'settings that are missing': (w) => {
    const s = w.league(DYN).settings;
    for (const k of ['playoff_teams', 'trade_deadline', 'waiver_budget', 'num_teams', 'playoff_week_start']) delete s[k];
    w.league(DYN).metadata = null;
  },
  'no league at all': (w) => (w.lists = {}),
  'two leagues with the same name': (w) => (w.league(RED).name = w.league(DYN).name),
};

const TEXTS = `/tmp/ffcc-states/${name}`; // what every screen said, to read
mkdirSync(TEXTS, { recursive: true });
const out = { name, states: 0, visits: 0, differ: {}, findings: [] },
  usual = {};
const ODD = /.{0,40}(\bundefined\b|\bNaN\b|\[object|\bnull\b|\bInfinity\b).{0,30}/,
  BROKEN = /.{0,60}(went wrong|could not (?:load|open)|failed to|is not a function|cannot read).{0,80}/i;
for (const [state, change] of Object.entries(STATES)) {
  if (only && !state.includes(only)) continue;
  const w = base();
  change(w);
  const lab = await openLab({ leagues: 2 }),
    page = await lab.phone();
  lab.api.body = (p) => {
    const [, first, id, part] = p.split('/'),
      season = p.match(/^\/user\/\d+\/leagues\/nfl\/(\d{4})$/)?.[1];
    if (p === '/state/nfl') return JSON.stringify(w.state);
    if (season) return JSON.stringify(w.lists[season] ?? []);
    if (first === 'league' && w.parts[id]?.[part]) return JSON.stringify(w.parts[id][part]);
    if (first === 'draft' && !part) return JSON.stringify(Object.values(w.parts).flatMap((x) => x.drafts).find((d) => d.draft_id === id) ?? null);
    return null;
  };
  const league = w.lists[2027] ? NEW : DYN;
  try {
    await lab.seed(page);
    out.states++;
    if (w.lists[2027]) {
      // The app stays in the old season until the owner taps the card on Home.
      await go(page, 'home');
      writeFileSync(`${TEXTS}/${state.replace(/\W+/g, '-')}--before-the-switch.txt`, await screenText(page));
      const button = page.getByRole('button', { name: /2027/ }).first();
      if (await button.count()) await button.click();
      else out.findings.push({ state, screen: 'home', kind: 'no switch', what: 'Home offers no way into the new season' });
      await settle(page);
    }
    for (const s of SCREENS) {
      const before = lab.problems.length;
      await go(page, s, league);
      out.visits++;
      if (s === 'home' && (await page.locator('.lc-toggle').count())) {
        await page.locator('.lc-toggle').first().click(); // the plan of the league, folded at first
        await settle(page);
      }
      const text = await screenText(page),
        note = (kind, what) => out.findings.push({ state, screen: s, kind, what: what.replace(/\s+/g, ' ').slice(0, 160) });
      writeFileSync(`${TEXTS}/${state.replace(/\W+/g, '-')}--${s.replace('/', '-')}.txt`, text);
      if (state === 'as it is') usual[s] = text;
      else if (text !== usual[s]) (out.differ[state] ??= []).push(s); // proof that the state reached the screen
      for (const x of lab.problems.slice(before)) note('crash', x);
      if (text.trim().length < 25) note('empty', JSON.stringify(text));
      if (ODD.test(text)) note('odd word', text.match(ODD)[0]);
      if (BROKEN.test(text)) note('says it failed', text.match(BROKEN)[0]);
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) note('sideways', 'the page can be pushed sideways');
    }
  } catch (e) {
    out.findings.push({ state, screen: '-', kind: 'stopped', what: e.message.slice(0, 200) });
  }
  await lab.close().catch(() => {});
}
console.log(JSON.stringify(out, null, 1));
