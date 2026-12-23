// Costs, upkeep and the four options side by side. Writes results/costs.json and results/options.json.
//   node research/ffcc-2027/l-architecture/costs.mjs
import { writeFileSync } from 'node:fs';
import { cost, PRICES } from './budget.mjs';
const WEEKS = 52.18 / 12, r2 = (x) => Math.round(x * 100) / 100, r3 = (x) => Math.round(x * 1000) / 1000;

// ---- language models. Amounts of text are ASSUMED, prices are from the provider's page (opened 2026-12-23).
// Sonnet and Opus cannot switch their thinking off and it is billed as output: three times the visible text is ASSUMED.
const jobs = [
  { id: 'read news pages', say: '60 pages a week from a fixed list, 2,500 tokens each', n: 60 * WEEKS, input: 3000, output: 150 },
  { id: 'reword explanations', say: '40 a week', n: 40 * WEEKS, input: 800, output: 200 },
  { id: 'draft trade messages', say: '20 a month', n: 20, input: 1000, output: 250 },
  { id: 'conversation inside the app', say: '100 questions a month, each with the whole briefing', n: 100, input: 8000, output: 500 },
  { id: 'web search for every starter on Sunday', say: '45 searches a Sunday, 8,000 tokens of results each', n: 45 * WEEKS, input: 8000, output: 150, searches: 1 },
  { id: 'an agent that goes through five leagues every day', say: '10 steps per league and day, 30,000 tokens each, nine tenths from the cache', n: 30 * 5 * 10, cacheRead: 27000, cacheWrite: 3000, output: 500 },
];
const thinks = { 'claude-haiku-5-5': 1, 'claude-sonnet-5-6': 3, 'claude-opus-5-6': 3 };
const llm = Object.fromEntries(jobs.map(({ id, say, n, ...use }) => [id, { assumed: say, usdPerMonth: Object.fromEntries(Object.keys(PRICES.models).map((m) => [m, r3(n * cost(m, { ...use, output: use.output * thinks[m] }))])) }]));

// ---- parts. Hours a year are ASSUMED: my estimate, nobody has measured them.
const parts = {
  app: { say: 'static app on GitHub Pages', hours: 4, usd: 0, why: 'check before the season, changes at Sleeper' },
  file: { say: 'monthly backup file by hand', hours: 1, usd: 0, why: 'twelve times five minutes' },
  repo: { say: 'private GitHub repositories, two keys on the phone', hours: 1, usd: 0, why: 'new keys once a year, one restore test' },
  pc: { say: 'home PC that fetches the ranking files', hours: 6, usd: 0, why: 'sign-in expired, page changed, updates, power cuts. Electricity not counted: a PC that runs all day only for this costs about 5 to 10 dollars a month (50 W, ASSUMED)' },
  job: { say: 'one free scheduled job a day in the private repository', hours: 1.5, usd: 0, why: 'a failed run now and then, one version change a year. 30 runs x 2 minutes = 60 of 2,000 free minutes a month' },
  backend: { say: 'small backend with a database', hours: 12, usd: 0, why: 'access rules, keys, backups, changes by the provider, waking it up. $0 only while the free plan is enough; Supabase Pro starts at $25 a month' },
};
const options = {
  'a: app and phone': ['app', 'file'],
  'b: a + home PC': ['app', 'repo', 'pc'],
  'c: a + private repositories + one free daily job (recommended)': ['app', 'repo', 'job'],
  'c + home PC': ['app', 'repo', 'job', 'pc'],
  'd: small backend': ['app', 'backend'],
};

