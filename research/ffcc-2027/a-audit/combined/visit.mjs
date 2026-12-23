// Runs inside a copy of the repository (see browser.sh). Opens the app in Chromium against pretend servers: a recommended starter is ruled
// out on Sunday morning. What does Home say, and do all 15 screens open without an error? Everything is synthetic.
//   node visit.mjs <name> <directory for the pictures>
import { readFileSync } from 'node:fs';
import { openLab, settle, go, LEAGUES, ROOT, SCREENS } from '../platform/browser/lab.mjs';
const [name, dir] = process.argv.slice(2);
const players = JSON.parse(readFileSync(`${ROOT}test/smoke/fixtures/players.json`, 'utf8'));
const lab = await openLab({ leagues: 5 }), page = await lab.phone();
await page.clock.install({ time: new Date('2026-12-20T15:00:00Z') });
await lab.seed(page);
// The best back the owner starts in Sleeper right now is ruled out three hours after the app was opened.
const roster = JSON.parse(readFileSync(`${ROOT}test/smoke/fixtures/league-${LEAGUES[0]}/rosters.json`, 'utf8')).find((r) => r.owner_id === '900000000000000001') || {};
const id = (roster.starters || []).find((p) => players[p]?.position === 'RB') || Object.keys(players).find((k) => players[k].full_name === 'Kenneth Walker III');
const news = JSON.stringify({ ...players, [id]: { ...players[id], injury_status: 'Out' } });
await page.clock.fastForward('03:00:00'); lab.api.body = (p) => (p === '/players/nfl' ? news : null);
await go(page, 'home'); await page.locator('.lc-toggle').first().click(); await settle(page);
await page.locator('.plan-refresh').first().click(); await settle(page);
const plan = await page.locator('.lc-plan').first().innerText();
await page.locator('.lc-plan').first().screenshot({ path: `${dir}/${name}-home.png` });
const all = Object.values(players).map((p) => p.full_name).filter(Boolean).sort((a, b) => b.length - a.length), hide = (t) => all.reduce((s, n) => s.replaceAll(n, n === players[id].full_name ? 'STARTER' : 'ANOTHER PLAYER'), t); // no real names in the saved result
const out = { name, homeNamesHim: plan.includes(players[id].full_name), firstLines: plan.split('\n').filter(Boolean).slice(0, 9).map(hide), screens: 0, sideways: [], problems: [] };
for (const s of SCREENS) {
  await go(page, s, LEAGUES[0]); out.screens++;
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) out.sideways.push(s);
}
out.problems = [...lab.problems, ...lab.api.unknown.map((u) => `unknown request ${JSON.stringify(u)}`)];
console.log(JSON.stringify(out, null, 1)); await lab.close();
