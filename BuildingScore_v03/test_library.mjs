import fs from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {mainStyles,profiles,instruments,soundFamilies,matchingInstruments,validateComponents,composePerformance,planPlaybackEnding,PERFORMANCE_BEATS,eventTimbre,midi} from './engine.mjs';
import {buildPerformanceTracks,buildPerformanceGroups,performanceGeometry} from './visual.mjs';

const read=name=>JSON.parse(fs.readFileSync(new URL('assets/'+name+'.json',import.meta.url)));
const lib=read('library-0911');
const ids=new Set(lib.map(item=>item.id));
assert(lib.length>=60);
const mainlandAndRegions='北京 天津 河北 山西 内蒙古 辽宁 吉林 黑龙江 上海 江苏 浙江 安徽 福建 江西 山东 河南 湖北 湖南 广东 广西 海南 重庆 四川 贵州 云南 西藏 陕西 甘肃 青海 宁夏 新疆 香港 澳门 台湾'.split(' ');
assert.deepEqual(new Set(lib.map(item=>item.province).filter(Boolean)),new Set(mainlandAndRegions));
assert.deepEqual(new Set(lib.map(item=>item.region)),new Set('亚洲 欧洲 非洲 北美洲 南美洲 大洋洲 南极洲'.split(' ')));
for(const entry of lib.filter(item=>item.province))assert.equal(entry.region,'亚洲');
assert.deepEqual(new Set(Object.keys(read('cards-097'))),ids);
assert.equal(Object.keys(soundFamilies).length,5);
assert(matchingInstruments('silk','strings').includes('扬琴'));
assert.deepEqual(matchingInstruments('silk','air'),['曲笛']);
assert.deepEqual(matchingInstruments('india','skin'),['塔布拉鼓']);
assert(matchingInstruments('earth','solid').includes('木鼓'));
assert.equal(matchingInstruments('earth','skin').length,0);
for(const key of Object.keys(profiles)){
  if(key==='neutral')continue;
  const represented=profiles[key].names.filter(n=>n!=='弦乐拨奏').map(n=>n.replace('乌德琴低音','乌德琴'));
  const matches=Object.keys(soundFamilies).flatMap(f=>matchingInstruments(key,f));
  assert.deepEqual(new Set(matches),new Set(represented),key);
  assert.equal(new Set(matches).size,matches.length);
}
assert.equal(ids.size,lib.length);
assert.equal(lib[0].id,'temple');
for(const sample of read('corpus'))assert(ids.has(sample.id));
const stats=[];
for(const item of lib){
  const {id,style,architecture,source,author,license}=item;
  assert(architecture&&author,id);
  assert(license && source.startsWith('https://commons.wikimedia.org/'),id);
  assert.equal(item.image,'assets/'+id+'.jpg');
  assert.equal(createHash('sha256').update(fs.readFileSync(new URL(item.image,import.meta.url))).digest('hex'),item.sha256);
  assert(fs.statSync(new URL(item.image,import.meta.url)).size>0);
  const {components:parts}=read(item.score?.split('/').pop().split('.')[0]||id);
  validateComponents(parts);
  const byId=new Map(parts.map(c=>[c.id,c]));
  const events=composePerformance(parts,{structural:true,density:1});
  assert(events.length>0 && events.every(e=>e.duration>0 && byId.has(e.componentId)),id);
  assert.equal(planPlaybackEnding(events).end,PERFORMANCE_BEATS,id);
  const tracks=buildPerformanceTracks(parts,events);
  assert.equal(tracks.length,parts.length,id);
  const groups=buildPerformanceGroups(tracks);
  const seen=new Set();
  for(let time=.025;time<57.6;time+=.06){
    for(const group of groups)for(const rail of performanceGeometry(group,time).rails)seen.add(rail.track.id);
  }
  assert(seen.size>0,id);
  for(const [key,profile] of Object.entries(profiles)){
    assert.equal(profile.voices.length,4);
    for(const voice of profile.voices)assert(instruments[key][voice],key+' '+voice);
    for(const e of events){
      const t=eventTimbre(byId.get(e.componentId),e,key);
      assert(t.instrument && instruments[key][t.voice]===t.instrument,id+' '+key+' '+t.voice);
      assert(Number.isFinite(midi(e,profile)));
      assert.equal(midi(e,profile,true),midi(e,profiles.neutral,true));
    }
  }
  stats.push({id,architecture,style,components:parts.length,events:events.length,visualParts:seen.size});
}
const gate=read('tsinghua');
assert.deepEqual([gate.imageWidth,gate.imageHeight],[1280,960]);
assert.equal(gate.components.filter(c=>c.semanticLabel==='arch').length,3);
assert.equal(gate.components.filter(c=>c.semanticLabel==='column').length,6);
assert(gate.components.some(c=>c.semanticLabel==='signboard'));
assert.equal(lib.length,71);
console.log(JSON.stringify(stats));
console.log('PASS',stats.length,'playable photographs,',Object.keys(profiles).length,'timbre sets, real labels, fixed scale, visual rails and endings');
