// Runs the app's REAL view modules in plain Node: a tiny DOM, a fake clock and canned API
// answers. Nothing from the app is copied or changed; everything is imported read-only.
// Synthetic players, teams and managers only.

const APP = new URL('../../../../js/', import.meta.url).href;
export const app = (path) => import(APP + path);

// --- the smallest DOM the views need -------------------------------------------------
class FakeNode {
  constructor() { this.childNodes = []; this.parentNode = null; }
  get firstChild() { return this.childNodes[0] || null; }
  get isConnected() { for (let n = this; n; n = n.parentNode) if (n === document.body) return true; return false; }
  hasChildNodes() { return this.childNodes.length > 0; }
  appendChild(c) { c.parentNode?.removeChild(c); c.parentNode = this; this.childNodes.push(c); return c; }
  append(...cs) { for (const c of cs) this.appendChild(c instanceof FakeNode ? c : new FakeText(String(c))); }
  removeChild(c) { const i = this.childNodes.indexOf(c); if (i >= 0) this.childNodes.splice(i, 1); c.parentNode = null; return c; }
  remove() { this.parentNode?.removeChild(this); }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(v) { this.childNodes = []; if (v !== '') this.appendChild(new FakeText(String(v))); }
}
class FakeText extends FakeNode {
  constructor(t) { super(); this.data = t; }
  get textContent() { return this.data; }
}
class FakeElement extends FakeNode {
  constructor(tag) {
    super();
    this.tagName = tag.toUpperCase(); this.className = ''; this.attributes = {}; this.listeners = {};
    this.style = {}; this.dataset = {}; this.scrollTop = 0;
    Object.assign(this, { value: '', checked: false, disabled: false, selected: false, title: '', type: '', placeholder: '', href: '' });
    const el = this;
    this.classList = {
      add: (c) => { if (!el.className.split(' ').includes(c)) el.className = `${el.className} ${c}`.trim(); },
      remove: (c) => { el.className = el.className.split(' ').filter((x) => x !== c).join(' '); },
      toggle: (c, on) => ((on ?? !el.className.split(' ').includes(c)) ? el.classList.add(c) : el.classList.remove(c)),
      contains: (c) => el.className.split(' ').includes(c),
    };
  }
  setAttribute(k, v) { this.attributes[k] = String(v); }
  getAttribute(k) { return this.attributes[k] ?? null; }
  addEventListener(t, fn) { (this.listeners[t] ||= []).push(fn); }
  dispatch(t, extra = {}) { const e = { target: this, preventDefault() {}, stopPropagation() {}, ...extra }; return Promise.all((this.listeners[t] || []).map((fn) => fn(e))); }
  click() { return this.dispatch('click'); }
  matches(sel) { return sel.startsWith('.') ? sel.slice(1).split('.').every((c) => this.className.split(' ').includes(c)) : this.tagName === sel.toUpperCase(); }
  querySelectorAll(sel) { const out = []; const walk = (n) => { for (const c of n.childNodes) { if (c instanceof FakeElement) { if (c.matches(sel)) out.push(c); walk(c); } } }; walk(this); return out; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}

const body = new FakeElement('body');
globalThis.Node = FakeNode;
globalThis.document = {
  body, visibilityState: 'visible',
  createElement: (t) => new FakeElement(t), createTextNode: (t) => new FakeText(t),
  getElementById: () => null, querySelector: (s) => body.querySelector(s), addEventListener() {},
};
globalThis.window = globalThis;
globalThis.location = { hash: '#/home' };
globalThis.requestAnimationFrame = (fn) => { fn(); return 0; };

// Toasts and polling would keep Node alive: never let an app timer hold the process.
const realSetTimeout = globalThis.setTimeout, realSetInterval = globalThis.setInterval;
globalThis.setTimeout = (fn, ms, ...a) => { const t = realSetTimeout(fn, ms, ...a); if (ms > 50) t.unref?.(); return t; };
export const intervals = [];
globalThis.setInterval = (fn, ms, ...a) => { intervals.push({ fn, ms }); const t = realSetInterval(() => {}, 1 << 30); t.unref?.(); return t; };

// --- a clock the tests can move, so the app's 5-minute and 6-hour caches can expire -----
const realNow = Date.now.bind(Date);
let offset = 0;
Date.now = () => realNow() + offset;
export const advance = (ms) => { offset += ms; };

// --- canned API --------------------------------------------------------------------------
export const calls = [];
let routes = [];
globalThis.fetch = async (url) => {
  const u = String(url);
  calls.push(u);
  for (const [re, data] of routes) {
    const m = u.match(re);
    if (!m) continue;
    const v = typeof data === 'function' ? await data(...m.slice(1)) : data;
    if (v === undefined) break;
    return { ok: true, status: 200, json: async () => structuredClone(v), text: async () => (typeof v === 'string' ? v : JSON.stringify(v)) };
  }
  return { ok: false, status: 404, json: async () => null, text: async () => '' };
};

export const ME = 'me';
let worldNo = 0;

// One world = one league as Sleeper would describe it, plus rankings and public values.
// rosters: [{ owner, players, starters, taxi, reserve, wins, losses, ... }] (first one is mine by default)
// rankings: [{ rank, name, pos, team, lifetimeValue, lifetimeValueChange }] | null
// weekly:   [{ name, pos, team, proj, rec, opponent }] | null (weeklyWeek = the week in the file)
// market:   { playerId: value } | null
export async function setWorld({
  league = {}, isDynasty = true, setLeagueType = true, rosters, players, rankings = null, profileType = 'dynasty',
  weekly = null, weeklyWeek = 10, assignWeeklyExplicitly = false, market = null, trend = {}, nfl = {}, drafts = null, draft = null,
  picks = [], draftTraded = [], leagueTraded = [], matchups = {}, settings = {}, extraRoutes = [],
}) {
  worldNo++;
  while (body.firstChild) body.removeChild(body.firstChild); // the previous test's screen must not react to this one
  advance(25 * 3600e3); // expire every cache in the app
  const store = await app('store.js');
  const { clearLookupCache } = await app('lib/players.js');
  const sleeper = await app('api/sleeper.js');
  await store.clearAllData();
  clearLookupCache();
  sleeper.clearMemCache();
  const leagueId = league.league_id || String(900000000000000000n + BigInt(worldNo));
  const L = {
    league_id: leagueId, name: `World ${worldNo}`, season: '2027', total_rosters: rosters.length,
    roster_positions: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'BN', 'BN', 'BN'],
    scoring_settings: { rec: 0.5, pass_td: 4 }, previous_league_id: null, draft_id: draft?.draft_id || null, ...league,
    settings: { playoff_teams: 6, playoff_week_start: 15, type: isDynasty ? 2 : 0, reserve_slots: 2, taxi_slots: 3, start_week: 1, ...(league.settings || {}) },
  };
  const R = rosters.map((r, i) => ({
    roster_id: i + 1, owner_id: r.owner ?? (i === 0 ? ME : `u${i + 1}`), players: r.players, starters: r.starters || [],
    taxi: r.taxi || null, reserve: r.reserve || null,
    settings: { wins: r.wins ?? 0, losses: r.losses ?? 0, ties: r.ties ?? 0, fpts: r.fpts ?? 0, fpts_decimal: 0, waiver_budget_used: 0, ...(r.settings || {}) },
  }));
  const users = R.map((r, i) => ({ user_id: r.owner_id, display_name: `Manager ${i + 1}`, metadata: {} }));
  const state = { season: '2027', season_type: 'regular', display_week: 10, week: 10, ...nfl };
  routes = [
    ...extraRoutes,
    [/\/state\/nfl$/, state],
    [/\/players\/nfl$/, players],
    [/\/league\/(\d+)\/rosters$/, () => R],
    [/\/league\/(\d+)\/users$/, users],
    [/\/league\/(\d+)\/matchups\/(\d+)$/, (id, w) => matchups[w] || []],
    [/\/league\/(\d+)\/drafts$/, drafts || (draft ? [draft] : [])],
    [/\/league\/(\d+)\/traded_picks$/, () => leagueTraded],
    [/\/draft\/(\w+)\/picks$/, () => (typeof picks === 'function' ? picks() : picks)],
    [/\/draft\/(\w+)\/traded_picks$/, () => draftTraded],
    [/\/draft\/(\w+)$/, () => (typeof draft === 'function' ? draft() : draft)],
    [/api\.fantasycalc\.com/, market
      ? Object.entries(market).map(([id, value], i) => ({ player: { sleeperId: id }, value, overallRank: i + 1, positionRank: null, trend30Day: trend[id] || 0 }))
      : undefined],
  ];
  store.setSettings({ userId: ME, username: 'tester', season: '2027', riskMode: 'warn', globalLeagueId: leagueId, ...settings });
  store.setSession({ leagues: [L], nflState: state, rollover: null });
  if (setLeagueType) store.updateMap('leagueTypes', leagueId, isDynasty ? 'dynasty' : 'redraft');
  if (rankings) {
    const p = await store.addProfile({ name: `Ranks ${worldNo}`, type: profileType, rows: rankings });
    store.updateMap('assignments', leagueId, p.id);
  }
  if (weekly) {
    const set = await store.addWeeklySet({ name: 'Half PPR', file: { label: 'ALL', rows: weekly, week: weeklyWeek } });
    if (assignWeeklyExplicitly) store.updateMap('weeklyAssignments', leagueId, set.id);
  }
  await sleeper.getPlayers({ force: true });
  return { leagueId, league: L, rosters: R, store };
}

