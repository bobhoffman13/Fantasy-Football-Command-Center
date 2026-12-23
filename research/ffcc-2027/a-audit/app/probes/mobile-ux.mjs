// Tap targets, text size, contrast, overflow, truncated names, tab strip, scroll position, labels.
import { writeFileSync } from 'node:fs';
import { buildWorld, leagueId } from '../lib/world.mjs';
import * as H from '../lib/harness.mjs';

const VIEWS = ['home', 'home+plans', 'leagues/lineup', 'leagues/matchup', 'leagues/freeagents', 'leagues/rosterrank', 'leagues/tradefinder', 'leagues/draft', 'leagues/targets', 'leagues/transactions', 'leagues/waivers', 'commish/messages', 'commish/dues', 'tools/playoff', 'tools/draft', 'setup'];
const AUDIT = () => {
  const lum = (c) => { const a = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; };
  const rgba = (s) => { const m = s.match(/[\d.]+/g).map(Number); return m.length > 3 ? m : [...m.slice(0, 3), 1]; };
  const bg = (e) => { // composite every translucent layer down to the page colour
    const layers = []; for (let n = e; n; n = n.parentElement) { const st = getComputedStyle(n); let c = rgba(st.backgroundColor); if (st.backgroundImage !== 'none' && c[3] === 0) c = null; if (c && c[3] > 0) { layers.push(c); if (c[3] === 1) break; } }
    let out = [11, 16, 32]; for (const c of layers.reverse()) out = out.map((v, i) => v * (1 - c[3]) + c[i] * c[3]); return out;
  };
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const main = document.querySelector('#app');
  const low = {}, size = {}, tap = [], cut = [], unnamed = [];
  let texts = 0;
  for (const e of main.querySelectorAll('*')) {
    if (!vis(e)) continue;
    const own = [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(' ');
    const st = getComputedStyle(e);
    if (own && !/^\p{Extended_Pictographic}/u.test(own)) {
      texts++;
      const f = parseFloat(st.fontSize); if (f < 12) size[f] = (size[f] || 0) + 1;
      const fg = rgba(st.color), b = bg(e), l1 = lum(fg.slice(0, 3)), l2 = lum(b);
      const k = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      if (k < 4.5) { const key = `${e.className || e.tagName}`.toString().slice(0, 40); (low[key] ||= { ratio: Math.round(k * 100) / 100, n: 0, example: own.slice(0, 24), px: f }).n++; }
      if (st.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1) cut.push({ text: own.slice(0, 40), shown: Math.round((e.clientWidth / e.scrollWidth) * 100), px: e.clientWidth, cls: e.className });
    }
    if (e.matches('button,a[href],input:not([type=file]),select,summary,textarea')) {
      const box = e.matches('input[type=checkbox]') && e.closest('label') ? e.closest('label') : e;
      const r = box.getBoundingClientRect();
      if (r.height < 44 || r.width < 44) tap.push({ name: (e.getAttribute('aria-label') || e.innerText || e.placeholder || e.tagName).trim().slice(0, 24), w: Math.round(r.width), h: Math.round(r.height), cls: String(e.className).slice(0, 30) });
      const named = e.getAttribute('aria-label') || e.labels?.length || (e.matches('button,a,summary') && e.innerText.trim());
      if (!named) unnamed.push(`${e.tagName.toLowerCase()}${e.placeholder ? ` (placeholder "${e.placeholder.slice(0, 24)}")` : ''} near "${(e.parentElement.innerText || '').split('\n')[0].slice(0, 24)}"`);
    }
  }
  const strip = document.querySelector('.subnav'), act = document.querySelector('.subnav-tab.active');
  let tab = null; if (strip && act) { const a = act.getBoundingClientRect(), s = strip.getBoundingClientRect(); tab = { active: act.innerText, fully_visible: a.left >= s.left - 1 && a.right <= s.right + 1, any_visible: a.left < s.right, tabs_fully_visible: [...strip.children].filter((x) => x.getBoundingClientRect().right <= s.right + 1).length, of: strip.children.length }; }
  return { overflowX: document.documentElement.scrollWidth - innerWidth, height: document.documentElement.scrollHeight, screens: Math.round((document.documentElement.scrollHeight / innerHeight) * 10) / 10, nodes: document.querySelectorAll('*').length, texts, below12px: size, lowContrast: low, tapBelow44: tap.length, tapTotal: main.querySelectorAll('button,a[href],input:not([type=file]),select,summary').length, tapWorst: tap.sort((a, b) => a.h * a.w - b.h * b.w).slice(0, 6), truncated: cut, unnamed, tab };
};

const out = { widths: {}, scroll: {}, misc: {} };
const world = buildWorld({ week: 15 });
for (const [w, h] of [[375, 667], [390, 844], [430, 932]]) {
  await H.withApp({ world, context: { viewport: { width: w, height: h } }, seed: { settings: { commishFlags: { [leagueId(0)]: true }, globalLeagueId: leagueId(3), interestPlayers: world.data[leagueId(3)].rosters.slice(1, 4).map((r) => r.players[0]), thresholds: { [leagueId(3)]: 100 } } } }, async ({ page }) => {
    const rows = {};
    for (const v of VIEWS) {
      await H.go(page, v.replace('+plans', ''));
      if (v === 'home+plans') { for (const t of await page.locator('.lc-toggle').all()) if (await t.getAttribute('aria-expanded') === 'false') await t.click(); await H.settled(page); }
      rows[v] = await page.evaluate(AUDIT);
      if (w === 375) await page.screenshot({ path: `/tmp/audit-app/375-${v.replace(/\W/g, '-')}.png` });
    }
    out.widths[w] = rows;
    if (w === 390) {
      // Does a new screen open at the top?
      for (const [from, to] of [['home', 'setup'], ['setup', 'home'], ['leagues/freeagents', 'setup'], ['setup', 'tools/draft'], ['setup', 'leagues/lineup']]) {
        await H.go(page, from); await page.evaluate(() => window.scrollTo(0, 900)); const y0 = await page.evaluate(() => scrollY);
        await H.go(page, to); out.scroll[`${from} -> ${to}`] = { scrolled_to: y0, new_screen_opens_at: await page.evaluate(() => Math.round(scrollY)), page_height: await page.evaluate(() => document.documentElement.scrollHeight) };
      }
      await page.screenshot({ path: '/tmp/audit-app/scroll-setup.png' });
      out.misc.reduced_motion_rules = await page.evaluate(() => [...document.styleSheets].flatMap((s) => [...s.cssRules]).filter((r) => r.media && /prefers-reduced-motion/.test(r.media.mediaText)).length);
      out.misc.focus_visible_rules = await page.evaluate(() => [...document.styleSheets].flatMap((s) => [...s.cssRules]).filter((r) => /:focus/.test(r.selectorText || '')).length);
      out.misc.viewport = await page.evaluate(() => document.querySelector('meta[name=viewport]').content);
      out.misc.landmarks = await page.evaluate(() => ({ headings: document.querySelectorAll('h1,h2,h3').length, navCurrent: document.querySelectorAll('[aria-current]').length, liveRegions: document.querySelectorAll('[aria-live],[role=status],[role=alert]').length, tooltipsOnly: [...document.querySelectorAll('[title]')].length }));
      out.misc.focus_after_navigation = await page.evaluate(() => document.activeElement?.tagName);
    }
  });
}
writeFileSync(new URL('../results/mobile-ux.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
// compact summary
for (const [w, rows] of Object.entries(out.widths)) {
  console.log(`\n== ${w}px`);
  for (const [v, r] of Object.entries(rows)) console.log(v.padEnd(22), `over ${r.overflowX} h ${r.height} (${r.screens} screens) nodes ${r.nodes} tap<44 ${r.tapBelow44}/${r.tapTotal} <12px ${JSON.stringify(r.below12px)} low ${Object.values(r.lowContrast).reduce((a, b) => a + b.n, 0)} cut ${r.truncated.length} unnamed ${r.unnamed.length} tab ${r.tab ? `${r.tab.active} vis=${r.tab.fully_visible}/${r.tab.any_visible} ${r.tab.tabs_fully_visible}of${r.tab.of}` : '-'}`);
}
console.log(out.scroll, out.misc);
