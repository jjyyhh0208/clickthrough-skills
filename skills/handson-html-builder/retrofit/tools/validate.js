const fs=require('fs'),path=require('path');
const root=process.argv[2];
global.window=global;global.CT={};
let warn=0;const W=(m)=>{warn++;console.log('WARN '+m)};
const emoji=/[\u{1F300}-\u{1FAFF}\u2600-\u27BF\u2B50\u2705\u274C]/u;
const inb=(r)=>Array.isArray(r)&&r.length==4&&r.every(Number.isFinite)&&r[0]>=0&&r[1]>=0&&r[2]>0&&r[3]>0&&r[0]+r[2]<=1.001&&r[1]+r[3]<=1.001;
for(const f of fs.readdirSync(path.join(root,'data')).filter(x=>/^guide\d+\.js$/.test(x))){
  eval(fs.readFileSync(path.join(root,'data',f),'utf8'));
}
let np=0,nn=0,ns=0;
for(const [d,steps] of Object.entries(CT.guide)){
  for(const [id,s] of Object.entries(steps)){
    ns++;
    const tag=d+'/'+id;
    if(!s.title||!s.msg)W(tag+' missing title/msg');
    if(emoji.test(s.title+s.msg))W(tag+' emoji');
    if(s.msg.replace(/<[^>]+>/g,'').length>110)W(tag+' long msg '+s.msg.length);
    for(const k of ['hot','focus'])if(s[k]&&!inb(s[k]))W(tag+' bad '+k);
    if(s.parts){np+=s.parts.length;let tg=new Set();for(const p of s.parts){if(!p.tag||!p.text||!inb(p.rect))W(tag+' bad part '+p.tag);if(p.text.length>50)W(tag+' long part text');if(tg.has(p.tag))W(tag+' dup tag '+p.tag);tg.add(p.tag);if(emoji.test(p.tag+p.text))W(tag+' emoji part')}}
    if(s.notes){nn+=s.notes.length;let last=-1;for(const n of s.notes){if(!n.text||!inb(n.rect))W(tag+' bad note f='+n.f);if(!(n.f>last))W(tag+' note order f='+n.f);last=n.f;if(n.text.length>60)W(tag+' long note text');if(emoji.test(n.text))W(tag+' emoji note')}if(s.notes[0].f!==0)W(tag+' first note f!=0')}
  }
  console.log(d,Object.keys(steps).length,'steps',Object.values(steps).filter(s=>s.parts).length,'parts-steps',Object.values(steps).filter(s=>s.notes).length,'note-steps');
}
console.log('total steps',ns,'parts',np,'notes',nn,'warnings',warn);
