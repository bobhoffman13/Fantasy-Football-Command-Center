// Check 5. A thumb is not a mouse: aim at every control with a 1.2 mm error (standard deviation, 7.7 points on this phone) and count the taps that open something else.
//   node review/4/thumb.mjs      Also: words and small text above the fold, controls in the top third, and height of the page.
import { chromium, CONCEPTS, SCREENS, open, go } from './lib.mjs';
const PROBE = () => {
  const SEL = 'button,a[href],input,select,summary,[role=button],[data-act],[data-do],[data-go]', seedy = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })(), gauss = () => Math.sqrt(-2 * Math.log(seedy())) * Math.cos(6.283185 * seedy());
  const hitOf = (x, y) => { const e = document.elementFromPoint(x, y); if (!e) return null; const lane = e.closest('[data-lane]'), d = e.closest(SEL); if (d && !(lane && lane.contains(d) && d.matches('.man'))) return d; if (!lane) return d; let best = null, far = 60; for (const m of lane.querySelectorAll('.man')) { const r = m.getBoundingClientRect(), q = Math.hypot(x - r.left - r.width / 2, y - r.top - r.height / 2); if (q < far) { far = q; best = m; } } return best; };
  const list = [...document.querySelectorAll(SEL)].filter((e) => { const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return r.width > 0 && y > 0 && y < innerHeight && x > 0 && x < innerWidth && e.checkVisibility() && hitOf(x, y) === e; });
  const rows = list.map((e) => { const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; let wrong = 0, none = 0; for (let i = 0; i < 300; i++) { const h = hitOf(x + 7.7 * gauss(), y + 7.7 * gauss()); if (h !== e) h ? wrong++ : none++; } return { n: (e.getAttribute('aria-label') || e.innerText || e.tagName).replace(/\s+/g, ' ').trim().slice(0, 34), w: Math.round(r.width), h: Math.round(r.height), y: Math.round(100 * y / innerHeight), wrong: wrong / 3, none: none / 3 }; });
  let words = 0, chars = 0, small = 0, min = 99; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) { const t = n.textContent.trim(), p = n.parentElement; if (!t || !p.checkVisibility() || p.closest('nav,.sr,.vh,.skip,script,style')) continue; const g = document.createRange(); g.selectNodeContents(n); const r = g.getBoundingClientRect(); if (r.width < 2 || r.bottom < 4 || r.top > innerHeight - 4 || r.right < 0 || r.left > innerWidth) continue; const f = parseFloat(getComputedStyle(p).fontSize); words += t.split(/\s+/).length; chars += t.length; if (f < 14) small += t.length; min = Math.min(min, f); }
  return { rows, words, small: Math.round(100 * small / chars), min: +min.toFixed(1), high: rows.filter((r) => r.y < 33).length, n: rows.length };
};
const b = await chromium.launch();
for (const c of CONCEPTS) {
  const pg = await open(b, c, {}), all = []; const den = [];
  for (const s of SCREENS) { await go(pg, s); const r = await pg.evaluate(PROBE); den.push(`${s} ${r.words}w ${r.small}%<14 min${r.min} top${r.high}/${r.n}`); all.push(...r.rows.map((x) => ({ s, ...x }))); }
  const bad = all.filter((x) => x.wrong >= 5).sort((a, z) => z.wrong - a.wrong), per = {}; for (const x of all) (per[x.s] ??= []).push(x.wrong);
  console.log(`\n${c}: ${den.join(' | ')}\n  wrong target, mean per screen: ${Object.entries(per).map(([s, v]) => `${s} ${(v.reduce((a, z) => a + z, 0) / v.length).toFixed(1)}%`).join(', ')}\n  controls that open something else in 5% of taps or more: ${bad.length} of ${all.length}\n  worst: ${bad.slice(0, 7).map((x) => `${x.s} "${x.n}" ${x.w}x${x.h} ${x.wrong.toFixed(0)}%`).join('; ')}`);
  await pg.context().close();
}
await b.close();
