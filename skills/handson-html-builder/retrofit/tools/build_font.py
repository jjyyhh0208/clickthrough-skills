"""Subset Pretendard to the glyphs used by guide*.js + UI strings and write assets/guide-font.css (base64).
usage: python build_font.py <guided_root>
"""
import sys, glob, re, io, base64, os
from fontTools import subset

root = sys.argv[1]
src = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'engine', 'fonts', 'PretendardVariable.woff2')
chars = set(chr(c) for c in range(0x20, 0x7f))
for f in glob.glob(os.path.join(root, 'data', 'guide*.js')):
    chars |= set(io.open(f, encoding='utf-8').read())
chars |= set('이전다음건너뛰기홈으로클릭하여계속진행하세요')
chars |= set(io.open(os.path.join(root, 'assets', 'guide.js'), encoding='utf-8').read())
chars -= set('\r\n\t')
tmp = os.path.join(os.environ['TEMP'], 'pret_sub.woff2')
opts = subset.Options(); opts.flavor = 'woff2'; opts.layout_features = ['*']; opts.notdef_outline = True
font = subset.load_font(src, opts)
s = subset.Subsetter(opts); s.populate(text=''.join(sorted(chars))); s.subset(font)
subset.save_font(font, tmp, opts)
b = base64.b64encode(open(tmp, 'rb').read()).decode()
css = "@font-face{font-family:'Pretendard GD';src:url(data:font/woff2;base64,%s) format('woff2');font-weight:100 900;font-style:normal;font-display:block}\n" % b
io.open(os.path.join(root, 'assets', 'guide-font.css'), 'w', encoding='utf-8', newline='').write(css)
print(len(chars), 'chars', len(b) // 1024, 'KB')
