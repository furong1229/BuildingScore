import assert from 'node:assert/strict';
import fs from 'node:fs';
import {componentHierarchy,componentDetail,composePerformance,eventTimbre,mappingAnnotation,midi,profiles} from './engine.mjs';
for(const name of ['temple','bauhaus']){
 const components=JSON.parse(fs.readFileSync('assets/'+name+'.json')).components;
 const hierarchy=componentHierarchy(components);
 assert.equal(hierarchy.length,components.length);
 assert(hierarchy.every(n=>n.path.length===4&&n.system));
 const score=composePerformance(components), byId=new Map(components.map(c=>[c.id,c]));
 for(const e of score){
  const timbre=eventTimbre(byId.get(e.componentId),e,'china');
  assert.equal(timbre.label,timbre.instrument+' · '+timbre.range+timbre.function);
  assert(!/合成|\d|三角波|方波/.test(timbre.label));
  const c=byId.get(e.componentId), flat={...e,register:0};
  const annotation=mappingAnnotation(c,timbre);
  assert.equal(annotation.mappingLabel,componentDetail(c).name+'—'+timbre.instrument);
  assert.equal(annotation.functionLabel,timbre.range+' · '+timbre.function);
  assert.equal(midi(e,profiles.china)-midi(flat,profiles.china),e.register);
 }
 let ensemble=0, measured=0;
 for(let beat=8;beat<64;beat+=.125){
  const active=score.filter(e=>e.beat<=beat&&beat<e.beat+e.duration);
  const instruments=new Set(active.map(e=>eventTimbre(byId.get(e.componentId),e,'china').instrument));
  ensemble+=instruments.size>=2?1:0;measured++;
 }
 assert(ensemble/measured>.65,'theme carries more than one instrument family most of the time');
}
const temple=JSON.parse(fs.readFileSync('demo.json')).components;
assert(temple.some(c=>componentDetail(c).type==='finial'));
assert(temple.some(c=>componentDetail(c).type==='railing'));
assert(temple.some(c=>componentDetail(c).type==='door'));
const railing=temple.find(c=>componentDetail(c).type==='railing');
assert.equal(eventTimbre(railing,{layer:'counter',colorIndex:-1,degree:0,range:'高音'},'china').instrument,'古筝');
console.log('PASS: model-detail vocabulary, hierarchy, range-to-pitch labels and multi-instrument theme coverage on two buildings');
