// Check 4. Real iPhone geometry the authors did not try: status bar and home indicator, Safari's own bars, Larger Text display, landscape, 200% zoom.
//   node review/4/realphone.mjs [concept]
import { chromium, CONCEPTS, SCREENS, open, go } from './lib.mjs';
const G = { 'installed 390x844, notch': [390, 844, { top: 47, bottom: 34 }], 'Safari tab 390x664': [390, 664, {}], 'Display Zoom 320x693': [320, 693, { top: 40, bottom: 28 }], 'landscape 844x390': [844, 390, { left: 47, right: 47, bottom: 21 }], '200% zoom 195x422': [195, 422, {}] };
const PROBE = (inset) => {
  const fixed = (e) => { for (let n = e; n && n !== document.body; n = n.parentElement) if (/fixed|sticky/.test(getComputedStyle(n).position)) return n; return null; };
  let bar = innerHeight; for (const e of document.querySelectorAll('body *')) { const s = getComputedStyle(e); if (!/fixed|sticky/.test(s.position) || s.visibility === 'hidden') continue; const solid = s.pointerEvents !== 'none' ? [e] : [...e.querySelectorAll('button')]; if (e.getBoundingClientRect().width < innerWidth * 0.5) continue; for (const x of solid) { const r = x.getBoundingClientRect(); if (r.height > 20 && r.top > innerHeight * 0.3) bar = Math.min(bar, r.top); } }
  const covered = new Set(), cut = new Set(), under = new Set(), side = new Set(), w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    const t = n.textContent.trim(), p = n.parentElement; if (!t || p.closest('script,style,.sr,.vh,[hidden],.skip')) continue; const s = getComputedStyle(p); if (s.visibility === 'hidden' || +s.opacity === 0 || s.pointerEvents === 'none' || p.closest('details:not([open]) > :not(summary), #rail, .rail') || !p.checkVisibility()) continue;
    const r = document.createRange(); r.selectNodeContents(n); const q = r.getBoundingClientRect(); if (q.width < 2 || q.height < 2 || q.bottom < 0 || q.top > innerHeight) continue; const x = Math.min(innerWidth - 1, Math.max(0, q.left + q.width / 2)), y = q.top + q.height / 2;
    if (inset.top && q.top < inset.top && !fixed(p)) under.add(t.slice(0, 30)); if ((q.right > innerWidth + 1 || q.left < -1) && !p.closest('#rail,.rail,.peek')) side.add(t.slice(0, 40));
    for (let e = p; e && e !== document.body; e = e.parentElement) { const z = getComputedStyle(e); if (/hidden|clip/.test(z.overflowX) && e.scrollWidth > e.clientWidth + 1 && q.right > e.getBoundingClientRect().right + 1) { cut.add(t.slice(0, 40)); break; } }
    if (y < 0 || y >= innerHeight || (y > bar && !fixed(p))) continue;
    for (const px of [q.left + 3, x, q.right - 3]) { const top = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, px)), y); if (!top || top === p || p.contains(top) || top.contains(p) || fixed(top) !== fixed(p)) continue; let solid = null; for (let e = top; e && !e.contains(p); e = e.parentElement) { const z = getComputedStyle(e), a = z.backgroundColor.match(/[\d.]+/g) || []; if (z.backgroundImage !== 'none' || (z.backgroundColor !== 'transparent' && (a.length < 4 || +a[3] > 0.5))) solid = e; } if (solid) { covered.add(t.slice(0, 40)); break; } }
  }
  return { free: Math.round(bar - (inset.top || 0)), share: Math.round(100 * (bar - (inset.top || 0)) / innerHeight), over: document.documentElement.scrollWidth - innerWidth, pages: +(document.documentElement.scrollHeight / Math.max(1, bar)).toFixed(1), covered: [...covered], cut: [...cut], under: [...under], side: [...side].slice(0, 6) };
};
const b = await chromium.launch(), only = process.argv[2] ? [process.argv[2]] : CONCEPTS;
for (const c of only) for (const [g, [w, h, inset]] of Object.entries(G)) {
  const pg = await open(b, c, { w, h, dpr: 1 }), cdp = await pg.context().newCDPSession(pg); let ok = true;
  if (Object.keys(inset).length) await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: inset }).catch(() => { ok = false; }); await pg.waitForTimeout(250);
  const rows = []; for (const s of SCREENS) { await go(pg, s, 260); rows.push([s, await pg.evaluate(PROBE, inset)]); }
  console.log(`\n${c}, ${g}${ok ? '' : ' (insets not supported)'}: free height ${rows.map(([s, r]) => `${s} ${r.share}%`).join(', ')}; screens to scroll ${rows.map(([, r]) => r.pages).join(' ')}`);
  for (const k of ['over', 'covered', 'cut', 'under', 'side']) { const x = rows.filter(([, r]) => (k === 'over' ? r.over > 0 : r[k].length)); if (x.length) console.log(`  ${k}: ` + x.map(([s, r]) => `${s} ${k === 'over' ? r.over + 'px' : JSON.stringify(r[k].slice(0, 5))}`).join('; ').slice(0, 700)); }
  if (pg.errs.length) console.log('  errors', pg.errs.slice(0, 2)); await pg.context().close();
}
await b.close();
