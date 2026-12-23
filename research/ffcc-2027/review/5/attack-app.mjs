// Chair 5: the REPAIRED app (both patches, on a throwaway copy) in Chromium against pretend servers that lie. Synthetic, nothing leaves this computer.
//   node review/5/attack-app.mjs [commit, default HEAD]      about a minute and a half; WORKTREE=1 takes the patches on disk; SCENES=1,5 picks scenes
import { execFileSync, execSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
const repo = execFileSync('git', ['-C', new URL('.', import.meta.url).pathname, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim(), rev = process.argv[2] || 'HEAD';
const copy = mkdtempSync(join(tmpdir(), 'ffcc-chair5-')), A = 'research/ffcc-2027/a-audit';
execSync(`git -C ${repo} archive ${rev} index.html js css sw.js test icons app.webmanifest package.json ${A} | tar -x -C ${copy}`);
if (process.env.WORKTREE) for (const p of ['repairs', 'offline']) execFileSync('cp', [join(repo, A, 'combined', `${p}.patch`), join(copy, A, 'combined')]);
for (const p of ['repairs', 'offline']) execFileSync('git', ['apply', '-p1', join(copy, A, 'combined', `${p}.patch`)], { cwd: copy, env: { ...process.env, GIT_CEILING_DIRECTORIES: copy } });
const { openLab, settle, go, LEAGUES, screenText } = await import(join(copy, A, 'platform/browser/lab.mjs'));
const fix = (f) => readFileSync(join(copy, 'test/smoke/fixtures', f), 'utf8'), players = JSON.parse(fix('players.json')), fc = JSON.parse(fix('fantasycalc.json'));
const plan = async (page) => { await go(page, 'home'); const t = page.locator('.lc-toggle').first(); if (!(await t.count())) return ['(no league card) ' + (await screenText(page)).split('\n').filter(Boolean).slice(0, 6).join(' | ')]; if (!(await page.locator('.lc-plan').first().isVisible().catch(() => false))) await t.click(); await settle(page); return (await page.locator('.lc-plan').first().innerText()).split('\n').map((x) => x.trim()).filter((x) => x.length > 3); };
const refresh = async (page) => { await page.locator('.plan-refresh').first().click(); await settle(page); };
const heads = (l) => l.filter((x) => /^(Start|Sell|Buy|Upgrade|Move|Put|Fill|Load|Your weekly|Add|Pick|Target|Trade|Drop|Claim|Stash)/.test(x) && !/^Your weekly projections/.test(x)).slice(0, 6), foot = (l) => l.filter((x) => /Based on|unavailable|Updated/.test(x));
async function scene(title, { api = () => null, at = '2026-12-20T15:00:00Z', auto = false, weekly = true, run }) {
  const lab = await openLab({ leagues: 2 }), page = await lab.phone();
  try { await page.clock.install({ time: new Date(at) }); await lab.seed(page, { auto, weekly }); console.log(`\n### ${title}`); await run({ lab, page, lie: (f) => { lab.api.body = f; } }); if (lab.problems.length) console.log('  page errors:', [...new Set(lab.problems)].slice(0, 3)); } catch (e) { console.log('  scene failed:', e.message.split('\n')[0]); }
  await lab.close().catch(() => {});
}
const later = (page, t) => page.clock.fastForward(t);
const only = (process.env.SCENES || '').split(',').filter(Boolean), want = (n) => !only.length || only.includes(n);

const finder = async (page) => { await go(page, 'leagues/tradefinder', LEAGUES[0]); return (await screenText(page)).split('\n').map((x) => x.trim()).filter(Boolean).slice(4).join(' | ').slice(0, 1500); };
if (want('0')) await scene('0 normal, for comparison', { run: async ({ page }) => { const p = await plan(page); console.log('  ', heads(p), '\n  ', foot(p)); console.log('   Trade Finder:', await finder(page)); } });
if (want('1')) await scene('1 Sleeper answers the player list with {} (status 200) on Refresh; then it works again', { run: async ({ page, lie }) => {
  await plan(page); await later(page, '00:20:00'); lie((p) => (p === '/players/nfl' ? '{}' : null)); await refresh(page); let p = await plan(page); console.log('   after Refresh   ', heads(p), foot(p));
  lie(() => null); await later(page, '00:05:00'); await page.reload(); await settle(page); p = await plan(page); console.log('   Sleeper works again, app closed and opened 5 minutes later', heads(p), foot(p));
  await later(page, '03:00:00'); await page.reload(); await settle(page); p = await plan(page); console.log('   3 hours later, app opened, no Refresh', heads(p), foot(p)); await go(page, 'leagues/lineup', LEAGUES[0]); console.log('   Lineup screen:', (await screenText(page)).split('\n').filter(Boolean).slice(4, 16).join(' | ').slice(0, 420)); } });
if (want('2')) await scene('2 half player list: every second player is missing', { run: async ({ page, lie }) => {
  await plan(page); await later(page, '00:20:00'); const half = JSON.stringify(Object.fromEntries(Object.entries(players).filter((_, i) => i % 2))); lie((p) => (p === '/players/nfl' ? half : null)); await refresh(page); const p = await plan(page); console.log('  ', p.slice(0, 9).join(' | ').slice(0, 700), '\n  ', foot(p)); } });
const renamed = JSON.stringify(fc.map(({ value, ...x }) => ({ ...x, tradeValue: value })));
if (want('3')) await scene('3 FantasyCalc renames the field "value"', { run: async ({ page, lie, lab }) => {
  lie((p) => (p.startsWith('/fantasycalc') ? renamed : null)); await page.reload(); await settle(page); const p = await plan(page); console.log('  ', p.filter((x) => !/^(›|Now|Win now|Open)/.test(x)).slice(0, 12).join(' | ').slice(0, 900), '\n  ', foot(p));
  console.log('   Trade Finder:', await finder(page)); } });
if (want('4')) await scene('4 FantasyCalc sends the prices upside down (cheapest player dearest)', { run: async ({ page, lie }) => {
  const v = fc.map((x) => x.value).reverse(), wrong = JSON.stringify(fc.map((x, i) => ({ ...x, value: v[i] }))); lie((p) => (p.startsWith('/fantasycalc') ? wrong : null)); await page.reload(); await settle(page); const p = await plan(page); console.log('  ', heads(p), foot(p)); console.log('   Trade Finder:', await finder(page)); } });
const flex = fix('weekly-flex.csv'), qb = fix('weekly-qb.csv'), h = (t) => createHash('sha256').update(t).digest('hex');
const manifest = (extra = {}) => JSON.stringify({ version: 1, updatedAt: '2026-12-20T15:10:00Z', files: { 'weekly/flex.csv': { kind: 'weekly', sha256: h(flex), rows: 230, savedAt: '2026-12-20T15:10:00Z', ...extra }, 'weekly/qb.csv': { kind: 'weekly', sha256: h(qb), rows: 40, savedAt: '2026-12-20T15:10:00Z' } } });
const lib = readFileSync(join(copy, A, 'platform/browser/lab.mjs'), 'utf8'), repoPath = `/github/repos/${lib.match(/repo: '([^']+)'/)[1]}/contents/`; // taken from the app's test harness, not written out here
const serve = (map) => (p) => (p.startsWith(repoPath) && map[p.slice(repoPath.length)] !== undefined ? map[p.slice(repoPath.length)] : null);
if (want('5')) await scene('5 the weekly file arrives with 60 of 230 rows; the manifest names 230 rows and another checksum', { auto: true, weekly: false, run: async ({ page, lie, lab }) => {
  const cut = flex.split('\n').slice(0, 61).join('\n'); lie(serve({ 'manifest.json': manifest(), 'weekly/flex.csv': cut, 'weekly/qb.csv': qb })); await later(page, '00:40:00'); await page.reload(); await settle(page); await page.waitForTimeout(800); let p = await plan(page);
  const state = () => page.evaluate(async () => { const s = await import('/js/store.js'); const c = s.getState().settings.autoRankings || {}; return { message: c.lastResult?.message, rows: s.getWeeklySets().flatMap((x) => x.files.map((f) => `${f.label}: ${f.rows.length} rows`)) }; });
  console.log('  ', await state(), '\n  ', p.slice(0, 11).join(' | ').slice(0, 800));
  lie(serve({ 'manifest.json': manifest(), 'weekly/flex.csv': flex, 'weekly/qb.csv': qb })); await later(page, '01:00:00'); await page.reload(); await settle(page); await page.waitForTimeout(800); console.log('   the complete file is there an hour later:', await state()); } });
if (want('6')) await scene('6 Sleeper answers the list of leagues with [] at start', { run: async ({ page, lie }) => {
  lie((p) => (/\/leagues\/nfl\//.test(p) ? '[]' : null)); await page.reload(); await settle(page); await go(page, 'home'); console.log('  ', (await screenText(page)).split('\n').filter(Boolean).slice(0, 10).join(' | ').slice(0, 500)); } });
if (want('7')) await scene('7 Sleeper sends null for the rosters of one league', { run: async ({ page, lie }) => {
  lie((p) => (p.startsWith(`/league/${LEAGUES[0]}/rosters`) ? 'null' : null)); await page.reload(); await settle(page); await go(page, 'home'); console.log('  ', (await screenText(page)).split('\n').filter(Boolean).join(' | ').slice(0, 900)); const p = await plan(page); console.log('   opened:', p.slice(0, 6).join(' | ').slice(0, 400)); } });
if (want('8')) await scene('8 Sleeper names last season\'s week: week 3 in December', { run: async ({ page, lie }) => {
  const s = JSON.stringify({ ...JSON.parse(fix('state.json')), week: 3, display_week: 3, leg: 3 }); lie((p) => (p === '/state/nfl' ? s : null)); await page.reload(); await settle(page); const p = await plan(page); console.log('  ', p.slice(0, 8).join(' | ').slice(0, 600)); } });
if (want('9')) await scene('9 a starter is Questionable at 9:40 on Sunday, the player list was loaded a minute ago', { run: async ({ page, lie }) => {
  const r = JSON.parse(fix(`league-${LEAGUES[0]}/rosters.json`)).find((x) => x.owner_id === '900000000000000001'), id = r.starters.find((p) => players[p]?.position === 'RB'), q = JSON.stringify({ ...players, [id]: { ...players[id], injury_status: 'Questionable' } });
  await plan(page); await later(page, '02:40:00'); lie((p) => (p === '/players/nfl' ? q : null)); await refresh(page); const p = await plan(page), n = players[id].full_name; console.log(`   Home names him: ${p.join(' ').includes(n)};`, foot(p)); await go(page, 'leagues/lineup', LEAGUES[0]); const t = (await screenText(page)).split('\n').filter(Boolean); console.log('   Lineup:', t.filter((x, i) => x.includes(n) || /uestionable|inactive|kickoff|kick-off/i.test(x)).slice(0, 5).join(' | ').slice(0, 300)); } });
if (want('10')) await scene('10 the app is closed and opened four times in ten minutes: how often does it ask FantasyCalc', { run: async ({ page, lie }) => {
  let n = 0; lie((p) => { if (p.startsWith('/fantasycalc')) n++; return null; }); for (let i = 0; i < 4; i++) { await later(page, '00:02:30'); await page.reload(); await settle(page); await plan(page); } console.log(`   ${n} requests (the terms allow one in three hours for each set of settings)`); } });
rmSync(copy, { recursive: true, force: true }); process.exit(0);
