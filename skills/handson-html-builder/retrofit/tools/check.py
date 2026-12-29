"""Draw guide rects on frames so they can be checked visually.
usage: python check.py <guided_root> <frames_dir> <NN>
Writes into <frames_dir>/<NN>/ :
  chk_<id>.png            main rect (green = hot, blue = focus, orange = zoom window) + title/msg
  chk_<id>_p<k>.png       prompt parts (all parts on one image, numbered, with tag/text strip)
  chk_<id>_n<k>.png       timelapse notes (drawn on the actual frame f of each note)
Also prints warnings: missing/unknown ids, long messages, notes spaced < 2.5 s apart, notes out of range, bad rects.
"""
import sys, json, subprocess, os
from PIL import Image, ImageDraw, ImageFont

root, fr, nn = sys.argv[1], sys.argv[2], sys.argv[3]
tools = os.path.dirname(os.path.abspath(__file__))
g = json.loads(subprocess.check_output(['node', os.path.join(tools, 'dump.js'), root, 'guide', nn], encoding='utf-8'))
demos = json.loads(subprocess.check_output(['node', os.path.join(tools, 'dump.js'), root, 'demos'], encoding='utf-8'))
steps = demos[nn]['steps']
font = ImageFont.truetype('malgun.ttf', 18)
sfont = ImageFont.truetype('malgun.ttf', 22)
W, H = 1280, 720
ids = [s['id'] for s in steps]
print('steps', len(ids), 'guided', len(g), 'missing', [i for i in ids if i not in g], 'unknown ids', [k for k in g if k not in ids])
warn = []


def rect_ok(r, tag):
    if not (isinstance(r, list) and len(r) == 4 and all(isinstance(v, (int, float)) for v in r)):
        warn.append('%s bad rect %s' % (tag, r)); return False
    if r[0] < 0 or r[1] < 0 or r[0] + r[2] > 1.001 or r[1] + r[3] > 1.001 or r[2] <= 0 or r[3] <= 0:
        warn.append('%s rect out of bounds %s' % (tag, r)); return False
    return True


def box(dr, r, col, width=4, fill=50):
    dr.rectangle([r[0] * W, r[1] * H, (r[0] + r[2]) * W, (r[1] + r[3]) * H], outline=col + (255,), width=width, fill=col + (fill,))


def strip(dr, txt):
    dr.rectangle([0, H - 56, W, H], fill=(0, 0, 0, 200))
    dr.text((10, H - 52), txt, fill=(255, 255, 255, 255), font=font)


for s in steps:
    e = g.get(s['id'])
    if not e:
        continue
    sid = s['id']
    if len(e.get('msg', '')) > 80:
        warn.append('%s msg long (%d)' % (sid, len(e['msg'])))
    f = sid + ('' if s['type'] == 'still' else '_first')
    base = Image.open(os.path.join(fr, nn, f + '.png')).convert('RGB')
    im = base.copy(); dr = ImageDraw.Draw(im, 'RGBA')
    for key, col in (('hot', (0, 200, 90)), ('focus', (40, 110, 255))):
        r = e.get(key)
        if r and rect_ok(r, sid + '.' + key):
            box(dr, r, col)
    z = s.get('zoom')
    if z:
        dr.rectangle([z[0] * W, z[1] * H, (z[0] + z[2]) * W, (z[1] + z[3]) * H], outline=(255, 160, 0, 255), width=2)
    strip(dr, (e.get('title') or '') + ' | ' + (e.get('msg') or ''))
    im.save(os.path.join(fr, nn, 'chk_' + sid + '.png'))

    parts = e.get('parts')
    if parts:
        if s['type'] != 'still':
            warn.append('%s parts on a timelapse step (ignored by design)' % sid)
        im = base.copy(); dr = ImageDraw.Draw(im, 'RGBA')
        cols = [(255, 90, 60), (0, 170, 110), (40, 110, 255), (200, 60, 220), (230, 160, 0), (0, 160, 190)]
        for k, p in enumerate(parts):
            if 'tag' not in p or 'text' not in p:
                warn.append('%s part %d needs tag + text' % (sid, k + 1))
            if rect_ok(p.get('rect'), '%s.parts[%d]' % (sid, k)):
                box(dr, p['rect'], cols[k % len(cols)], width=3, fill=40)
                dr.rectangle([p['rect'][0] * W, p['rect'][1] * H - 26, p['rect'][0] * W + 150, p['rect'][1] * H], fill=cols[k % len(cols)] + (255,))
                dr.text((p['rect'][0] * W + 4, p['rect'][1] * H - 25), '%d %s' % (k + 1, p.get('tag', '')), fill=(255, 255, 255, 255), font=font)
            if len(p.get('text', '')) > 80:
                warn.append('%s part %d text long' % (sid, k + 1))
        strip(dr, ' / '.join('%d %s: %s' % (k + 1, p.get('tag', ''), p.get('text', '')) for k, p in enumerate(parts))[:150])
        im.save(os.path.join(fr, nn, 'chk_%s_p.png' % sid))

    notes = e.get('notes')
    if notes:
        if s['type'] != 'timelapse':
            warn.append('%s notes on a non-timelapse step (ignored)' % sid)
        n = len(s['frames'])
        prev_t = None
        for k, nt in enumerate(sorted(notes, key=lambda q: q.get('f', 0))):
            fi = nt.get('f')
            if not isinstance(fi, int) or fi < 0 or fi >= n:
                warn.append('%s note %d bad f=%s (0..%d)' % (sid, k + 1, fi, n - 1)); continue
            t = s['at'][fi]
            if prev_t is not None and t - prev_t < 2.5:
                warn.append('%s note %d only %.1fs after the previous one (min 2.5s)' % (sid, k + 1, t - prev_t))
            prev_t = t
            if len(nt.get('text', '')) > 60:
                warn.append('%s note %d text long (%d)' % (sid, k + 1, len(nt['text'])))
            im = Image.open(os.path.join(root, 'media', nn, s['frames'][fi])).convert('RGB').resize((W, H))
            dr = ImageDraw.Draw(im, 'RGBA')
            if rect_ok(nt.get('rect'), '%s.notes[%d]' % (sid, k)):
                box(dr, nt['rect'], (200, 60, 220), width=4, fill=40)
            strip(dr, 'f=%d t=%.1fs  %d/%d  %s' % (fi, t, k + 1, len(notes), nt.get('text', '')))
            im.save(os.path.join(fr, nn, 'chk_%s_n%d.png' % (sid, k + 1)))
        if notes and min(q.get('f', 0) for q in notes) > 0.3 * n:
            warn.append('%s first note starts late (f=%d of %d)' % (sid, min(q.get('f', 0) for q in notes), n))
for w in warn:
    print('WARN', w)
print('ok')
