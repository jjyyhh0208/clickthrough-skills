/* click-through player: video + cue list (see make.py). Does not touch the video's own design. */
(function(){
const C = window.CT;               // {title, video, cues:[{t,end,label}], back}
const $ = id => document.getElementById(id);
const v = $('v'), stage = $('stage'), hint = $('hint'), start = $('start'), prog = $('prog'), pf = $('pf');
const cues = C.cues.slice().sort((a,b)=>a.t-b.t);
const embedded = window.parent !== window;       // inside index.html's timeline frame
if(embedded) document.body.classList.add('embedded');
const post = m => { try{ window.parent.postMessage(Object.assign({ct:1}, m), '*'); }catch(e){} };
let idx = -1, atCue = false, started = false, finished = false, auto = false, autoT = null, seeking = false, ffTo = null;
v.src = C.video; v.preload = 'auto';
const dur = () => v.duration || C.dur || 1;

cues.forEach((c,i)=>{const m=document.createElement('button');m.className='mk';m.title=c.label||('포인트 '+(i+1));m.dataset.i=i;m.style.left=(c.t/dur()*100)+'%';m.onclick=e=>{e.stopPropagation();gotoCue(i)};prog.appendChild(m)});
v.addEventListener('loadedmetadata',()=>{[...prog.querySelectorAll('.mk')].forEach((m,i)=>m.style.left=(cues[i].t/dur()*100)+'%')});

function ui(){
  [...prog.querySelectorAll('.mk')].forEach((m,i)=>m.classList.toggle('on',i<=idx));
  hint.classList.toggle('on', atCue || finished);
  hint.textContent = finished ? (embedded ? '끝 · 클릭하면 다음 영상' : '끝 · 클릭하면 처음부터') : (atCue ? (idx<cues.length-1 ? '클릭하여 계속  →' : (cues[idx].end < dur()-0.05 ? '클릭하여 원본 이어보기  →' : '마지막 · 클릭하여 마무리')) : '');
  $('bprev').disabled = !started;
  pauseUi();
}
// pause/resume while the footage is playing (also during 16x fast-forward and timelapse); disabled on a commentary stop / start / end
function pauseUi(){
  const b = $('bpause'); if(!b) return;
  const playing = started && !finished && !atCue && !seeking;
  b.disabled = !playing;
  b.textContent = (playing && v.paused) ? '▶ 재생' : '⏸ 일시정지';
}
function togglePause(){ if(!started || finished || atCue || seeking) return; if(v.paused) v.play(); else v.pause(); pauseUi(); }
function seekTo(t, then){
  seeking = true;
  const f = () => { v.removeEventListener('seeked', f); seeking = false; then && then(); };
  v.addEventListener('seeked', f);
  v.currentTime = Math.max(0, Math.min(t, dur() - 0.05));
}
function stopAt(i){            // show cue i paused
  idx = i; atCue = true; finished = false; clearTimeout(autoT); ffTo = null; v.playbackRate = 1;
  const c = cues[i];
  v.pause();
  seekTo(c.t, ()=>{ ui(); if(auto) autoT = setTimeout(next, C.autoMs || 5000); });
}
function gotoCue(i){ if(!started){ started = true; start.classList.add('gone'); } stopAt(i); }

function next(){
  if(!started){ started = true; start.classList.add('gone'); idx=-1; atCue=false; finished=false; seekTo(0, ()=>{ v.play(); ui(); }); return; }
  if(finished){
    if(embedded){ post({type:'next'}); return; }
    ffTo=null; v.playbackRate=1; idx=-1; atCue=false; finished=false; seekTo(0, ()=>{ v.play(); ui(); }); return;
  }
  clearTimeout(autoT);
  if(atCue){                       // continue after the commentary
    const c = cues[idx]; atCue = false; ui();
    const resumeAt = (c.end && c.end > c.t) ? c.end : c.t;
    if(idx >= cues.length-1 && resumeAt >= dur() - 0.05){ finish(); return; }
    if(resumeAt - v.currentTime > 0.3){ ffTo = resumeAt; v.playbackRate = 16; v.play(); }   // fast-forward through the static commentary, no seek delay
    else seekTo(resumeAt, ()=>v.play());
    return;
  }
  if(idx < cues.length-1){ stopAt(idx+1); }      // skip ahead to the next commentary
  else { v.pause(); finish(); }
}
function toStart(){ ffTo=null; v.playbackRate=1; idx=-1; atCue=false; finished=false; started=false; v.pause(); seekTo(0, ()=>{ start.classList.remove('gone'); ui(); }); }
function prev(){
  if(!started) return;
  clearTimeout(autoT);
  if(finished){ stopAt(cues.length-1); return; }
  if(atCue){ if(idx>0) stopAt(idx-1); else toStart(); }
  else { if(idx>=0) stopAt(idx); else toStart(); }
}
function finish(){ finished = true; atCue = false; v.pause(); ui(); post({type:'finished'}); }

function tick(){
  if(ffTo !== null && v.currentTime >= ffTo - 0.08){ ffTo = null; v.playbackRate = 1; }
  if(started && !v.paused && !seeking){
    const n = cues[idx+1];
    if(n && v.currentTime >= n.t){ stopAt(idx+1); }
  }
  pf.style.width = (v.currentTime/dur()*100)+'%';
  requestAnimationFrame(tick);
}
v.addEventListener('ended', ()=>{ if(started && !finished){ finish(); } });
requestAnimationFrame(tick);

stage.addEventListener('click', ()=>next());
start.addEventListener('click', e=>{ e.stopPropagation(); next(); });
$('bnext').onclick = e=>{e.stopPropagation(); next()};
$('bprev').onclick = e=>{e.stopPropagation(); prev()};
if($('bpause')) $('bpause').onclick = e=>{e.stopPropagation(); togglePause()};
['play','pause','seeking','seeked','ended'].forEach(ev=>v.addEventListener(ev, pauseUi));
$('bfs').onclick = e=>{e.stopPropagation(); document.fullscreenElement ? document.exitFullscreen() : (embedded ? post({type:'fs'}) : document.documentElement.requestFullscreen())};
$('bauto').onclick = e=>{e.stopPropagation(); auto=!auto; $('bauto').textContent='A 자동: '+(auto?'ON':'OFF'); clearTimeout(autoT); if(auto&&atCue) autoT=setTimeout(next,C.autoMs||5000)};
prog.addEventListener('click', e=>{ if(e.target!==prog) return; e.stopPropagation(); const r=prog.getBoundingClientRect(); const t=(e.clientX-r.left)/r.width*dur(); let k=-1; cues.forEach((c,i)=>{ if(c.t<=t) k=i }); if(k>=0) gotoCue(k); });
addEventListener('keydown', e=>{
  if(['ArrowRight',' ','Enter','PageDown'].includes(e.key)){ e.preventDefault(); next(); }
  else if(['ArrowLeft','PageUp','Backspace'].includes(e.key)){ e.preventDefault(); prev(); }
  else if(e.key==='Home'){ toStart(); }
  else if(e.key==='k'||e.key==='K'){ togglePause(); }
  else if(e.key==='f'||e.key==='F') $('bfs').click();
  else if(e.key==='a'||e.key==='A') $('bauto').click();
});
const q = new URLSearchParams(location.search);
if(q.get('cue')!==null){ started=true; start.classList.add('gone'); v.addEventListener('loadedmetadata',()=>stopAt(+q.get('cue')),{once:true}); }
ui();
window.__ct = { state: ()=>({idx, atCue, started, finished, t: v.currentTime, paused: v.paused, rate: v.playbackRate}), cues };
})();
