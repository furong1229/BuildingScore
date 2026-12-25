// A stateless visual interpretation of the original score; audio events are never edited.
const visualClamp = x => Math.max(0, Math.min(1, x));
const visualSmooth = x => {x=visualClamp(x);return x*x*(3-2*x)};
const visualDistance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
const visualLength = p => p.slice(1).reduce((s,b,i)=>s+visualDistance(p[i],b),0);
export function buildVisualPhrases(events, secondsPerBeat=.6) {
  const phrases=[], latest=new Map();
  for (const e of [...events].sort((a,b)=>a.beat-b.beat||a.id.localeCompare(b.id))) {
    const start=e.beat*secondsPerBeat,end=(e.beat+e.duration)*secondsPerBeat;
    const path=e.path.map(p=>[...p]);let phrase=latest.get(e.componentId);
    // Never bridge disconnected masks, overlapping notes or genuine long rests.
    if (!phrase || start<phrase.end-1e-6 || start-phrase.end>.18 || visualDistance(phrase.path.at(-1),path[0])>1e-6) {
      phrase={id:e.id,componentId:e.componentId,role:e.role,start,end,path:[],segments:[],length:0};
      phrases.push(phrase);latest.set(e.componentId,phrase);
    }
    const length=visualLength(path);
    phrase.segments.push({start,end,offset:phrase.length,length});
    phrase.path.push(...(phrase.path.length?path.slice(1):path));
    phrase.length+=length;phrase.end=end;
  }
  return phrases;
}
export function visualStates(phrases,time,muted=new Set()) {
  const anticipation=.1, release=.36;
  return phrases.filter(p=>!muted.has(p.role)&&time>=p.start-anticipation&&time<p.end+release).map(p=>{
    let distance=0, pulse=0;
    for(const s of p.segments){
      if(time>=s.end)distance=s.offset+s.length;
      else if(time>=s.start){distance=s.offset+s.length*visualClamp((time-s.start)/(s.end-s.start));break;}
      else break;
    }
    for(const s of p.segments)if(time>=s.start&&time<s.end)pulse=Math.max(pulse,Math.exp(-(time-s.start)/.12));
    const envelope=visualSmooth((time-p.start+anticipation)/anticipation)*(1-visualSmooth((time-p.end)/release));
    return {...p,progress:p.length?distance/p.length:0,alpha:envelope,pulse,sounding:time>=p.start&&time<p.end};
  });
}
// Arc-length clipping keeps every original corner, avoiding chords across mask holes.
export function visualSlice(path,from,to) {
  const total=visualLength(path),lo=visualClamp(from)*total,hi=visualClamp(to)*total;
  const out=[];let travelled=0;
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],len=visualDistance(a,b),end=travelled+len;
    if(len>0&&end>=lo&&travelled<=hi){
      const point=t=>a.map((v,j)=>v+(b[j]-v)*t);
      const first=point(visualClamp((lo-travelled)/len)),last=point(visualClamp((hi-travelled)/len));
      if(!out.length)out.push(first);out.push(last);
    }
    travelled=end;
  }
  return out.length?out:[path[0],path[0]];
}

