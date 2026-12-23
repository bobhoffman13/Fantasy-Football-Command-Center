// Check 3. How far is the gain each concept shows from the gain it computed? Rounding both ends can double a small gain.
//   node review/4/rounding.mjs
import { chromium, open, hurt } from './lib.mjs';
const b = await chromium.launch();
const CALC = {
  'war-room': () => M.L.map((l) => { const p = M.plan(l, M.startLineup(l)); return { l: l.id, a: p.win[0], b: p.win[1], sa: Math.round(p.win[0]), sb: Math.round(p.win[1]) }; }),
  broadcast: () => FFCC.leagues.map((l) => { const p = plan(l); return { l: l.id, a: p.now.win, b: p.top.win, sa: win5(p.now.win), sb: win5(p.top.win) }; }),
  desk: () => Calc.LG.map((l) => { const a = Calc.odds(l, Calc.current(l)), z = Calc.odds(l, Calc.advised(l)), n = (o) => 5 * Calc.sundays(o).filter((x) => x > 0).length; return { l: l.id, a: a.win, b: z.win, sa: n(a), sb: n(z) }; }),
};
for (const c of Object.keys(CALC)) for (const scene of ['sunday', 'ruled out']) {
  const pg = await open(b, c, {}); if (scene !== 'sunday') await hurt(pg, c); const rows = await pg.evaluate(CALC[c]);
  const f = (x) => x.toFixed(1), err = rows.map((r) => (r.sb - r.sa) - (r.b - r.a));
  console.log(`\n${c}, ${scene}: ` + rows.map((r) => `${r.l.slice(4)} computed ${f(r.a)} to ${f(r.b)} (+${f(r.b - r.a)}), shown ${r.sa} to ${r.sb} (+${r.sb - r.sa})`).join('; ') + `\n  mean gain computed ${f(rows.reduce((s, r) => s + r.b - r.a, 0) / 5)}, shown ${f(rows.reduce((s, r) => s + r.sb - r.sa, 0) / 5)}; largest error ${f(Math.max(...err.map(Math.abs)))}`);
  if (scene === 'sunday') console.log('  doubt drawn on Home:', await pg.evaluate((c) => c === 'war-room' ? [...document.querySelectorAll('#board .stage *')].filter((e) => /^\d+%/.test(e.innerText || '') && getComputedStyle(e).position === 'absolute').map((e) => `${e.innerText.replace(/\s+/g, ' ')} ${Math.round(e.getBoundingClientRect().height)}px`).join(', ') : c === 'broadcast' ? 'bracket of 20 points in every league' : 'text only: give or take one', c));
  await pg.context().close();
}
await b.close();
