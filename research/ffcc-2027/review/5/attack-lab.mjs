// Chair 5: false, late, half, empty and contradictory answers against j-data/ladder.mjs, sunday_check.mjs and l-architecture/{freshness,vault,phone,snapshot}.mjs.
// Everything is synthetic; no network.   node review/5/attack-lab.mjs        prints: number, what came in, what the owner sees, what he should see
import { readFileSync } from 'node:fs';
import { chooseList, sitOutState } from '../../j-data/ladder.mjs';
import { compare, slim } from '../../j-data/sunday_check.mjs';
import { chooseRanking, layoutProblem } from '../../l-architecture/freshness.mjs';
import { githubFiles, openDiary, openStore } from '../../l-architecture/vault.mjs';
import { openPhone } from '../../l-architecture/phone.mjs';
import { snapshot } from '../../l-architecture/snapshot.mjs';
import { makeWorld, memoryKv, OWNER, REPO, SCHEDULE, ZONE } from '../../l-architecture/world.mjs';

const policy = JSON.parse(readFileSync(new URL('../../l-architecture/policy.json', import.meta.url)));
const show = (n, input, sees, should) => console.log(`\n${n}. IN    ${input}\n   SEES  ${sees}\n   SHOULD ${should}`);
const T = Date.parse, H = 36e5, kick = '2026-12-27T18:00:00Z', check = '2026-12-27T16:36:00Z', now = '2026-12-27T16:40:00Z';   // 10:00, 8:36 and 8:40 in Los Angeles
const say = (s, o = {}) => { const r = sitOutState(s, { now, checkedAt: check, ...o }); return `${r.state}: "${r.text}"`; };

console.log('=== j-data/ladder.mjs, sitOutState');
show('L1', 'a starter is still "Questionable" in a load made after the lists came out', say([{ id: 'a', kickoff: kick, status: 'Questionable' }]), 'unknown: he is still questionable (26% of them do not play, A3)');
show('L2', 'Sleeper never marks a healthy player who is left out (J calls this open)', say([{ id: 'a', kickoff: kick, status: null }]), '"Sleeper names nobody as out", not "everybody plays"');
show('L3', 'one starter has no kickoff time (bye week, or missing in the schedule)', say([{ id: 'a', kickoff: kick, status: null }, { id: 'bye', kickoff: null, status: null }]), 'names the starter without a game');
show('L4', 'all starters without a kickoff time (schedule file missing)', say([{ id: 'a', kickoff: undefined, status: 'Out' }]), 'unknown. "Out" is even in the data');
show('L5', 'one Out in the noon game, a night starter not checked', say([{ id: 'a', kickoff: kick, status: 'Out' }, { id: 'b', kickoff: kick, status: null }], { checkedAt: '2026-12-26T02:00:00Z' }), 'replace a AND "the others were not checked"');
for (const st of ['Injured Reserve', 'Physically Unable to Perform', 'out', 'OUT', 'Practice Squad', 'IR-R', 'Reserve']) { const r = say([{ id: 'a', kickoff: kick, status: st }]); if (r.startsWith('clear')) show('L6', `status "${st}" (Sleeper's long form, or a changed spelling)`, r, 'an unknown word is "unknown", never "clear"'); }

console.log('\n=== j-data/ladder.mjs, chooseList');
const L = (have, o) => chooseList('weekly', have, { now: '2026-12-27T16:35:00Z', week: 16, ...o });
show('C1', "this week's file of Wednesday 7:15, PC off since then, Sunday 8:35", L({ 'pp-week': { at: '2026-12-23T15:15:00Z', week: 16 } }).label, "use it: it is this week's list. Nothing better is there");
show('C1b', 'the same with a season list', L({ 'pp-week': { at: '2026-12-23T15:15:00Z', week: 16 }, season: { at: '2026-12-23T15:15:00Z' } }).label, "this week's list with a remark, not the season list");
show('C1c', "Thursday's file of this week, Monday night game", L({ 'pp-week': { at: '2026-12-24T15:15:00Z', week: 16 } }, { now: '2026-12-28T23:00:00Z' }).label, 'use it');
show('C2', 'the file says week "16" as text (JSON made by another program)', L({ 'pp-week': { at: '2026-12-27T15:00:00Z', week: '16' } }).label, 'use it');
show('C3', 'week unknown on both sides (Sleeper silent, file without a week)', L({ 'pp-week': { at: '2026-12-27T15:00:00Z', week: null } }, { week: null }).label, 'must not say "this week"');