// Performance graphics follow whole components, never tiny quantized note fragments.
// Beat-based graphic phrases are distinct from audio-triggered accents.
export function buildPerformanceTracks(components,events){
  const tracks=components.map(c=>{
    const xs=c.polygon.map(p=>p[0]),ys=c.polygon.map(p=>p[1]);
    const bounds=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
    const width=bounds[2]-bounds[0],height=bounds[3]-bounds[1];
    let path=c.path?.map(p=>[...p])||c.polygon.slice(0,2);
    if(c.role==='melody'&&width>height*1.3){
      const rings=c.contours?.length?c.contours:[c.polygon];
      const ring=[...rings].sort((a,b)=>Math.max(...b.map(p=>p[0]))-Math.min(...b.map(p=>p[0]))-(Math.max(...a.map(p=>p[0]))-Math.min(...a.map(p=>p[0]))))[0];
      let left=0,right=0;ring.forEach((p,i)=>{if(p[0]<ring[left][0])left=i;if(p[0]>ring[right][0])right=i});
      const arc=step=>{const a=[ring[left]];let i=left;while(i!==right){i=(i+step+ring.length)%ring.length;a.push(ring[i])}return a};
      const a=arc(1),b=arc(-1),meanY=p=>p.reduce((s,v)=>s+v[1],0)/p.length;
      const edge=(meanY(a)>meanY(b)?a:b);
      // Fit a clean performance arc to the actual lower contour; keep raw masks untouched.
      const x0=ring[left][0],x1=ring[right][0],span=x1-x0;
      const median=values=>{const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.floor(sorted.length/2)]};
      const band=(x,fallback)=>{const ys=edge.filter(p=>Math.abs(p[0]-x)<=span*.12).map(p=>p[1]);return ys.length?median(ys):fallback};
      const y0=band(x0,ring[left][1]),y1=band(x1,ring[right][1]),ym=band((x0+x1)/2,(y0+y1)/2);
      const control=2*ym-(y0+y1)/2;
      path=Array.from({length:49},(_,i)=>{const t=i/48;return [x0+span*t,Math.max(bounds[1],Math.min(bounds[3],(1-t)**2*y0+2*(1-t)*t*control+t*t*y1))]});
    }
    if(c.role!=='melody'&&path.length>2){const first=path[0],last=path.at(-1);path=Array.from({length:25},(_,i)=>first.map((v,j)=>v+(last[j]-v)*i/24))}
    // A short model centreline must not truncate a large architectural gesture.
    if(visualLength(path)<Math.max(width,height)*.55){
      const cx=(bounds[0]+bounds[2])/2,cy=(bounds[1]+bounds[3])/2;
      path=width>height?[[bounds[0],cy],[bounds[2],cy]]:[[cx,bounds[1]],[cx,bounds[3]]];
    }
    // Adapter centreline rounding can extend one pixel beyond the polygon bounds.
    // Constrain only the display copy; preserve the imported masks and score paths.
    path=path.map(p=>p.map((v,axis)=>Math.max(bounds[axis],Math.min(bounds[axis+2],v))));
    const topBand=c.polygon.filter(p=>p[1]<=bounds[1]+height*.08).map(p=>p[0]).sort((a,b)=>a-b);
    const apex=[topBand[Math.floor(topBand.length/2)]??(bounds[0]+bounds[2])/2,bounds[1]];
    const first=path[0],last=path.at(-1),span=last[0]-first[0];
    const bend=span?Math.max(...path.map(p=>Math.abs(p[1]-(first[1]+(last[1]-first[1])*(p[0]-first[0])/span)))):0;
    const curved=c.role==='melody'&&width>height*1.3&&bend>Math.max(.002,width*.02);
    const motion=curved?'roof-arc':/window/i.test(c.semanticLabel||c.label||'')?'window-scan':width>height*1.3?'scan-down':'scan-right';
    const notes=events.filter(e=>e.componentId===c.id).sort((a,b)=>a.beat-b.beat||a.id.localeCompare(b.id));
    return {id:c.id,role:c.role,semanticLabel:c.semanticLabel||c.label||'',path,bounds,apex,motion,width,height,size:width*height,events:notes,phrases:makeVisualPhrases(notes)};
  }).filter(t=>t.events.length&&t.path.length>1);
  // Every component with an event gets its own track; musical rests remain rests.
  return tracks.sort((a,b)=>a.bounds[1]-b.bounds[1]||a.bounds[0]-b.bounds[0]||a.id.localeCompare(b.id));
}
function makeVisualPhrases(notes){
  // Adjacent notes on the same component form one gesture. Real gaps cut the line.

  const phrases=[];
  for(const e of notes){
    const start=e.beat*.6,end=(e.beat+e.duration)*.6,last=phrases.at(-1);
    if(last&&start<=last.end+1e-8)last.end=Math.max(last.end,end);
    else phrases.push({start,end});
  }
  return phrases;
}
export function performanceState(track,time){
  const notes=track.events;
  const phrases=track.phrases||makeVisualPhrases(notes);
  const phrase=phrases.find(p=>time>=p.start&&time<p.end);
  if(!phrase)return {visible:false,progress:0,accent:0,opacity:0};
  const elapsed=time-phrase.start,duration=phrase.end-phrase.start;
  const progress=visualClamp(elapsed/duration);
  const envelope=Math.min(1,elapsed/.035,(duration-elapsed)/.06);
  let accent=0;
  for(const e of notes){const dt=time-e.beat*.6;if(dt>=0&&dt<.5)accent=Math.max(accent,Math.exp(-dt/.16))}
  const active=notes.filter(e=>time>=e.beat*.6 && time<(e.beat+e.duration)*.6);
  const sounding=active.findLast(e=>e.focus==='foreground')||active.findLast(e=>e.layer)||active[0];
  const shortHit=sounding?.layer==='rhythm';
  const gesture=sounding?.playerId
    ? visualClamp((time/.6-sounding.entry)/(sounding.exit-sounding.entry))
    : progress;
  const tail=sounding?.releaseBeats
    ? visualClamp((sounding.beat+sounding.duration-time/.6)/sounding.releaseBeats)
    : 1;
  return {visible:true,progress:gesture,accent,shortHit,sounding,opacity:envelope*(.94+.06*accent)*tail};
}

