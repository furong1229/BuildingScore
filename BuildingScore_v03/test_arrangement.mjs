import assert from 'node:assert/strict';
import fs from 'node:fs';
import {makeEvents,arrangeEvents,componentTimbre,midi,profiles} from './engine.mjs';
import {buildPerformanceTracks,performanceState,performanceShots,performanceCamera} from './visual.mjs';
const corpus=JSON.parse(fs.readFileSync('assets/corpus.json'));
for(const item of corpus){
 const data=JSON.parse(fs.readFileSync(`assets/${item.id}.json`)),components=data.components,original=JSON.stringify(components),base=makeEvents(components),score=arrangeEvents(components),again=arrangeEvents([...components].reverse());
 assert.deepEqual(score,again);assert.equal(JSON.stringify(components),original);
 if(score.length){
   const tracks=buildPerformanceTracks(components,score), shots=performanceShots(tracks);
   const entries=score.filter(e=>e.entry===e.beat), byPlayer=new Map(entries.map(e=>[e.playerId,e]));
   assert.equal(entries.length,components.length,'every detected component has its own player');
   let ensembles=0;
   for(const [i,e] of entries.entries()){
     assert.equal(e.order,i);
     const position=e=>Math.round(100*(e.axis==='right'?e.geometry.x:1-e.geometry.y));
     if(i){
       const parent=byPlayer.get(e.parentId);
       assert(parent && parent.order<i && parent.exit>e.entry,'the responding player overlaps its source');
       assert(position(e)>=position(entries[i-1]),'entrances only travel forward');
       const handoff=score.find(note=>note.playerId===parent.playerId && note.beat<=e.beat && note.beat+note.duration>e.beat);
       assert(handoff);
       if(e.relation==='repeat'){
         assert.equal(e.rhythmFamily,handoff.rhythmFamily);
         assert.equal(e.motifStep,handoff.motifStep);
       }
       if(e.relation==='stack')assert.equal(e.degree,Math.max(0,Math.min(14,handoff.degree+(e.geometry.y<=handoff.geometry.y?2:-2))));
     }
   }
   for(let frame=0;frame<576;frame++){
     const time=(frame+.5)/30,beat=time/.6, camera=performanceCamera(shots,beat);
     const active=tracks.filter(t=>performanceState(t,time).visible);
     assert(active.length && active.length<=8,'continuous local ensemble with bounded density');
     if(active.length>=2)ensembles++;
     assert(active.some(t=>t.bounds[0]<camera.x+1/camera.zoom && t.bounds[2]>camera.x &&
       t.bounds[1]<camera.y+1/camera.zoom && t.bounds[3]>camera.y),'camera keeps an active player in frame');
   }
   if(components.length>=3)assert(ensembles>576*.65);
 }
 for(const e of score){assert(e.beat>=e.entry && e.beat+e.duration<=e.exit+1e-8);assert(e.beat>=0&&e.beat+e.duration<=32);assert(components.some(c=>c.id===e.componentId));assert.deepEqual(midi(e,profiles.china,true),midi(e,profiles.europe,true));}
 for(const e of score.filter(e=>e.reason.startsWith('structural-'))){assert(base.some(b=>b.id===e.sourceEventId&&b.componentId===e.componentId));const t=buildPerformanceTracks(components,score).find(t=>t.id===e.componentId);assert(performanceState(t,(e.beat+e.duration/2)*.6).visible,'reply shares its audio clock with visual');}
}
const c=JSON.parse(fs.readFileSync('demo.json')).components,base=makeEvents(c),score=arrangeEvents(c);
assert(new Set(score.map(e=>e.layer)).size>4);
const mk=label=>({...c[0],semanticLabel:label});
assert.notEqual(componentTimbre(mk('roof'),'china').voice,componentTimbre(mk('window'),'china').voice);
assert.notEqual(componentTimbre(mk('column'),'china').voice,componentTimbre(mk('staircase'),'china').voice);
assert.notEqual(componentTimbre(mk('roof'),'china').voice,componentTimbre(mk('roof'),'europe').voice);
assert.deepEqual(arrangeEvents([]),[]);
console.log(`PASS: deterministic structure replies, source provenance and directional handoffs, timbre by component/style, audio-visual event timing, 12-building constraints; temple ${base.length} -> ${score.length} events`);

// Regress the reported long visual rests, including the opening and final release.
let end=0, blank=0, longest=0;
for(const note of score){
 const gap=Math.max(0,note.beat-end);
 blank+=gap;
 longest=Math.max(longest,gap);
 end=Math.max(end,note.beat+note.duration);
}
assert((blank+32-end)*.6<4);
assert(Math.max(longest,32-end)*.6<.4);
assert.deepEqual(arrangeEvents(c,{structural:false}),makeEvents(c,{structural:false}));

// A vertical stack reads from its base upwards; each window keeps its own player.
const piece=(id,x,y)=>({id,role:'pulse',semanticLabel:'window',polygon:[[x,y],[x+.012,y],[x+.012,y+.01],[x,y+.01]]});
const tower=arrangeEvents(Array.from({length:9},(_,i)=>piece('w'+i,.45,.08+i*.08)));
const towerEntry=tower.filter(e=>e.entry===e.beat);
assert(towerEntry.every(e=>e.axis==='up'));
assert.deepEqual(towerEntry.map(e=>e.playerId),Array.from({length:9},(_,i)=>'w'+(8-i)));
assert.equal(new Set(towerEntry.map(e=>e.playerId)).size,9);
for(const e of towerEntry.slice(1))assert(towerEntry.find(p=>p.playerId===e.parentId).exit>e.entry);
const single=arrangeEvents([piece('only',.5,.2)]);
assert.equal(single[0].entry,0);assert.equal(single.at(-1).exit,32);

assert(score.some(e=>new Set(score.filter(n=>n.beat<=e.beat && e.beat<n.beat+n.duration).map(n=>n.playerId)).size>4),'stacked temple bays must support an ensemble larger than four');
