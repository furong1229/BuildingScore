// Reproduce the course report from the frozen library. No photos are sent to a service.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import {composePerformance,PERFORMANCE_BEATS as T,SECONDS_PER_BEAT as spb,eventTimbre,profiles,midi} from '../BuildingScore_v03/engine.mjs';
const load=f=>JSON.parse(readFileSync(new URL('../BuildingScore_v03/'+f,import.meta.url)));
const lib=load('assets/library-0911.json');
const round=x=>+x.toFixed(6);
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const median=xs=>{const x=[...xs].sort((a,b)=>a-b);return round((x[Math.floor((x.length-1)/2)]+x[Math.floor(x.length/2)])/2)};
function stats(notes){
  // Sweep half-open intervals, counting simultaneous notes of one object only once.
  const changes=[[0,null,0],[T,null,0]];
  for(const n of notes){
    const a=Math.max(0,n.beat),b=Math.min(T,n.beat+n.duration);
    if(b>a)changes.push([a,n.componentId,1],[b,n.componentId,-1]);
  }
  let t=0,c=0,p=0,u=0;
  const active=new Map();
  for(const [at,id,delta] of changes.sort((a,b)=>a[0]-b[0])){
    if(active.size>0)c+=at-t;
    if(active.size>1)p+=at-t;
    u+=(at-t)*active.size;
    t=at;
    if(!delta)continue;
    const v=(active.get(id)||0)+delta;
    if(v)active.set(id,v);else active.delete(id);
  }
  assert.equal(active.size,0);
  return {notes:notes.length,used:new Set(notes.map(n=>n.componentId)).size,coverage:round(100*c/T),multi:round(100*p/T),mean:round(u/T)};
}
const keys=['geometry','noSupport','ensemble','recommended'];
const rows=lib.map(item=>{
  const cs=load(item.score||('assets/'+item.id+'.json')).components;
  const parts=new Map(cs.map(c=>[c.id,c]));
  assert.equal(parts.size,cs.length);
  const full=composePerformance(cs,{style:'china',lockScale:true});
  assert.deepEqual(full,composePerformance(cs,{style:'europe',lockScale:true}));
  const palette=(e,s)=>eventTimbre(parts.get(e.componentId),e,s);
  const recommended=composePerformance(cs,{style:item.style});
  const labelsChanged=full.filter(e=>palette(e,'china').instrument!==palette(e,'europe').instrument).length;
  const pitchChanged=full.filter(e=>midi(e,profiles.china,true)!==midi(e,profiles.europe,true)).length;
  const byPart=new Map();
  for(const e of recommended)if(!byPart.has(e.componentId)){
    const c=parts.get(e.componentId);
    byPart.set(e.componentId,{id:c.id,type:c.semanticLabel||c.label,s:round(e.beat*spb),label:palette(e,item.style).label,focus:e.focus});
  }
  const row={id:item.id,name:item.name,n:cs.length,basis:item.styleBasis,style:item.style,
    geometry:stats(composePerformance(cs,{structural:false})),
    noSupport:stats(full.filter(e=>e.focus!=='support')),ensemble:stats(full),recommended:stats(recommended),labelsChanged,pitchChanged};
  if(['temple','tsinghua'].includes(item.id))row.firstNotes=[...byPart.values()];
  return row;
});
function series(xs){
  return {min:Math.min(...xs),median:median(xs),max:Math.max(...xs),sum:round(sum(xs))};
}
const summary=Object.fromEntries(keys.map(k=>[k,Object.fromEntries(Object.keys(rows[0][k]).map(p=>[p,series(rows.map(r=>r[k][p]))]))]));
const counts=key=>Object.fromEntries([...new Set(rows.map(r=>r[key]))].map(x=>[x,rows.filter(r=>r[key]===x).length]));
const info={pieces:rows.length,components:sum(rows.map(r=>r.n)),labelsChanged:sum(rows.map(r=>r.labelsChanged)),pitchChanged:sum(rows.map(r=>r.pitchChanged)),basis:counts('basis'),styles:counts('style'),T,spb};
// All six windows stay disjoint. The last increment crosses the minimum step.
const spacing=[.42,.44,.46,.48,.5,.51,.52].map(x3=>{
  const xs=[.10,.26,x3,.58,.74,.90];
  const windows=xs.map((x,i)=>({id:'win-'+i,semanticLabel:'window',label:'window',role:'pulse',
    polygon:[[x-.028,.38],[x+.028,.38],[x+.028,.57],[x-.028,.57]],path:[[x,.57],[x,.38]]}));
  const times=structural=>{
    const ns=composePerformance(windows,{structural,lockScale:true});
    return windows.map(c=>round(Math.min(...ns.filter(n=>n.componentId===c.id).map(n=>n.beat))*spb));
  };
  return {xs,direct:times(false),ensemble:times(true)};
});
const out=new URL('../evidence/',import.meta.url);
mkdirSync(out,{recursive:true});
writeFileSync(new URL('course-v0912.json',out),JSON.stringify({info,summary,spacing,rows},null,2)+'\n');
console.log(info,summary,spacing);
