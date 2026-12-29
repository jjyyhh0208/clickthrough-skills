#!/usr/bin/env node
// Usage: node build.js --ui ui.html --steps steps.json --out demo.html [--title "Title"] [--theme light|dark] [--mode study|pitch]
//   --theme  default light.
//   --mode   study (default): learner works alone (dim overlay, big popup).
//            pitch: presenter in front of an audience (no dimming, calm ring, compact popup, quiet-zone placement).
//            Can also be set with an optional "mode" key in steps.json; the CLI flag wins.
// Inlines the UI replica + step config + engine into ONE self-contained HTML file.
const fs = require('fs');
const path = require('path');

const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
for (const k of ['ui', 'steps', 'out']) if (!args[k]) { console.error(`missing --${k}`); process.exit(1); }

const engineDir = path.join(__dirname, '..', 'engine');
const read = (p) => fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
const cfg = JSON.parse(read(args.steps));
const title = args.title || cfg.title || 'Hands-on Demo';
const json = JSON.stringify(cfg).replace(/</g, '\\u003c');
const uiHtml = read(args.ui);
const theme = args.theme === 'dark' ? 'dark' : 'light';
const mode = args.mode || cfg.mode || 'study';
if (!['study', 'pitch'].includes(mode)) { console.error(`invalid --mode "${mode}" (use study or pitch)`); process.exit(1); }
const modeAttr = mode === 'pitch' ? ' data-hs-mode="pitch"' : '';

// Embed Pretendard (OFL) so the single HTML renders identically offline.
// Subsets to the characters used on the page when fontTools is available; otherwise embeds the full font.
function fontFace() {
  const src = path.join(engineDir, 'fonts', 'PretendardVariable.woff2');
  if (!fs.existsSync(src)) return '';
  let file = src;
  const chars = new Set(uiHtml + read(args.steps) + read(path.join(engineDir, 'engine.js')));
  const text = [...new Set([...chars, ...'0123456789 .,:;!?()[]/-+%·–—“”‘’…▶'].join(''))].join('');
  const tmp = path.join(require('os').tmpdir(), `pretendard-subset-${process.pid}`);
  try {
    fs.writeFileSync(tmp + '.txt', text, 'utf8');
    const r = require('child_process').spawnSync('python', ['-m', 'fontTools.subset', src, `--text-file=${tmp}.txt`, '--flavor=woff2', `--output-file=${tmp}.woff2`, '--layout-features=*'], { encoding: 'utf8' });
    if (r.status === 0 && fs.existsSync(tmp + '.woff2')) file = tmp + '.woff2';
    else console.warn('font subset skipped (pip install fonttools brotli); embedding full font');
  } catch (e) { console.warn('font subset skipped:', e.message); }
  const b64 = fs.readFileSync(file).toString('base64');
  return `@font-face{font-family:"Pretendard";font-weight:45 920;font-style:normal;font-display:block;src:url(data:font/woff2;base64,${b64}) format("woff2")}`;
}

const html = `<!doctype html>
<html lang="${cfg.lang || 'ko'}" data-theme="${theme}"${modeAttr}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>${fontFace()}</style>
<style>${read(path.join(engineDir, 'engine.css'))}</style>
</head>
<body>
${uiHtml}
<script>window.HANDSON=${json};</script>
<script>${read(path.join(engineDir, 'engine.js'))}</script>
</body>
</html>
`;
fs.writeFileSync(args.out, html, 'utf8');
console.log(`built ${args.out} (${(html.length / 1024).toFixed(1)} KB, ${cfg.steps.length} steps, mode ${mode})`);
