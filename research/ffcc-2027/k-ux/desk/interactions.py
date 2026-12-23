"""Drives The Desk like a thumb would. Usage: python3 -W ignore interactions.py [path/to/index.html]. Exit code 1 on any failure."""
import pathlib, sys
from playwright.sync_api import sync_playwright
page_path = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).with_name('index.html')).resolve()
bad, n = [], 0
def ok(name, cond, got=''):
    global n; n += 1
    print(('  ok   ' if cond else '  FAIL ') + name + (f'  [{got}]' if got != '' else ''))
    if not cond: bad.append(name)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    c = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, color_scheme='dark')
    c.grant_permissions(['clipboard-read', 'clipboard-write'])
    pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto(page_path.as_uri()); pg.wait_for_function('typeof window.__go === "function"')
    t = lambda q: pg.locator(q).first.inner_text().replace('\n', ' ').strip()
    tap = lambda q: (pg.locator(q).first.tap(), pg.wait_for_timeout(120))
    go = lambda s: (pg.evaluate('n => __go(n)', s), pg.wait_for_timeout(80))
    slide = lambda q, v: pg.evaluate("([q, v]) => { const e = document.querySelector(q); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }", [q, v])

    print('Lineup'); tap('.game[data-league=syn-d2]')
    ok('a game on Home opens its lineup', 'Harbor wins 70' in t('h1'), t('h1'))
    tap('[data-do=applyAll]'); ok('one tap applies both calls', 'Harbor wins 78' in t('h1') and '128.2' in t('.field.one .head'), t('h1'))
    ok('the change is highlighted', pg.locator('h1 .hl.new').count() == 1)
    pg.wait_for_timeout(900); won = pg.evaluate("[...document.querySelectorAll('.field.one .strip i')].filter(i => i.className === 'w').length"); ok('sixteen of twenty beads are past the line', won == 16, won)
    tap('[data-do=copy]'); clip = pg.evaluate('navigator.clipboard.readText()'); ok('copy lists the changes', 'start Luca Vostrikova, sit Jax Ravensholt' in clip and 'start Ty Larkspurr' in clip, clip)
    tap('[data-do=undo]'); ok('undo restores the lineup', 'Harbor wins 70' in t('h1'), t('h1'))
    tap('.swap'); ok('one call can go in alone', 'Harbor wins 75' in t('h1'), t('h1')); tap('.swap'); ok('and come out again', 'Harbor wins 70' in t('h1'))
    tap('[data-do=flex]'); ok('flex moves cost nothing', 'Harbor wins 70' in t('h1') and pg.locator('[data-do=flex]').count() == 0)
    tap('.pickl'); tap('#sheet [data-league=syn-d1]'); ok('switching team in the sheet', 'Granite wins 55' in t('h1'), t('h1'))
    ok('a Thursday player is never offered', 'his game was Thursday' in pg.inner_text('#page') and pg.locator('.swap').count() == 1)

    cdp = c.new_cdp_session(pg)
    def swipe(x0, x1, y=500):
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x0, 'y': y}]})
        for i in range(1, 6): cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x0 + (x1 - x0) * i / 5, 'y': y}]})
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); pg.wait_for_timeout(120)
    swipe(300, 90); ok('a swipe shows the next team', 'Harbor' in t('h1'), t('h1')); swipe(90, 300); ok('and back', 'Granite' in t('h1'), t('h1'))
    go('home'); tap('.game[data-league=syn-r1]'); pg.wait_for_timeout(700); ok('the strip travels and lets go of its name', 'Lantern' in t('h1') and pg.evaluate("[...document.querySelectorAll('.strip')].every(s => !s.style.viewTransitionName)"))

    print('Next'); go('next'); first = t('h1'); left = t('.index [data-go=next] i'); tap('[data-do=applyGroup]'); pg.wait_for_timeout(350)
    ok('the next call comes forward', t('h1') != first and 'Lior Northrupe' in first, t('h1')); ok('the count falls', int(t('.index [data-go=next] i')) == int(left) - 2, t('.index [data-go=next] i'))
    tap('[data-do=unapply]'); ok('a planned call can be taken back', int(t('.index [data-go=next] i')) == int(left) - 1)
    tap('[data-do=skip]'); ok('skip moves on', t('h1') != first, t('h1'))

    print('Trade'); go('trade'); box = lambda: pg.evaluate("[...document.querySelectorAll('.args li')].map(e => [e.offsetHeight, getComputedStyle(e).fontWeight])")
    a = box(); slide('#w', 100); pg.wait_for_timeout(300); z = box(); v1 = t('#v1'); slide('#w', 70); v2 = t('#v1'); slide('#w', 10); v3 = t('#v1')
    ok('the verdict follows the slider', ('Leave' in v1, 'Ask' in v2, 'Make' in v3) == (True, True, True), f'{v3} / {v2} / {v1}')
    ok('type changes weight', a[3][1] != z[3][1] and a[0][1] != z[0][1], f'against {a[3][1]} to {z[3][1]}, for {a[0][1]} to {z[0][1]}'); ok('and nothing reflows', [x[0] for x in a] == [x[0] for x in z])
    four = pg.inner_text('.four'); ok('the four quantities ignore the slider', '+2,697' in four and '\u2212132' in four)
    tap('[data-v=open]'); ok('straight up changes the price side only', '+718' in pg.inner_text('.four') and '+0.3' in pg.inner_text('.four')); tap('[data-do=copy]'); clip = pg.evaluate('navigator.clipboard.readText()'); ok('the offer copies as written', clip.startswith('Dray Mossgrove for Vance'), clip)

    print('Draft'); go('draft'); ok('starts at 1.07', '1.07' in t('#dst'), t('#dst')); pg.wait_for_timeout(4600); ok('picks arrive on the clock', '1.08' in t('#dst'), t('#dst'))
    tap('[data-do=pause]'); s = t('#dst'); pg.wait_for_timeout(5200); ok('pause holds everything', t('#dst') == s, s); tap('[data-do=pause]')
    pg.wait_for_function("document.querySelector('#dst').textContent.includes('on the clock')", timeout=9000); ok('you are on the clock and told politely', 'on the clock at 1.09' in pg.inner_text('#say'), pg.inner_text('#say'))
    ok('the advice updates', 'Take Tamsworth' in t('#adv h1'), t('#adv h1')); pg.wait_for_timeout(2200); ok('your clock runs', '1:2' in t('#clk'), t('#clk'))
    one = pg.evaluate("document.querySelector('.pr[data-p=r16] .pct').textContent"); slide('#look', 2); two = pg.evaluate("document.querySelector('.pr[data-p=r16] .pct').textContent"); ok('looking at another pick changes the chances', one != two, f'2.09 {one}, 1.11 {two}')
    tap('.pr[data-p=r9] button'); tap('#sheet [data-do=pick]'); pg.wait_for_timeout(300); ok('your own pick, not ours', 'Cato Lonergale' in pg.inner_text('#made') and 'you' in t('#made li.me'), t('#made li.me')); ok('needs update', 'better' in pg.inner_text('#need'), t('.needs'))
    tap('[data-do=pause]')
    r = pg.evaluate("(() => { const d = Desk.draft; const s = d.script; return [new Set(s).size, s.length, s[8], s[9], s.indexOf('r8'), new Set(d.made).size === d.made.length]; })()"); ok('the script stays whole: he is skipped later, the man you left goes there', r[0] == r[1] == 48 and r[2] == 'r9' and r[5], r)

    print('Player and sheets'); go('player'); slide('#usc', 9); ok('reading a week', 'Week 9: 6.3' in t('#uro'), t('#uro')); slide('#vsc', 10); ok('reading a month', '13 months ago' in t('#vro'), t('#vro'))
    tap('.act .main'); ok('stress test opens', 'If Lior Northrupe scores' in t('#sht'), t('#sht')); w0 = float(t('#sxw')); slide('#sx', 40); w1 = float(t('#sxw')); ok('a big day lifts expected wins', w1 > w0, f'{w0} to {w1}')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(320); ok('escape puts the sheet away', not pg.evaluate("document.querySelector('#sheet').open"))
    tap('.pickl'); y = pg.evaluate("document.querySelector('.grab').getBoundingClientRect().top") + 8; pg.mouse.move(195, y); pg.mouse.down(); pg.mouse.move(195, y + 80, steps=4); pg.mouse.move(195, y + 240, steps=6); pg.mouse.up(); pg.wait_for_timeout(350); ok('so does pulling it down', not pg.evaluate("document.querySelector('#sheet').open"))
    pg.evaluate("document.querySelector('.pickl').click()"); pg.evaluate("document.querySelector('#sheet [data-id=p312]').click()"); pg.wait_for_timeout(100); ok('a player without notes says so', 'No weekly notes' in pg.inner_text('#page'), t('h1'))

    print('Thumb index'); go('home'); bar = pg.locator('.index').bounding_box(); y = bar['y'] + 24; pg.mouse.move(30, y); pg.mouse.down(); pg.mouse.move(120, y, steps=5); pg.mouse.move(255, y, steps=6); pg.wait_for_timeout(200); ok('sliding shows a peek', pg.evaluate("document.querySelector('#peek').classList.contains('on')"), t('#peek')); pg.mouse.up(); pg.wait_for_timeout(120); ok('letting go travels', pg.evaluate('Desk.screen') == 'trade', pg.evaluate('Desk.screen'))
    for s in ('home', 'next', 'team', 'lineup'): go(s)
    go('home'); tap('[data-v=offseason]'); ok('offseason home', 'picks' in t('h1') or 'clock' in t('h1') or 'Harbor' in t('h1'), t('h1'))
    for s in ('next', 'lineup', 'team', 'trade', 'draft', 'player'): go(s); ok(f'offseason {s}', len(t('h1')) > 5, t('h1'))
    for l in ('syn-d1', 'syn-d2', 'syn-r1', 'syn-r2'): pg.evaluate("l => { Desk.team = l; __go('team'); }", l); ok(f'team {l}', len(t('h1')) > 5, t('h1'))
    go('home'); dark = pg.evaluate("getComputedStyle(document.body).backgroundColor"); tap('[data-v=light]'); ok('data-theme overrides the system', pg.evaluate("document.documentElement.dataset.theme") == 'light' and pg.evaluate("getComputedStyle(document.body).backgroundColor") != dark)
    pg.evaluate("document.documentElement.dataset.theme = 'dark'"); ok('and works when set from outside', pg.evaluate("getComputedStyle(document.body).backgroundColor") == dark)
    pg.go_back(); pg.wait_for_timeout(100); ok('back goes back', pg.evaluate('Desk.screen') != 'home', pg.evaluate('Desk.screen'))

    print('Keyboard and reduced motion'); c2 = b.new_context(viewport={'width': 1280, 'height': 900}, reduced_motion='reduce'); k = c2.new_page(); k.on('pageerror', lambda e: errs.append(str(e))); k.goto(page_path.as_uri()); k.wait_for_function('typeof window.__go === "function"')
    k.keyboard.press('Tab'); k.keyboard.press('Tab'); k.keyboard.press('Enter'); ok('tab and enter reach Next', k.evaluate('Desk.screen') == 'next'); k.evaluate("__go('trade')"); k.focus('#w'); [k.keyboard.press('ArrowRight') for _ in range(9)]; ok('arrow keys move the slider past the flip', 'Ask' in k.inner_text('#v1'), k.inner_text('#v1'))
    k.evaluate("__go('lineup')"); k.focus('[data-do=applyAll]'); k.keyboard.press('Enter'); ok('focus stays where the button was', k.evaluate('document.activeElement.dataset.fid') == 'apply', k.evaluate('document.activeElement.textContent')); ok('reduced motion: no running animations', k.evaluate("document.getAnimations().filter(a => a.playState === 'running' && a.effect.getTiming().duration > 50).length") == 0)
    ok('no page errors', not errs, errs[:3]); b.close()
print(f'\n{n - len(bad)} of {n} passed'); sys.exit(1 if bad else 0)
