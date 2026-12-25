import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {mainStyles,profiles,instruments,composePerformance,eventTimbre,planPlaybackEnding,midi} from './engine.mjs';
import {buildPerformanceTracks,performanceState} from './visual.mjs';
const load=file=>JSON.parse(readFileSync(new URL(file,import.meta.url)));
const works=load('assets/library-0911.json');
const labels=['中国传统','西方古典','阿拉伯传统','印度古典','美式爵士','现代','城市流行 City Pop','国风电子','Lo-fi 嘻哈','当代极简','氛围电子','中性对照'];
assert.deepEqual(mainStyles.map(k=>profiles[k].label),labels);
assert.equal(profiles.europe.mood,'浑厚开阔，声部交织');
const changed=['india','jazz','citypop','guofeng','lofi','minimal','ambient'];
const example=load('assets/temple.json').components;
const baseline=composePerformance(example);
const compare=new Set();
for(const style of changed){
  const notes=composePerformance(example,{style});
  assert.deepEqual(notes,composePerformance(example,{style}));
  assert.deepEqual(baseline,composePerformance(example,{style,lockScale:true}));
  const onset=notes.filter(n=>n.beat>=16&&n.beat<24).map(n=>[n.beat,n.duration,n.degree]);
  compare.add(JSON.stringify(onset));
  const support=notes.filter(n=>n.focus==='support'&&n.layer==='foundation'&&n.beat<8);
  const comp=notes.filter(n=>n.focus==='support'&&n.layer==='pedal'&&n.beat<8);
  if(style==='citypop'){
    assert.deepEqual(support.slice(0,5).map(n=>n.beat),[0,1.5,2,2.75,3.5]);
    assert.equal(comp.filter(n=>n.beat===1.5).length,3);
  }
  if(style==='jazz')assert.deepEqual(support.map(n=>n.beat),[0,1,2,3,4,5,6,7]);
  if(style==='india')assert(support.every(n=>n.degree===0));
  if(style==='guofeng')assert(notes.some(n=>n.arrangedVoice==='beatKit'));
  if(style==='lofi')assert(notes.some(n=>n.arrangedVoice==='dustKit'&&Math.abs(n.beat%4-1.08)<.001));
  if(style==='minimal'){
    assert.deepEqual(comp.map(n=>n.beat),[.75,2,3,4,5,6,7]);
    assert.equal(notes.filter(n=>n.focus==='support'&&n.layer==='pedal'&&n.beat>=16&&n.beat<24).length,16);
  }
  if(style==='ambient')assert(support[0].duration>=8);
  const tracks=buildPerformanceTracks(example,notes);
  for(const track of tracks){
    for(const e of track.events)assert(performanceState(track,(e.beat+e.duration/2)*.6).visible);
  }
  const overrides=structuredClone(example);
  const custom=overrides.find(c=>c.id===notes[0].componentId);
  const voice=profiles[style].voices[2];
  custom.mix={voice,volume:0,range:'高音'};
  const edit=composePerformance(overrides,{style}).find(n=>n.componentId===custom.id);
  assert.equal(edit.velocity,0);
  assert.equal(edit.range,'高音');
  assert.equal(eventTimbre(custom,edit,style).voice,voice);
}
assert.equal(compare.size,changed.length);
for(const style of mainStyles){
  if(!changed.includes(style))assert.deepEqual(composePerformance(example,{style}),baseline);
}
let cases=0;
for(const item of [...works,{id:'single',parts:example.slice(0,1)},{id:'pair',parts:example.slice(0,2)}]){
  const components=item.parts||load(item.score||'assets/'+item.id+'.json').components;
  const byid=new Map(components.map(c=>[c.id,c]));
  const original=composePerformance(components);
  const entries=new Set(original.map(e=>[e.gestureId,e.componentId,e.entry,e.exit].join('/')));
  for(const style of changed){
    const notes=composePerformance(components,{style}),seen=new Set();
    const tag=item.id+' / '+style;
    assert.equal(new Set(notes.map(n=>n.id)).size,notes.length,tag);
    assert.equal(planPlaybackEnding(notes).end,96,tag);
    const kit={india:'tabla',guofeng:'beatKit',lofi:'dustKit'}[style];
    if(kit){
      const hits=notes.filter(n=>n.arrangedVoice===kit);
      const windows=new Set(hits.map(n=>Math.floor(n.beat/2)));
      for(let i=0;i<41;i++)assert(windows.has(i),tag+' missing pulse at '+2*i);
      assert(hits.filter(n=>n.accompaniment).every(n=>n.beat<82));
    }
    if(components.length===1)assert(notes.some(n=>n.layer==='pedal'),tag);
    let until=0;
    for(const n of notes){
      assert(n.duration>0&&n.beat>=n.entry&&n.beat+n.duration<=n.exit+1e-6,tag);
      assert(n.beat<=until+.01,tag+' gap at '+until);
      until=Math.max(until,n.beat+n.duration);
      seen.add([n.gestureId,n.componentId,n.entry,n.exit].join('/'));
      assert(n.velocity>0&&n.velocity<=1);
      assert(n.beat<88||n.releaseBeats>=2.75);
      const tone=eventTimbre(byid.get(n.componentId),n,style);
      assert.equal(instruments[style][tone.voice],tone.instrument,tag);
      const pitch=midi(n,profiles[style]);
      assert(pitch>=0&&pitch<=127,tag);
    }
    assert.deepEqual(seen,entries,tag);
    cases++;
  }
}
console.log('PASS',cases,'arrangements, 12 choices, timing, voices, part coverage, alignment, locked comparisons, last chord');