console.log('\n=== l-architecture/freshness.mjs');
const ctx = { now: '2026-12-27T16:35:00Z', season: 2026, week: 16, zone: ZONE };
show('F1', 'season list unchanged at the supplier for 60 days, confirmed today by the PC', chooseRanking('weekly', { season: { source: 'PP', at: '2026-10-28T15:00:00Z', checked: '2026-12-27T15:15:00Z', season: 2026 } }, ctx, policy).text, 'the age of the content: "unchanged for 60 days" (assess() and label() know it, the line that is shown does not)');
const good = ['player_id,projected_points', ...Array.from({ length: 200 }, (_, i) => `${i},${20 - i / 10}`)].join('\n');
for (const [w, f] of [['all projections 0', (l) => l.replace(/,.*/, ',0')], ['numbers of the wrong column (rank instead of points)', (l, i) => l.replace(/,.*/, `,${i}`)], ['the same player 200 times', () => '7,12.5'], ['points of another scoring, 30% higher', (l) => { const [a, b] = l.split(','); return `${a},${b * 1.3}`; }]]) {
  const bad = good.split('\n').map((l, i) => (i ? f(l, i) : l)).join('\n'); show('F2', w, `layoutProblem = ${layoutProblem(bad, { need: ['player_id', 'projected_points'], minRows: 50 })}`, 'refused, or "looks different from the last list" (compare the order with the last good list)');
}

