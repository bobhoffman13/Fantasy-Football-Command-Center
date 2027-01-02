// A new release, loaded halfway, tapped, in two windows, or taken back; the step up from the version before this way of working, and the
// way back to it. With data written by the version that is on the site. Heavy: starts Chromium.
//
//   node --test test/smoke/newversion.mjs
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LEAGUES } from '../perf/line.mjs';
import { AT_ONCE, phone, makeRelease, ROOT, BEFORE, THIS, FILES, dir, earlier, plan, becomes, runs, strip, until, names } from './phone.mjs';

describe('a new version', { concurrency: AT_ONCE, timeout: 170_000 }, () => {
  test('a release that is loaded halfway is never used: the one before stays, whole, also without a connection', () => phone(ROOT, async (p) => {
    await p.fill(); await p.settled(await p.open());
    const next = makeRelease('halfway');
    writeFileSync(join(next.dir, 'js', 'router.js'), 'cut off'); // arrives different from what its release says
    p.net.use(next.dir);
    let page = await p.open();
    for (let i = 0; i < 2; i++) { // it tries, throws the copy away, and may try again: the same end
      await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()).catch(() => {}));
      await becomes(page, 'the try is over', async () => { const r = await navigator.serviceWorker.getRegistration(); return !r.installing && !r.waiting; });
    }
    assert.deepEqual(await p.copies(page), [`ffcc-${THIS}`]);
    assert.doesNotMatch(await strip(page), /new version/);
    await p.context.setOffline(true); p.net.set('all', 'dead');
    page = await p.open();
    assert.equal(await p.running(page), THIS);
    assert.equal((await names(page)).length, 5);
    assert.deepEqual(p.errors, []);
  }));

  test('a new release waits for a tap, then opens whole; or it takes over when the app goes to the background', () => phone(ROOT, async (p) => {
    await p.fill(); await p.settled(await p.open());
    const second = makeRelease('second'), third = makeRelease('third');
    p.net.use(second.dir);
    const page = await p.open();
    await until(page, /A new version of the app is ready/);
    assert.equal(await p.running(page), THIS, 'nothing changes before the tap');
    await page.click('.strip-update');
    await runs(page, second.id);
    await page.waitForSelector('.league-card .lc-name');
    assert.deepEqual(await p.copies(page), [`ffcc-${second.id}`]);
    const check = async (wanted) => { await page.click('.app-version .btn'); await page.waitForFunction((w) => document.querySelector('.app-version [role=status]').textContent.includes(w), wanted, { timeout: 15_000 }); };
    await page.evaluate(() => { location.hash = '#/setup'; });
    await check('This is the newest version');
    p.net.use(third.dir);
    await check('A new version is ready');
    await until(page, /A new version of the app is ready/);
    // Something half done is there again afterwards: a message to the league, the players of a trade.
    await page.evaluate(async (l) => { (await import('/js/store.js')).updateMap('commishFlags', l, true); location.hash = '#/commish/messages'; }, LEAGUES[0]);
    await page.fill('.subview-host textarea', 'Half a message'); await page.evaluate(() => document.activeElement.blur());
    const hide = (to) => page.evaluate((state) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state }); document.dispatchEvent(new Event('visibilitychange')); }, to);
    await hide('hidden');
    await runs(page, third.id);
    await page.waitForSelector('.subview-host textarea');
    assert.equal(await page.inputValue('.subview-host textarea'), 'Half a message');
    assert.deepEqual(await p.copies(page), [`ffcc-${third.id}`]);
    const ticked = () => page.$$eval('.tf-check-main input', (l) => l.filter((x) => x.checked).map((x) => x.closest('.tf-check-row').textContent));
    await page.evaluate(() => { location.hash = '#/leagues/tradefinder'; }); await page.waitForSelector('.tf-ms-summary'); await page.click('.tf-ms-summary');
    await page.click('.tf-check-row:nth-child(3) input'); const trade = await ticked(); assert.equal(trade.length, 2, 'the one chosen beforehand, and this one'); await page.evaluate(() => document.activeElement.blur());
    const fourth = makeRelease('fourth'); p.net.use(fourth.dir);
    await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update())); await until(page, /A new version of the app is ready/);
    await hide('hidden'); await runs(page, fourth.id);
    await page.waitForSelector('.tf-ms-summary'); assert.deepEqual(await ticked(), trade);
    assert.deepEqual(p.errors, []);
  }));

  test('the step up from the version before: everything saved stays, and its copy of the app is gone', (t) => (earlier ? phone(earlier, async (p) => {
    await p.fill();
    let page = await p.open(); await plan(page); await page.waitForTimeout(700);
    const saved = await p.saved(page);
    assert.deepEqual(await p.copies(page), ['ffcc-v1']);
    p.net.use(ROOT);
    page = await p.open(); await p.settled(page);
    assert.equal(await p.running(page), THIS);
    assert.deepEqual(await p.copies(page), [`ffcc-${THIS}`]);
    assert.equal(await p.saved(page), saved);
    await p.context.setOffline(true); p.net.set('all', 'dead');
    page = await p.open();
    assert.equal((await names(page)).length, 5);
    assert.equal(await p.saved(page), saved);
    assert.deepEqual(p.errors, []);
  }) : t.skip(`${BEFORE} is not in this copy of the repository`)));

  test('the way back: the earlier files on the site take over by themselves, and everything saved stays', (t) => (earlier ? phone(ROOT, async (p) => {
    await p.fill(); await p.settled(await p.open());
    let page = await p.open(); const saved = await p.saved(page);
    p.net.use(earlier);
    page = await p.open(); // still the copy on the phone; the earlier worker is found behind it
    await becomes(page, 'the earlier worker is in charge', async () => (await caches.keys()).join() === 'ffcc-v1');
    await until(page, /A new version of the app is ready/); await page.click('.strip-update'); // no need to close the app first
    await runs(page, 'earlier'); await plan(page);
    assert.equal(await p.running(page), 'earlier');
    assert.equal(await p.saved(page), saved);
    assert.equal((await names(page)).length, 5);
    // And forward again.
    p.net.use(ROOT);
    page = await p.open(); await p.settled(page);
    assert.equal(await p.running(page), THIS); assert.equal(await p.saved(page), saved);
    assert.deepEqual(p.errors, []);
  }) : t.skip(`${BEFORE} is not in this copy of the repository`)));

  test('tapped in one window, the other one follows with its own tap', () => phone(ROOT, async (p) => {
    await p.fill(); await p.settled(await p.open());
    const next = makeRelease('windows'); p.net.use(next.dir);
    const one = await p.open(), two = await p.context.newPage();
    await two.goto(`${p.net.base}#/home`); await two.waitForSelector('.league-card .lc-name');
    await until(one, /A new version/); await until(two, /A new version/);
    await one.click('.strip-update'); await runs(one, next.id);
    assert.equal(await p.running(two), THIS, 'it is not opened again under your hands');
    await two.click('.strip-update'); await runs(two, next.id);
  }));

  test('the site goes back to the release in use and one file is wrong: the copy in use stays', () => phone(ROOT, async (p) => {
    await p.fill(); await p.settled(await p.open());
    p.net.use(makeRelease('ahead').dir);
    const page = await p.open(); await until(page, /A new version/); // waits, not taken
    p.net.use(makeRelease('mixed', (to) => writeFileSync(join(to, 'js', 'router.js'), 'of another release')).dir);
    writeFileSync(join(dir, 'mixed', 'sw.js'), readFileSync(join(ROOT, 'sw.js')));
    await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()).catch(() => {}));
    await becomes(page, 'the try is over', async () => !(await navigator.serviceWorker.getRegistration()).installing);
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(async (name) => (await caches.has(name)) && (await (await caches.open(name)).keys()).length, `ffcc-${THIS}`), FILES, 'whole');
    await p.context.setOffline(true); p.net.set('all', 'dead');
    assert.equal((await names(await p.open())).length, 5);
  }));
});
