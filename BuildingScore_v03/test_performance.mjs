import assert from 'node:assert/strict';
import fs from 'node:fs';
import {composePerformance,makeEvents,PERFORMANCE_BEATS,SECONDS_PER_BEAT,eventTimbre,roles,
  planPlaybackEnding,endingLevel} from './engine.mjs';
import {buildPerformanceTracks,performanceShots,performanceCamera,performanceState} from './visual.mjs';

const corpus=JSON.parse(fs.readFileSync('assets/corpus.json'));
assert(PERFORMANCE_BEATS*SECONDS_PER_BEAT>=50 && PERFORMANCE_BEATS*SECONDS_PER_BEAT<=60);
for(const item of corpus){
  const components=JSON.parse(fs.readFileSync('assets/'+item.id+'.json')).components;
  const original=JSON.stringify(components),score=composePerformance(components);
  assert.deepEqual(score,composePerformance([...components].reverse()),'stable score for reordered input');
  assert.equal(JSON.stringify(components),original);
  if(!components.length){assert.deepEqual(score,[]);continue}
  assert.equal(new Set(score.map(e=>e.id)).size,score.length);
  assert.deepEqual(new Set(score.map(e=>e.playerId)),new Set(components.map(c=>c.id)),'all parts participate');
  assert(score.every(e=>e.section===undefined && e.form==='continuous'),'the piece has no three-act reset');
  const identities=new Map(),byId=new Map(components.map(c=>[c.id,c]));
  let end=0;
  for(const e of score){
    assert(e.duration>0 && e.beat>=e.entry && e.beat+e.duration<=e.exit+1e-8 && e.exit<=PERFORMANCE_BEATS);
    assert(e.beat<=end+.08,'no empty transport interval');
    end=Math.max(end,e.beat+e.duration);
    const identity=[e.layer,e.colorIndex,e.register,e.range,e.order];
    if(identities.has(e.playerId))assert.deepEqual(identity,identities.get(e.playerId));
    identities.set(e.playerId,identity);
    const timbre=eventTimbre(byId.get(e.playerId),e,'china');
    assert(timbre.label.includes(timbre.instrument) && timbre.label.includes(timbre.range) && timbre.label.includes(timbre.function));
    assert(!/三角波|方波|合成|\d/.test(timbre.label));
  }
  assert.equal(end,PERFORMANCE_BEATS);
  for(const boundary of [32,64]){
    const carrying=score.filter(e=>e.beat<boundary && e.beat+e.duration>boundary+.05);
    assert(new Set(carrying.map(e=>e.playerId)).size>=Math.min(2,components.length),
      'multiple voices carry through each former cut');
  }
  const foreground=score.filter(e=>e.focus==='foreground');
  assert(foreground.length || components.length<=2);
  const harmony=[0,0,3,3,1,1,4,4,3,1,4,0];
  assert(score.every(e=>e.harmony===harmony[Math.min(11,Math.floor(e.beat/8))]),'one harmonic progression spans the piece');
  const lastChord=score.filter(e=>e.beat>=PERFORMANCE_BEATS-8);
  assert(lastChord.length>=2 && lastChord.length<=3,'only a small closing ensemble');
  assert(lastChord.every(e=>e.beat===PERFORMANCE_BEATS-8 && e.harmony===0 &&
    e.layer!=='rhythm' && e.releaseBeats>=2 && e.duration>e.releaseBeats),
    'one held tonic with no last-second attacks');
  assert(new Set(lastChord.map(e=>e.beat+e.duration)).size===lastChord.length,'voices release in sequence');
  const tracks=buildPerformanceTracks(components,score),shots=performanceShots(tracks);
  const finalVoice=lastChord.find(e=>e.beat+e.duration===PERFORMANCE_BEATS);
  const finalTrack=tracks.find(t=>t.id===finalVoice.componentId);
  const opacity=remaining=>performanceState(finalTrack,(PERFORMANCE_BEATS-remaining)*SECONDS_PER_BEAT).opacity;
  assert(opacity(2)>opacity(1) && opacity(1)>opacity(.25) && opacity(0)===0,
    'the final line fades with its note');
  let previous=performanceCamera(shots,0);
  for(let beat=.1;beat<=96;beat+=.1){
    const c=performanceCamera(shots,beat);
    assert(c.zoom>=1 && c.x>=0 && c.y>=0);
    assert(c.x+1/c.zoom<=1+1e-8 && c.y+1/c.zoom<=1+1e-8);
    const [left,top,right,bottom]=shots.bounds;
    assert(c.x<=left+1e-8 && c.y<=top+1e-8 &&
      c.x+1/c.zoom>=right-1e-8 && c.y+1/c.zoom>=bottom-1e-8,
      'the whole inferred building envelope remains inside the frame');
    assert(Math.abs(c.zoom-previous.zoom)<.02 && Math.abs(c.x-previous.x)<.01 && Math.abs(c.y-previous.y)<.01,
      'bounded camera motion including old cut points');
    assert(tracks.some(t=>performanceState(t,beat*.6).visible && t.bounds[0]<c.x+1/c.zoom &&
      t.bounds[2]>c.x && t.bounds[1]<c.y+1/c.zoom && t.bounds[3]>c.y),'a sounding player remains in view');
    previous=c;
  }
  for(const beat of [90,94,96])assert.deepEqual(performanceCamera(shots,beat),shots.overview);
  if(item.id==='temple' && shots.overview.zoom>1){
    assert(shots.overview.y+1/shots.overview.zoom<.85,'the final temple view reduces foreground pavement');
  }
  // Seeking yields the same frame and direction, independent of playback history.
  assert.deepEqual(performanceCamera(shots,45.3),performanceCamera(shots,45.3));
  const plain=composePerformance(components,{structural:false}),raw=makeEvents(components,{structural:false});
  assert.deepEqual(plain.map(e=>[e.componentId,e.beat,e.duration]),
    raw.map(e=>[e.componentId,e.beat*3,e.duration*3]));
  for(const audible of [score,plain,...roles.map(role=>score.filter(e=>e.role===role))]){
    if(!audible.length)continue;
    const plan=planPlaybackEnding(audible);
    assert.equal(plan.end,Math.max(...audible.map(note=>note.beat+note.duration)));
    assert.equal(endingLevel(plan.fadeStart,plan),1);
    assert(Math.abs(endingLevel((plan.fadeStart+plan.end)/2,plan)-.5)<1e-8);
    assert.equal(endingLevel(plan.end,plan),0);
  }
}
const temple=JSON.parse(fs.readFileSync('demo.json')).components;
for(const count of [1,2]){
  const score=composePerformance(temple.slice(0,count));
  const ending=score.filter(e=>e.releaseBeats);
  assert.equal(ending.length,count,'the ending works without an additional melody voice');
  assert.equal(Math.max(...ending.map(e=>e.beat+e.duration)),PERFORMANCE_BEATS);
}
function detectedPart(id,label,role,x,y,shift=0){
  const layoutBounds=[x-.03,y-.03,x+.03,y+.03];
  const [left,top,right,bottom]=layoutBounds;
  return {id,label,role,layoutBounds,polygon:[[left+shift,top],[right+shift,top],[right+shift,bottom],[left+shift,bottom]],
    path:[[left+shift,y],[right+shift,y]]};
}
const windowPart=detectedPart('window','window','pulse',.215,.48);
const roofPart=detectedPart('roof','roof','melody',.51,.27);
const balcony=shift=>detectedPart('terrace','terrace','bass',.221,.75,shift);
const schedule=events=>events.map(e=>[e.componentId,e.beat,e.duration,e.degree,e.layer,e.order,e.register]);
const beforeShift=composePerformance([windowPart,roofPart,balcony(0)],{style:'europe'});
const afterShift=composePerformance([windowPart,roofPart,balcony(-.014)],{style:'europe'});
assert.deepEqual(schedule(beforeShift),schedule(afterShift),'mask edge jitter does not reorder the score');
assert.notDeepEqual(beforeShift.find(e=>e.componentId==='terrace').path,afterShift.find(e=>e.componentId==='terrace').path,
  'the score keeps the detected drawing path');
console.log('PASS: continuous 57.6s score, settled cadence, fading lines and full-view ending across 12 buildings and sparse inputs');
