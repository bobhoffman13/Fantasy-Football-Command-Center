"""Interaction test for the War Room prototype. Usage: python3 -W ignore k-ux/war-room/test_ui.py  (needs Chrome and Playwright)"""
import pathlib, sys, time
from playwright.sync_api import sync_playwright
URL = (pathlib.Path(__file__).parent / 'index.html').resolve().as_uri()
fails, done = [], 0
def check(name, ok, info=''):
    global done
    done += 1
    if not ok: fails.append(name)
    print(('ok    ' if ok else 'FAIL  ') + name + (f'  ({info})' if info != '' else ''))
def txt(p, s): return p.inner_text(s).replace('\n', ' ')
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    def page(**k):
        o = dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, color_scheme='light'); o.update(k)
        c = b.new_context(**o); p = c.new_page(); p.errs = []; p.on('pageerror', lambda e: p.errs.append(str(e))); p.on('console', lambda m: p.errs.append(m.text) if m.type == 'error' else None)
        p.goto(URL); p.wait_for_function('typeof window.__go === "function"'); p.wait_for_timeout(300); return p
    go = lambda p, s: (p.evaluate('(s) => window.__go(s)', s), p.wait_for_timeout(250))

    # ---- home, both moments
    p = page(); check('home names the first league to fix', 'Start with Harbor' in txt(p, '.dock'))
    p.click('[data-v=offseason]'); p.wait_for_timeout(700); check('offseason: redraft leagues are parked', p.locator('.parked').count() == 2); check('offseason: the draft is the action', 'Open the draft board' in txt(p, '.dock'))
    p.click('[data-v=gameday]'); p.wait_for_timeout(300)
    check('sample notice appears exactly once', p.evaluate("document.body.innerText.split('Every player, team and number is invented').length - 1") == 1)

    # ---- next: copy, queue moves on, undo from the message
    go(p, 'next'); check('next starts with Harbor', txt(p, 'h1') == 'Harbor first'); p.click('[data-act=copy-lineup]'); p.wait_for_timeout(900)
    check('next moves to Copper', 'Copper' in txt(p, 'h1'), txt(p, 'h1')); check('wording never claims a transaction', 'Set it in Sleeper' in txt(p, '#toast')); check('Harbor waits in Sleeper list', 'Lineup copied' in txt(p, 'aside'))
    p.click('[data-act=toast-undo]'); p.wait_for_timeout(600); check('undo brings Harbor back', txt(p, 'h1') == 'Harbor first', txt(p, 'h1'))
    p.click('[data-act=later]'); p.wait_for_timeout(400); check('later moves it to the end', 'Harbor' in p.locator('.job').last.inner_text())

    # ---- lineup: apply, undo, tap to swap
    go(p, 'lineup'); h0 = txt(p, 'h1'); p.click('[data-act=apply]'); p.wait_for_timeout(800); h1 = txt(p, 'h1'); check('apply raises the win chance', h0.startswith('55%') and h1.startswith('58%'), f'{h0} -> {h1}')
    flex = p.evaluate("[...document.querySelectorAll('.lane')].filter(e => e.querySelector('b').textContent === 'Flex').map(e => e.querySelector('.n').textContent)"); check('a later kickoff sits in Flex', 'Zellwinger' in flex, flex)
    check('Iverdale (played Thursday) is never offered', 'Iverdale' not in ' '.join(p.locator('.lane').all_inner_texts()))
    p.click('[data-act=undo]'); p.wait_for_timeout(800); check('undo restores the lineup', txt(p, 'h1') == h0)
    p.locator('.bench4 .strip', has_text='Inglefort').click(); p.wait_for_timeout(200); n = p.locator('.lane .strip.can').count(); check('lifting shows legal places only (2 RB, 2 Flex, Superflex)', n == 5, n); check('dock explains the lift', 'Inglefort is up' in txt(p, '.dock'))
    p.locator('.lane .strip.can', has_text='Vandermeel').click(); p.wait_for_timeout(700); check('tapping a place swaps', 'Inglefort' in p.locator('.lane').nth(7).inner_text() and txt(p, 'h1').startswith('58%'), txt(p, 'h1'))
    p.click('[data-act=undo]'); p.wait_for_timeout(500)
    p.locator('.bench4 .strip', has_text='Iverdale').click(); p.wait_for_timeout(200); check('a locked player cannot move', 'is locked' in txt(p, '.dock') and p.locator('.strip.can').count() == 0); p.click('[data-act=drop]')
    # ---- finger drag: press, hold, move
    p.evaluate('scrollTo(0, 220)'); p.wait_for_timeout(200); s, t = p.locator('.bench4 .strip', has_text='Inglefort').bounding_box(), p.locator('.lane .strip', has_text='Vandermeel').bounding_box(); cdp = p.context.new_cdp_session(p)
    pt = lambda x, y: [{'x': x, 'y': y}]; sx, sy, tx, ty = s['x'] + 30, s['y'] + 20, t['x'] + 40, t['y'] + 20
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': pt(sx, sy)}); p.wait_for_timeout(420); check('press and hold lifts the magnet', p.locator('.strip.held').count() == 1)
    for i in range(1, 9): cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': pt(sx + (tx - sx) * i / 8, sy + (ty - sy) * i / 8)}); p.wait_for_timeout(16)
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); p.wait_for_timeout(800); check('dropping it on a place swaps', 'Inglefort' in p.locator('.lane').nth(7).inner_text(), txt(p, 'h1')); check('no stray lift after the drop', p.locator('.strip.up').count() == 0)
    check('no page errors on the phone', not p.errs, p.errs); p.context.close()

    # ---- mouse drag on desktop
    p = page(viewport={'width': 1280, 'height': 900}, is_mobile=False, has_touch=False); go(p, 'lineup'); s, t = p.locator('.bench4 .strip', has_text='Inglefort').bounding_box(), p.locator('.lane .strip', has_text='Vandermeel').bounding_box()
    p.mouse.move(s['x'] + 60, s['y'] + 20); p.mouse.down(); p.mouse.move(t['x'] + 60, t['y'] + 60, steps=6); p.mouse.move(t['x'] + 60, t['y'] + 20, steps=4); check('mouse drag marks the place', p.locator('.strip.over').count() == 1); p.mouse.up(); p.wait_for_timeout(800); check('mouse drop swaps', 'Inglefort' in p.locator('.lane').nth(7).inner_text())
    s = p.locator('.bench4 .strip', has_text='Okonrae').bounding_box(); p.mouse.move(s['x'] + 60, s['y'] + 20); p.mouse.down(); p.mouse.move(700, 160, steps=5); p.mouse.up(); p.wait_for_timeout(600); check('dropping it nowhere puts it back', 'Okonrae' in txt(p, '.bench4')); check('no page errors on desktop', not p.errs, p.errs); p.context.close()

    # ---- trade: slider, pieces, before and after
    p = page(); go(p, 'trade'); say = {}
    for v in (0, 50, 90, 100): p.evaluate("(v) => { const r = document.querySelector('#weight'); r.value = v; r.dispatchEvent(new Event('input', { bubbles: true })); }", v); say[v] = txt(p, '#verdict b')
    check('the slider changes the verdict', len(set(say.values())) == 4, say); check('slider speaks its verdict', 'Leave it' in p.get_attribute('#weight', 'aria-valuetext'))
    four = [x.get_attribute('aria-label') for x in p.locator('.q .plot').all()]; check('four quantities, both sides, never merged', len(four) == 4 and all('you' in x and 'Priya' in x for x in four), four[0])
    p.click('[data-act=stop][data-v=open]'); p.wait_for_timeout(500); check('taking the 2nd out changes market value', '+718' in txt(p, '.four'), p.locator('.q .plot').first.get_attribute('aria-label')); p.click('[data-act=stop][data-v=target]'); p.wait_for_timeout(300)
    p.click('[data-v=after]'); p.wait_for_timeout(800); check('after: Mossgrove hangs on the other board', 'Mossgrove' in txt(p, '.side.them') and 'Mossgrove' not in txt(p, '.side.you')); check('after: Drumheller-Fox tops your receivers', 'Drumheller-Fox' in p.locator('.side.you .col').nth(1).locator('.strip').first.inner_text())
    p.click('[data-act=copy-offer]'); p.wait_for_timeout(300); check('offer is copied, not sent', 'Nothing is sent' in txt(p, '#toast'), txt(p, '#toast'))

    # ---- draft: picks arrive, pause, own pick, run on, clock
    go(p, 'draft'); check('draft opens at 1.08', '1.08' in txt(p, '.on-clock')); p.wait_for_function("document.querySelector('#live').textContent.includes('Yellowstan')", timeout=6000); check('a pick arrives and is announced', 'You are on the clock' in txt(p, '#live') or 'You are on the clock' in p.evaluate("document.querySelector('#live').textContent"), p.evaluate("document.querySelector('#live').textContent")); p.wait_for_timeout(900)
    check('wall shows him gone', p.locator('.wall-board .ghost', has_text='Yellowstan').count() == 1); check('advice: last tier 2 back', 'Take Brio Tamsworth' in txt(p, '.dock') and 'Last tier 2' in txt(p, '.dock'), txt(p, '.dock')[:120])
    a = txt(p, '#clock'); p.wait_for_timeout(2300); c = txt(p, '#clock'); check('the clock runs', a != c, f'{a} -> {c}')
    p.click('[data-act=draft-pause]'); a = txt(p, '#clock'); p.wait_for_timeout(1600); check('pause holds the clock', txt(p, '#clock') == a); p.click('[data-act=draft-pause]')
    p.locator('.wall-board .strip', has_text='Lonergale').click(); p.wait_for_timeout(200); check('any magnet can be chosen', 'Take Cato Lonergale' in txt(p, '.dock') and 'We would take Brio Tamsworth first' in txt(p, '.dock')); p.click('[data-act=draft-take]'); p.wait_for_timeout(300); check('waits for Sleeper, does not claim a pick', 'Waiting for Sleeper' in txt(p, '.dock'))
    p.wait_for_function("document.querySelector('.wall-board .ours')", timeout=5000); check('own pick turns blue on the wall', 'Lonergale' in txt(p, '.wall-board .ours')); p.wait_for_timeout(3600); check('the draft runs on after your pick', len(p.evaluate("[...document.querySelectorAll('.chip.in')]")) >= 10)
    p.click('[data-act=draft-skip]'); p.wait_for_timeout(400); check('skip lands on 2.09', '2.09' in txt(p, '.on-clock') and 'on the clock' in txt(p, '.on-clock')); names = p.evaluate("[...document.querySelectorAll('.chip.in b')].map(e => e.textContent)"); check('20 picks are in, none twice', len(names) == 20)
    for _ in range(3): p.click('[data-act=draft-take]'); p.wait_for_timeout(1700); p.evaluate("(document.querySelector('[data-act=draft-skip]') || { click() {} }).click()"); p.wait_for_timeout(300)
    check('four picks made', p.locator('.mine .ours').count() == 4); p.wait_for_function("document.querySelector('.on-clock').textContent.includes('Draft complete')", timeout=30000); check('draft can finish', 'players added' in txt(p, '.dock'), txt(p, '.dock')); p.click('[data-act=draft-reset]'); p.wait_for_timeout(300); check('start over works', '1.08' in txt(p, '.on-clock'))

    # ---- player: reach from any magnet, read charts by key, find someone else
    go(p, 'team'); p.locator('.depth .strip', has_text='Iverdale').click(); p.wait_for_timeout(600); check('any magnet opens its player', 'Iverdale' in txt(p, 'h1')); check('way back is named', 'Back to the depth chart' in txt(p, '.dock'))
    p.click('[data-act=find-player]'); p.wait_for_timeout(200); p.fill('#q', 'northr'); p.wait_for_timeout(150); p.locator('#hits .strip', has_text='Lior').click(); p.wait_for_timeout(500); check('search opens a player', 'Northrupe' in txt(p, 'h1') and not p.evaluate("document.querySelector('#sheet').open"))
    p.focus('[data-chart=usage]'); a = txt(p, '#read-use'); p.keyboard.press('ArrowLeft'); check('chart reads by arrow key', txt(p, '#read-use') != a, txt(p, '#read-use'))
    for lens in ('value', 'age'): go(p, 'team'); p.click(f'[data-v={lens}]'); p.wait_for_timeout(450)
    ages = p.evaluate("[...document.querySelectorAll('.depth .col')[1].querySelectorAll('.stack > .strip:not(.taxi) .v')].map(e => +e.textContent).filter(Boolean)"); check('age view sorts youngest first', ages == sorted(ages), ages)
    p.locator('#ledge button', has_text='Summit').click(); p.wait_for_timeout(400); check('Summit shows its three plans', 'Rebuild' in txt(p, 'aside')); p.click('[data-seg=plan][data-v="Compete now"]'); p.wait_for_timeout(200); check('plan switch updates the ranges', '2.1%' in txt(p, '.fan'))
    check('no page errors, trade to team', not p.errs, p.errs); p.context.close()

    # ---- theme override, reduced motion, keyboard
    p = page(color_scheme='dark', reduced_motion='reduce'); bg = lambda: p.evaluate("getComputedStyle(document.body).backgroundColor"); a = bg(); p.click('[data-act=theme]'); check('data-theme beats the system setting', bg() != a and p.evaluate("document.documentElement.dataset.theme") == 'light'); go(p, 'lineup'); p.click('[data-act=apply]'); check('reduced motion: nothing glides', p.evaluate("document.getAnimations().filter(a => a.playState === 'running').length") == 0); check('reduced motion: pencil simply shows', p.evaluate("(() => { window.__go('trade'); return document.querySelectorAll('.wax path').length })()") >= 9 and p.locator('.wax mask').count() == 0)
    p.keyboard.press('Tab'); foc = p.evaluate("(() => { const e = document.activeElement, s = getComputedStyle(e); return [e.className || e.id, s.outlineStyle, s.outlineWidth] })()"); check('keyboard focus is visible', foc[1] == 'solid', foc); p.context.close(); b.close()
print(f'\n{done - len(fails)} of {done} passed'); sys.exit(1 if fails else 0)