// ---- which functions survive which failure? A model of dependencies read from the code, not a measurement.
// Every function lists its ways, best first. A way works if all it needs is there. "hand" = works, but the owner has to do something.
const ways = (o) => ({
  'see the last line-ups': [['phone']],
  'Sleeper replaces an absent starter itself (AutoSub, set on Saturday)': [['sleeper']],
  'check the starters after the inactive lists': [['phone', 'net', 'sleeper']],
  "this week's PlayerProfiler list": [...(o.includes('pc') ? [['phone', 'net', 'github', 'key', 'pc', 'pp']] : []), ['phone', 'net', 'pp', 'hand']],
  'season list as a substitute, up to ten days old': [['phone']],
  'trades, picks and draft advice from saved data': [['phone']],
  'alarm on Sunday morning': [['phone']],
  'history is saved while the app is closed': [...(o.includes('job') ? [['github', 'sleeper', 'quota']] : []), ...(o.includes('backend') ? [['backend', 'sleeper', 'quota']] : []), ...(o.includes('pc') && !o.includes('job') ? [['pc', 'sleeper', 'github']] : [])],
  'new notes reach a safe place': [...(o.includes('repo') ? [['phone', 'net', 'github', 'key']] : []), ...(o.includes('backend') ? [['phone', 'net', 'backend', 'key', 'quota']] : []), ['phone', 'hand']],
});
const drills = { 'PC off for a week': ['pc'], 'no internet at kick-off': ['net'], 'Sleeper gone': ['sleeper'], 'PlayerProfiler gone or changed': ['pp'], 'key expired': ['key'], 'free quota used up': ['quota'], 'GitHub gone': ['github'], 'phone lost': ['phone'] };
const matrix = Object.fromEntries(Object.entries(options).map(([name, o]) => [name, {
  upkeepHoursPerYear: o.reduce((s, p) => s + parts[p].hours, 0), usdPerMonth: o.reduce((s, p) => s + parts[p].usd, 0), parts: o.map((p) => parts[p].say),
  normally: Object.fromEntries(Object.entries(ways(o)).map(([f, w]) => [f, state(w, [])])),
  drills: Object.fromEntries(Object.entries(drills).map(([d, dead]) => [d, Object.fromEntries(Object.entries(ways(o)).map(([f, w]) => [f, state(w, dead)]).filter(([f, s]) => s !== state(ways(o)[f], [])))])),
}]));
function state(w, dead) { const ok = w.filter((x) => !x.some((p) => dead.includes(p))); return ok.some((x) => !x.includes('hand')) ? 'works' : ok.length ? 'by hand' : 'lost'; }

const source = (url, seen) => ({ url, seen });
writeFileSync(new URL('./results/costs.json', import.meta.url), JSON.stringify({
  _meta: { label: 'prices REAL (page opened), amounts of text and hours ASSUMED', opened: PRICES.checked, prices: source('https://platform.claude.com/docs/en/about-claude/pricing', 'opened'), weeksPerMonth: r2(WEEKS), thinkingFactor: thinks },
  usdPerMillionTokens: PRICES.models, webSearchUsdPer1000: PRICES.searchPer1000, llm,
  waitingJob: { say: 'a job that starts four to six hours early every Sunday and waits for the final list', minutesPerMonth: [240, 360].map((m) => Math.round(m * WEEKS)), freeMinutes: 2000 }, parts }, null, 1) + '\n');
writeFileSync(new URL('./results/options.json', import.meta.url), JSON.stringify({ _meta: { label: 'ASSUMED: dependencies read from the code, hours estimated' }, options: matrix }, null, 1) + '\n');
for (const [k, v] of Object.entries(llm)) console.log(k.padEnd(52), Object.values(v.usdPerMonth).map((x) => String(x).padStart(8)).join(' '));
for (const [k, v] of Object.entries(matrix)) { console.log(`\n${k}: ${v.upkeepHoursPerYear} h a year, $${v.usdPerMonth}; normally not automatic:`, Object.entries(v.normally).filter((x) => x[1] !== 'works').map((x) => x.join(': ')).join(' | ') || 'nothing'); for (const [d, s] of Object.entries(v.drills)) if (Object.keys(s).length) console.log('  ', d.padEnd(36), Object.entries(s).map(([f, x]) => `${f}: ${x}`).join(' | ')); }
