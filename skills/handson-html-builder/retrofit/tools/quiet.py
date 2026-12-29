"""quiet.py <pitch_root>  -> writes data/quietNN.js with a 48x27 'ink density' grid (digits 0-9) per step.
Density = mean edge magnitude per cell on the masked media (max over sampled frames for timelapse)."""
import sys, os, json, subprocess, re
import numpy as np
from PIL import Image

root = sys.argv[1]
GX, GY = 48, 27
W, H = 384, 216

node = r'''
global.window={};window.CT={demos:{},guide:{}};global.CT=window.CT;
const fs=require('fs');const root=process.argv[2];
for(const f of fs.readdirSync(root+'/data').filter(x=>/^demo\d+\.js$/.test(x)))eval(fs.readFileSync(root+'/data/'+f,'utf8'));
console.log(JSON.stringify(window.CT.demos));
'''
tmp = os.path.join(os.environ['TEMP'], 'ctd_demos_dump.js')
open(tmp, 'w', encoding='utf8').write(node)
demos = json.loads(subprocess.check_output(['node', tmp, root], encoding='utf8'))

def density(path):
    im = Image.open(path).convert('L').resize((W, H), Image.BILINEAR)
    a = np.asarray(im, dtype=np.float32)
    dx = np.abs(np.diff(a, axis=1, prepend=a[:, :1]))
    dy = np.abs(np.diff(a, axis=0, prepend=a[:1, :]))
    e = np.minimum(dx + dy, 80.0)
    cw, ch = W // GX, H // GY
    e = e[:ch * GY, :cw * GX].reshape(GY, ch, GX, cw).mean(axis=(1, 3))
    return e

for nn, d in demos.items():
    out = {}
    for s in d['steps']:
        if s['type'] == 'still':
            files = [s['img']]
        else:
            fr = s['frames']
            n = min(5, len(fr))
            files = [fr[int(round(i * (len(fr) - 1) / max(1, n - 1)))] for i in range(n)]
        g = None
        for f in files:
            e = density(os.path.join(root, 'media', nn, f))
            g = e if g is None else np.maximum(g, e)
        out[s['id']] = g
    allv = np.concatenate([g.ravel() for g in out.values()])
    hi = max(np.percentile(allv, 92), 1.0)
    res = {}
    for k, g in out.items():
        q = np.clip(np.round(g / hi * 9), 0, 9).astype(int)
        res[k] = ''.join(str(v) for v in q.ravel())
    js = "window.CT = window.CT || {}; window.CT.quiet = window.CT.quiet || {}; window.CT.quiet['%s'] = %s;\n" % (nn, json.dumps(res))
    open(os.path.join(root, 'data', 'quiet%s.js' % nn), 'w', encoding='utf8').write(js)
    print(nn, len(res), 'steps', 'hi=%.1f' % hi)
