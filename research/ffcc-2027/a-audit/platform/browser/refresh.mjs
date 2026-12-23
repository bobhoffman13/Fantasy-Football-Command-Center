// What the owner sees when data gets old, arrives late or fails. Five synthetic leagues, real Chromium.
//   node research/ffcc-2027/a-audit/platform/browser/refresh.mjs        writes results/refresh.json (about 40 seconds)
import { readFileSync } from 'node:fs';
import { openLab, settle, go, screenText, save, LEAGUES, ROOT } from './lab.mjs';

const SUNDAY = '2026-12-20T15:00:00Z'; // week 15, two hours before the first kickoffs
const players = JSON.parse(readFileSync(`${ROOT}test/smoke/fixtures/players.json`, 'utf8'));
const out = {};
const since = (lab, at, re) => lab.api.seen.filter((r) => r.at >= at && re.test(r.path)).length;
const comeBack = (page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // iOS brings the kept-alive app back
const starters = (page) => page.evaluate(() => {
  const card = [...document.querySelectorAll('.card')].find((c) => /Suggested starters/.test(c.innerText));
  return [...card.querySelectorAll('.pr-name')].map((n) => n.innerText.trim());
});
async function scenario(name, options, run) {
  const lab = await openLab({ leagues: 5 });
  const page = await lab.phone();
  await page.clock.install({ time: new Date(SUNDAY) });
  if (options) await lab.seed(page, options);
  try { out[name] = await run(lab, page); } catch (e) { out[name] = { error: e.message }; }
  await lab.close();
  console.log(name, JSON.stringify(out[name], null, 1));
}

// 1. A recommended starter is ruled out 90 minutes before kickoff. When does the app notice?
await scenario('ruled_out_on_sunday', {}, async (lab, page) => {
  await go(page, 'leagues/lineup', LEAGUES[0]);
  const star = (await starters(page)).find((n) => n === 'Kenneth Walker III');
  const id = Object.keys(players).find((k) => players[k].full_name === star);
  const news = JSON.stringify({ ...players, [id]: { ...players[id], injury_status: 'Out' } });
  lab.api.body = (p) => (p === '/players/nfl' ? news : null);
  const stillThere = async () => (await starters(page)).includes(star);
  const r = { starter_was_recommended: !!star };
  await page.clock.fastForward('04:00:00'); await comeBack(page);
  await go(page, 'leagues/matchup'); await go(page, 'leagues/lineup');
  r.after_4_hours_and_coming_back = await stillThere() ? 'still recommended' : 'benched';
  await go(page, 'home');
  await page.locator('.lc-toggle').first().click(); await settle(page);
  let t = Date.now();
  await page.locator('.plan-refresh').first().click(); await settle(page);
  r.home_refresh = { says: (await page.locator('.plan-freshness').first().innerText()).split('. ')[0], sources: (await page.locator('.plan-footer .muted.small').nth(1).innerText()), player_requests: since(lab, t, /players\/nfl/), roster_requests: since(lab, t, /rosters/) };
  t = Date.now();
  await page.locator('.plan-refresh').first().click(); await settle(page);
  r.home_refresh_again_at_once = { says: (await page.locator('.plan-freshness').first().innerText()).split('. ')[0], requests: since(lab, t, /./) };
  await go(page, 'leagues/lineup');
  r.lineup_after_refresh = await stillThere() ? 'still recommended' : 'benched';
  r.lineup_shows_age_of_injury_data = /injur.*(ago|updated)|updated.*ago/i.test(await screenText(page));
  r.lineup_has_refresh_button = await page.locator('.app-content button', { hasText: /refresh/i }).count() > 0;
  await page.reload(); await settle(page); await go(page, 'leagues/lineup');
  r.after_closing_and_reopening_the_app = await stillThere() ? 'still recommended' : 'benched';
  await page.clock.fastForward('20:30:00'); await go(page, 'leagues/matchup'); await go(page, 'leagues/lineup');
  r.after_24_hours = await stillThere() ? 'still recommended' : 'benched';
  return r;
});

// 2. The installed app is kept alive by iOS from Sunday to Thursday. Sleeper is already in week 16.
await scenario('kept_alive_into_the_next_week', {}, async (lab, page) => {
  await go(page, 'leagues/lineup', LEAGUES[0]);
  const state = JSON.parse(readFileSync(`${ROOT}test/smoke/fixtures/state.json`, 'utf8'));
  lab.api.body = (p) => (p === '/state/nfl' ? JSON.stringify({ ...state, week: 16, leg: 16, display_week: 16 }) : null);
  const t = Date.now();
  await page.clock.fastForward(4 * 24 * 3600 * 1000);
  await comeBack(page); await page.waitForTimeout(500);
  const header = () => page.locator('.header-status').innerText();
  const asked = lab.api.seen.filter((x) => x.at >= t).map((x) => x.path.replace(/\d{19}/, '<league>'));
  const r = { requests_on_coming_back: Object.fromEntries([...new Set(asked)].map((p) => [p, asked.filter((q) => q === p).length])), header_on_coming_back: await header() };
  await go(page, 'home'); r.header_after_moving_around = await header();
  await go(page, 'leagues/lineup');
  r.warns_that_rankings_are_for_an_older_week = /but it's week 16/.test(await screenText(page));
  await go(page, 'leagues/matchup');
  r.matchup_week_shown = await page.locator('.app-content select').last().evaluate((x) => x.selectedOptions[0].textContent);
  await page.reload(); await settle(page); r.header_after_restart = await header();
  await go(page, 'leagues/lineup'); r.warns_after_restart = /but it's week 16/.test(await screenText(page));
  return r;
});

// 3. Sunday 9:15: the PC delivers new projections while the app is open. Cam Miller jumps over Sam Darnold.
await scenario('new_rankings_arrive_on_an_open_screen', { auto: true }, async (lab, page) => {
  const qb = ['Full Name,Team Abbrev,Position,Week,Projected Points', 'Cam Miller,LV,QB,15,40', 'Sam Darnold,SEA,QB,15,3', 'Justin Herbert,LAC,QB,15,20', 'Bo Nix,DEN,QB,15,19'].join('\n');
  await go(page, 'home');
  await page.locator('.lc-toggle').first().click(); await settle(page);
  const plan = () => page.locator('.plan-list').first().innerText();
  const planBefore = await plan();
  lab.api.body = (p) => (p.endsWith('manifest.json') ? JSON.stringify({ version: 1, updatedAt: SUNDAY, files: { 'weekly/qb.csv': { kind: 'weekly', sha256: 'new', savedAt: SUNDAY } } }) : p.endsWith('weekly/qb.csv') ? qb : null);
  const toast = async () => { await page.waitForTimeout(400); return (await page.locator('.toast').allInnerTexts()).join(' ').trim(); };
  await page.clock.fastForward('00:31:00'); await comeBack(page);
  const r = { toast_on_home: await toast(), footer_promises: 'Rebuilds automatically when your rankings change.' };
  r.open_plan_changed = (await plan()) !== planBefore;
  await go(page, 'tools/draft'); await go(page, 'home');
  r.plan_changed_after_leaving_and_returning = (await plan()) !== planBefore;
  await page.locator('.plan-refresh').first().click(); await settle(page);
  r.plan_changed_after_refresh = (await plan()) !== planBefore;
  r.advice_that_was_missing = (await plan()).split('\n').find((l) => /Cam Miller/.test(l)) || null;
  // The same on the Lineup screen.
  await go(page, 'leagues/lineup', LEAGUES[0]);
  const qbSlot = async () => (await starters(page))[0];
  r.lineup_qb_before = await qbSlot();
  const back = qb.replace('Cam Miller,LV,QB,15,40', 'Cam Miller,LV,QB,15,1').replace('Darnold,SEA,QB,15,3', 'Darnold,SEA,QB,15,30');
  lab.api.body = (p) => (p.endsWith('manifest.json') ? JSON.stringify({ version: 1, updatedAt: SUNDAY, files: { 'weekly/qb.csv': { kind: 'weekly', sha256: 'newer', savedAt: SUNDAY } } }) : p.endsWith('weekly/qb.csv') ? back : null);
  await page.clock.fastForward('00:31:00'); await comeBack(page);
  r.toast_on_lineup = await toast();
  r.lineup_qb_on_the_open_screen = await qbSlot();
  await go(page, 'leagues/matchup'); await go(page, 'leagues/lineup');
  r.lineup_qb_after_leaving_and_returning = await qbSlot();
  return r;
});

// 4. The app is opened while Sleeper's league list fails or never answers.
for (const [name, status] of [['503', 503], ['429_too_many_requests', 429], ['connection_dropped', 'drop'], ['never_answers', 'hang']]) {
  await scenario(`start_when_league_list_fails_${name}`, {}, async (lab, page) => {
    lab.api.status = (p) => (/leagues\/nfl\/2026/.test(p) ? status : 200);
    await page.reload(); await page.waitForTimeout(3000);
    const has = await page.evaluate(() => document.querySelector('.app-content')?.hasChildNodes());
    const r = { after_3_seconds: has ? 'screen shown' : 'empty screen, no spinner, no message' };
    if (has) {
      const home = await screenText(page);
      r.home = { leagues_shown: (home.match(/(\d+)\nLeagues/i) || [])[1], any_error_or_retry: /error|retry|failed|again/i.test(home) };
      await go(page, 'leagues/lineup'); r.leagues_screen = (await screenText(page)).split('\n').filter(Boolean).slice(0, 2).join(' | ');
      await go(page, 'setup'); r.setup_says = (await screenText(page)).match(/Connected.*|Not connected.*/)?.[0] || null;
      lab.api.status = () => 200; // Sleeper works again
      await comeBack(page); await go(page, 'home'); await page.waitForTimeout(300);
      r.recovers_without_restart = !/^0$/m.test((await screenText(page)).match(/(\d+)\nLeagues/i)?.[1] || '0');
      await page.reload(); await settle(page); r.recovers_with_restart = /5\nLeagues/i.test(await screenText(page));
    } else {
      await page.waitForTimeout(12000);
      r.after_15_seconds = await page.evaluate(() => (document.querySelector('.app-content')?.hasChildNodes() ? 'screen shown' : 'still empty'));
    }
    return r;
  });
}

// 5. One of five leagues does not answer.
await scenario('one_of_five_leagues_fails', {}, async (lab, page) => {
  lab.api.status = (p) => (p.startsWith(`/league/${LEAGUES[2]}/`) ? 503 : 200);
  await page.reload(); await settle(page);
  const cards = async () => (await page.locator('.lc-body').allInnerTexts()).map((t) => t.replace(/\n/g, ' '));
  const r = { cards: await cards(), retry_offered: await page.locator('.league-card button', { hasText: /retry|again/i }).count() > 0 };
  lab.api.status = () => 200;
  await go(page, 'tools/draft'); await go(page, 'home');
  r.after_recovery_and_returning = (await cards())[2];
  await go(page, 'leagues/transactions');
  return r;
});

// 6. Switching league and tab quickly while the first answers are slow.
await scenario('fast_switching', {}, async (lab, page) => {
  await page.reload(); await settle(page);
  await page.clock.fastForward('00:06:00'); // the 5-minute cache has expired
  lab.api.delay = (p) => (p.startsWith(`/league/${LEAGUES[0]}/`) ? 1500 : p.startsWith(`/league/${LEAGUES[1]}/`) ? 100 : 0);
  await page.evaluate(async ([a, b]) => {
    const s = await import('/js/store.js'); location.hash = '#/leagues/lineup';
    s.setGlobalLeague(a); await new Promise((r) => setTimeout(r, 50)); s.setGlobalLeague(b);
  }, LEAGUES);
  await page.waitForTimeout(2500); await settle(page);
  const r = { lineup_belongs_to_last_choice: (await starters(page)).includes('Justin Herbert'), slots: (await starters(page)).length };
  await page.clock.fastForward('00:06:00');
  await page.evaluate(async (a) => {
    (await import('/js/store.js')).setGlobalLeague(a);
    for (const h of ['tradefinder', 'freeagents', 'rosterrank', 'lineup', 'matchup']) { location.hash = `#/leagues/${h}`; await new Promise((x) => setTimeout(x, 30)); }
  }, LEAGUES[0]);
  await page.waitForTimeout(2500); await settle(page);
  r.last_tab_wins = /Week 15/.test(await screenText(page)) && !/Suggested starters|Free Agents ranked/i.test(await screenText(page));
  r.page_errors = lab.problems;
  return r;
});

save('refresh.json', out, { leagues: 5, clock: `starts ${SUNDAY}, moved by the script`, note: 'Players in the fixtures are recorded names with invented numbers.' });
