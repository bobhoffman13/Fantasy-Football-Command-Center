// The copy of the app on the phone, in a real browser with the real service worker: no connection, a silent connection, a file that gets
// lost, and a release that cannot start. Everything is invented and lives on this computer. Heavy: starts Chromium.
//
//   node --test test/smoke/offline.mjs
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AT_ONCE, phone, makeRelease, ROOT, THIS, plan, runs, strip, until, names } from './phone.mjs';

describe('the app on the phone', { concurrency: AT_ONCE, timeout: 170_000 }, () => {
  test('no connection: opens with every league and the plan, and says from when they are', () => phone(ROOT, async (p) => {
    await p.fill(); await p.settled(await p.open());
    p.net.set('all', 'dead'); await p.context.setOffline(true); p.net.asked.length = 0;
    const page = await p.open(), took = await page.evaluate(() => window.__leaguesAt);
    assert.ok(took < 2500, `${took} ms`);
    assert.equal((await names(page)).length, 5);
    await plan(page, 10_000);
    assert.match(await strip(page), /No connection\. Leagues and rosters are from .*\d:\d\d/);
    for (const where of ['#/leagues/lineup', '#/setup']) { await page.evaluate((h) => { location.hash = h; }, where); await page.waitForTimeout(300); assert.match(await strip(page), /No connection/, where); }
    assert.deepEqual(p.errors, []);
  }));

  test('a line that accepts and never answers: the same, then "does not answer", and it recovers by itself', () => phone(ROOT, async (p) => {
    await p.fill(); await p.settled(await p.open());
    p.net.set('all', 'silent');
    const page = await p.open(), took = await page.evaluate(() => window.__leaguesAt);
    assert.ok(took < 3000, `${took} ms`);
    assert.match(await strip(page), /Asking Sleeper.*from|does not answer/);
    await until(page, /Sleeper does not answer\. Leagues and rosters are from/, 30_000);
    p.net.set('all', 'good'); p.net.hangUp();
    await page.click('.strip button');
    await page.waitForFunction(() => document.querySelector('.strip').hidden, null, { timeout: 20_000 });
    assert.equal((await names(page)).length, 5);
    assert.deepEqual(p.errors, []);
  }));

  test('first visit on a weak line, one file gets lost: the app opens again by itself; lost every time: it stops trying', () => phone(ROOT, async (p) => {
    for (const [file, lost, visits] of [['js/router.js', 1, 2], ['js/router.js', 99, 4], ['css/styles.css', 99, 4], ['js/rescue.js', 99, 4]]) { // the last two: the app runs without them
      let left = lost, seen = 0;
      await p.context.unrouteAll(); await p.context.clearCookies();
      await p.context.route(`**/${file}`, (r) => (left-- > 0 ? r.abort() : r.continue()));
      const page = await p.context.newPage();
      page.on('response', (r) => { if (r.request().isNavigationRequest()) seen++; });
      await page.addInitScript(() => { if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('not now')); });
      await page.goto(`${p.net.base}#/home`);
      for (const end = Date.now() + 30_000; seen < visits && Date.now() < end;) await page.waitForTimeout(100);
      if (lost === 1) await page.waitForSelector('.app-header'); else await page.waitForTimeout(3000); // the longest pause before a try is 1.2 s
      assert.equal(seen, visits, `${file} lost ${lost}x`);
      await page.close();
    }
  }));

  test('an app that runs and says neither that it is starting nor that it has started, as earlier versions do, is left alone', () => {
    const quiet = makeRelease('quiet', (to) => { const f = join(to, 'js', 'main.js'); writeFileSync(f, readFileSync(f, 'utf8').replace(/window\.__ffcc(Started|Booting) = true;/g, '')); });
    return phone(quiet.dir, async (p) => {
      await p.fill(); await p.settled(await p.open());
      const page = await p.open(); await page.evaluate(() => { window.__same = true; });
      await page.waitForTimeout(14_000);
      assert.equal(await page.evaluate(() => window.__same), true);
    });
  });

  test('a release that cannot start, and a site that never answers: the screen says so', () => {
    const broken = makeRelease('mute', (to) => writeFileSync(join(to, 'js', 'main.js'), 'throw new Error("cannot start");\n'));
    return phone(ROOT, async (p) => {
      await p.fill(); await p.settled(await p.open());
      p.net.use(broken.dir);
      const page = await p.open(); await until(page, /new version/); await page.click('.strip-update');
      await page.waitForFunction(() => !document.querySelector('.app-header'), null, { timeout: 10_000 });
      p.net.set('all', 'silent');
      await page.waitForSelector('.recovery', { timeout: 30_000 });
      assert.match(await page.textContent('.recovery'), /Your rankings and settings are still on this phone/);
    });
  });

  for (const [name, title, change] of [['broken', 'cannot start', () => 'throw new Error("cannot start");\n'], ['stuck', 'draws its header and gets no further', (code) => code.replace('await loadPersisted();', 'await new Promise(() => {});')]]) test(`a release that ${title} is replaced by what is on the site, once, and nothing saved is lost`, () => {
    const broken = makeRelease(name, (to) => { const f = join(to, 'js', 'main.js'), code = change(readFileSync(f, 'utf8')); writeFileSync(f, code); });
    return phone(ROOT, async (p) => {
      await p.fill(); await p.settled(await p.open());
      let page = await p.open(); const saved = await p.saved(page);
      p.net.use(broken.dir);
      page = await p.open(); await until(page, /new version/); await page.click('.strip-update');
      await page.waitForFunction(() => !document.querySelector('.league-card'), null, { timeout: 10_000 }); // the broken release, from its copy
      p.net.use(ROOT); // repaired
      await page.waitForSelector('.league-card .lc-name', { timeout: 40_000 });
      assert.equal(await p.running(page), THIS); assert.equal(await p.saved(page), saved);
      assert.ok(p.errors.every((e) => /cannot start/.test(e)), p.errors.join());
    });
  });
});
