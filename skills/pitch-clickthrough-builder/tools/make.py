"""Build click-through pages in a project folder.
Usage: python make.py <projectDir> [--src <videoDir>] [--title <index title>] [name ...]
Project layout:  <projectDir>/cues/<name>.json
Writes <name>.html (full-screen click-through per video) + index.html (timeline frame that hosts every click-through in an iframe,
timeline points = videos). assets/ is refreshed from the skill. Videos are COPIED UNCHANGED (never re-encoded/resized) to videos/.
cue json: {"title":"...","dur":49.1,"cues":[{"t":2.3,"end":7.45,"label":"포인트 1 · ..."}]}
  t   = time (s) where the commentary callout is fully visible -> player pauses here
  end = time (s) where that commentary ends (resume jumps here with a 16x fast-forward)"""
import json, os, sys, shutil, glob, re
SKILL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
args = sys.argv[1:]
if not args: sys.exit(__doc__)
HERE = os.path.abspath(args.pop(0)); SRC = None; ITITLE = '데모 클릭스루'; NOINDEX = False
while args and args[0].startswith('--'):
    k = args.pop(0)
    if k == '--no-index': NOINDEX = True; continue      # standalone full-screen pages only: no index.html / timeline frame / 목록 link
    v = args.pop(0)
    if k == '--src': SRC = os.path.abspath(v)
    if k == '--title': ITITLE = v
names = args
os.makedirs(os.path.join(HERE, 'videos'), exist_ok=True); os.makedirs(os.path.join(HERE, 'cues'), exist_ok=True); os.makedirs(os.path.join(HERE, 'assets'), exist_ok=True)
for f in glob.glob(os.path.join(SKILL, 'assets', '*')):
    if NOINDEX and os.path.basename(f).startswith('index.'): continue
    shutil.copy(f, os.path.join(HERE, 'assets'))

TPL = """<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><title>{title}</title><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="assets/player.css"></head>
<body>
<div id="wrap"><div id="stage"><video id="v" playsinline muted></video>
<div id="start"><div class="go">▶ 시작</div></div></div></div>
<div id="bar"><a href="index.html">☰ 목록</a><button id="bprev">◀ 이전</button><button id="bpause" disabled>⏸ 일시정지</button><button id="bnext">다음 ▶</button><div id="hint"></div><div id="prog"><div id="pf"></div></div><button id="bauto">A 자동: OFF</button><button id="bfs">F 전체화면</button><span id="keys">→ Space 다음 · ← 이전</span></div>
<script>window.CT={ct};</script>
<script src="assets/player.js"></script>
</body></html>
"""
IDX = """<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><title>{title}</title><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="assets/index.css"></head>
<body>
<div id="stage">
  <div id="head"><div id="caption"><span id="capTime"></span><span id="capTitle"></span></div>
    <button class="tool" id="bprev">◀ 이전 영상</button><button class="tool" id="bnext">다음 영상 ▶</button><button class="tool" id="bfs">전체화면</button></div>
  <div id="screen"><iframe id="fr" allow="fullscreen; autoplay" style="visibility:hidden"></iframe>
    <div id="start"><h1>{title}</h1><p>클릭하면 시작 · 하단 타임라인에서 영상을 선택할 수 있습니다</p><div class="go">▶ 시작</div></div></div>
  <div id="timeline"><div id="track"><div id="trackFill"></div></div></div>
</div>
<script>window.IDX={idx};</script>
<script src="assets/index.js"></script>
</body></html>
"""
def build(name):
    cfg = json.load(open(os.path.join(HERE, 'cues', name + '.json'), encoding='utf-8-sig'))
    vid = os.path.join(HERE, 'videos', name + '.mp4')
    if not os.path.exists(vid):
        if not SRC: sys.exit('--src required for ' + name)
        shutil.copy(os.path.join(SRC, name + '.mp4'), vid)
    cues = [{'t': round(float(c['t']), 2), 'end': round(float(c.get('end', c['t'])), 2), 'label': c.get('label', '')} for c in cfg['cues']]
    ct = {'title': cfg.get('title', name), 'video': 'videos/' + name + '.mp4', 'cues': cues, 'dur': cfg.get('dur')}
    html = TPL.format(title=ct['title'], ct=json.dumps(ct, ensure_ascii=False))
    if NOINDEX: html = html.replace('<a href="index.html">☰ 목록</a>', '')
    open(os.path.join(HERE, name + '.html'), 'w', encoding='utf-8').write(html)
def index():
    scenes = []
    for p in sorted(glob.glob(os.path.join(HERE, 'cues', '*.json'))):
        n = os.path.basename(p)[:-5]; c = json.load(open(p, encoding='utf-8-sig'))
        m = re.search(r'(\d+)$', n)
        scenes.append({'id': n, 'title': c.get('title', n), 'num': m.group(1) if m else str(len(scenes) + 1)})
    open(os.path.join(HERE, 'index.html'), 'w', encoding='utf-8').write(IDX.format(title=ITITLE, idx=json.dumps({'title': ITITLE, 'scenes': scenes}, ensure_ascii=False)))
names = names or [os.path.basename(p)[:-5] for p in sorted(glob.glob(os.path.join(HERE, 'cues', '*.json')))]
for n in names: build(n); print('built', n)
if not NOINDEX: index()
