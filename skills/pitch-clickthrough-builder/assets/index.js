/* index: timeline frame that hosts each scene's click-through (iframe). Points on the timeline = scenes. */
(function(){
const D = window.IDX;                 // {title, scenes:[{id,title,num}]}
const $ = id => document.getElementById(id);
const S = D.scenes, N = S.length, W = 1920, PAD = 88;
const stage = $('stage'), fr = $('fr'), start = $('start'), tl = $('timeline'), track = $('track'), fill = $('trackFill');
let cur = -1, done = new Set(), cue = -1, scale = 1;
const el = (tag, cls, text) => { const e=document.createElement(tag); if(cls) e.className=cls; if(text!=null) e.textContent=text; return e; };
const xOf = i => N===1 ? W/2 : PAD + i*(W-2*PAD)/(N-1);
const stepW = N>1 ? xOf(1)-xOf(0) : W;
track.style.left = xOf(0)+'px'; track.style.width = (xOf(N-1)-xOf(0))+'px';
const b = el('div','band g0'); b.style.left='0'; b.style.width=W+'px'; b.append(el('b','','전체 장면')); tl.insertBefore(b, track);
const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5l5.2 5.2L20 7"/></svg>';
const pts = S.map((s,i)=>{
  const p = el('div','pt'); p.style.left = xOf(i)+'px';
  const hw = Math.min(152, stepW);
  p.innerHTML = '<div class="hit" style="width:'+hw+'px;left:'+(-hw/2)+'px"></div><div class="halo"></div><div class="dot">'+CHECK+'</div><div class="label" style="left:-76px"><b></b></div>';
  p.querySelector('b').textContent = s.num;
  p.querySelector('.hit').addEventListener('click', e=>{ e.stopPropagation(); load(i); });
  tl.append(p); return p;
});
function render(){
  pts.forEach((p,k)=>{ p.classList.toggle('done', k<cur || (done.has(k) && k!==cur)); p.classList.toggle('active', k===cur); });
  fill.style.width = Math.max(0, (cur<0 ? 0 : xOf(cur)-xOf(0)))+'px';
  const s = cur>=0 ? S[cur] : null;
  $('capTime').textContent = s ? '씬 '+s.num : D.title;
  $('capTitle').textContent = s ? s.title.replace(/^씬\s*\d+\s*[·:\-]\s*/, '') : '영상을 선택하거나 시작하세요';
  $('bprev').disabled = cur<=0; $('bnext').disabled = cur<0 || cur>=N-1;
}
function load(i){
  if(i<0 || i>=N) return;
  cur = i; start.classList.add('gone'); fr.style.visibility = 'visible';
  fr.src = S[i].id + '.html'; fr.focus(); render();
}
function loop(){
  const c = (performance.now()/1250)%1;
  pts.forEach((p,k)=>{ const h = p.querySelector('.halo'); if(done.has(cur) && k===cur+1){ h.style.opacity = 1-c; h.style.transform = 'scale('+(1+c*1.6)+')'; } else h.style.opacity = 0; });
  requestAnimationFrame(loop);
}
addEventListener('message', e=>{
  const m = e.data; if(!m || !m.ct) return;
  if(m.type==='finished'){ done.add(cur); render(); }
  else if(m.type==='next'){ done.add(cur); if(cur<N-1) load(cur+1); else render(); }
  else if(m.type==='fs') toggleFs();
});
function toggleFs(){ document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); }
$('bprev').onclick = e=>{ e.stopPropagation(); load(cur-1); };
$('bnext').onclick = e=>{ e.stopPropagation(); done.add(cur); load(cur+1); };
$('bfs').onclick = e=>{ e.stopPropagation(); toggleFs(); };
start.addEventListener('click', ()=>load(0));
function fit(){
  scale = Math.min(innerWidth/1920, innerHeight/1080);
  stage.style.transform = 'translate('+((innerWidth-1920*scale)/2)+'px,'+((innerHeight-1080*scale)/2)+'px) scale('+scale+')';
}
addEventListener('resize', fit); fit();
let idle; addEventListener('mousemove', ()=>{ document.body.classList.remove('idle'); clearTimeout(idle); idle=setTimeout(()=>document.body.classList.add('idle'),3000); });
const q = new URLSearchParams(location.search); if(q.get('scene')) { const i = S.findIndex(s=>s.id===q.get('scene')); if(i>=0) load(i); }
render(); requestAnimationFrame(loop);
window.__idx = { state: ()=>({cur, done:[...done]}) };
})();
