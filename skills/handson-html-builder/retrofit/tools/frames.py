"""Export 1280x720 PNG frames (with a labeled 0.1 grid) for every step of every demo, from the masked media only.
usage: python frames.py <guided_root> <out_dir>
"""
import sys, json, subprocess, os
from PIL import Image, ImageDraw, ImageFont

root, out = sys.argv[1], sys.argv[2]
tools = os.path.dirname(os.path.abspath(__file__))
data = json.loads(subprocess.check_output(['node', os.path.join(tools, 'dump.js'), root, 'demos'], encoding='utf-8'))
try:
    font = ImageFont.truetype('malgun.ttf', 15)
except Exception:
    font = ImageFont.load_default()

W, H = 1280, 720
for did, d in data.items():
    os.makedirs(os.path.join(out, did), exist_ok=True)
    for s in d['steps']:
        items = []
        if s['type'] == 'still':
            items.append((s['id'], s['img']))
        else:
            items.append((s['id'] + '_first', s['frames'][0]))
            items.append((s['id'] + '_last', s['frames'][-1]))
        for sid, img in items:
            p = os.path.join(root, 'media', did, img)
            im = Image.open(p).convert('RGB').resize((W, H))
            dr = ImageDraw.Draw(im, 'RGBA')
            for i in range(1, 10):
                x = W * i / 10; y = H * i / 10
                dr.line([(x, 0), (x, H)], fill=(255, 0, 80, 90), width=1)
                dr.line([(0, y), (W, y)], fill=(255, 0, 80, 90), width=1)
                dr.text((x + 2, 2), '%.1f' % (i / 10), fill=(220, 0, 60, 255), font=font)
                dr.text((2, y + 2), '%.1f' % (i / 10), fill=(220, 0, 60, 255), font=font)
            im.save(os.path.join(out, did, sid + '.png'))
print('done')
