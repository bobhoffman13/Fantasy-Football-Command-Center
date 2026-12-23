"""Interaction test for the BROADCAST prototype. Usage: python3 -W ignore k-ux/broadcast/test_broadcast.py [shots_dir]
Runs the built index.html in Chrome at iPhone size and checks what the owner can do, not how it looks."""
import pathlib, sys
from playwright.sync_api import sync_playwright
PAGE = (pathlib.Path(__file__).parent / 'index.html').as_uri(); SHOTS = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
ok, bad = 0, []
def check(name, cond, got=''):
    global ok
    if cond: ok += 1
    else: bad.append(f'{name}: {got}')
def shot(pg, n):
    if SHOTS: pg.screenshot(path=str(SHOTS / f'{n}.png'))
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--disable-background-networking', '--disable-component-update'])
    c = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True, is_mobile=True, permissions=['clipboard-read', 'clipboard-write'])
    pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.goto(PAGE); pg.wait_for_timeout(300)
    T = lambda q: ' '.join(pg.inner_text(q).split()); cell = lambda i: T(f'#desk .cell[data-id="{i}"] b'); cap = lambda: pg.click('#strap .cap'); clip = lambda: pg.evaluate('navigator.clipboard.readText()')

    # Home to an applied lineup in two taps
    check('home names five leagues', pg.locator('.lane').count() == 5); cap(); pg.wait_for_timeout(450)
    check('strap opens the lead lineup', pg.evaluate('S.view') == 'lineup' and 'Harbor' in T('#desk .cell.on')); check('starts at 70%', T('#win-n') == '70', T('#win-n'))
    cap(); pg.wait_for_timeout(700); shot(pg, 'x-applied')
    check('applied lineup shows 78%', T('#win-n') == '78' and cell('syn-d2') == '78%', T('#win-n') + ' ' + cell('syn-d2')); check('flag is gone', pg.locator('#desk .cell[data-id="syn-d2"] .flag').count() == 0)
    cap(); pg.wait_for_timeout(200); check('lineup text is copied', 'start Luca Vostrikova, sit Jax Ravensholt' in clip(), clip()); check('hand-off is honest', 'Nothing changes until you set it there' in T('#toast'), T('#toast'))
    pg.click('#strap [data-act=undo]'); pg.wait_for_timeout(700); check('undo restores 70%', T('#win-n') == '70' and cell('syn-d2') == '70%', T('#win-n'))
    pg.click('.sw-tog >> nth=1'); pg.wait_for_timeout(100); v = T('.big.top b'); check('leaving one swap out moves the yellow line', v == '75%', v); pg.click('.sw-tog >> nth=1')
    check('Thursday player is not offered in Granite', pg.evaluate("week(LG['syn-d1']).all.length") == 1); check('late game sits in the superflex', pg.evaluate("tag(week(LG['syn-d2']).best.find(s=>s.slot==='SUPER_FLEX').id)") == 'L. Vostrikova')

    # Next: run the whole queue
    pg.click('#desk [data-to=next]'); pg.wait_for_timeout(200); check('seven open items', T('#desk [data-to=next] sup') == '7', T('#desk [data-to=next] sup')); shot(pg, 'x-next')
    pg.click('#strap [data-act=skip]'); pg.wait_for_timeout(450); check('skip moves on', 'Copper' in T('.story-top'), T('.story-top'))
    cap(); pg.wait_for_timeout(450); check('use plans it and moves on', pg.evaluate("!!S.plan['syn-r2']") and 'Copper' not in T('.story-top'), T('.story-top')); shot(pg, 'x-next2')
    pg.click('#toast button'); pg.wait_for_timeout(200); check('toast undo works', not pg.evaluate("!!S.plan['syn-r2']") and 'Copper' in T('.story-top'))
    for _ in range(12):
        k = pg.evaluate('currentStory().kind')
        if k not in ('lineup', 'check') or pg.evaluate('isDone(currentStory())'): break
        cap(); pg.wait_for_timeout(420)
    check('queue ends at the trade', pg.evaluate('openStories().map(s=>s.kind).join()') == 'trade', pg.evaluate('openStories().map(s=>s.kind).join()')); shot(pg, 'x-next3')
    pg.click('#desk [data-to=home]'); pg.wait_for_timeout(200); check('home says all planned', 'All five lineups are planned' in T('#strap'), T('#strap')); shot(pg, 'x-home-done')

    # Trade: four separate quantities, steps, slider
    pg.click('#desk [data-to=trade]'); pg.wait_for_timeout(300); rows = pg.eval_on_selector_all('.tape tbody tr', 'a=>a.map(x=>x.innerText.replace(/\\s+/g," ").trim())'); check('four rows, never one score', len(rows) == 4, rows)
    pg.click('[data-act=tape][data-id=future]'); check('row explains itself', pg.locator('.t-why').count() == 1); shot(pg, 'x-trade')
    pg.click('[data-act=step][data-id=open]'); pg.wait_for_timeout(150); check('dropping the pick changes two rows', '+3,462' in T('.tape') and '+718' in T('.tape'), T('.tape')); pg.click('[data-act=step][data-id=target]'); pg.wait_for_timeout(150)
    seen = []
    for v in (0, 50, 80, 100):
        pg.evaluate("v=>{const e=document.querySelector('#w');e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}", v); seen.append(T('.v-big'))
        if v == 100: pg.evaluate("document.querySelector('#verdict').scrollIntoView({block:'center'})"); shot(pg, 'x-slider')
    check('slider changes the verdict', seen == ['Make this offer', 'Worth asking', 'Not worth a 2nd', 'Not worth a 2nd'], seen); check('strap follows', 'Not worth a 2nd' in T('#strap'), T('#strap'))
    pg.focus('#w'); pg.keyboard.press('ArrowLeft'); check('slider works from the keyboard', pg.evaluate('S.w') == 0.95, pg.evaluate('S.w'))
    cap(); pg.wait_for_timeout(200); check('offer is copied', clip() == 'Dray Mossgrove and my 2028 2nd for Vance Drumheller-Fox', clip())

    # Draft: timer, pause, our pick, own pick, script skips him later
    pg.click('#desk [data-to=draft]'); pg.wait_for_timeout(1200); check('starts at 1.08', T('.ck b') == '1.08', T('.ck b')); pg.click('#strap [data-act=pause]'); w = T('#ck-wait'); pg.wait_for_timeout(2300); check('pause holds', T('#ck-wait') == 'Paused' and pg.evaluate('pickNo()') == 8, w)
    pg.click('#strap [data-act=pause]'); pg.wait_for_function('isMine()', timeout=9000); pg.wait_for_timeout(500); check('timer brings your turn', 'You are on the clock' in T('#air'), T('#air')); check('announced politely', 'You are on the clock' in pg.inner_text('#live'), pg.inner_text('#live')); shot(pg, 'x-clock')
    t0 = T('#y-clock'); pg.wait_for_timeout(2200); check('your clock runs', T('#y-clock') < t0, t0 + ' ' + T('#y-clock')); check('we suggest the Tier 2 back', 'Tamsworth' in T('#air')); check('bug shows the clock', cell('syn-d2').startswith('1:'), cell('syn-d2'))
    pg.click('[data-act=choose][data-id=r10]'); check('you can choose someone else', 'Wilder Pendragon-Hill' in T('#strap') and 'Your choice' in T('#strap'), T('#strap')); cap(); pg.wait_for_function('!isMine()', timeout=5000); pg.wait_for_timeout(450)
    check('your pick goes on air', 'Pendragon-Hill' in T('#air') and 'You take' in T('#air'), T('#air')); shot(pg, 'x-mypick')
    pg.wait_for_function('pickNo() >= 11', timeout=9000); check('next team takes who the script gave you', pg.evaluate("RK[DR.taken[9].id].name") == 'Eamon Sorrelle', pg.evaluate("RK[DR.taken[9].id].name"))
    pg.click('#strap [data-act=to-me]'); pg.wait_for_timeout(500); check('skip lands on 2.09', '2.09' in T('#air'), T('#air')); check('chance moves to 3.09', '3.09' in T('.bd-head'), T('.bd-head')); shot(pg, 'x-second')
    pg.click('#desk [data-to=team]'); pg.wait_for_timeout(200); live = cell('syn-d2'); pg.wait_for_timeout(2100); check('draft clock keeps running in the bug', live != cell('syn-d2'), live + ' ' + cell('syn-d2'))
    pg.evaluate("ACT['to-me']()"); pg.evaluate("while(onClock()) takePick(DR.rest[0], true)"); pg.click('#desk [data-to=draft]'); pg.wait_for_timeout(300); ids = pg.evaluate('DR.taken.map(x=>x.id)'); check('48 picks, nobody twice', len(ids) == 48 and len(set(ids)) == 48, len(set(ids))); check('draft ends cleanly', 'That is the draft' in T('#air'), T('#air')); shot(pg, 'x-over')

    # Team and Player
    pg.click('#desk .cell[data-id="syn-d3"]'); pg.wait_for_timeout(500); check('cell opens the team', pg.evaluate('S.view') == 'team' and 'Summit' in T('h1'), pg.evaluate('S.view')); pg.click('[data-act=plan][data-v="0"]'); check('plan switches', 'Set plan: compete now' in T('#strap'), T('#strap')); cap(); check('plan is set, with undo', 'Plan set: compete now' in T('#strap') and 'Undo' in T('#strap'), T('#strap'))
    pg.click('[data-act=depth]'); check('whole roster opens', pg.locator('.dp li button').count() >= 22, pg.locator('.dp li button').count()); pg.click('.dp li button >> nth=0'); pg.wait_for_timeout(500); check('a name opens the player', pg.evaluate('S.view') == 'player' and 'Northrupe' in T('h1'), T('h1')); shot(pg, 'x-player2')
    pg.click('.wk >> nth=7', force=True); check('week readout', 'Week 8' in T('#tip'), T('#tip'))
    pg.click('#desk [data-to=team]'); pg.wait_for_timeout(150); pg.click('.dp li button >> nth=5'); pg.wait_for_timeout(500); check('players without a deep profile say so', 'No deep profile' in T('#strap'), T('#strap')); shot(pg, 'x-thin')

    # Look, keyboard, motion
    pg.click('#desk [data-to=home]'); pg.click('[data-act=theme][data-v=light]'); check('day look can be forced', pg.evaluate("getComputedStyle(document.querySelector('#desk')).backgroundColor") == 'rgb(255, 255, 255)'); pg.click('[data-act=moment][data-v=gameday]'); check('moment switches', pg.locator('.wall.off').count() == 0)
    pg.keyboard.press('Tab'); check('focus is visible', pg.evaluate("getComputedStyle(document.activeElement).outlineStyle") == 'solid', pg.evaluate("document.activeElement.outerHTML.slice(0,80)"))
    r = b.new_context(viewport={'width': 390, 'height': 844}, reduced_motion='reduce').new_page(); r.goto(PAGE); r.click('.lane >> nth=0'); r.click('#strap .cap'); r.wait_for_timeout(60); check('reduced motion jumps straight to the result', r.inner_text('#win-n') == '78', r.inner_text('#win-n'))
    check('no errors', not errs, errs[:3]); b.close()
print(f'{ok} passed, {len(bad)} failed'); [print('  FAIL', x) for x in bad]; sys.exit(bool(bad))
