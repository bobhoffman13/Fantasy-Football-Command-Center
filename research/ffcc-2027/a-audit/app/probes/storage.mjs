// What happens when IndexedDB is evicted, closed or full, and when a launch request fails.
import { writeFileSync } from 'node:fs';
import { buildWorld, TOKEN } from '../lib/world.mjs';
import * as H from '../lib/harness.mjs';

const out = {};
const store = (page, fn, arg) => page.evaluate(`(async (arg) => { const s = await import('/js/store.js'); return (${fn})(s, arg); })(${JSON.stringify(arg ?? null)})`);
const repo = (w) => ({ 'weekly/qb.csv': w.csv.qb, 'weekly/flex.csv': w.csv.flex, 'dynasty/superflex-tep.csv': w.csv.season });

// A. IndexedDB evicted between launches, localStorage kept (what "storage pressure" looks like to the app).
{
  const world = buildWorld(); world.repoFiles = repo(world);
  await H.withApp({ world, seed: { sync: true, files: [], settings: { assignments: {} } } }, async ({ page, app }) => {
    await page.waitForFunction(async () => (await import('/js/store.js')).getWeeklySets().length > 0, null, { timeout: 15000 });
    await page.waitForTimeout(500);
    await store(page, `(s) => { const id = s.getProfiles().at(-1).id; for (const l of s.getState().session.leagues) s.updateMap('assignments', l.league_id, id); }`);
    out.A_before = await store(page, `(s) => ({ profiles: s.getProfiles().length, weeklyFiles: s.getWeeklySets()[0].files.map((f) => f.label), weeklyApplies: !!s.resolveWeeklyForLeague(s.getState().session.leagues[0].league_id) })`);
    // evict: delete the database while the app is closed
    await page.goto(`${app.base}__blank`);
    await page.evaluate(() => new Promise((r) => { const d = indexedDB.deleteDatabase('ffcc'); d.onsuccess = d.onerror = d.onblocked = r; }));
    await page.goto(app.base); await H.settled(page); await page.waitForTimeout(800);
    await H.go(page, 'setup');
    await page.getByRole('button', { name: 'Check now' }).click(); await page.waitForTimeout(1200);
    out.A_after_eviction = await store(page, `(s) => ({ profiles: s.getProfiles().length, weeklySets: s.getWeeklySets().length, status: s.getState().settings.autoRankings.lastResult.message })`);
    await page.screenshot({ path: '/tmp/audit-app/evicted-setup.png', fullPage: true });
    // The provider publishes new files: does the app recover by itself?
    world.repoFiles['weekly/qb.csv'] = world.csv.qb.replace(',15,', ',15 ,'); world.repoFiles['weekly/flex.csv'] = world.csv.flex + '\n'; world.repoFiles['dynasty/superflex-tep.csv'] = world.csv.season + '\n';
    await page.getByRole('button', { name: 'Check now' }).click(); await page.waitForTimeout(1500);
    out.A_after_new_files = await store(page, `(s) => { const id = s.getState().session.leagues[0].league_id; return { profiles: s.getProfiles().map((p) => p.name), weeklySets: s.getWeeklySets().map((w) => w.name), defaultPointsToExistingSet: s.getWeeklySets().some((w) => w.id === s.getState().settings.weeklyDefaultId), weeklyAppliesToLeague1: !!s.resolveWeeklyForLeague(id), seasonRankingForLeague1: s.resolveRankingForLeague(id)?.name || null }; }`);
  });
}