// Render a view module's render() and wait until its loading blocks are gone.
export async function renderView(path, sub) {
  const view = await app(`views/${path}.js`);
  const host = new FakeElement('main');
  host.className = 'app-content';
  while (body.firstChild) body.removeChild(body.firstChild); // really detach the previous screen
  body.appendChild(host);
  const cleanup = view.render(host, sub);
  await settle(host);
  return { host, cleanup, text: () => host.textContent };
}
export async function settle(host) {
  for (let i = 0; i < 400; i++) {
    await new Promise((r) => realSetTimeout(r, i < 20 ? 0 : 5));
    if (i > 3 && !host.querySelector('.loading')) return;
  }
  throw new Error('view never finished loading');
}

// Start the whole app (js/main.js) the way a page load does; module state like the store survives, as saved settings would.
let boots = 0;
globalThis.addEventListener ||= () => {};
export async function bootApp() {
  advance(3600e3);
  while (body.firstChild) body.removeChild(body.firstChild);
  const root = new FakeElement('div');
  body.appendChild(root);
  document.getElementById = (id) => (id === 'app' ? root : null);
  location.hash = '#/home';
  await import(`${APP}main.js?boot=${++boots}`);
  for (let i = 0; i < 60; i++) await new Promise((r) => realSetTimeout(r, 3)); // boot() and the new-season check are not awaitable
  await settle(root);
  return root;
}

