// node dump.js <guided_root> demos|guide NN  -> prints JSON of demo steps or guide data
const fs = require('fs');
const root = process.argv[2], what = process.argv[3], nn = process.argv[4];
global.window = {};
window.CT = {}; window.CT.demos = {}; window.CT.guide = {};
global.CT = window.CT;
if (what === 'demos') {
  for (const f of fs.readdirSync(root + '/data').filter(x => /^demo\d+\.js$/.test(x))) eval(fs.readFileSync(root + '/data/' + f, 'utf8'));
  console.log(JSON.stringify(window.CT.demos));
} else {
  eval(fs.readFileSync(root + '/data/guide' + nn + '.js', 'utf8'));
  console.log(JSON.stringify(window.CT.guide[nn]));
}
