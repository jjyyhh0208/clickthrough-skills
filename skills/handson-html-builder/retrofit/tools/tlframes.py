"""Timelapse helpers.
  python tlframes.py <guided_root> <out_dir> [every=8]
      For every timelapse step: contact sheets (3x3, every Nth frame, labeled with frame index f / display seconds / real time)
      -> <out>/<demo>/<stepid>_sheet<k>.png , plus a text file <out>/<demo>/<stepid>_frames.txt
  python tlframes.py <guided_root> <out_dir> one <demo> <stepid> <frameIdx>
      One 1280x720 frame with the labeled 0.1 grid -> <out>/<demo>/<stepid>_f<idx>.png
"""
import sys, json, subprocess, os
from PIL import Image, ImageDraw, ImageFont

root, out = sys.argv[1], sys.argv[2]
tools = os.path.dirname(os.path.abspath(__file__))
data = json.loads(subprocess.check_output(['node', os.path.join(tools, 'dump.js'), root, 'demos'], encoding='utf-8'))
font = ImageFont.truetype('malgun.ttf', 15)
bfont = ImageFont.truetype('malgun.ttf', 26)


def mmss(x):
    x = int(round(x))
    return '%02d:%02d' % (x // 60, x % 60)


def grid(im, W, H):
    dr = ImageDraw.Draw(im, 'RGBA')
    for i in range(1, 10):
        x = W * i / 10; y = H * i / 10
        dr.line([(x, 0), (x, H)], fill=(255, 0, 80, 90), width=1)
        dr.line([(0, y), (W, y)], fill=(255, 0, 80, 90), width=1)
        dr.text((x + 2, 2), '%.1f' % (i / 10), fill=(220, 0, 60, 255), font=font)
        dr.text((2, y + 2), '%.1f' % (i / 10), fill=(220, 0, 60, 255), font=font)


def path_of(did, s, i):
    return os.path.join(root, 'media', did, s['frames'][i])


if len(sys.argv) > 3 and sys.argv[3] == 'one':
    did, sid, fi = sys.argv[4], sys.argv[5], int(sys.argv[6])
    s = [x for x in data[did]['steps'] if x['id'] == sid][0]
    im = Image.open(path_of(did, s, fi)).convert('RGB').resize((1280, 720))
    grid(im, 1280, 720)
    dr = ImageDraw.Draw(im, 'RGBA')
    dr.rectangle([300, 0, 980, 40], fill=(0, 0, 0, 170))
    dr.text((310, 5), 'f=%d  t=%.2fs  real %s' % (fi, s['at'][fi], mmss(s['rt'][fi])), fill=(255, 255, 255, 255), font=bfont)
    os.makedirs(os.path.join(out, did), exist_ok=True)
    p = os.path.join(out, did, '%s_f%03d.png' % (sid, fi))
    im.save(p)
    print(p)
    sys.exit(0)

every = int(sys.argv[3]) if len(sys.argv) > 3 else 8
for did, d in data.items():
    for s in d['steps']:
        if s['type'] != 'timelapse':
            continue
        os.makedirs(os.path.join(out, did), exist_ok=True)
        n = len(s['frames'])
        idxs = list(range(0, n, every))
        if idxs[-1] != n - 1:
            idxs.append(n - 1)
        lines = ['%s %s: %d frames, total %.1fs display, real %s' % (did, s['id'], n, s['at'][-1], mmss(s['real']))]
        for k in range(0, len(idxs), 9):
            sheet = Image.new('RGB', (1920, 1080), (20, 20, 20))
            for j, fi in enumerate(idxs[k:k + 9]):
                im = Image.open(path_of(did, s, fi)).convert('RGB').resize((640, 360))
                dr = ImageDraw.Draw(im, 'RGBA')
                dr.rectangle([0, 0, 330, 30], fill=(0, 0, 0, 190))
                dr.text((6, 3), 'f=%d  t=%.1fs  real %s' % (fi, s['at'][fi], mmss(s['rt'][fi])), fill=(255, 255, 255, 255), font=font)
                sheet.paste(im, ((j % 3) * 640, (j // 3) * 360))
                lines.append('f=%d t=%.2fs real %s' % (fi, s['at'][fi], mmss(s['rt'][fi])))
            sheet.save(os.path.join(out, did, '%s_sheet%d.png' % (s['id'], k // 9 + 1)))
        open(os.path.join(out, did, s['id'] + '_frames.txt'), 'w', encoding='utf-8').write('\n'.join(lines))
        print(did, s['id'], n, 'frames,', (len(idxs) + 8) // 9, 'sheets')