console.log('\n=== l-architecture/phone.mjs (the prototype with its own pretend world)');
async function boot(change = {}, at = '2026-12-27T16:36:00Z', extra = {}) {
  const w = makeWorld(at), kv = memoryKv(), dev = { off: 0 }, raw = w.fetch; let tap = null;
  const fetch = async (u, i) => { const x = tap && await tap(String(u), i); return x || raw(u, i); };
  Object.assign(w, change);
  const p = openPhone({ kv, fetch, clock: () => w.now + dev.off, key: 'key-1', repo: REPO, leagues: w.leagues, owner: OWNER, policy, zone: ZONE, schedule: SCHEDULE, ...extra });
  await w.pcRun(); return { w, kv, p, dev, tap: (f) => { tap = f; }, raw };
}
const json = (b, s = 200) => new Response(JSON.stringify(b), { status: s });
{ // half answer
  const { w, p, tap, raw } = await boot({}, '2026-12-27T15:00:00Z'); await p.refresh(); w.now = T('2026-12-27T16:36:00Z');
  const mine = new Set(w.leagues.flatMap((l) => l.starters));
  tap(async (u) => { if (!u.endsWith('/players/nfl')) return null; const all = await (await raw(u)).json(); return json(Object.fromEntries(Object.entries(all).filter(([id]) => !mine.has(id) || id === [...mine][0]).slice(0, 200))); });
  const problems = await p.refresh(), s = await p.screen();
  show('P1', `half player list (200 names, ${mine.size - 1} of ${mine.size} starters missing, one of them has just been ruled out)`, `problems: ${JSON.stringify(problems)}; ${s.status.at(-1)}; advice names the ruled-out man: ${s.decisions.some((d) => d.do.instead.includes(w.scratched.name))}`, '"your starters are missing in Sleeper\'s answer: not checked", and the last good copy stays');
}
{ // stale content
  const { w, p, tap, raw } = await boot({}, '2026-12-27T15:00:00Z'); await p.refresh(); const early = await (await raw('https://api.sleeper.app/v1/players/nfl')).text(); w.now = T('2026-12-27T16:36:00Z');
  tap(async (u) => (u.endsWith('/players/nfl') ? new Response(early) : null)); await p.refresh(); const s = await p.screen();
  show('P2', 'Sleeper answers at 8:36 with its list of 7:00 (a cache in between, or it is simply slow); the starter is Questionable there and out in truth', s.status.at(-1), 'unknown: no player in the whole list has news younger than the inactive lists');
}
{ // empty slot
  const { w, p } = await boot(); w.leagues[0].starters[2] = '0'; await p.refresh(); const s = await p.screen();
  show('P3', "an empty starting slot in Sleeper ('0')", s.status.filter((x) => x.startsWith('starters')).join(' ') + ` | decisions: ${s.decisions.map((d) => `${d.league} ${d.do.take.length} in, ${d.do.instead.length} out`)}`, 'names the empty slot in the line about the starters');
}
{ // second look
  const { w, p } = await boot({}, '2026-12-27T20:00:00Z'); await p.refresh(); const s = await p.screen();
  show('P4', 'Sunday 12:00 in Los Angeles, the second look that the report recommends; half of the starters play at 1:05 or later', s.status.at(-1), 'the starters of the late games are checked (the prototype knows one kickoff a week)');
}
{ // no kickoff for this week
  const { p } = await boot({}, undefined, { schedule: {} }); await p.refresh(); let t; try { const s = await p.screen(); t = `${s.status.length} status lines, none about the starters`; } catch (e) { t = `the whole screen fails: ${e.name}: ${e.message}`; }
  show('P5', 'kickoff times of this week are missing', t, '"kickoff times unknown, look in Sleeper", advice stays');
}
{ // time server silent, clock ahead
  const { w, p, dev, tap } = await boot({}, '2026-12-27T14:40:00Z'); dev.off = 2 * H; tap(async (u) => { if (u.startsWith('https://app.example')) throw new TypeError('Failed to fetch'); return null; });
  const problems = await p.refresh(), s = await p.screen();
  show('P6', 'real time 6:40, the clock of the phone two hours ahead, only the web server of the app does not answer', `problems: ${JSON.stringify(problems)}; ${s.status.at(-1)}`, 'unknown: "the time could not be checked". (Report, capability table: no false "checked" with a clock two hours ahead)');
}
{ // roster shrinks, twice
  const { w, p, tap, kv } = await boot(); await p.refresh(); const l = w.leagues[0], one = json([{ roster_id: 1, owner_id: OWNER, players: l.players.slice(0, 1), starters: l.starters.slice(0, 1) }]);
  tap(async (u) => (u.includes('/league/L1/rosters') ? one.clone() : null)); const a = await p.refresh(); await p.refresh(); const s = await p.screen(), n = (k) => JSON.parse(kv.m.get(k).text).players.length;
  show('P7', `Sleeper sends one player instead of ${l.players.length}, twice`, `problems: ${JSON.stringify(a)}; saved rosters now hold ${n('roster/L1#0')} and ${n('roster/L1#1')} players; lines about it: ${s.refused.length + s.problems.length}`, 'a roster that loses most of its players is suspicious: keep the last good copy and say so');
}
{ // manifest date
  const { w, p } = await boot(); const m = JSON.parse(w.repo.get('manifest.json')); m.files['season.csv'].savedAt = '2026-10-28T15:00:00Z'; delete m.files['weekly.csv']; w.repo.set('manifest.json', JSON.stringify(m)); await p.refresh(); const s = await p.screen();
  show('P8', 'the PC delivered something else today, its season list is 60 days old (one updatedAt for all files)', s.status[0], 'the date of this file');
}
{ // projections nonsense
  const { w, p } = await boot(); w.ownCsv = () => ['player_id,player,projected_points', ...w.players.map((x, i) => `${x.id},${x.name},${i}`)].join('\n'); await w.pcRun(); const problems = await p.refresh(), s = await p.screen();
  show('P9', 'the column "projected_points" suddenly holds the row number', `problems: ${JSON.stringify(problems)}; ${s.inputs[0].verdict}; ${s.decisions[0]?.confidence} confidence: ${s.says[0]?.slice(0, 230)}`, 'refused: the order has nothing to do with the last list or the season list');
}

