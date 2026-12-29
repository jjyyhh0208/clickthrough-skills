"""Native-resolution crop of a still (or timelapse frame) with a fine labeled grid in FULL-IMAGE fractions.
  python crop.py <guided_root> <demo> <stepid> <x> <y> <w> <h> <out.png> [frameIdx]
x,y,w,h are fractions of the full image (same as guide rects). Grid lines every 0.02 (labels every 0.04) so you can read
off exact rects for small text such as a typed prompt.
"""
import sys, json, subprocess, os
from PIL import Image, ImageDraw, ImageFont

root, did, sid = sys.argv[1], sys.argv[2], sys.argv[3]
x, y, w, h = [float(v) for v in sys.argv[4:8]]
out = sys.argv[8]
fi = int(sys.argv[9]) if len(sys.argv) > 9 else 0
tools = os.path.dirname(os.path.abspath(__file__))
data = json.loads(subprocess.check_output(['node', os.path.join(tools, 'dump.js'), root, 'demos'], encoding='utf-8'))
s = [t for t in data[did]['steps'] if t['id'] == sid][0]
name = s['img'] if s['type'] == 'still' else s['frames'][fi]
im = Image.open(os.path.join(root, 'media', did, name)).convert('RGB')
W, H = im.size
box = (int(x * W), int(y * H), int((x + w) * W), int((y + h) * H))
c = im.crop(box)
scale = min(1.0, 1800 / c.width)
c = c.resize((int(c.width * scale), int(c.height * scale)))
dr = ImageDraw.Draw(c, 'RGBA')
font = ImageFont.truetype('malgun.ttf', 13)
step = 0.02
k = int(x / step) + 1
while k * step < x + w:
    v = k * step
    px = (v - x) / w * c.width
    dr.line([(px, 0), (px, c.height)], fill=(255, 0, 80, 110 if k % 2 == 0 else 60), width=1)
    if k % 2 == 0:
        dr.text((px + 2, 1), '%.2f' % v, fill=(220, 0, 60, 255), font=font)
    k += 1
k = int(y / step) + 1
while k * step < y + h:
    v = k * step
    py = (v - y) / h * c.height
    dr.line([(0, py), (c.width, py)], fill=(255, 0, 80, 110 if k % 2 == 0 else 60), width=1)
    if k % 2 == 0:
        dr.text((2, py + 1), '%.2f' % v, fill=(220, 0, 60, 255), font=font)
    k += 1
c.save(out)
print(out, c.size)
