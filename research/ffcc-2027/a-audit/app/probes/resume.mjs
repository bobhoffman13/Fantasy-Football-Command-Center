// The iPhone keeps the app in memory. What is refreshed when the owner comes back to it?
// The clock is the page's own (Playwright clock); "resume" = 14 hours pass, then visibilitychange.
import { writeFileSync } from 'node:fs';
import { buildWorld, leagueId, weeklyCsv } from '../lib/world.mjs';
import * as H from '../lib/harness.mjs';

const out = {};
const resume = async (page, ff) => {
  await page.clock.fastForward(ff);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(1500);
};
const paths = (log, from) => log.slice(from).map((x) => `${x.host.replace('api.', '')}${x.path.replace('/v1', '')}`);

// 1. Saturday 19:00 PT -> Sunday 09:00 PT. Overnight: two starters ruled out, a rival took a player, new files on the repo.
{
  const world = buildWorld({ week: 15 });
  world.repoFiles = { 'weekly/qb.csv': world.csv.qb, 'weekly/flex.csv': world.csv.flex };
  await H.withApp({ world, clock: '2026-12-20T03:00:00Z', seed: { sync: true, weeklyWeek: 15 } }, async ({ page, api }) => {
    await page.waitForTimeout(800);
    await page.locator('.lc-toggle').nth(3).click(); await H.settled(page);
    await H.go(page, 'leagues/lineup');
    await page.evaluate(async (id) => (await import('/js/store.js')).setGlobalLeague(id), leagueId(3)); await H.settled(page);
    const before = await H.text(page);
    // overnight changes
    const mine = world.data[leagueId(3)].rosters[0].starters.filter((x) => /^\d+$/.test(x)).slice(0, 2);
    for (const id of mine) world.players[id].injury_status = 'Out';
    const names = mine.map((id) => world.players[id].full_name);
    api.flush();
    world.repoFiles['weekly/flex.csv'] = weeklyCsv(world.universe.players, ['RB', 'WR', 'TE'], 15, 7, 1); // Sunday's numbers
    const mark = api.log.length;
    await resume(page, 14 * 3600e3);
    out.resume_requests = paths(api.log, mark);
    out.resume_toast = await page.evaluate(() => [...document.querySelectorAll('.toast')].map((t) => t.innerText));
    out.resume_lineup_unchanged = (await H.text(page)) === before;
    out.ruled_out_overnight = names;
    out.still_suggested_as_starters = await page.evaluate((ns) => ns.map((n) => [...document.querySelectorAll('.slot-row')].some((r) => r.innerText.includes(n) && !/Out/.test(r.innerText))), names);
    await page.screenshot({ path: '/tmp/audit-app/resume-lineup.png', fullPage: true });
    // The owner now moves to another tab and back (the natural way to "refresh").
    const m2 = api.log.length;
    await H.go(page, 'leagues/matchup'); await H.go(page, 'leagues/lineup');
    out.after_tab_switch_requests = paths(api.log, m2);
    out.after_tab_switch_injury_visible = await page.evaluate((ns) => ns.map((n) => [...document.querySelectorAll('.player-row')].some((r) => r.innerText.includes(n) && /Out/.test(r.innerText))), names);
  });
}

// 2. Home plan: what does "Updated ..." say after 14 hours, and what does Refresh fetch?
{
  const world = buildWorld({ week: 15 });
  world.repoFiles = { 'weekly/qb.csv': world.csv.qb, 'weekly/flex.csv': world.csv.flex };
  await H.withApp({ world, clock: '2026-12-20T03:00:00Z', seed: { sync: true, weeklyWeek: 15 } }, async ({ page, api }) => {
    await page.waitForTimeout(800);
    await page.locator('.lc-toggle').nth(3).click(); await H.settled(page);
    const plan = () => page.evaluate(() => [...document.querySelectorAll('.league-card')][3].querySelector('.lc-plan').innerText);
    const p0 = await plan();
    out.home_footer_0h = p0.match(/Updated[^\n]*/)[0];
    const mine = world.data[leagueId(3)].rosters[0].starters.filter((x) => /^\d+$/.test(x)).slice(0, 2);
    for (const id of mine) world.players[id].injury_status = 'Out';
    api.flush();
    world.repoFiles['weekly/flex.csv'] = weeklyCsv(world.universe.players, ['RB', 'WR', 'TE'], 15, 7, 1);
    let mark = api.log.length;
    await resume(page, 14 * 3600e3);
    out.home_resume_requests = paths(api.log, mark);
    out.home_footer_after_14h_untouched = (await plan()).match(/Updated[^\n]*/)[0];
    out.home_plan_same_after_new_weekly_files = (await plan()) === p0;
    out.home_weekly_files_in_store = await page.evaluate(async () => (await import('/js/store.js')).getWeeklySets()[0].files.map((f) => `${f.label} ${new Date(f.uploadedAt).toISOString().slice(0, 16)}`));
    // collapse and reopen
    await page.locator('.lc-toggle').nth(3).click(); await page.locator('.lc-toggle').nth(3).click(); await H.settled(page);
    out.home_footer_after_reopen = (await plan()).match(/Updated[^\n]*/)[0];
    // press Refresh
    mark = api.log.length;
    await page.locator('.league-card').nth(3).locator('.plan-refresh').click(); await H.settled(page);
    out.home_refresh_requests = paths(api.log, mark);
    out.home_refresh_footer = (await plan()).match(/Updated[^\n]*/)[0];
    out.home_refresh_sources = (await plan()).match(/Based on[^\n]*/)[0];
    // press Refresh again within 5 minutes after a roster change
    world.data[leagueId(3)].rosters[0].settings.wins = 0;
    mark = api.log.length;
    await page.locator('.league-card').nth(3).locator('.plan-refresh').click(); await H.settled(page);
    out.home_second_refresh_requests = paths(api.log, mark);
    out.home_second_refresh_footer = (await plan()).match(/Updated[^\n]*/)[0];
  });
}

// 3. Tuesday: the app was left open on Sunday; Sleeper moves to week 16 on Tuesday.
{
  const world = buildWorld({ week: 15 });
  await H.withApp({ world, clock: '2026-12-20T17:00:00Z', seed: { weeklyWeek: 15 } }, async ({ page, api }) => {
    await H.go(page, 'leagues/matchup');
    Object.assign(world.state, { week: 16, display_week: 16, leg: 16 });
    let mark = api.log.length;
    await resume(page, 72 * 3600e3); // Wednesday 09:00 PT
    await H.go(page, 'home'); await H.go(page, 'leagues/lineup');
    out.wed_header = await H.text(page, '.app-header');
    out.wed_state_requests = paths(api.log, mark).filter((x) => x.includes('/state/nfl')).length;
    out.wed_lineup_warns_about_old_week = /but it's week/.test(await H.text(page));
    out.wed_lineup_top = (await H.text(page)).split('\n').filter((l) => /Week|projection this week|match/.test(l)).slice(0, 5);
    await H.go(page, 'leagues/matchup');
    out.wed_matchup_week = await page.evaluate(() => document.querySelector('.week-select select').selectedOptions[0].text);
    out.wed_transactions_requests = [...new Set(paths(api.log, mark).filter((x) => x.includes('/transactions/')).map((x) => x.split('/').pop()))];
    await page.screenshot({ path: '/tmp/audit-app/wednesday.png' });
  });
}
console.log(JSON.stringify(out, null, 1));
writeFileSync(new URL('../results/resume.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
