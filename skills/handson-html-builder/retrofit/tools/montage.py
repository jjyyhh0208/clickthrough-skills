import sys, os
from PIL import Image, ImageDraw
d, out = sys.argv[1], sys.argv[2]
files = sys.argv[3:]
cols = 2
W = 900
ims = []
for f in files:
    im = Image.open(os.path.join(d, f)).convert('RGB')
    h = int(im.height * W / im.width)
    im = im.resize((W, h))
    dr = ImageDraw.Draw(im)
    dr.rectangle([0, 0, 200, 16], fill=(255, 255, 0))
    dr.text((4, 2), f, fill=(0, 0, 0))
    ims.append(im)
rows = (len(ims) + cols - 1) // cols
H = max(i.height for i in ims)
sheet = Image.new('RGB', (W * cols, H * rows), 'white')
for k, im in enumerate(ims):
    sheet.paste(im, ((k % cols) * W, (k // cols) * H))
sheet.save(out)