// Group aligned spans for timed call-and-response, never for connector geometry.
export function buildPerformanceGroups(tracks){
  const groups=[];
  for(const track of tracks){
    const horizontal=track.width>track.height*1.3;
    const group=horizontal&&groups.find(g=>g.horizontal&&g.role===track.role&&g.tracks.every(t=>{
      const overlap=Math.min(t.bounds[2],track.bounds[2])-Math.max(t.bounds[0],track.bounds[0]);
      const gap=Math.max(0,track.bounds[1]-t.bounds[3],t.bounds[1]-track.bounds[3]);
      return overlap>=Math.min(t.width,track.width)*.6&&gap<=Math.max(t.width,track.width)*.65;
    }));
    if(group)group.tracks.push(track);
    else groups.push({id:track.id,role:track.role,horizontal,tracks:[track]});
  }
  return groups.map(g=>({...g,bounds:[Math.min(...g.tracks.map(t=>t.bounds[0])),Math.min(...g.tracks.map(t=>t.bounds[1])),Math.max(...g.tracks.map(t=>t.bounds[2])),Math.max(...g.tracks.map(t=>t.bounds[3]))]}));
}

export function performanceGeometry(group,time){
  // Lower layers enter first; adjacent layers answer one beat later without a connector.
  const rails=group.tracks.map((track,i)=>{
    const offsetBeats=group.horizontal?(group.tracks.length-1-i):0;
    const state=performanceState(track,time);
    let path=track.path;
    const player=state.sounding;
    if(player?.playerId && track.width>track.height*.9 && player.axis==='right'){
      const oriented=path[0][0]<=path.at(-1)[0]?path:[...path].reverse();
      path=visualSlice(oriented,state.progress*.55,.42+state.progress*.58);
    }else if(player?.axis==='up' && track.height>track.width){
      const oriented=path[0][1]>=path.at(-1)[1]?path:[...path].reverse();
      path=visualSlice(oriented,state.progress*.55,.42+state.progress*.58);
    }else if(track.motion==='roof-arc'){
      // Reference motion: the whole arc travels up its own roof and narrows toward the apex.
      // Transform the fitted component curve, not a curve joining several components.
      const spread=1-.68*state.progress,rise=.92*state.progress;
      path=path.map(([x,y])=>[track.apex[0]+(x-track.apex[0])*spread,y+(track.apex[1]-y)*rise]);
    }else if(track.motion==='window-scan'){
      const y=track.bounds[1]+state.progress*track.height;
      path=[[track.bounds[0],y],[track.bounds[2],y]];
    }else{
      // Preserve the long axis and tilt, leaving room for a transverse scan.
      const axis=track.motion==='scan-down'?1:0,loBound=track.bounds[axis],extent=axis===1?track.height:track.width;
      const center=loBound+extent/2;
      path=path.map(p=>p.map((v,j)=>j===axis?center+(v-center)*.25:v));
      const values=path.map(p=>p[axis]),lo=Math.min(...values),hi=Math.max(...values);
      const shift=loBound-lo+state.progress*Math.max(0,extent-(hi-lo));
      path=path.map(p=>p.map((v,j)=>j===axis?v+shift:v));
    }
    return {track,path,activePath:state.visible?path:[],state,offsetBeats};
  });
  return {rails};
}

