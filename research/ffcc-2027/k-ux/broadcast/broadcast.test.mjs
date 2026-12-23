// Broadcast's own checks, in under a minute.   node --test k-ux/broadcast/broadcast.test.mjs      Everything in the sample is invented.
import test from 'node:test'; import assert from 'node:assert/strict'; import vm from 'node:vm';
import { createRequire } from 'node:module'; import { readFileSync, readdirSync } from 'node:fs'; import { dirname, join } from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), read = (f) => readFileSync(join(here, f), 'utf8'), close = (a, b, d, text) => assert.ok(Math.abs(a - b) <= d, `${text}: ${a} is not ${b}`);
let pw; const req = createRequire(import.meta.url); try { pw = req('playwright'); } catch { pw = createRequire('/opt/')('playwright'); }

/** The arithmetic without a page: sample, shared brain and our model in one context. */
function world(patch = () => {}) {
  const c = vm.createContext({ console, localStorage: { getItem: () => null, setItem() {} } }); c.window = c;
  vm.runInContext(read('../shared/demo.js'), c); patch(c.FFCC); vm.runInContext(read('../shared/brain.js'), c); vm.runInContext(read('js/model.js'), c); return (x) => vm.runInContext(x, c);
}
const way = (a) => a.map((m) => `${m.at} ${m.out}>${m.in}`).sort().join(', ');
/** One projection per team is missing, as after a download that broke off. `at` says which starter. */
const lose = (at) => (D) => { D.gone = []; for (const l of D.leagues) { const s = l.matchup.current.starters[at]; D.gone.push(s.id); for (const o of [s, ...l.roster.filter((x) => x.id === s.id)]) for (const k of ['proj', 'floor', 'ceil', 'sd']) delete o[k]; } };

test('chances and moves are the shared ones', () => {
  const w = world(), D = w('FFCC'); let extra = 0;
  for (const l of D.leagues) {
    const k = w(`week(LG['${l.id}'])`), m = l.matchup, more = k.legal.filter((c) => !m.changes.some((x) => x.start === c.start)); close(k.now.win, m.current.win, 0.06, `${l.name} now`);
    if (!more.length && k.legal.length === m.changes.length) { close(k.top.win, m.best.win, 0.06, `${l.name} best`); assert.equal(way(k.moves), way(m.moves), l.name); }
    for (const c of more) { extra++; assert.ok(c.points >= 2 && c.win > 0 && l.matchup.risk?.start === c.start, `${l.name}: ${c.start} is an improvement the data itself reports`); }
    const line = [...k.base]; for (const x of k.moves) line[x.at] = x.in; assert.deepEqual([...line], [...k.line], 'the moves lead from Sleeper to the plan');
    for (const x of k.moves) assert.ok(![x.in, x.out].some((id) => id && w(`B.man(LG['${l.id}'], '${id}')`).played), 'nobody whose game has begun is moved');
    for (const c of k.all) if (c.points < 2) assert.ok(c.same && k.off.includes(c), 'under two points a week is about the same, and stays as it is');
  }
  assert.equal(extra, 0, 'the shared line-up counts who may not play, so there is nothing to add');
});
test('a starter is ruled out: the three chances and the moves are the shared ones', () => {
  const w = world(), R = w('FFCC.moments.ruledOut'); w('ruleOut(true)');
  for (const [id, r] of Object.entries(R.leagues)) { const k = w(`week(LG['${id}'])`); close(k.now.win, r.ignored.win, 0.06, 'ignored'); close(k.only.win, r.only.win, 0.06, 'replace him'); assert.equal(way(w(`B.moves(LG['${id}'], week(LG['${id}']).base, week(LG['${id}']).only.line)`)), way(r.only.moves)); }
});
test('missing is not zero: the man keeps his place, nobody is called out, the chance does not fall', () => {
  const was = world(); let seen = 0;
  for (const at of [0, 2, 4, 6]) { const w = world(lose(at)); w('FFCC').leagues.forEach((l, i) => { const id = w('FFCC').gone[i], k = w(`week(LG['${l.id}'])`), before = was(`week(LG['${l.id}'])`); if (w(`PL['${id}'].ppg`) == null) return; seen++;
    assert.ok(k.line.includes(id), `${l.name}: ${id} keeps his place`); assert.equal(k.hole.length, 0, 'nobody is out'); assert.ok(Number.isFinite(k.now.win) && Number.isFinite(k.top.win)); close(k.now.win, before.now.win, 12, `${l.name} chance`); }); }
  assert.ok(seen >= 16);
});
test('no word about managers says he or she', () => { for (const f of readdirSync(join(here, 'js'))) assert.doesNotMatch(read(`js/${f}`).replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, ''), /\b(she|her|hers)\b/i, f); });

