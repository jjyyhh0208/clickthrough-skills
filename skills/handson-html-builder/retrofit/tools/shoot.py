"""shoot.py <base_url> <outdir> [demo ...]  -> screenshots of the stage per step (+ per timelapse note) and stats.json"""
import sys, os, json, time
from playwright.sync_api import sync_playwright

base, out = sys.argv[1], sys.argv[2]
only = sys.argv[3:]
os.makedirs(out, exist_ok=True)
demos = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '11']
if only:
    demos = [d for d in demos if d in only]
stats = []
tag = str(int(time.time()))

def rec(d, sid, kind, st, name):
    st = st or {}
    stats.append({'d': d, 's': sid, 'kind': kind, 'file': name, 'ink': round(st.get('ink', 0), 2), 'chrome': round(st.get('chrome', 0), 2),
                  'ovT': round(st.get('ovT', 0), 3), 'ovA': round(st.get('ovA', 0), 3), 'corner': st.get('corner', 'x'), 'home': st.get('home'), 'gap': round(st.get('gap', -1), 2)})

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 1600, 'height': 940})
    for d in demos:
        pg.goto('%s/demo-%s.html?r=%s#s=1' % (base, d, tag))
        pg.wait_for_function('window.CT && CT.guideUI && document.querySelector("#count .cn")')
        steps = pg.evaluate('CT.demos["%s"].steps.map(s=>({id:s.id,type:s.type,n:(s.frames||[]).length}))' % d)
        guide = pg.evaluate('CT.guide["%s"]' % d)
        for i, s in enumerate(steps):
            pg.wait_for_timeout(900)
            sid = s['id']
            g = guide.get(sid) or {}
            if s['type'] == 'timelapse':
                pg.evaluate('(()=>{const b=document.querySelector("#hud .skip"); if(b) b.click();})()')
                pg.wait_for_timeout(500)
                name = '%s_%s.jpg' % (d, sid)
                pg.locator('#stage').screenshot(path=os.path.join(out, name), type='jpeg', quality=82)
                rec(d, sid, 'tip', pg.evaluate('CT.guideUI.stats() && CT.guideUI.stats().tip'), name)
                for k, n in enumerate(sorted(g.get('notes') or [], key=lambda x: x['f'])):
                    pg.evaluate('CT.guideUI.tick(%d)' % n['f'])
                    pg.wait_for_timeout(350)
                    name = '%s_%s_n%02d.jpg' % (d, sid, k + 1)
                    pg.locator('#stage').screenshot(path=os.path.join(out, name), type='jpeg', quality=82)
                    rec(d, sid, 'note', pg.evaluate('CT.guideUI.stats() && CT.guideUI.stats().note'), name)
            else:
                ph = 0
                while True:
                    name = '%s_%s%s.jpg' % (d, sid, '' if ph == 0 else '_p%d' % ph)
                    pg.locator('#stage').screenshot(path=os.path.join(out, name), type='jpeg', quality=82)
                    rec(d, sid, 'tip', pg.evaluate('CT.guideUI.stats() && CT.guideUI.stats().tip'), name)
                    if pg.locator('.gd-tip .gd-kicker').count() == 0:
                        break
                    pg.locator('.gd-tip .gd-next').click()
                    pg.wait_for_timeout(500)
                    ph += 1
            if i < len(steps) - 1:
                pg.evaluate('document.getElementById("next").click()')
        print(d, 'done', flush=True)
    b.close()
json.dump(stats, open(os.path.join(out, 'stats.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=0)
print('shots', len(stats))
