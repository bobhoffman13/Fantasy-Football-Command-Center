// Check 10. Where does the answer stand on the first screen (390 x 844), and how many words stand above it?
//   node review/4/answers.mjs
import { chromium, CONCEPTS, open, go, hurt } from './lib.mjs';
const A = { hurt: ['is out', 'is out', 'is out'], next: ['over Jessamine', 'Larkspurr', 'Summit and Copper'], team: ['Hole', 'bare at receiver', 'last at receiver'], trade: ['Send it', 'Worth asking', 'Offer Mossgrove'], draft: ['Take Tamsworth.', 'Tamsworth', 'Take Tamsworth'], player: ['Start him in Copper', 'Hold him', 'Hold Northrupe'] };
const b = await chromium.launch();
for (const [i, c] of CONCEPTS.entries()) {
  const out = [];
  for (const [s, ph] of Object.entries(A)) {
    const pg = await open(b, c, { dpr: 1 }); s === 'hurt' ? await hurt(pg, c) : await go(pg, s);
    out.push(`${s} ` + await pg.evaluate((p) => {
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), L = [];
      for (let n; (n = w.nextNode());) { const t = n.textContent.trim(), e = n.parentElement; if (!t || !e.checkVisibility() || e.closest('nav,.sr,.vh,.skip,script,style')) continue; const g = document.createRange(); g.selectNodeContents(n); const r = g.getBoundingClientRect(); if (r.width >= 2 && r.bottom >= 0 && r.top <= innerHeight) L.push({ t, y: r.top + r.height / 2 }); }
      const e = [...document.querySelectorAll('h1,h2,h3,p,b,span,div,button,strong')].filter((x) => x.checkVisibility() && x.innerText?.replace(/\s+/g, ' ').includes(p)).map((x) => ({ r: x.getBoundingClientRect(), n: x.innerText.length })).filter((x) => x.r.height > 0 && x.r.top < innerHeight && x.r.bottom > 0).sort((a, z) => a.n - z.n)[0];
      return e ? `${Math.round(100 * (e.r.top + e.r.height / 2) / innerHeight)}% down, ${L.filter((l) => l.y < e.r.top).reduce((k, l) => k + l.t.split(/\s+/).length, 0)} words above` : 'not on the first screen';
    }, ph[i])); await pg.context().close();
  }
  console.log(`${c}: ${out.join(' | ')}`);
}
await b.close();
