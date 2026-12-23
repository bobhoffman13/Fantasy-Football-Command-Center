// Every screen at three iPhone sizes and on a desktop: sideways scrolling, tap size, text size, contrast, names for screen
// readers, what the notch and the bottom bar cover, and how many taps and screens the weekly jobs take over five leagues.
//   node research/ffcc-2027/a-audit/platform/browser/usability.mjs     writes results/usability.json; pictures in /tmp/a-platform/shots
import { mkdirSync } from 'node:fs';
import { openLab, settle, go, save, SCREENS, LEAGUES, SIZES, TMP } from './lab.mjs';

mkdirSync(`${TMP}/shots`, { recursive: true });
const NOTCH = { top: 59, bottom: 34, left: 0, right: 0 };   // iPhone 14 Pro and later, portrait
const SIDE = { top: 0, bottom: 21, left: 59, right: 59 };   // the same phone on its side

// Runs in the page. Sizes are CSS pixels, the same unit as iOS points.
const measure = () => {
  const visible = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return e.checkVisibility() && r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0; };
  const cls = (e) => `${e.tagName.toLowerCase()}${[...e.classList].map((c) => `.${c}`).join('')}`;
  const rgb = (c) => { const m = c.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m[3] ?? 1 }; };
  const over = (a, b) => ({ r: a.r * a.a + b.r * (1 - a.a), g: a.g * a.a + b.g * (1 - a.a), b: a.b * a.a + b.b * (1 - a.a), a: 1 });
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const behind = (e) => { const layers = []; for (let n = e; n; n = n.parentElement) { const s = getComputedStyle(n); if (s.backgroundImage !== 'none') return null; const c = rgb(s.backgroundColor); if (c.a > 0) layers.push(c); if (c.a === 1) break; } return layers.reverse().reduce((b, c) => over(c, b), { r: 11, g: 16, b: 32, a: 1 }); };
  const hex = (c) => `#${[c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

  const targets = [...document.querySelectorAll('button, a[href], input, select, textarea')].filter((e) => visible(e) && e.type !== 'file').map((e) => {
    const box = (e.type === 'checkbox' || e.type === 'radio') && e.closest('label') ? e.closest('label') : e; const r = box.getBoundingClientRect();
    const name = (e.labels?.length && [...e.labels].map((l) => l.innerText).join(' ')) || e.getAttribute('aria-label') || e.title || (/^(BUTTON|A)$/.test(e.tagName) ? e.innerText : '');
    return { c: cls(e), w: Math.round(r.width), h: Math.round(r.height), top: r.top, field: /^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName), name: name.trim(), hint: e.placeholder || '' };
  });
  const texts = []; const walk = document.createTreeWalker(document.querySelector('#app'), NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const e = n.parentElement; if (!n.data.trim() || !visible(e) || e.closest('option')) continue;
    const s = getComputedStyle(e), size = parseFloat(s.fontSize), bg = behind(e);
    const emoji = !/[\p{L}\p{N}]/u.test(n.data);
    texts.push({ c: cls(e), size, emoji, need: size >= 24 || (size >= 18.66 && +s.fontWeight >= 700) ? 3 : 4.5, ratio: bg && !emoji ? ratio(over(rgb(s.color), bg), bg) : null, pair: bg ? `${hex(over(rgb(s.color), bg))} on ${hex(bg)}` : 'gradient' });
  }
  const tally = (list, key) => list.reduce((m, x) => { m[key(x)] = (m[key(x)] || 0) + 1; return m; }, {});
  const small = targets.filter((t) => t.h < 44 || t.w < 44), words = texts.filter((t) => !t.emoji);
  return {
    sideways_px: Math.max(0, document.documentElement.scrollWidth - innerWidth), screens_tall: +(document.documentElement.scrollHeight / innerHeight).toFixed(1),
    targets: targets.length, under_44: small.length, under_24: targets.filter((t) => t.h < 24 || t.w < 24).length, small_kinds: tally(small, (t) => `${t.c} ${t.h}px high`),
    texts: words.length, under_12: words.filter((t) => t.size < 12).length, small_text_kinds: tally(words.filter((t) => t.size < 12), (t) => `${t.c} ${t.size}px`),
    low_contrast: words.filter((t) => t.ratio && t.ratio < t.need).length, contrast_kinds: Object.fromEntries(Object.entries(tally(words.filter((t) => t.ratio && t.ratio < t.need), (t) => `${t.pair} ${t.ratio.toFixed(2)}:1`))),
    fields: targets.filter((t) => t.field).length, fields_without_name: targets.filter((t) => t.field && !t.name).length, buttons_without_name: targets.filter((t) => !t.field && !/[\p{L}\p{N}]/u.test(t.name)).length,
    first_view_targets: targets.filter((t) => t.top >= 0 && t.top < innerHeight).length, first_view_in_top_third: targets.filter((t) => t.top >= 0 && t.top < innerHeight / 3).length,
  };
};
const merge = (rows, key) => rows.reduce((m, r) => { for (const [k, n] of Object.entries(r[key])) m[k] = (m[k] || 0) + n; return m; }, {});
const top = (o, n = 14) => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n));

const lab = await openLab({ leagues: 5 });
const out = { sizes: {} };
for (const size of Object.keys(SIZES)) {
  const page = await lab.phone({ size });
  await lab.seed(page, { auto: true });
  if (size !== 'desktop') await (await page.context().newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets: NOTCH }).catch((e) => { out.safe_area_emulation = e.message; });
  const rows = {};
  for (const s of SCREENS) {
    await go(page, s, LEAGUES[0]);
    if (s === 'home') { await page.locator('.lc-toggle').first().click(); await settle(page); }
    rows[s] = await page.evaluate(measure);
    if (size === 'normal') await page.screenshot({ path: `${TMP}/shots/${s.replace('/', '_')}.png`, fullPage: true });
    // Scroll to the end: is the last thing on the screen free of the bottom bar?
    rows[s].hidden_behind_bar_px = await page.evaluate(async () => {
      window.scrollTo(0, 1e7); await new Promise((r) => setTimeout(r, 60));
      const insideScroller = (e) => { for (let n = e.parentElement; n && !n.matches('.view'); n = n.parentElement) if (/auto|scroll|hidden/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight + 1) return true; return false; };
      const nav = document.querySelector('.app-nav').getBoundingClientRect(); if (nav.top < innerHeight / 2) return 0;
      const last = [...document.querySelectorAll('.app-content .view *')].filter((e) => e.children.length === 0 && e.checkVisibility() && e.getBoundingClientRect().height && !insideScroller(e)).reduce((m, e) => Math.max(m, e.getBoundingClientRect().bottom), 0);
      window.scrollTo(0, 0); return Math.max(0, Math.round(last - nav.top));
    });
  }
  const v = Object.values(rows), sum = (k) => v.reduce((a, r) => a + r[k], 0);
  out.sizes[size] = {
    screen: `${SIZES[size].width}x${SIZES[size].height}`, screens: v.length, sideways_scroll: Object.keys(rows).filter((k) => rows[k].sideways_px > 1), content_hidden_behind_bar: Object.fromEntries(Object.entries(rows).filter(([, r]) => r.hidden_behind_bar_px > 0).map(([k, r]) => [k, r.hidden_behind_bar_px])),
    targets: sum('targets'), targets_under_44: sum('under_44'), share_under_44: +(sum('under_44') / sum('targets')).toFixed(2), targets_under_24: sum('under_24'), texts: sum('texts'), texts_under_12px: sum('under_12'), low_contrast_texts: sum('low_contrast'),
    fields: sum('fields'), fields_without_name: sum('fields_without_name'), buttons_without_name: sum('buttons_without_name'), first_view_targets: sum('first_view_targets'), first_view_targets_in_top_third: sum('first_view_in_top_third'),
    small_target_kinds: top(merge(v, 'small_kinds')), small_text_kinds: top(merge(v, 'small_text_kinds')), contrast_kinds: top(merge(v, 'contrast_kinds')), screens_tall: Object.fromEntries(Object.entries(rows).map(([k, r]) => [k, r.screens_tall])),
  };
  if (size === 'normal') {
    // The offline banner and the clock and notch.
    await page.evaluate(() => { Object.defineProperty(navigator, 'onLine', { get: () => false, configurable: true }); window.dispatchEvent(new Event('offline')); });
    out.offline_banner = await page.evaluate((notch) => { const r = document.querySelector('.offline-banner').getBoundingClientRect(); const pad = parseFloat(getComputedStyle(document.querySelector('.offline-banner')).paddingTop); return { text_starts_at_px: Math.round(r.top + pad), notch_height_px: notch, covered: r.top + pad < notch }; }, NOTCH.top);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    // Does the scroll position carry over to the next screen?
    out.scroll_carried_over_px = {};
    for (const [from, to] of [['setup', 'leagues/lineup'], ['leagues/lineup', 'setup'], ['leagues/lineup', 'home'], ['leagues/freeagents', 'commish/messages'], ['leagues/draft', 'leagues/waivers']]) {
      await go(page, from, LEAGUES[0]); await page.evaluate(() => window.scrollTo(0, 1500)); await go(page, to);
      out.scroll_carried_over_px[`${from} -> ${to}`] = await page.evaluate(() => Math.round(scrollY)); await page.evaluate(() => window.scrollTo(0, 0));
    }
    // Screen readers and keyboard.
    out.screen_reader = await page.evaluate(async () => { const { toast } = await import('/js/lib/dom.js'); toast('Synthetic message'); const t = [...document.querySelectorAll('body *')].find((e) => e.textContent === 'Synthetic message'); const nav = document.querySelector('.nav-btn.active'); return { messages_are_announced: !!t?.closest('[aria-live], [role=status], [role=alert]'), active_tab_is_marked: nav.hasAttribute('aria-current') || nav.hasAttribute('aria-selected'), headings: document.querySelectorAll('h1,h2,h3,[role=heading]').length, moves_focus_to_new_screen: document.activeElement !== document.body }; });
    // Weekly jobs over five leagues. Taps: the fewest that work; a drop-down costs two (open, choose).
    const usable = await page.evaluate(() => innerHeight - document.querySelector('.app-header').getBoundingClientRect().height - document.querySelector('.app-nav').getBoundingClientRect().height);
    const reach = async (heading) => page.evaluate((h) => { const c = [...document.querySelectorAll('.card')].find((x) => x.innerText.trim().toLowerCase().startsWith(h.toLowerCase())); return c ? Math.round(c.getBoundingClientRect().bottom + scrollY) : null; }, heading);
    let change = 0, all = 0; const heads = {};
    for (const l of LEAGUES) { await go(page, 'leagues/lineup', l); const c = await reach('Changes'), s = await reach('Suggested starters'); heads[l.slice(-1)] = [c, s]; change += (c || s) / usable; all += s / usable; }
    await go(page, 'home'); const closed = await page.evaluate(() => document.documentElement.scrollHeight);
    for (const t of await page.locator('.lc-toggle').all()) { if (await t.getAttribute('aria-expanded') !== 'true') await t.click(); } await settle(page);
    const open = await page.evaluate(() => document.documentElement.scrollHeight);
    const cards = await page.evaluate(() => [...document.querySelectorAll('.league-card')].map((c) => Math.round(c.getBoundingClientRect().height)));
    out.weekly_jobs = { usable_height_px: Math.round(usable), check_five_lineups: { taps: 1 + 2 * 4 + 1, screens_to_read_only_the_changes: +change.toFixed(1), screens_to_read_all_starters: +all.toFixed(1) }, read_top_moves_of_five_leagues: { taps: 5, screens: +((open - 0) / usable).toFixed(1), screens_when_closed: +(closed / usable).toFixed(1), card_heights_px: cards }, one_screen_that_shows_all_leagues_moves_together: false };
  }
  await page.context().close();
}
{ // On its side.
  const page = await lab.phone({ viewport: { width: 844, height: 390 } });
  await lab.seed(page); await (await page.context().newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets: SIDE }).catch(() => {});
  const r = {}; for (const s of ['home', 'leagues/lineup', 'leagues/tradefinder', 'setup']) { await go(page, s, LEAGUES[0]); r[s] = await page.evaluate((side) => { const bars = document.querySelector('.app-header').getBoundingClientRect().height + document.querySelector('.app-nav').getBoundingClientRect().height; const left = Math.min(...[...document.querySelectorAll('.app-content .view *')].filter((e) => e.children.length === 0 && e.textContent.trim() && e.getBoundingClientRect().width).map((e) => e.getBoundingClientRect().left)); return { sideways_px: Math.max(0, document.documentElement.scrollWidth - innerWidth), share_of_height_taken_by_bars: +(bars / innerHeight).toFixed(2), text_starts_at_px: Math.round(left), text_under_the_notch: left < side, header_title_starts_at_px: Math.round(document.querySelector('.app-title').getBoundingClientRect().left + parseFloat(getComputedStyle(document.querySelector('.app-title')).paddingLeft)) }; }, SIDE.left); }
  out.on_its_side = r;
}
out.page_errors = [...new Set(lab.problems)];
await lab.close();
save('usability.json', out, { leagues: 5, thresholds: 'targets 44x44 (Apple), 24x24 (WCAG 2.2 AA); text 12 px; contrast 4.5:1, large text 3:1 (WCAG AA). Fields count every input, list and text box; a placeholder alone is not a name.' });
const n = out.sizes.normal;
console.log(JSON.stringify({ ...out, sizes: Object.fromEntries(Object.entries(out.sizes).map(([k, v]) => [k, { ...v, small_target_kinds: undefined, small_text_kinds: undefined, contrast_kinds: undefined, screens_tall: undefined }])), kinds: [n.small_target_kinds, n.small_text_kinds, n.contrast_kinds, n.screens_tall] }));