// Estimate a protected main body from actual detected geometry. Peripheral rails and
// small lower pavilions can perform without pulling the view away from the main body.
export function buildingFraming(tracks,subject){
  const union=boxes=>[Math.min(...boxes.map(box=>box[0])),Math.min(...boxes.map(box=>box[1])),
    Math.max(...boxes.map(box=>box[2])),Math.max(...boxes.map(box=>box[3]))];
  const surfaces=tracks.filter(t=>/roof|eave|dome|facade|wall|slab|balcony|terrace|arch/i.test(t.semanticLabel));
  const detected=Array.isArray(subject)&&subject.length===4&&subject.every(x=>Number.isFinite(x)&&x>=0&&x<=1)
    &&subject[0]<subject[2]&&subject[1]<subject[3]?subject:null;
  // With only small openings there is no evidence for the complete building silhouette.
  // Preserve the original photograph rather than treating its windows as the whole body.
  if(!surfaces.length&&!detected)return {bounds:[0,0,1,1],maxZoom:1,overview:{zoom:1,x:0,y:0}};
  const largest=Math.max(...surfaces.map(t=>t.size));
  const anchors=surfaces.filter(t=>t.size>=largest*.2);
  const envelopes=anchors.map(t=>t.bounds);
  if(detected)envelopes.push(detected);
  const core=union(envelopes),width=core[2]-core[0],height=core[3]-core[1];
  const body=tracks.filter(t=>{
    if(anchors.includes(t))return true;
    const name=t.semanticLabel,x=(t.bounds[0]+t.bounds[2])/2,y=(t.bounds[1]+t.bounds[3])/2;
    const aligned=x>=core[0]-.05 && x<=core[2]+.05;
    if(/window|door|gate/i.test(name))return x>=core[0]-width*.35 && x<=core[2]+width*.35;
    return aligned && /roof|eave|dome|finial|column|pillar|beam|bracket|stair|platform|base/i.test(name)
      && y<=core[3]+Math.max(.12,height*.85);
  });
  const raw=union([core,...body.map(t=>t.bounds)]);
  const bounds=[visualClamp(raw[0]-.035),visualClamp(raw[1]-.035),visualClamp(raw[2]+.035),visualClamp(raw[3]+.045)];
  const maxZoom=Math.max(1,Math.min(1.6,1/Math.max(bounds[2]-bounds[0],bounds[3]-bounds[1])));
  const zoom=Math.min(1.35,maxZoom),extent=1/zoom;
  const overview=constrainBuildingFrame({zoom,x:(bounds[0]+bounds[2]-extent)/2,
    y:Math.max(0,bounds[3]-extent)},bounds,maxZoom);
  return {bounds,maxZoom,overview};
}

function constrainBuildingFrame(frame,bounds,maxZoom){
  const zoom=Math.max(1,Math.min(maxZoom,frame.zoom)),extent=1/zoom;
  const origin=(value,axis)=>{
    const lo=Math.max(0,bounds[axis+2]-extent);
    let hi=Math.min(bounds[axis],1-extent);
    // Keep spare space above the architecture, limiting downward drift into the foreground.
    if(axis===1)hi=Math.min(hi,lo+.025);
    return Math.max(lo,Math.min(hi,value));
  };
  return {zoom,x:origin(frame.x,0),y:origin(frame.y,1)};
}

