import assert from 'node:assert/strict';
import fs from 'node:fs';
import {buildVisualPhrases,visualStates,visualSlice} from './visual.mjs';
import {makeEvents} from './engine.mjs';
const e=(id,beat,path)=>({id,componentId:'roof',role:'melody',beat,duration:1,path});
const events=[e('a',0,[[0,.2],[.5,.2]]),e('b',1,[[.5,.2],[1,.2]])];
const original=JSON.stringify(events),p=buildVisualPhrases(events);
assert.equal(p.length,1);assert.equal(JSON.stringify(events),original);
const before=visualStates(p,.599)[0],after=visualStates(p,.601)[0];
assert(Math.abs(before.progress-after.progress)<.003);assert.equal(before.alpha,1);assert.equal(after.alpha,1);
assert(visualStates(p,1.3)[0].alpha>0);assert.equal(visualStates(p,1.57).length,0);
assert.equal(visualStates(p,.3,new Set(['melody'])).length,0);
assert.equal(buildVisualPhrases([events[0],e('far',1,[[.7,.2],[1,.2]])]).length,2);
assert.equal(buildVisualPhrases([events[0],e('rest',3,[[.5,.2],[1,.2]])]).length,2);
assert.deepEqual(visualSlice([[0,0],[1,0],[1,1]],.25,.75),[[.5,0],[1,0],[1,.5]]);
for(const item of JSON.parse(fs.readFileSync('assets/corpus.json'))){
 const data=JSON.parse(fs.readFileSync(`assets/${item.id}.json`));const es=makeEvents(data.components),copy=JSON.stringify(es),phrases=buildVisualPhrases(es);
 for(let t=0;t<20;t+=.04)for(const state of visualStates(phrases,t)){assert(state.progress>=0&&state.progress<=1);assert(state.alpha>=0&&state.alpha<=1)}
 assert.equal(JSON.stringify(es),copy);
}
console.log('PASS: phrase continuity, mask gaps/rests, release, mute, corner-preserving trails, unchanged 12-building scores');
const {buildPerformanceTracks,performanceState,buildPerformanceGroups,performanceGeometry}=await import('./visual.mjs');
for(const item of JSON.parse(fs.readFileSync('assets/corpus.json'))){
 const data=JSON.parse(fs.readFileSync(`assets/${item.id}.json`)),original=JSON.stringify(data),notes=makeEvents(data.components),saved=JSON.stringify(notes);
 const tracks=buildPerformanceTracks(data.components,notes),groups=buildPerformanceGroups(tracks);
 assert.deepEqual(new Set(tracks.map(t=>t.id)),new Set(notes.map(e=>e.componentId)),'every scored component has a visual track');
 assert.deepEqual(buildPerformanceTracks([...data.components].reverse(),notes),tracks);
 for(const group of groups)for(let time=0;time<19.2;time+=.037){
  const {rails,...extra}=performanceGeometry(group,time);assert.equal(Object.keys(extra).length,0,'no connecting lines');
  for(const r of rails){
   const b=r.track.bounds;assert(r.path.every(p=>p.every((v,i)=>Number.isFinite(v)&&v>=b[i]-1e-9&&v<=b[i+2]+1e-9)));
   if(r.state.visible){assert(r.track.events.some(e=>time>=e.beat*.6-.001&&time<(e.beat+e.duration)*.6+.001),'visual phrase follows a note');assert(r.state.progress>=0&&r.state.progress<=1)}else assert.equal(r.activePath.length,0);
  }
 }
 assert.equal(JSON.stringify(data),original);assert.equal(JSON.stringify(notes),saved);
}
const track={role:'melody',events:[{id:'a',beat:1,duration:1},{id:'b',beat:2,duration:1},{id:'c',beat:4,duration:1}]};
assert.equal(performanceState(track,.4).visible,false);assert(performanceState(track,.9).progress<performanceState(track,1.3).progress);assert.equal(performanceState(track,1.9).visible,false);assert(performanceState(track,2.45).progress<.2);assert.equal(performanceState(track,3.1).visible,false);
console.log('PASS: all scored components visualized, event-timed one-way phrases, real rests, bounded paths, no connector, unchanged scores across 12 buildings');

const {performanceShots,performanceCamera}=await import('./visual.mjs');
const cameraParts=JSON.parse(fs.readFileSync('demo.json')).components;
const cameraTracks=buildPerformanceTracks(cameraParts,makeEvents(cameraParts));
const cameraShots=performanceShots(cameraTracks);
assert.equal(performanceCamera(cameraShots,0).zoom,1);
assert(performanceCamera(cameraShots,16).zoom>1.1);
assert.equal(performanceCamera(cameraShots,24).zoom,1);
for(let beat=0;beat<=32;beat+=.125){
 const camera=performanceCamera(cameraShots,beat);
 assert(camera.x>=0&&camera.y>=0);
 assert(camera.x+1/camera.zoom<=1+1e-8&&camera.y+1/camera.zoom<=1+1e-8);
 assert.deepEqual(camera,performanceCamera(cameraShots,beat),'deterministic framing on seek');
}
console.log('PASS: phrase cuts, wide return and crop bounds');

const medium={zoom:1.6,x:.5,y:.45}, detail={zoom:2.2,x:.6,y:.4};
const plan=[medium,detail], zoomAt=beat=>performanceCamera(plan,beat).zoom;
assert(zoomAt(8)===1 && zoomAt(9)>1 && zoomAt(10)>zoomAt(9));
assert(zoomAt(22.5)>zoomAt(23) && zoomAt(23)>zoomAt(23.75) && zoomAt(24)===1);