console.log('\n=== l-architecture/vault.mjs and snapshot.mjs');
{
  const files = githubFiles({ repo: REPO, key: 'k', fetch: async () => json({ message: 'Invalid request. Something else is wrong.' }, 422), wait: async () => {} }), kv = memoryKv(), d = openDiary(kv, {}); await d.add('decisions', 'trade-1', 'my reason'); const r = await d.flush(files);
  show('V1', 'GitHub refuses a note with 422 for another reason than "already there"', `${JSON.stringify(r)}; state of the note: ${(await d.list())[0].state}`, 'waiting, or read it back before it counts as sent');
  const odd = githubFiles({ repo: REPO, key: 'github_pat_\u200bABC', fetch: async (u, i) => { new Headers(i.headers); return json({}); }, wait: async () => {} }); let e; try { await odd.read('x'); } catch (x) { e = x.message; }
  show('V2', 'the pasted key holds an invisible character', e, '"this is not a GitHub key", not a connection problem');
  let t = 1000; const s = openStore(memoryKv(), { now: () => t++ }); await s.save('x', { at: 'newer answer' }); await s.save('x', { at: 'older answer that arrived late' }); show('V3', 'two refreshes overlap, the older answer arrives last', JSON.stringify((await s.load('x')).value), 'the newer answer');
  const saved = {}, r2 = await snapshot({ userId: 'u', save: (f, v) => { saved[f] = v; }, get: async (src, path) => (path === '/state/nfl' ? { season: '2026', week: 16 } : path.startsWith('/user/') ? [{ league_id: 'L', settings: { type: 2 }, roster_positions: ['QB'], total_rosters: 12 }] : path.endsWith('/rosters') ? [{ roster_id: 1, players: ['1'] }] : path.endsWith('/traded_picks') ? null : Array.from({ length: 150 }, () => ({ player: {}, value: undefined }))) });
  show('S1', 'history job: 1 of 12 rosters, traded picks null, prices without a value field', `failed: ${JSON.stringify(r2.failed)}; saved ${r2.saved}; rosters ${Object.entries(saved).find(([f]) => f.endsWith('rosters.json'))[1].length} of 12; picks ${JSON.stringify(Object.entries(saved).find(([f]) => f.endsWith('traded-picks.json'))[1])}; first price ${JSON.stringify(Object.entries(saved).find(([f]) => f.includes('prices'))[1][0])}`, 'three failures in status.json');
}

console.log('\n=== j-data/sunday_check.mjs');
{
  const at = (t) => T(`2026-12-27T${t}Z`), row = (id, st) => [id, null, 'Active', st, null], ids = Array.from({ length: 20 }, (_, i) => `p${i}`);
  const snaps = [{ at: at('16:34:00'), rows: ids.map((id, i) => row(id, i < 19 ? 'Out' : 'Questionable')) }];
  show('J1', '19 of 20 absent players were ruled out on Friday, the only late one is never marked', JSON.stringify(compare(snaps, ids.map((id) => ({ id, kickoff: at('18:00:00') })))), 'no pass: only players who were NOT out before Sunday say anything about Sunday');
  const late = [{ at: at('18:30:00'), rows: ids.map((id) => row(id, 'Out')) }];
  process.env.TZ = 'America/Los_Angeles'; const wall = +new Date('2026-12-27 13:00');
  show('J2', "kickoff copied from nflverse's schedule (\"13:00\", New York) and read on a PC in Los Angeles; the list changed half an hour AFTER kickoff", JSON.stringify(compare(late, ids.map((id) => ({ id, kickoff: wall })))), 'no pass, or a refusal of times without a zone');
  show('J3', "Sleeper's long status of a player on injured reserve", `slim keeps "${slim({ a: { active: true, position: 'RB', player_id: 'a', status: 'Injured Reserve', injury_status: null } })[0][2]}", marked as out: ${compare([{ at: at('16:34:00'), rows: [['a', null, 'Injured Reserve', null, null]] }], [{ id: 'a', kickoff: at('18:00:00') }]).never === 0}`, 'counts as out');
}
