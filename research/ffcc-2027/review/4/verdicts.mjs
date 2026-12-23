// Check 1. Same sample trade, three verdicts: is it the evidence that differs, or a slider nobody has touched?
//   node review/4/verdicts.mjs      Moves each slider through the whole range by its own input event and reads headline and button from the page.
import { chromium, CONCEPTS, open, go } from './lib.mjs';
const b = await chromium.launch();
const READ = {
  'war-room': () => ({ say: document.querySelector('#verdict b').innerText.trim(), btn: document.querySelector('[data-act="copy"]').innerText.trim() + (document.querySelector('[data-act="copy"]').classList.contains('quiet') ? ' (quiet)' : '') }),
  broadcast: () => ({ say: document.querySelector('#view h1, #view .say, #view h2').innerText.replace(/\s+/g, ' ').trim(), btn: [...document.querySelectorAll('#strap button')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()).join(' / ') }),
  desk: () => ({ say: document.querySelector('#say').innerText.replace(/\s+/g, ' ').trim(), btn: document.querySelector('#act').innerText.replace(/\s+/g, ' ').trim(), n: document.querySelector('.row.sum')?.innerText.replace(/\s+/g, ' ').trim() }),
};
for (const c of CONCEPTS) {
  const pg = await open(b, c, {}); await go(pg, 'trade');
  const info = await pg.evaluate(() => { const r = document.querySelector('input[type=range]'); const box = r?.getBoundingClientRect(); return r && { min: r.min, max: r.max, step: r.step, value: r.value, left: r.closest('label,div,section')?.innerText.replace(/\s+/g, ' ').slice(0, 90), y: Math.round(box.top), h: Math.round(box.height), x: Math.round(box.left), w: Math.round(box.width) }; });
  console.log(`\n=== ${c}`, JSON.stringify(info), JSON.stringify(await pg.evaluate(READ[c])));
  // weight on THIS SEASON in percent, whatever way round the concept draws its slider
  const flip = c === 'broadcast', runs = [];
  for (let w = 0; w <= 100; w += 5) {
    const v = flip ? 100 - w : w;
    await pg.evaluate((v) => { const r = document.querySelector('input[type=range]'), k = +r.max; r.value = String(+r.min + (k - +r.min) * v / 100); r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); }, v);
    await pg.waitForTimeout(60); const x = await pg.evaluate(READ[c]), key = `${x.say} | ${x.btn}`; if (runs.at(-1)?.key === key) runs.at(-1).to = w; else runs.push({ from: w, to: w, key });
  }
  for (const r of runs) console.log(`  this season ${String(r.from).padStart(3)} to ${String(r.to).padStart(3)}%: ${r.key.slice(0, 200)}`);
  await pg.context().close();
}
// The same arithmetic outside the pages, straight from the sample.
const pg = await open(b, 'war-room', {}); console.log('\nsample blend', await pg.evaluate(() => { const M = window.M, d = M.deal(['2028.2'], []); return JSON.stringify({ now: d.now, future: d.future, at: [0, 0.35, 0.5, 0.6, 1].map((w) => [w, +M.verdict(d, w).score.toFixed(2), M.verdict(d, w).say]) }); }));
// The sterner case. Real players like these kept 50% (27 receivers) and 19% (13 backs) of their price after two years (k-ux/desk/value-spread.json, REAL, few cases).
const F = await pg.evaluate(() => { const g = FFCC.players[FFCC.trade.give.find((x) => x.id).id].sf, r = FFCC.players[FFCC.trade.get[0].id].sf; return { g, r, later: Math.round(0.5 * r - 0.19 * g - 850 * 0.9) }; });
const at = (w, now, fut) => w * now + (1 - w) * fut, word = (x) => (x >= 2 ? 'send' : x >= 1 ? 'worth asking' : 'below one: not worth it'); console.log(`prices ${F.r} for ${F.g} and a 2nd. Value in two years: shown +2,700, with real fading ${F.later > 0 ? '+' : ''}${F.later}`);
for (const [who, w, now] of [['war-room', 0.35, 0.36], ['broadcast', 0.6, 0.36]]) console.log(`  ${who} at its own starting weight ${w}: sample ${at(w, now, 3).toFixed(2)} ${word(at(w, now, 3))}; real fading ${at(w, now, F.later / 900).toFixed(2)} ${word(at(w, now, F.later / 900))}`);
console.log(`  "Send it" needs 2.00: with real fading the best any weight can reach is ${Math.max(0.36, F.later / 900).toFixed(2)}`); const dk = await open(b, 'desk', {}); console.log('  desk at half and half: sample', await dk.evaluate(() => `${Calc.clear(0.5, true)} of 20, real fading ${Calc.stern(0.5, true)} of 20, bar ${Calc.BAR}`).catch(async () => (await go(dk, 'trade'), dk.evaluate(() => document.querySelector('#lede').innerText))));
// War Room already holds the real outcomes pair by pair (KEEP in model.js) but uses only their width. This is their middle.
{ const { readFileSync } = await import('node:fs'), { join } = await import('node:path'), { UX } = await import('./lib.mjs'), src = readFileSync(join(UX, 'war-room/model.js'), 'utf8'), row = (k) => JSON.parse(src.match(new RegExp(`const KEEP = \\{[^}]*${k}: (\\[[^\\]]*\\])`))[1].replace(/([[ ])\./g, '$10.'));
  const d = row('WR').flatMap((w) => row('RB').map((r) => w * F.r - r * F.g)).sort((x, y) => x - y), q = (x) => d[Math.round(x * (d.length - 1))] - 850 * 0.9, words = (x) => (x >= 2 ? 'Send it' : x >= 1 ? 'Worth asking' : x >= 0.5 ? 'Too close' : 'Leave it'), sc = 0.35 * 0.36 + 0.65 * q(0.5) / 900;
  console.log(`  War Room's own table: middle ${Math.round(q(0.5))}, middle half ${Math.round(q(0.25))} to ${Math.round(q(0.75))}; at its starting weight ${sc.toFixed(2)} "${words(sc)}", best at any weight ${Math.max(0.36, q(0.5) / 900).toFixed(2)}`); }
await b.close();