/* ---------- the page ---------- */
const FILE = pathToFileURL(join(here, 'index.html')).href, b = await pw.chromium.launch(); test.after(() => b.close());
async function open({ w = 390, h = 844, theme = 'dark', calm = true, patch, hash = '' } = {}) {
  const c = await b.newContext({ viewport: { width: w, height: h }, colorScheme: theme, isMobile: true, hasTouch: true, reducedMotion: calm ? 'reduce' : 'no-preference' }), pg = await c.newPage(); pg.setDefaultTimeout(4000); pg.errs = []; pg.on('pageerror', (e) => pg.errs.push(String(e.stack).slice(0, 300)));
  if (patch) await pg.addInitScript(`Object.defineProperty(window, 'FFCC', { configurable: true, set(v) { (${patch})(v); Object.defineProperty(window, 'FFCC', { value: v, writable: true, configurable: true }); } });`);
  await pg.goto(FILE + hash); await pg.waitForFunction('typeof window.__go === "function"'); await pg.waitForTimeout(150); pg.go = async (n) => { await pg.evaluate((x) => window.__go(x), n); await pg.waitForTimeout(60); };
  pg.text = (q) => pg.locator(q).first().innerText().then((t) => t.replace(/\s+/g, ' ')); return pg;
}
test('(a) the bar stays on "N to set in Sleeper", also after a reload, until every move is ticked', async () => {
  const pg = await open(); await pg.locator('[data-k=moment]').first().tap(); assert.match(await pg.text('h1'), /is out/); const level = () => pg.evaluate(() => Math.round(chanceOf(LG['syn-d1'], inSleeper(LG['syn-d1'])).win)), low = await level();
  await pg.locator('#strap .cap').tap(); const n = await pg.locator('.todo-row').count(); assert.ok(n >= 3); assert.match(await pg.text('.set-l li'), /for|slot/);
  await pg.waitForTimeout(400); await pg.go('home'); assert.match(await pg.text('#strap'), new RegExp(`${n} to set in Sleeper`)); assert.equal(await level(), low, 'our plan does not raise the chance');
  await pg.reload(); await pg.waitForFunction('typeof window.__go === "function"'); assert.match(await pg.text('#strap'), new RegExp(`${n} to set in Sleeper`)); assert.match(await pg.text('.wall p'), /until Sleeper has your moves/);
  await pg.locator('#strap .cap').tap();
  for (let k = n - 1; k >= 0; k--) { await pg.locator('.todo-row[aria-checked=false]').first().tap(); if (k) assert.match(await pg.text('#strap'), new RegExp(`${k} to set in Sleeper`)); }
  assert.doesNotMatch(await pg.text('#strap'), /to set in Sleeper/); assert.ok(await level() > low, 'now Sleeper has it'); await pg.go('home'); assert.doesNotMatch(await pg.text('h1'), /is out/); assert.deepEqual(pg.errs, []); await pg.context().close();
});
test('(b) a questionable man says so in his row, with the news time, and his gain is counted', async () => {
  const pg = await open({ hash: '#lineup' }), row = await pg.text('.swap:has(.sw-q)'); assert.match(row, /Questionable: \d+% of such men play\. News at \d+:\d\d/);
  const c = await pg.evaluate(() => { const l = LG[S.league], c = week(l).all.find((x) => B.man(l, x.start).status === 'Questionable'), a = B.man(l, c.start), o = B.man(l, c.sit); return { shown: Math.round(c.points), counted: a.plays * a.proj, sit: o.proj, points: c.points }; });
  assert.match(row, new RegExp(`\\+${c.shown} `)); assert.ok(c.points > c.counted - c.sit - 0.05, 'at least what is left when he sits and nobody comes in'); await pg.context().close();
});
test('(c) on a small phone the swaps start below the chance, and no tap is lost after a league is opened', async () => {
  for (const h of [667, 664, 568]) { const pg = await open({ w: 375, h, hash: '#lineup' }), r = await pg.evaluate(() => [document.querySelector('.big.now').getBoundingClientRect().bottom, document.querySelector('.lu ul').getBoundingClientRect().top]); assert.ok(r[1] >= r[0], `${h}: rows start at ${r[1]}, words end at ${r[0]}`); await pg.context().close(); }
  const pg = await open({ w: 375, h: 667, calm: false });
  for (const wait of [0, 60, 200]) { await pg.go('home'); const lane = await pg.locator('.lane').first().boundingBox(); await pg.touchscreen.tap(lane.x + 30, lane.y + 250); await pg.waitForTimeout(wait); const was = await pg.evaluate(() => [document.querySelector('.sw-tog').getAttribute('aria-pressed'), ...(({ x, y }) => [x + 20, y + 20])(document.querySelector('.sw-tog').getBoundingClientRect())]); await pg.touchscreen.tap(was[1], was[2]); assert.notEqual(await pg.locator('.sw-tog').first().getAttribute('aria-pressed'), was[0], `${wait} ms after`); await pg.waitForTimeout(350); }
  assert.deepEqual(pg.errs, []); await pg.context().close();
});
test('missing is not zero on the page either', async () => {
  const pg = await open({ patch: String(lose(3)).replace('starters[at]', 'starters[3]') }); assert.doesNotMatch(await pg.text('h1'), /is out/);
  for (const s of ['next', 'team', 'trade', 'draft', 'player', 'lineup']) { await pg.go(s); assert.doesNotMatch(await pg.text('main'), /NaN|undefined|null|Ruled out/, s); }
  for (let k = 0; k < 5; k++) { await pg.locator('#desk .cell').nth(k).tap(); await pg.waitForTimeout(60); assert.match(await pg.text('.detail'), /No projection/); }
  assert.deepEqual(pg.errs, []); await pg.context().close();
});
test('one verdict: headline, button and slider start where the shared word stands, and #screen opens a screen', async () => {
  const pg = await open({ hash: '#trade' }), word = await pg.evaluate(() => FFCC.trade.verdict.word); assert.equal(await pg.locator('h1').first().getAttribute('aria-label'), word); assert.equal(+(await pg.locator('#care').inputValue()), await pg.evaluate(() => FFCC.trade.verdict.limit));
  assert.doesNotMatch(await pg.text('main'), /\b(he|him|his)\b|% (chance|likely)|says yes|will accept/i); const seen = new Set();
  for (let v = 10; v <= 800; v += 10) { const [h, s] = await pg.evaluate((x) => { const e = document.querySelector('#care'); e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); return [document.querySelector('h1').getAttribute('aria-label'), document.querySelector('#strap').innerText]; }, v); seen.add(h); assert.equal(/Copy the opener/.test(s), h === 'Offer it', `${v}: ${h} against ${s}`); }
  assert.deepEqual([...seen], ['Leave it', 'Too close to call', 'Offer it']); await pg.context().close();
});
test('the draft button copies the name and never says that he is picked', async () => {
  const pg = await open({ hash: '#draft' }); const n = await pg.evaluate(() => DR.taken.length); await pg.locator('#strap .cap').tap(); await pg.waitForTimeout(100); assert.match(await pg.text('#strap'), /Pick him in Sleeper/); await pg.waitForTimeout(1200); assert.equal(await pg.evaluate(() => DR.taken.length), n, 'the pick is only noted when you say so');
  await pg.locator('#strap .cap').tap(); await pg.waitForTimeout(80); assert.ok(await pg.evaluate(() => DR.taken.length) > n); await pg.context().close();
});
test('eight screens, three sizes, day and night: no error, nothing sideways, no letter under 12 px, "Sample data" in sight', async () => {
  for (const [w, h] of [[390, 844], [375, 667], [844, 390]]) for (const theme of ['dark', 'light']) { const pg = await open({ w, h, theme });
    for (const m of ['gameday', 'scratch']) { await pg.evaluate((v) => { setMoment(v); }, m); for (const s of ['home', 'next', 'lineup', 'trade', 'team', 'player', 'set', ...(m === 'scratch' ? ['draft'] : [])]) { await pg.go(s);
      const r = await pg.evaluate(() => { const see = (e) => { const q = e.getBoundingClientRect(); return q.width > 0 && q.bottom > 0 && q.top < innerHeight && q.left >= 0 && q.right <= innerWidth + 1; }; return { over: document.documentElement.scrollWidth - innerWidth, tiny: [...document.querySelectorAll('main *, #desk *, #strap *')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) && !e.closest('svg') && parseFloat(getComputedStyle(e).fontSize) < 12).length, sample: [...document.querySelectorAll('.smp')].filter(see).length }; });
      assert.deepEqual(r, { over: 0, tiny: 0, sample: 1 }, `${s} ${m} ${w}x${h} ${theme}`); } }
    assert.deepEqual(pg.errs, []); await pg.context().close(); }
});