// Follow musical gestures with a continuous camera curve. Legacy scores retain their framing.
export function performanceShots(tracks,subject) {
  if(tracks.some(t=>t.events.some(e=>e.form==='continuous'))){
    const total=Math.max(...tracks.flatMap(t=>t.events.map(e=>e.beat+e.duration)));
    const framing=buildingFraming(tracks,subject),{bounds:body,maxZoom,overview}=framing;
    const gestures=[];
    for(const track of tracks){
      const seen=new Set();
      for(const e of track.events){
        if(e.focus!=='foreground'||seen.has(e.gestureId))continue;
        seen.add(e.gestureId);gestures.push({track,entry:e.entry,exit:e.exit});
      }
    }
    gestures.sort((a,b)=>a.entry-b.entry||a.track.id.localeCompare(b.track.id));
    const step=.125,frames=[];
    const first=tracks.find(t=>t.events.some(e=>e.beat===0))||tracks[0];
    let cx=(first.bounds[0]+first.bounds[2])/2,cy=(first.bounds[1]+first.bounds[3])/2;
    let zoom=overview.zoom,vx=0,vy=0,vz=0;
    for(let beat=0;beat<=total+1e-8;beat+=step){
      const recent=gestures.filter(g=>g.entry<=beat+1.5 && g.exit>=beat-2).slice(-2);
      const local=recent.length?recent:[{track:tracks[0]}];
      const bounds=[Math.min(...local.map(g=>g.track.bounds[0])),Math.min(...local.map(g=>g.track.bounds[1])),
        Math.max(...local.map(g=>g.track.bounds[2])),Math.max(...local.map(g=>g.track.bounds[3]))];
      const tx=(bounds[0]+bounds[2])/2,ty=(bounds[1]+bounds[3])/2;
      const target=Math.max(overview.zoom,Math.min(maxZoom,1/Math.max(.5,bounds[2]-bounds[0]+.24,bounds[3]-bounds[1]+.24)));
      // Damped motion retains velocity across entries. Each new note can sound without moving the camera.
      vx+=(.30*(tx-cx)-1.12*vx)*step;vy+=(.30*(ty-cy)-1.12*vy)*step;
      vz+=(.22*(target-zoom)-.96*vz)*step;
      vx=Math.max(-.045,Math.min(.045,vx));vy=Math.max(-.045,Math.min(.045,vy));
      cx+=vx*step;cy+=vy*step;zoom+=vz*step;
      const opening=visualSmooth(beat/9);
      const release=1-visualSmooth((beat-(total-18))/12);
      const framedZoom=1+((overview.zoom-1)+(zoom-overview.zoom)*release)*opening,extent=1/framedZoom;
      const origin=center=>Math.max(0,Math.min(1-extent,center-extent/2));
      const frame=constrainBuildingFrame({zoom:framedZoom,x:origin(cx),y:origin(cy)},body,maxZoom);
      frames.push(constrainBuildingFrame({zoom:framedZoom,x:overview.x+(frame.x-overview.x)*release,
        y:overview.y+(frame.y-overview.y)*release},body,maxZoom));
    }
    return {frames,total,step,...framing};
  }
  if(tracks.some(t=>t.events[0]?.playerId)){
    const total=Math.max(...tracks.flatMap(t=>t.events.map(e=>e.beat+e.duration))),frames=[];
    for(let beat=0;beat<=Math.ceil(total);beat++){
      const local=tracks.filter(t=>t.events.some(e=>e.entry<=beat+1 && e.exit>=beat-1));
      if(!local.length){frames.push({zoom:1,x:0,y:0});continue}
      const edge=(axis,fn)=>fn(...local.map(t=>t.bounds[axis]));
      const l=edge(0,Math.min),r=edge(2,Math.max),top=edge(1,Math.min),bottom=edge(3,Math.max);
      const target=Math.max(1,Math.min(1.85,1/Math.max(.35,r-l+.23,bottom-top+.23)));
      const zoom=1+(target-1)*visualSmooth(Math.min(beat,total-beat)/3),extent=1/zoom;
      const origin=center=>Math.max(0,Math.min(1-extent,center-extent/2));
      frames.push({zoom,x:origin((l+r)/2),y:origin((top+bottom)/2)});
    }
    return {frames,total,step:1};
  }
  return [8, 16].map(startBeat => {
    let sounding = tracks.filter(track => track.events.some(note =>
      note.beat < startBeat + 8 && note.beat + note.duration > startBeat));
    if (!sounding.length) return null;
    // In the second phrase take a detail shot of the most sustained visual voice.
    if (startBeat === 16) {
      const prominence = track => track.events.reduce((total, note) => {
        const overlap = Math.min(startBeat+8,note.beat+note.duration)-Math.max(startBeat,note.beat);
        return total + Math.max(0,overlap)*note.velocity*Math.sqrt(track.size);
      },0);
      const carriers=sounding.filter(track=>track.events.some(note=>note.reason==='structural-legato'&&note.beat>=startBeat&&note.beat<startBeat+8));
      const lead = [...(carriers.length?carriers:sounding)].sort((a,b)=>prominence(b)-prominence(a)||a.id.localeCompare(b.id))[0];
      const inner=sounding.filter(t=>t.events.some(e=>e.layer==='counter' && e.beat>=startBeat && e.beat<startBeat+8));
      sounding = sounding.filter(t=>t.id===lead.id || inner.includes(t) ||
        (t.role===lead.role && Math.abs(t.bounds[0]-lead.bounds[0])<.12 && Math.abs(t.bounds[1]-lead.bounds[1])<.16));
    }
    const left = Math.min(...sounding.map(t => t.bounds[0]));
    const top = Math.min(...sounding.map(t => t.bounds[1]));
    const right = Math.max(...sounding.map(t => t.bounds[2]));
    const bottom = Math.max(...sounding.map(t => t.bounds[3]));
    const zoom = Math.min(2.25, 1 / Math.max(right-left+.16, bottom-top+.16));
    return zoom < 1.12 ? null : {zoom, x:(left+right)/2, y:(top+bottom)/2};
  });
}

