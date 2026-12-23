"""Render and check one concept. Usage: python3 -W ignore check.py <path/to/index.html> <outdir> [--quick]
Needs window.__go(name) for: home, next, team, trade, draft, player, lineup. Writes screenshots + report.json.
Checks: page errors, outside requests, sideways overflow, small text, small tap targets, low contrast, speed."""
import json, pathlib, sys, time
from playwright.sync_api import sync_playwright
SCREENS = ['home', 'next', 'team', 'trade', 'draft', 'player', 'lineup']
SIZES = [('se', 375, 667, 2), ('iphone', 390, 844, 2), ('max', 430, 932, 2), ('desktop', 1280, 900, 1)]
AUDIT = r"""() => {
  const vis = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.opacity !== '0' && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
  const lum = (c) => { const a = c.map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * a[0] + .7152 * a[1] + .0722 * a[2]; };
  const parse = (s) => { const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = s; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
  const bgOf = (e) => { for (let n = e; n; n = n.parentElement) { const s = getComputedStyle(n); if (s.backgroundImage !== 'none') return null; const b = parse(s.backgroundColor); if (b[3] > 250) return b; if (b[3] > 5) return null; } return [255, 255, 255, 255]; };
  const small = new Map(), tap = [], low = new Map();
  for (const e of document.querySelectorAll('body *')) {
    if (!vis(e)) continue;
    const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (own) { const s = getComputedStyle(e), f = parseFloat(s.fontSize), t = e.textContent.trim().slice(0, 40); if (f < 12) small.set(t, f); const bg = bgOf(e); if (bg && !e.closest('svg')) { const fg = parse(s.color), l1 = lum(fg), l2 = lum(bg), k = (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05); if (fg[3] > 250 && k < (f >= 18.6 ? 3 : 4.5)) low.set(t, Math.round(k * 100) / 100); } }
    if (e.matches('button,a[href],input,select,[role=button],[role=tab],summary')) { const r = e.getBoundingClientRect(); if ((r.height < 40 || r.width < 32) && getComputedStyle(e).display !== 'inline') tap.push([(e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 30), Math.round(r.width), Math.round(r.height)]); if (!(e.textContent.trim() || e.getAttribute('aria-label') || e.labels?.length || e.title)) tap.push(['NO NAME ' + e.outerHTML.slice(0, 60), 0, 0]); }
  }
  return { overflow: document.documentElement.scrollWidth - innerWidth, height: document.documentElement.scrollHeight, nodes: document.querySelectorAll('*').length, small: [...small].slice(0, 12), tap: tap.slice(0, 12), lowContrast: [...low].slice(0, 12) };
}"""
page_path, out = pathlib.Path(sys.argv[1]).resolve(), pathlib.Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
quick = '--quick' in sys.argv
rep = {'errors': [], 'outside': [], 'screens': {}, 'speed': {}}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for theme in (['dark'] if quick else ['dark', 'light']):
        for name, w, h, dpr in ([SIZES[1]] if quick else SIZES):
            if theme == 'light' and name in ('se', 'max'): continue
            c = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=dpr, color_scheme=theme, has_touch=w < 700, is_mobile=w < 700)
            pg = c.new_page(); pg.on('pageerror', lambda e: rep['errors'].append(str(e)[:200])); pg.on('console', lambda m: rep['errors'].append(m.text[:200]) if m.type == 'error' else None)
            def route(r):
                if r.request.url.startswith(('file:', 'data:', 'blob:')): r.continue_()
                else: rep['outside'].append(r.request.url[:120]); r.abort()
            pg.route('**/*', route)
            t0 = time.time(); pg.goto(page_path.as_uri()); pg.wait_for_function('typeof window.__go === "function"', timeout=8000); pg.wait_for_timeout(250)
            if theme == 'dark' and name == 'iphone': rep['speed']['load_ms'] = round(1000 * (time.time() - t0) - 250)
            for s in SCREENS:
                t1 = pg.evaluate("(n) => { const t = performance.now(); window.__go(n); document.body.offsetHeight; return performance.now() - t; }", s)
                pg.wait_for_timeout(700)
                key = f'{theme}-{name}-{s}'; pg.screenshot(path=str(out / f'{key}.png')); rep['screens'][key] = pg.evaluate(AUDIT); rep['screens'][key]['switch_ms'] = round(t1, 1)
                if name in ('iphone', 'desktop'): pg.screenshot(path=str(out / f'{key}-full.png'), full_page=True)
            c.close()
    c = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True); pg = c.new_page(); cdp = c.new_cdp_session(pg); cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
    pg.goto(page_path.as_uri()); pg.wait_for_function('typeof window.__go === "function"', timeout=20000)
    rep['speed']['throttled4x'] = pg.evaluate("() => { const n = performance.getEntriesByType('navigation')[0]; return { domReady: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd) }; }")
    rep['speed']['switch4x'] = {s: round(pg.evaluate("(n) => { const t = performance.now(); window.__go(n); document.body.offsetHeight; return performance.now() - t; }", s), 1) for s in SCREENS}
    rep['speed']['file_kb'] = round(page_path.stat().st_size / 1024)
    b.close()
rep['errors'], rep['outside'] = sorted(set(rep['errors'])), sorted(set(rep['outside']))
(out / 'report.json').write_text(json.dumps(rep, indent=1))
bad = {k: {x: v[x] for x in ('overflow', 'small', 'tap', 'lowContrast') if (v[x] if x != 'overflow' else v[x] > 0)} for k, v in rep['screens'].items()}
print(json.dumps({'errors': rep['errors'], 'outside': rep['outside'], 'speed': rep['speed'], 'problems': {k: v for k, v in bad.items() if v}}, indent=1)[:6000])
