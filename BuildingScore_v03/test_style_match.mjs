import assert from 'node:assert/strict';
import fs from 'node:fs';
import {composePerformance,mainStyles,profiles,structure} from './engine.mjs';
import {matchInstrumentation,matchUploadedPhoto} from './style-match.mjs';

const read=file=>JSON.parse(fs.readFileSync(new URL('assets/'+file+'.json',import.meta.url)));
const items=read('library-0911'), base=structuredClone(profiles);
const expected={temple:'china',tsinghua:'europe',suzhou:'china',
  guggenheim:'ambient',bauhaus:'minimal',chrysler:'jazz',taj:'india','blue-mosque':'arab'};
const picked=new Map();
for(const entry of items){
  const parts=entry.score?read(entry.score.slice(7,-5)).components:read(entry.id).components;
  const graph=structure(parts);
  const reference={id:entry.id,architecture:entry.architecture,exact:true};
  const expectedMatch=matchInstrumentation(parts,graph,reference);
  assert.deepEqual(expectedMatch,{key:entry.style,reason:entry.styleReason,basis:entry.styleBasis},entry.id);
  // An upload can have a different set of detected parts from the edited score.
  const raw=parts.slice(0,1), single=structure(raw);
  assert.deepEqual(matchUploadedPhoto(raw,single,reference,'temporary.1',items),expectedMatch,entry.id);
  assert.deepEqual(matchUploadedPhoto(raw,single,null,'photo.'+entry.sha256,items),expectedMatch,entry.id);
  const similar={...reference,exact:false};
  assert.deepEqual(matchUploadedPhoto(raw,single,similar,'temporary.2',items),
                   matchInstrumentation(raw,single,similar),entry.id);
  assert.equal(matchUploadedPhoto([],structure([]),reference,'photo.'+entry.sha256,items),null);
  for(const ref of [null,{...entry,style:'neutral'}]){
    const result=matchInstrumentation(parts,graph,ref);
    assert(mainStyles.includes(result.key)&&result.key!=='neutral'&&result.reason);
    assert.deepEqual(matchInstrumentation([...parts].reverse(),graph,ref),result);
    if(ref && expected[entry.id])assert.equal(result.key,expected[entry.id],entry.id);
    if(ref)picked.set(result.key,(picked.get(result.key)||0)+1);
    assert(composePerformance(parts,{style:result.key}).length>0);
  }
}
assert.deepEqual(profiles,base);
assert.equal(mainStyles.length,12);
assert.deepEqual([...picked.keys()].sort(),mainStyles.filter(k=>k!=='neutral').sort());
assert.equal(matchInstrumentation([],structure([])),null);
const basic=[{semanticLabel:'stone wall'}], empty={groups:[],links:[]};
assert.equal(matchInstrumentation(basic,empty).basis,'fallback');
const similar=matchInstrumentation(basic,empty,{id:'tsinghua',architecture:'古典三拱牌坊式',exact:false});
assert.equal(similar.key,'europe');
assert.match(similar.reason,/相似/);
assert.doesNotMatch(similar.reason,/校园/);
assert.equal(matchInstrumentation(basic,empty,{id:'tsinghua',style:'europe'}).basis,'fallback');
for(const [label,key] of [['glass facade','modern'],['curved facade','ambient']]){
  assert.equal(matchInstrumentation([{label},{label}],empty).key,key);
}
for(const [id,key] of [['fallingwater','modern'],['guggenheim','ambient']]){
  const file=new URL('../evidence/upload-0418/'+id+'-components.json',import.meta.url);
  if(!fs.existsSync(file))continue;
  const parts=JSON.parse(fs.readFileSync(file)).components;
  assert.equal(matchInstrumentation(parts,structure(parts)).key,key);
}
console.log('PASS: catalogue and component fallback, stable existing profiles, playable scores',Object.fromEntries(picked));