export function performanceCamera(shots, beat) {
  if(shots.frames){
    const time=Math.max(0,Math.min(shots.total,beat))/(shots.step||1);
    const i=Math.min(Math.floor(time),shots.frames.length-1),t=time-i;
    const p=shots.frames[Math.max(0,i-1)],a=shots.frames[i];
    const b=shots.frames[Math.min(i+1,shots.frames.length-1)],c=shots.frames[Math.min(i+2,shots.frames.length-1)];
    const interpolate=key=>.5*((2*a[key])+(-p[key]+b[key])*t+
      (2*p[key]-5*a[key]+4*b[key]-c[key])*t*t+(-p[key]+3*a[key]-3*b[key]+c[key])*t*t*t);
    const zoom=Math.max(1,interpolate('zoom')),extent=1/zoom;
    const frame={zoom,x:Math.max(0,Math.min(1-extent,interpolate('x'))),y:Math.max(0,Math.min(1-extent,interpolate('y')))};
    return shots.bounds?constrainBuildingFrame(frame,shots.bounds,shots.maxZoom):frame;
  }
  const shot = beat >= 8 && beat < 24 ? shots[Math.floor(beat/8)-1] : null;
  if (!shot) return {zoom:1,x:0,y:0};
  // Enter the ensemble on a push, cut to the soloist, and pull back for the cadence.
  const within=beat%8;
  const push=beat<16 ? visualSmooth(within/2.5) : 1-visualSmooth((within-5.5)/2.5);
  const zoom=1+(shot.zoom-1)*push*(.96+.04*visualSmooth(within/8));
  const extent = 1/zoom;
  const origin = center => Math.max(0,Math.min(1-extent,center-extent/2));
  return {zoom,x:origin(shot.x),y:origin(shot.y)};
}
