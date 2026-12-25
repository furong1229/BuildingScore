import assert from 'node:assert/strict';
import {makeEvents,midi,profiles} from './engine.mjs';
let cs=Array.from({length:40},(_,i)=>({id:'p'+i,role:'pulse',polygon:[[.1+i*.003,.4],[.102+i*.003,.4],[.102+i*.003,.7],[.1+i*.003,.7]]}));
let es=makeEvents(cs);assert.equal(new Set(es.map(e=>e.beat)).size,40);assert(es.every(e=>e.quantum<.25));
for(let p of Object.values(profiles))assert.deepEqual(es.map(e=>midi(e,p,true)),es.map(e=>midi(e,profiles.neutral,true)));
assert.deepEqual(es,makeEvents(cs.reverse()));
console.log('PASS: dense facade preserves 40 distinct onsets; all timbre-only profiles preserve pitch; ordering remains deterministic');
