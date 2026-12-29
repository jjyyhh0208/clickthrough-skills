const fs=require('fs'),path=require('path');
const root=process.argv[2];
global.window=global;global.CT={};
for(const f of fs.readdirSync(path.join(root,'data')))if(/\.js$/.test(f))eval(fs.readFileSync(path.join(root,'data',f),'utf8'));
const vis=(r,z)=>{const x0=Math.max(r[0],z[0]),y0=Math.max(r[1],z[1]),x1=Math.min(r[0]+r[2],z[0]+z[2]),y1=Math.min(r[1]+r[3],z[1]+z[3]);return Math.max(0,x1-x0)*Math.max(0,y1-y0)/(r[2]*r[3])};
let n=0;
for(const [d,demo] of Object.entries(CT.demos)){
  for(const st of demo.steps){
    const g=(CT.guide[d]||{})[st.id];if(!g)continue;
    const z=st.zoom||[0,0,1,1];
    const items=[];
    if(g.hot)items.push(['hot',g.hot]);if(g.focus)items.push(['focus',g.focus]);
    (g.parts||[]).forEach(p=>items.push(['part:'+p.tag,p.rect]));
    (g.notes||[]).forEach(p=>items.push(['note@'+p.f,p.rect]));
    for(const [k,r] of items){const v=vis(r,z);if(v<0.95){n++;console.log(d,st.id,k,'visible',(v*100).toFixed(0)+'%','zoom',JSON.stringify(st.zoom))}}
  }
}
console.log('issues',n);