// Home: open the league card and return the action plan exactly as displayed.
export async function homePlan() {
  const v = await renderView('home');
  await v.host.querySelector('.lc-toggle').click();
  await settle(v.host);
  const rows = v.host.querySelectorAll('.plan-action').map((r) => ({
    title: r.querySelector('.plan-title').textContent, detail: r.querySelector('.plan-detail').textContent,
    why: r.querySelectorAll('.plan-why-row').map((w) => w.textContent),
  }));
  return { ...v, rows, posture: v.host.querySelector('.plan-posture')?.textContent || '', titles: rows.map((r) => r.title) };
}

// --- synthetic people -----------------------------------------------------------------------
const FIRST = ['Tavo', 'Jorell', 'Kesh', 'Dray', 'Marlo', 'Quade', 'Ronan', 'Silas', 'Bram', 'Ovie', 'Lior', 'Nico', 'Ellis', 'Rook', 'Amari', 'Jules', 'Brix', 'Orin', 'Pax', 'Remy'];
const LAST = ['Okonrae', 'Vandermeel', 'Castellory', 'Tolliverson', 'Pemberwick', 'Dunmarrow', 'Fenwicke', 'Galbreathe', 'Iverdale', 'Jessamine', 'Kettleburn', 'Northrupe', 'Oyelarin', 'Pellegrave', 'Quillfeather', 'Ravensholt', 'Thackerley', 'Umberfield', 'Wintersmere', 'Yarborne'];
export const personName = (i) => `${FIRST[i % 20]} ${LAST[Math.floor(i / 20) % 20]}${i >= 400 ? ` ${['Aa', 'Bb', 'Cc'][Math.floor(i / 400)]}` : ''}`;
// Sleeper-shaped player object. No bye_week on purpose: the real payload has none (see results/sleeper_payload_facts.json).
export const person = (id, name, pos, extra = {}) => ({
  player_id: id, full_name: name, first_name: name.split(' ')[0], last_name: name.split(' ').slice(1).join(' '),
  position: pos, fantasy_positions: [pos], team: 'KC', active: true, status: 'Active', injury_status: null, age: 26, years_exp: 4,
  depth_chart_order: 1, depth_chart_position: pos, ...extra,
});

