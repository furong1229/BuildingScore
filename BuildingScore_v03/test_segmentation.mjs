import assert from 'node:assert/strict';
import {seedSegment} from './segmentation.mjs';
import {validateComponents,defaultPath,makeEvents} from './engine.mjs';
let w=100,h=80,p=new Uint8Array(w*h*4); for(let y=0;y<h;y++)for(let x=0;x<w;x++){let i=4*(y*w+x),v=x>=30&&x<50&&y>=20&&y<60?130:240;p.set([v,v,v,255],i)};
let r=seedSegment(p,w,h,[40,30],[20,10,60,70],20);assert.equal(r.pixels,800);assert.equal(r.polygon.length,4);let c={id:'test',role:'pulse',polygon:r.polygon};c.path=defaultPath(c);validateComponents([c]);assert.equal(makeEvents([c]).length,1);assert.throws(()=>seedSegment(p,w,h,[5,5],[20,10,60,70]));console.log('PASS: exact synthetic region size, exterior polygon, valid motion path and music event; outside seed rejected');