// B. The database connection is lost while the app is open; the owner then uploads rankings.
{
  const world = buildWorld();
  await H.withApp({ world, seed: { files: [] } }, async ({ page, ctx, app }) => {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Storage.clearDataForOrigin', { origin: app.base.replace(/\/$/, ''), storageTypes: 'indexeddb' });
    await H.go(page, 'setup');
    await page.getByPlaceholder('Profile name (e.g. Dynasty PPR)').fill('New board');
    await page.locator('.file-btn', { has: page.getByRole('button', { name: 'Upload CSV & create' }) }).locator('input[type=file]').setInputFiles({ name: 'r.csv', mimeType: 'text/csv', buffer: Buffer.from(world.csv.season) });
    await page.waitForTimeout(700);
    out.B_toast = await page.evaluate(() => [...document.querySelectorAll('.toast')].map((t) => t.innerText));
    out.B_in_memory = await store(page, `(s) => s.getProfiles().map((p) => p.name)`);
    await page.goto(app.base); await H.settled(page);
    out.B_after_restart = await store(page, `(s) => s.getProfiles().map((p) => p.name)`);
  });
}

// C. Storage full: does the app notice, and does the write ever return?
{
  const world = buildWorld({ fillers: 11000 });
  await H.withApp({ world, seed: { files: [] } }, async ({ page, ctx, app }) => {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Storage.overrideQuotaForOrigin', { origin: app.base.replace(/\/$/, ''), quotaSize: 30 * 1024 });
    out.C = await page.evaluate(async () => {
      const { idbSet } = await import('/js/lib/idb.js');
      const race = (p) => Promise.race([p.then((v) => `returned ${v}`), new Promise((r) => setTimeout(() => r('NEVER RETURNED (10 s)'), 10000))]);
      const small = await race(idbSet('probe', 'x'.repeat(50)));
      const big = await race(idbSet('probe', Array.from({ length: 4000 }, (_, i) => ({ i, name: 'player '.repeat(20) + i }))));
      // what the browser itself reports for the same write
      const events = await new Promise((res) => { const seen = []; const o = indexedDB.open('probe2', 1); o.onupgradeneeded = () => o.result.createObjectStore('kv'); o.onerror = () => res(['open error']); o.onsuccess = () => { let tx; try { tx = o.result.transaction('kv', 'readwrite'); } catch (e) { return res([e.name]); } const rq = tx.objectStore('kv').put(Array.from({ length: 4000 }, (_, i) => 'player '.repeat(20) + i), 'k'); rq.onerror = () => seen.push(`request error ${rq.error?.name}`); rq.onsuccess = () => seen.push('request success'); tx.onerror = () => seen.push('transaction error event'); tx.onabort = () => { seen.push(`transaction abort event ${tx.error?.name}`); res(seen); }; tx.oncomplete = () => { seen.push('complete'); res(seen); }; setTimeout(() => res([...seen, 'timeout']), 5000); }; });
      return { small, big, events };
    });
  });
}

// D. The league list request fails once at launch although the phone is online.
{
  const world = buildWorld(); world.rules = [{ match: /\/leagues\/nfl\/2026$/, status: 500, times: 1 }];
  await H.withApp({ world }, async ({ page, api }) => {
    out.D_home = (await H.text(page)).slice(0, 90).replace(/\n/g, ' | ');
    out.D_banner_visible = await page.evaluate(() => document.querySelector('.offline-banner').style.display !== 'none');
    out.D_any_error_text = /error|failed|retry|⚠/i.test(await H.text(page));
    await page.evaluate(() => { location.hash = '#/leagues/lineup'; }); await page.waitForTimeout(300);
    out.D_leagues = await H.text(page);
    await page.waitForTimeout(3000);
    out.D_league_list_requests = api.log.filter((x) => /leagues\/nfl/.test(x.path)).length;
  });
}

// E. The very first request never answers.
{
  const world = buildWorld(); world.rules = [{ match: /state\/nfl$/, hang: true }];
  await H.withApp({ world, boot: false }, async ({ page, app }) => {
    await page.goto(app.base); await page.waitForTimeout(12000);
    out.E_content_after_12s = await page.evaluate(() => ({ children: document.querySelector('.app-content')?.childElementCount ?? null, text: document.querySelector('.app-content')?.innerText || '' }));
    await page.screenshot({ path: '/tmp/audit-app/hung-start.png' });
  });
}
console.log(JSON.stringify(out, null, 1));
writeFileSync(new URL('../results/storage.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