// A plain 12-team league: QB RB2 WR2 TE FLEX + 3 bench, everyone healthy, every lineup already optimal.
// Rank order = value order. add() puts one more player in the universe (not on a roster) and returns his id.
// Roster index: 0 QB1, 1 RB1, 2 WR1, 3 RB2, 4 WR2, 5 TE1, 6 RB3 (FLEX), 7 WR3 (bench), 8 QB2 (bench), 9 WR4 (bench).
export function leagueWorld({ teams = 12, lv = true } = {}) {
  const players = {}, rankings = [], rosters = [];
  let i = 0;
  const add = (pos, { rank = null, lifetimeValue, ranked = true, ...extra } = {}) => {
    const id = String(1000 + i), name = personName(i);
    players[id] = person(id, name, pos, extra);
    if (ranked) rankings.push({ rank: rank ?? i + 1, name, pos, team: 'KC', score: null, lifetimeValue: lifetimeValue !== undefined ? lifetimeValue : lv ? Math.round(9000 * Math.exp(-i / 60)) : null, lifetimeValueChange: null });
    i++;
    return id;
  };
  for (let t = 0; t < teams; t++) rosters.push({ players: [], starters: [], wins: 5, losses: 4, fpts: 1000 - t });
  for (const pos of ['QB', 'RB', 'WR', 'RB', 'WR', 'TE', 'RB', 'WR', 'QB', 'WR']) for (const r of rosters) r.players.push(add(pos));
  for (const r of rosters) { const p = r.players; r.starters = [p[0], p[1], p[3], p[2], p[4], p[5], p[6]]; }
  const w = { players, rankings, rosters, add, me: rosters[0], nameOf: (id) => players[id].full_name };
  w.unrank = (id) => { w.rankings.splice(w.rankings.findIndex((r) => r.name === players[id].full_name), 1); };
  // This week's half-PPR projections in the same order as the ranks; { playerId: proj | null } overrides (null = not in the file).
  w.weeklyFile = (over = {}) => Object.values(players).map((p, k) => ({ name: p.full_name, pos: p.position, team: 'KC', rec: null, opponent: 'DEN', proj: p.player_id in over ? over[p.player_id] : Math.round((22 - k * 0.12) * 10) / 10 })).filter((r) => r.proj != null);
  return w;
}
export const NO_MOVES = /No clear moves right now\. That usually means your lineup is optimal/;
