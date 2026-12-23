// Service worker and offline behaviour in real Chrome. Run: node research/ffcc-2027/a-audit/app/probes/offline-sw.mjs
import { writeFileSync } from 'node:fs';
import { buildWorld } from '../lib/world.mjs';
import * as H from '../lib/harness.mjs';

const out = {};
const cached = (page) => page.evaluate(async () => (await (await caches.open('ffcc-v1')).keys()).map((r) => new URL(r.url).pathname));
const body = (page) => page.evaluate(() => ({ app: (document.querySelector('#app')?.innerText || '').trim().slice(0, 400), content: (document.querySelector('.app-content')?.innerText || '').trim().slice(0, 300) }));

// 1. First visit, then offline at the next launch.
await H.withApp({ world: buildWorld(), sw: 'allow' }, async ({ page, ctx, app }) => {
  await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForTimeout(800);
  out.first_visit_cached = await cached(page);
  await ctx.setOffline(true);
  await page.reload({ timeout: 8000 }).catch((e) => { out.first_visit_reload_error = e.message.split('\n')[0]; });
  await page.waitForTimeout(1500);
  out.offline_after_one_visit = await body(page);
  await page.screenshot({ path: '/tmp/audit-app/offline-after-first.png' });
  // 2. Second online launch (now controlled by the worker), then offline.
  await ctx.setOffline(false);
  await page.goto(app.base); await H.settled(page); await page.waitForTimeout(600);
  out.second_visit_cached_count = (await cached(page)).length;
  await ctx.setOffline(true);
  await page.reload({ timeout: 8000 }).catch((e) => { out.second_reload_error = e.message.split('\n')[0]; });
  await page.waitForTimeout(1500);
  out.offline_after_two_visits_home = await body(page);
  out.offline_banner = await H.text(page, '.offline-banner');
  await page.screenshot({ path: '/tmp/audit-app/offline-home.png' });
  await page.evaluate(() => { location.hash = '#/leagues/lineup'; }); await page.waitForTimeout(400);
  out.offline_leagues = await H.text(page);
  await page.screenshot({ path: '/tmp/audit-app/offline-leagues.png' });
  await page.evaluate(() => { location.hash = '#/home'; }); await page.waitForTimeout(300);
  // 3. Connection returns while the app stays open.
  await ctx.setOffline(false);
  await page.waitForTimeout(6000);
  out.back_online_after_6s = (await H.text(page)).slice(0, 120).replace(/\n/g, ' | ');
  out.back_online_banner_hidden = await page.evaluate(() => document.querySelector('.offline-banner').style.display === 'none');
});

// 4. "Lie-fi": everything is cached, the network accepts connections but never answers.
await H.withApp({ world: buildWorld(), sw: 'allow' }, async ({ page, app }) => {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.goto(app.base); await H.settled(page); await page.waitForTimeout(500);
  out.liefi_cached_files = (await cached(page)).length;
  app.cfg.hang = () => true;
  const t0 = Date.now();
  await page.goto(app.base, { timeout: 25000, waitUntil: 'commit' }).then(() => { out.liefi_result = 'committed'; }, (e) => { out.liefi_result = e.message.split('\n')[0]; });
  out.liefi_waited_ms = Date.now() - t0;
});

// 5. The worker's clean-up also removes caches that belong to other apps on the same origin.
await H.withApp({ world: buildWorld(), sw: 'allow', boot: false }, async ({ page, app }) => {
  await page.evaluate(async () => { const c = await caches.open('another-app-v3'); await c.put('/other/offline.html', new Response('x')); });
  await page.goto(app.base); await H.settled(page); await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForTimeout(800);
  out.caches_after_install = await page.evaluate(() => caches.keys());
});
console.log(JSON.stringify(out, null, 1));
writeFileSync(new URL('../results/offline-sw.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
