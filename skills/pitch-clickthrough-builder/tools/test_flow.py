"""Click-flow test. Usage: python test_flow.py sceneNN
Simulates: start -> auto-pause at each cue -> click resumes (skips commentary) -> click while playing jumps to next cue -> back (<-) returns.
Prints PASS/FAIL per check and saves a screenshot at every cue to _shots/sceneNN_cueK.png"""
import sys, os, json, asyncio
from playwright.async_api import async_playwright
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
name = sys.argv[1]
URL = 'file:///' + (HERE + '/' + name + '.html').replace('\\', '/').replace(' ', '%20')
os.makedirs(os.path.join(HERE, '_shots'), exist_ok=True)
async def main():
    ok = True
    def chk(msg, cond, extra=''):
        nonlocal ok
        ok &= bool(cond); print(('PASS ' if cond else 'FAIL ') + msg, extra)
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='msedge', args=['--autoplay-policy=no-user-gesture-required'])
        pg = await b.new_page(viewport={'width': 1600, 'height': 900})
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL)
        await pg.wait_for_function('document.getElementById("v").readyState>=3', timeout=30000)
        cues = await pg.evaluate('window.__ct.cues')
        st = lambda: pg.evaluate('window.__ct.state()')
        await pg.click('#start')                                   # start
        await pg.wait_for_function('!window.__ct.state().paused', timeout=10000)
        opening = await st()
        chk('starts playing from video time 0', opening['idx'] == -1 and opening['t'] < 1)
        for i, c in enumerate(cues):
            if i % 2 == 0:                                         # let it play naturally into the cue
                await pg.wait_for_function(f'window.__ct.state().idx=={i} && window.__ct.state().atCue', timeout=120000)
            else:                                                  # click while playing -> jump to next cue
                await pg.wait_for_timeout(350); await pg.click('#stage')
                await pg.wait_for_function(f'window.__ct.state().idx=={i} && window.__ct.state().atCue', timeout=20000)
            await pg.wait_for_timeout(500)
            s = await st()
            chk(f'cue {i+1}: paused at t={c["t"]}', s['paused'] and abs(s['t'] - c['t']) < 0.35, f'(t={s["t"]:.2f})')
            await pg.screenshot(path=os.path.join(HERE, '_shots', f'{name}_cue{i+1}.png'))
            if i < len(cues) - 1:
                await pg.click('#stage')                           # resume: fast-forwards through the commentary, then normal speed
                try:
                    await pg.wait_for_function(f'(()=>{{const s=window.__ct.state();return !s.paused && s.t>={c["end"]}-0.05 && s.rate==1}})()', timeout=8000)
                    s2 = await st(); chk(f'cue {i+1}: click resumes after commentary', True, f'(t={s2["t"]:.2f})')
                except Exception:
                    s2 = await st(); chk(f'cue {i+1}: click resumes after commentary', False, f'(t={s2["t"]:.2f} paused={s2["paused"]} rate={s2["rate"]})')
        # back navigation (needs at least two cues; a single cue just returns to the start)
        if len(cues) >= 2:
            await pg.keyboard.press('ArrowLeft'); await pg.wait_for_timeout(700)
            s = await st(); chk('back goes to previous cue', s['idx'] == len(cues) - 2 and s['paused'] and abs(s['t'] - cues[-2]['t']) < 0.35, f'(idx={s["idx"]}, t={s["t"]:.2f})')
            await pg.keyboard.press('ArrowRight'); await pg.wait_for_timeout(700)      # forward again: resume; click -> next cue
            await pg.keyboard.press('ArrowRight'); await pg.wait_for_timeout(700)
            s = await st(); chk('forward again reaches last cue', s['idx'] == len(cues) - 1 and s['paused'], f'(idx={s["idx"]})')
        else:
            await pg.keyboard.press('ArrowLeft'); await pg.wait_for_timeout(700)
            s = await st(); chk('back from the only cue returns to the start', not s['started'])
            await pg.click('#start'); await pg.wait_for_timeout(200); await pg.click('#stage')
            await pg.wait_for_function('window.__ct.state().atCue', timeout=20000)
        await pg.keyboard.press('ArrowRight')                       # finish
        duration = await pg.evaluate('document.getElementById("v").duration')
        if cues[-1]['end'] < duration - 0.05:
            await pg.wait_for_function(f'(()=>{{const s=window.__ct.state();return !s.finished && !s.paused && s.rate==1 && s.t>={cues[-1]["end"]}-0.08}})()', timeout=10000)
            chk('last commentary resumes remaining original footage', True)
        await pg.wait_for_function('window.__ct.state().finished', timeout=60000)
        chk('video finishes and shows end state', True)
        chk('no page errors', not errs, str(errs))
        await b.close()
    print('RESULT', 'PASS' if ok else 'FAIL')
    if not ok:
        raise SystemExit(1)
asyncio.run(main())
