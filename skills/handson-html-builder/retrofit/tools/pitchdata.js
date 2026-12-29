// node pitchdata.js <guided_root(study source)> <pitch_root>
// Builds pitch guideNN.js = transformed study data + chrome zones + quiet density grids, and writes a change report.
const fs = require('fs');
const [src, dst] = [process.argv[2], process.argv[3]];
global.window = {}; window.CT = { guide: {}, quiet: {}, demos: {} }; global.CT = window.CT;
const ids = fs.readdirSync(src + '/data').filter(f => /^guide\d+\.js$/.test(f)).map(f => f.slice(5, 7));
for (const f of fs.readdirSync(src + '/data').filter(x => /^demo\d+\.js$/.test(x))) eval(fs.readFileSync(src + '/data/' + f, 'utf8'));
for (const id of ids) eval(fs.readFileSync(src + '/data/guide' + id + '.js', 'utf8'));
for (const f of fs.readdirSync(dst + '/data').filter(x => /^quiet\d+\.js$/.test(x))) eval(fs.readFileSync(dst + '/data/' + f, 'utf8'));
// reuse density grids already merged into existing pitch guide files
for (const id of ids) { if (!CT.quiet[id] && fs.existsSync(dst + '/data/guide' + id + '.js')) { const keep = CT.guide; CT.guide = {}; eval(fs.readFileSync(dst + '/data/guide' + id + '.js', 'utf8')); CT.guide = keep; } }

const CHROME = {
  '01': [[0, 0, 1, 0.062]], '02': [[0, 0, 1, 0.062]], '03': [[0, 0, 1, 0.062]], '04': [[0, 0, 1, 0.062]], '11': [[0, 0, 1, 0.062]],
  '05': [[0, 0, 1, 0.125]],
  '06': [[0, 0, 1, 0.04]],
  '07': [[0, 0, 1, 0.185], [0, 0.955, 1, 0.045]],
  '08': [[0, 0, 1, 0.172], [0, 0.955, 1, 0.045]],
  '09': [[0, 0, 1, 0.15], [0, 0.955, 1, 0.045]]
};
const IMPER = /(누르세요|클릭하세요|눌러 보세요|움직여 보세요|선택하세요|입력하세요|눌러주세요|보세요)\.?$/;
const SIX = {
  s10: { wide: 1, msg: '<b>구간</b> 8개가 회의 흐름을 나누고, <b>점</b> 하나가 발언 하나이며 화자마다 모양이 다릅니다. 아래 카드는 구간 01로, 핵심 지표를 긴 문장 대신 항목별 표로 정리하자는 의견입니다.',
    also: [[0.247, 0.31, 0.664, 0.095], [0.247, 0.418, 0.664, 0.19], [0.247, 0.622, 0.667, 0.246]] },
  s11: { wide: 1, msg: '<b>요약</b> 12개월은 효과를 확인하고 다음 단계를 준비하는 구간으로 보자는 제안. <b>발언</b> 현장에서 효과를 직접 확인하는 시간이라 제목에도 그 의미를 담자고 말합니다.' },
  s12: { wide: 1, msg: '<b>요약</b> 6개월 점검, 연말 경영진 리뷰, 로드맵 업데이트를 3번 항목으로 강조. <b>발언</b> 분기 리뷰와 로드맵 업데이트도 점검 일정에 들어가는지 묻습니다. 발언이 속한 구간의 제목과 요약도 함께 바뀝니다.' },
  s13: { wide: 1, msg: '<b>요약</b> 전체 분포도 대신 사업장 하나를 골라 현장 관점 예시를 보여 달라는 요청. <b>발언</b> 지금 데모는 전체 사업장 분포도라 한 곳으로 좁혀 보는 편이 낫다고 말합니다.' },
  s14: { wide: 1, msg: '<b>요약</b> 투입 노력이 큰 만큼 규모와 효과가 분명한 대상을 잘 고르는 것이 관건이라는 의견. <b>발언</b> 한 참석자가 대상 선정의 정확도를 높여야 한다고 말합니다. 참석자별로 점 모양이 달라 누가 말했는지 구분됩니다.' },
  s15: { wide: 1, msg: '<b>요약</b> 핵심 사업장 중심으로 먼저 운영하고, 확대 목표 숫자는 논의용 기준선으로만 제안. <b>발언</b> 임원 설명회나 현장 투어에서 관심 대상은 손가락으로 꼽을 정도라고 말합니다. 구간을 이동하며 회의 흐름을 따라갑니다.' }
};
const CARDS = [[0.247, 0.622, 0.224, 0.246], [0.48, 0.622, 0.434, 0.206]];
const report = [];
function stripImper(msg) {
  const parts = msg.split(/(?<=[.。])\s+/);
  if (parts.length > 1 && IMPER.test(parts[parts.length - 1].replace(/<[^>]+>/g, ''))) {
    return { msg: parts.slice(0, -1).join(' '), removed: parts[parts.length - 1] };
  }
  return { msg, removed: null };
}
for (const id of ids) {
  const out = {}, g = CT.guide[id];
  for (const [sid, s0] of Object.entries(g)) {
    const s = JSON.parse(JSON.stringify(s0));
    const log = [];
    if (id === '08' && SIX[sid]) {
      log.push('화면 구성/구간 내용 카드(' + (s.parts || []).length + '개) -> 캡션 요약 + 카드 하이라이트로 통합');
      s.msg = SIX[sid].msg; s.wide = true;
      if (s0.hot) { const r = stripImper(s0.msg); if (r.removed) { s.msg += ' ' + r.removed; } }
      s.also = SIX[sid].also || CARDS;
      delete s.parts; delete s.partsLabel;
    } else {
      if (s.parts && id !== '01') { log.push('프롬프트 구성 카드 ' + s.parts.length + '개 제거(시나리오 01에서만 안내: ' + s.parts.map(p => p.tag).join(', ') + ')'); delete s.parts; delete s.partsLabel; }
      // click steps keep their action sentence ("GPT를 누르세요"): the caption must say what to click
      if (s.msg && !s.hot) { const r = stripImper(s.msg); if (r.removed) { s.msg = r.msg; log.push('클릭 지시 문장 제거: ' + r.removed.replace(/<[^>]+>/g, '')); } }
    }
    out[sid] = s;
    if (log.length) { report.push('[' + id + ' ' + sid + '] ' + (s0.title || '') + '\n   - ' + log.join('\n   - ')); }
  }
  const lines = Object.entries(out).map(([k, v]) => '  ' + k + ': ' + JSON.stringify(v));
  let js = "window.CT = window.CT || {}; CT.guide = CT.guide || {};\nCT.guide['" + id + "'] = {\n" + lines.join(',\n') + "\n};\n";
  js += "CT.quietChrome = CT.quietChrome || {}; CT.quietChrome['" + id + "'] = " + JSON.stringify(CHROME[id] || []) + ";\n";
  js += "CT.quiet = CT.quiet || {}; CT.quiet['" + id + "'] = " + JSON.stringify(CT.quiet[id] || {}) + ";\n";
  fs.writeFileSync(dst + '/data/guide' + id + '.js', js, 'utf8');
}
fs.writeFileSync(process.env.TEMP + '/pitch_changes.txt', report.join('\n') + '\n', 'utf8');
console.log('ok', ids.length, 'demos; changes', report.length);
