export const roles=['bass','pulse','melody','detail'];
export const BEATS=32;
export const PERFORMANCE_BEATS=96;
export const SECONDS_PER_BEAT=.6;

// The full arrangement may end with a scored release. A solo or the geometry
// audition can leave that release out, so use the last note actually played.
export function planPlaybackEnding(notes){
  const end=notes.reduce((last,note)=>Math.max(last,note.beat+note.duration),0);
  const hasClosingNote=notes.some(note=>note.releaseBeats&&note.beat+note.duration>=end-1e-8);
  return {end,fadeStart:Math.max(0,end-(hasClosingNote ? .8 : 2.75))};
}

export function endingLevel(beat,ending){
  if(beat>=ending.end)return 0;
  if(beat<=ending.fadeStart)return 1;
  const remaining=(ending.end-beat)/(ending.end-ending.fadeStart);
  return remaining*remaining*(3-2*remaining);
}
// Only these choices are selectable. Keep legacy definitions below for
// interpreting earlier scores, never for enumerating UI options.
export const mainStyles=['china','europe','arab','india','jazz','modern','citypop','guofeng','lofi','minimal','ambient','neutral'];
const pentatonic=[0,2,4,7,9],diatonic=[0,2,4,5,7,9,11],minorScale=[0,2,3,5,7,8,10];
export const profiles={
  china:{label:'中国传统',mood:'明亮舒展',scale:pentatonic,voices:['sine','pluck','flute','bell']},
  silk:{label:'江南丝竹',mood:'轻巧细腻',scale:pentatonic,voices:['erhu','pipa','dizi','yangqin'],
    parts:{roof:'dizi',column:'erhu',window:'pipa',base:'erhu',door:'xiao',detail:'yangqin',frame:'yangqin',beam:'pipa',railing:'pipa'}},
  ritual:{label:'钟磬合奏',mood:'庄重悠长',scale:[0,2,5,7,9],voices:['sheng','qing','xiao','zhong'],
    parts:{roof:'xiao',column:'zhong',window:'qing',base:'sheng',door:'sheng',detail:'qing',finial:'zhong',beam:'zhong',railing:'qing'}},
  earth:{label:'陶笛与木鼓',mood:'质朴跳跃',scale:[0,3,5,7,10],voices:['marimba','logdrum','ocarina','mallet'],
    parts:{roof:'ocarina',column:'logdrum',window:'mallet',base:'marimba',door:'logdrum',detail:'mallet',panel:'marimba',railing:'mallet'}},
  europe:{label:'西方古典',mood:'浑厚开阔，声部交织',scale:minorScale,voices:['strings','pluck','organ','bell']},
  chamber:{label:'室内弦乐',mood:'温暖连绵',scale:diatonic,voices:['cello','pizz','violin','viola'],
    parts:{roof:'violin',column:'viola',window:'pizz',base:'cello',door:'cello',detail:'pizz',panel:'viola',beam:'cello'}},
  arab:{label:'阿拉伯传统',mood:'婉转起伏',scale:[0,1,4,5,7,8,10],voices:['triangle','oud','reed','qanun']},
  india:{label:'印度古典',mood:'底音延续，拨弦起落',scale:[0,2,4,6,7,9,11],voices:['tanpura','tabla','sitar','bansuri'],
    parts:{roof:'bansuri',column:'sitar',window:'sitar',base:'tanpura',door:'tabla',detail:'tabla',beam:'sitar',finial:'bansuri'}},
  jazz:{label:'美式爵士',mood:'摇摆节奏，低音行进',scale:[0,2,3,5,7,9,10],voices:['bassPizz','epiano','sax','vibes'],
    parts:{roof:'sax',column:'bassPizz',window:'epiano',base:'bassPizz',door:'sax',detail:'vibes',panel:'epiano',frame:'vibes'}},
  modern:{label:'现代',mood:'电子音色，清晰律动',scale:[0,2,4,6,8,10],voices:['sawtooth','square','triangle','sine']},
  citypop:{label:'城市流行 City Pop',mood:'反拍和弦、流动低音',scale:diatonic,voices:['electricBass','epiano','sax','funkGuitar'],
    parts:{roof:'sax',column:'epiano',window:'funkGuitar',base:'electricBass',door:'epiano',detail:'vibes',railing:'funkGuitar',frame:'funkGuitar',beam:'epiano',panel:'funkGuitar'}},
  guofeng:{label:'国风电子',mood:'民乐旋律与电子节拍交织',scale:pentatonic,voices:['subBass','guzheng','dizi','beatKit'],
    parts:{roof:'dizi',column:'guzheng',window:'pipa',base:'subBass',door:'guzheng',detail:'pipa',railing:'guzheng',beam:'dizi',bracket:'beatKit',finial:'qing'}},
  lofi:{label:'Lo-fi 嘻哈',mood:'松弛鼓点、循环和弦',scale:minorScale,voices:['softBass','tapeKeys','vibes','dustKit'],
    parts:{roof:'vibes',column:'tapeKeys',window:'tapeKeys',base:'softBass',door:'tapeKeys',detail:'dustKit',railing:'vibes',beam:'tapeKeys',frame:'dustKit'}},
  minimal:{label:'当代极简',mood:'重复动机、逐层变化',scale:diatonic,voices:['cello','feltPiano','piano','marimba'],
    parts:{roof:'piano',column:'cello',window:'feltPiano',base:'cello',door:'viola',detail:'marimba',railing:'pizz',beam:'feltPiano',panel:'piano'}},
  ambient:{label:'氛围电子',mood:'空间音色、渐进叠加',scale:[0,2,4,7,9],voices:['deepPad','cloudPad','glassKeys','airKeys'],
    parts:{roof:'glassKeys',column:'cloudPad',window:'airKeys',base:'deepPad',door:'cloudPad',detail:'glassKeys',railing:'airKeys',frame:'airKeys',beam:'cloudPad'}},
  neutral:{label:'中性对照',mood:'对照实验',scale:diatonic,voices:['sine','triangle','sine','square']}
};
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)); const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:0;const round=(x,n=4)=>+x.toFixed(n);const q=x=>Math.round(x*4)/4;
export function geometry(c){let xs=c.polygon.map(p=>p[0]),ys=c.polygon.map(p=>p[1]);let x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);let area=Math.abs(c.polygon.reduce((s,p,i)=>{let b=c.polygon[(i+1)%c.polygon.length];return s+p[0]*b[1]-p[1]*b[0]},0))/2;return {x:(x0+x1)/2,y:(y0+y1)/2,w:x1-x0,h:y1-y0,x0,x1,y0,y1,area};}
// A detected part has a stable position for orchestration and a mask for drawing.
function arrangementGeometry(component){
  const bounds=component.layoutBounds;
  if(!Array.isArray(bounds)||bounds.length!==4||!bounds.every(v=>Number.isFinite(v)&&v>=0&&v<=1))
    return geometry(component);
  const [x0,y0,x1,y1]=bounds,w=x1-x0,h=y1-y0;
  return w>0&&h>0?{x:(x0+x1)/2,y:(y0+y1)/2,w,h,x0,x1,y0,y1,area:w*h}:geometry(component);
}
export function defaultPath(c){let g=geometry(c);let vertical=c.role!=='melody'&&g.h>g.w;let path=[];for(let i=0;i<=16;i++){let t=i/16,k=vertical?g.y0+g.h*t:g.x0+g.w*t;let hits=[];for(let j=0;j<c.polygon.length;j++){let a=c.polygon[j],b=c.polygon[(j+1)%c.polygon.length],u=vertical?1:0,v=1-u;if(Math.abs(a[u]-b[u])<1e-9)continue;if(k>=Math.min(a[u],b[u])&&k<=Math.max(a[u],b[u]))hits.push(a[v]+(b[v]-a[v])*(k-a[u])/(b[u]-a[u]));}hits.sort((a,b)=>a-b);if(hits.length>=2){let best=[hits[0],hits[1]];for(let j=2;j+1<hits.length;j+=2)if(hits[j+1]-hits[j]>best[1]-best[0])best=[hits[j],hits[j+1]];let z=c.role==='melody'?best[0]:mean(best);path.push(vertical?[z,k]:[k,z]);}}return path.length>=2?path:(vertical?[[g.x,g.y0],[g.x,g.y1]]:[[g.x0,g.y],[g.x1,g.y]]);}
export function validateComponents(cs){if(!Array.isArray(cs)||cs.length>500)throw Error('构件必须为数组，且不超过 500 个');const validPoint=p=>Array.isArray(p)&&p.length===2&&p.every(x=>Number.isFinite(x)&&x>=0&&x<=1);let ids=new Set();for(const c of cs){if(!c||typeof c.id!=='string'||!c.id||ids.has(c.id)||!roles.includes(c.role)||!Array.isArray(c.polygon)||c.polygon.length<3||!c.polygon.every(validPoint)||geometry(c).area<1e-7|| (c.path!==undefined&&(!Array.isArray(c.path)||c.path.length<2||!c.path.every(validPoint))))throw Error('构件格式、面积或 ID 无效：'+(c?.id??'?'));ids.add(c.id)}return cs;}
// Row clustering is deterministic and uses only visible image-space geometry.
export function structure(cs){validateComponents(cs);if(!cs.length)return {axis:.5,groups:[],links:[],nodes:[],symmetry:null};let nodes=cs.map(c=>({id:c.id,role:c.role,label:c.label||c.role,...arrangementGeometry(c)}));let axis=(Math.min(...nodes.map(n=>n.x0))+Math.max(...nodes.map(n=>n.x1)))/2;let groups=[],links=[];
for(let r of roles){let subset=nodes.filter(n=>n.role===r).sort((a,b)=>a.y-b.y||a.x-b.x||a.id.localeCompare(b.id));let rows=[];for(let n of subset){let row=rows.find(g=>Math.abs(mean(g.map(x=>x.y))-n.y)<=.045);if(row)row.push(n);else rows.push([n]);}for(let row of rows){row.sort((a,b)=>a.x-b.x||a.id.localeCompare(b.id));let id=`${r}_${groups.length+1}`,gaps=row.slice(1).map((n,i)=>n.x-row[i].x),avg=mean(gaps),regularity=gaps.length>=2&&avg>1e-6?clamp(1-Math.sqrt(mean(gaps.map(d=>(d-avg)**2)))/avg):null;let pairs=[],used=new Set();for(let n of row){if(used.has(n.id))continue;let m=row.filter(m=>m.id!==n.id&&!used.has(m.id)&&Math.abs(n.x+m.x-2*axis)<=.045&&Math.abs(n.h-m.h)<=.06&&Math.abs(n.w-m.w)<=.06).sort((a,b)=>Math.abs(n.x+a.x-2*axis)-Math.abs(n.x+b.x-2*axis))[0];if(m){used.add(n.id);used.add(m.id);pairs.push([n.id,m.id]);links.push({type:'mirror',from:n.id,to:m.id});}else if(Math.abs(n.x-axis)<=.025)used.add(n.id);}
let repeated=row.length>=3&&regularity!==null&&regularity>=.75&&row.every(n=>Math.abs(n.w-mean(row.map(m=>m.w)))<=Math.max(.015,mean(row.map(m=>m.w))*.35)&&Math.abs(n.h-mean(row.map(m=>m.h)))<=Math.max(.02,mean(row.map(m=>m.h))*.35));row.forEach(n=>n.group=id);for(let i=1;i<row.length;i++)links.push({type:repeated?'repeat':'adjacent',from:row[i-1].id,to:row[i].id});groups.push({id,role:r,ids:row.map(n=>n.id),gaps:gaps.map(x=>round(x)),regularity:regularity===null?null:round(regularity),repeated,mirrorPairs:pairs,symmetry:round(used.size/row.length)});}}
const hierarchy=componentHierarchy(cs);
for(const part of hierarchy)if(part.parentId)links.push({type:'contains',from:part.parentId,to:part.id});
for(const part of hierarchy.filter(n=>['roof','beam','arch'].includes(n.type))){
 const supports=hierarchy.filter(n=>['column','base','stair'].includes(n.type)&&n.y>part.y &&
   Math.min(n.x1,part.x1)-Math.max(n.x0,part.x0)>0).sort((a,b)=>a.y-b.y||a.id.localeCompare(b.id));
 for(const support of supports.slice(0,2))links.push({type:'support',from:support.id,to:part.id});
}
let comparable=groups.filter(g=>g.ids.length>=2);return {axis:round(axis),nodes,groups,links,hierarchy,symmetry:comparable.length?round(mean(comparable.map(g=>g.symmetry))):null};}
function pathAt(p,t){let len=p.slice(1).map((b,i)=>Math.hypot(b[0]-p[i][0],b[1]-p[i][1])),v=mean(len)*len.length*clamp(t);for(let i=0;i<len.length;i++){if(v<=len[i]||i===len.length-1){let f=len[i]?clamp(v/len[i]):0;return p[i].map((a,j)=>a+(p[i+1][j]-a)*f)}v-=len[i]}return p[0]}
export function makeEvents(components,{structural=true}={}){let graph=structure(components),out=[],byId=new Map(graph.nodes.map(n=>[n.id,n]));let gaps=graph.groups.flatMap(g=>g.gaps).filter(x=>x>0);let minGap=gaps.length?Math.min(...gaps)*32:.25;let quantum=minGap<.25?Math.max(1/128,2**Math.floor(Math.log2(minGap))):.25;const quantize=x=>Math.round(x/quantum)*quantum;const push=(c,t,d,degree,path,reason)=>{t=clamp(quantize(t),0,32-quantum);d=clamp(quantize(d),quantum,32-t);const position=arrangementGeometry(c);out.push({id:c.id+'-'+out.length,componentId:c.id,role:c.role,beat:t,duration:d,degree:clamp(Math.round(degree),0,12),velocity:round(clamp(.48+Math.sqrt(position.area)*.8,.48,.85)),path,main:false,reason,quantum,geometry:position,group:byId.get(c.id).group});};
for(const c of [...components].sort((a,b)=>a.id.localeCompare(b.id))){let g=byId.get(c.id),group=graph.groups.find(r=>r.id===g.group),p=c.path?.length>1?c.path:defaultPath(c),degree=Math.round((1-g.y)*9),d=clamp(g.w*32,.25,2);let reason='position';if(structural&&c.role==='pulse'){if(group.repeated){let members=group.ids.map(id=>byId.get(id));degree=Math.round((1-mean(members.map(n=>n.y)))*9);d=clamp(mean(members.map(n=>n.w))*32,.25,2);reason='repeat';}else{let pair=group.mirrorPairs.find(a=>a.includes(c.id));if(pair){let other=byId.get(pair.find(id=>id!==c.id));degree=Math.round((1-mean([g.y,other.y]))*9);d=clamp(mean([g.w,other.w])*32,.25,2);reason='mirror';}}}
if(c.role==='melody'){let sorted=[...p].sort((a,b)=>a[0]-b[0]),unique=[];for(let a of sorted){if(unique.length&&Math.abs(unique.at(-1)[0]-a[0])<.00001)continue;unique.push(a)}if(unique.length<2||g.w<.02){push(c,g.x*32,d,degree,p,'vertical');continue;}let count=Math.min(13,unique.length),sample=Array.from({length:count},(_,i)=>unique[Math.round(i*(unique.length-1)/(count-1))]);for(let i=0;i<sample.length-1;i++){let a=sample[i],b=sample[i+1];push(c,a[0]*32,Math.max(.25,q(b[0]*32)-q(a[0]*32)),Math.round((1-mean([a[1],b[1]]))*12),[a,b],'contour');}}
else if(c.role==='bass'){let count=Math.max(1,Math.min(8,Math.round(g.w*8)));for(let i=0;i<count;i++){let a=g.x0+g.w*i/count,b=g.x0+g.w*(i+1)/count;push(c,a*32,Math.max(.25,(b-a)*32),0,Array.from({length:5},(_,j)=>pathAt(p,(i+j/4)/count)),'foundation');}}
else push(c,g.x*32,d,degree,p,reason);}
// Only one active lead at a time; choose upper melody first, then stable ID. Split the
// lead timeline logically (visual engine chooses from currently active unmuted events).
return out.sort((a,b)=>a.beat-b.beat||a.id.localeCompare(b.id)).map(e=>({...e,main:e.role==='melody'}));}
export function activeLead(events,beat,muted=new Set()){return events.filter(e=>!muted.has(e.role)&&e.beat<=beat&&beat<e.beat+e.duration).sort((a,b)=>rolesPriority(a.role)-rolesPriority(b.role)||b.degree-a.degree||a.id.localeCompare(b.id))[0]??null;}
const rolesPriority=r=>({melody:0,pulse:1,detail:2,bass:3})[r];
export function midi(event,profile,lockScale=false){const s=(lockScale?profiles.neutral:profile).scale,n=event.degree;const register=(event.register||0)+(desks[event.layer]?.register??(event.role==='bass'?36:event.role==='melody'?60:48));return register+s[n%s.length]+12*Math.floor(n/s.length);}
export function features(cs){let g=structure(cs);return Object.fromEntries(roles.map(r=>{let groups=g.groups.filter(x=>x.role===r),a=groups.flatMap(x=>x.gaps),reg=groups.map(x=>x.regularity).filter(x=>x!==null);return [r,{count:g.nodes.filter(n=>n.role===r).length,gaps:a,regularity:reg.length?round(mean(reg)):null}]}));}

// Architectural terms used by custom segmentation and reviewed library photos.
const extendedParts={
 'observation deck':['beam','观景平台','水平构件系统'],
 'metal truss':['beam','金属桁架','支撑系统'],
 'antenna':['finial','天线','塔顶设施'],
 'bridge tower':['column','桥塔','桥梁支撑'],
 'bridge deck':['beam','桥面','桥梁上部结构'],
 'bridge pillar':['column','桥墩','桥梁支撑'],
 'triangular glass panel':['panel','三角玻璃板','幕墙分格'],
 'mud brick wall':['base','土坯墙','支撑与围护'],
 'minaret':['column','塔身','塔体'],
 'buttress':['column','扶壁','墙体支撑'],
 'tower':['column','塔身','塔体'],
 'tower base':['base','塔基','塔体'],
 'pagoda':['column','塔身','塔体'],
 'stupa':['column','塔身','塔体'],
 'spoke':['beam','辐条','轮体结构'],
 'pagoda finial':['finial','塔刹','塔顶'],
 'pyramid':['roof','金字塔轮廓','石构体量'],
 'temple':['panel','神庙轮廓','建筑主体'],
 'shell roof':['roof','壳形屋顶','屋顶系统'],
 'church spire':['finial','尖顶','屋顶系统'],
 'church tower':['column','塔楼','塔体'],
 'pointed roof':['roof','尖顶','屋顶系统'],
 'ferris wheel cabin':['panel','座舱','轮缘'],
 'bridge arch':['door','桥拱','桥梁支撑']
};
// Vocabulary describes only the part detected or explicitly named by the user.
export function componentDetail(c){
 const name=(c.semanticLabel||c.label||'').toLowerCase();
 if(Object.hasOwn(extendedParts,name)){
  const [type,label,system]=extendedParts[name];
  return {type,name:label,system};
 }
 const vocabulary=[
  [/signboard/,'panel','匾额','门楣装饰'],
  [/stone balustrade/,'railing','石栏杆','围护系统'],
  [/balustrade|railing/,'railing','栏杆','围护系统'],
  [/bracket|dougong/,'bracket','斗拱候选','檐下木构'],
  [/^frieze$/,'beam','装饰带','檐下装饰'],
  [/beam/,'beam','梁枋候选','梁枋系统'],
  [/finial/,'finial','顶部饰件','屋顶系统'],
  [/mullion/,'frame','窗梃','立面分格'],
  [/window frame/,'frame','窗框','立面分格'],
  [/curved facade/,'panel','曲面立面','立面围护'],
  [/metal wall/,'panel','金属墙面','立面围护'],
  [/concrete slab/,'beam','楼板','水平构件系统'],
  [/balcony/,'base','阳台','水平构件系统'],
  [/terrace/,'base','露台','水平构件系统'],
  [/stone wall/,'base','石墙','支撑与围护'],
  [/^wall$/,'base','墙体','支撑与围护'],
  [/glass facade/,'panel','玻璃立面','立面围护'],
  [/glass panel/,'panel','玻璃分格','立面围护'],
  [/facade panel/,'panel','立面面板','立面围护'],
  [/building facade/,'panel','建筑立面','立面围护'],
  [/eave/,'roof','檐口','屋顶系统'],
  [/dome/,'roof','穹顶','屋顶系统'],
  [/roof/,'roof','屋面','屋顶系统'],
  [/column|pillar/,'column','柱','支撑系统'],
  [/window/,'window','窗','门窗系统'],
  [/stair/,'stair','台阶','基座与交通'],
  [/platform|base/,'base','台基','基座系统'],
  [/door|gate/,'door','门','门窗系统'],
  [/arch/,'arch','拱','拱券系统']
 ];
 const entry=vocabulary.find(([pattern])=>pattern.test(name));
 return entry?{type:entry[1],name:entry[2],system:entry[3]}:{type:'detail',name:c.label||'构件',system:'待辨认细部'};
}
export function componentHierarchy(components){
 const nodes=components.map(c=>({id:c.id,...componentDetail(c),...arrangementGeometry(c)}));
 return nodes.map(n=>{
  const peers=nodes.filter(p=>p.type===n.type).sort((a,b)=>a.y-b.y||a.x-b.x||a.id.localeCompare(b.id));
  const levels=[];
  for(const p of peers)if(!levels.some(y=>Math.abs(y-p.y)<.035))levels.push(p.y);
  const tier=levels.findIndex(y=>Math.abs(y-n.y)<.035)+1;
  const parent=nodes.filter(p=>p.id!==n.id && p.area>n.area*2 && p.x0<=n.x && p.x1>=n.x && p.y0<=n.y && p.y1>=n.y)
    .sort((a,b)=>a.area-b.area||a.id.localeCompare(b.id))[0];
  return {...n,tier,parentId:parent?.id??null,path:['建筑',n.system,'位置层 '+tier,n.name],basis:'semantic-label-and-image-geometry'};
 });
}
// Semantic type selects a synthesizer articulation, while style selects its timbral palette.
// Pitch and timing remain entirely in the structural score.
export function componentTimbre(component,style='neutral'){
 const name=(component.semanticLabel||component.label||'').toLowerCase(),g=arrangementGeometry(component);
 const kind=Object.hasOwn(extendedParts,name)?extendedParts[name][0]:/arch/.test(name)?'door':/signboard/.test(name)?'panel':/concrete slab/.test(name)?'beam':/balcony|terrace|stone wall|^wall$/.test(name)?'base':/curved facade|metal wall|building facade|glass facade/.test(name)?'panel':/railing|balustrade/.test(name)?'railing':/window frame|mullion/.test(name)?'frame':/glass panel|facade panel/.test(name)?'panel':/bracket|dougong/.test(name)?'bracket':/beam|frieze/.test(name)?'beam':/finial/.test(name)?'finial':/roof|eave|dome/.test(name)?'roof':/window/.test(name)?'window':/column|pillar/.test(name)?'column':/stair|platform|base/.test(name)?'base':/door|gate/.test(name)?'door':g.h>g.w*1.6?'column':g.w>g.h*2?'base':'detail';
 const palettes={china:{roof:'flute',window:'pluck',column:'bell',base:'sine',door:'organ',detail:'bell'},europe:{roof:'organ',window:'bell',column:'strings',base:'sine',door:'reed',detail:'pluck'},arab:{roof:'reed',window:'qanun',column:'oud',base:'sine',door:'organ',detail:'bell'},modern:{roof:'triangle',window:'square',column:'sawtooth',base:'sine',door:'triangle',detail:'square'},neutral:{roof:'sine',window:'triangle',column:'square',base:'sine',door:'triangle',detail:'square'}};
 const names={roof:'屋面',window:'窗',column:'柱',base:'基座',door:'门',detail:'构件'};
 const detailVoices={china:{railing:'triangle',frame:'pluck',panel:'pluck',bracket:'wood',beam:'pluck',finial:'bell'},
 europe:{railing:'pluck',frame:'bell',panel:'pluck',bracket:'bell',beam:'strings',finial:'bell'},
 arab:{railing:'qanun',frame:'oud',panel:'qanun',bracket:'wood',beam:'reed',finial:'bell'},
 modern:{railing:'triangle',frame:'square',panel:'pluck',bracket:'wood',beam:'sawtooth',finial:'bell'},
 neutral:{railing:'triangle',frame:'triangle',panel:'triangle',bracket:'wood',beam:'sine',finial:'bell'}};
 const parts=profiles[style]?.parts;
 const voice=parts?(parts[kind]||parts.detail):(detailVoices[style]||detailVoices.neutral)[kind]||(palettes[style]||palettes.neutral)[kind];
 const instrument=instrumentFor(voice,style);
 return {kind,voice,instrument,componentLabel:componentDetail(component).name,label:instrument+'（合成）'};
}

export const instruments={
  silk:{dizi:'曲笛',erhu:'二胡',pipa:'琵琶',yangqin:'扬琴',xiao:'箫'},
  ritual:{zhong:'编钟',qing:'编磬',sheng:'笙',xiao:'箫'},
  earth:{ocarina:'陶笛',logdrum:'木鼓',marimba:'马林巴',mallet:'木琴'},
  chamber:{violin:'小提琴',viola:'中提琴',cello:'大提琴',pizz:'弦乐拨奏'},
  india:{sitar:'西塔琴',bansuri:'班苏里笛',tabla:'塔布拉鼓',tanpura:'坦布拉琴'},
  jazz:{sax:'萨克斯',epiano:'电钢琴',bassPizz:'低音提琴',vibes:'颤音琴'},
  citypop:{electricBass:'电贝斯',epiano:'电钢琴',sax:'萨克斯',funkGuitar:'电吉他',vibes:'颤音琴'},
  guofeng:{subBass:'合成贝斯',guzheng:'古筝',dizi:'曲笛',beatKit:'电子鼓组',pipa:'琵琶',qing:'编磬'},
  lofi:{softBass:'电贝斯',tapeKeys:'磁带电钢琴',vibes:'颤音琴',dustKit:'鼓机'},
  minimal:{cello:'大提琴',feltPiano:'毡音钢琴',piano:'钢琴',marimba:'马林巴',viola:'中提琴',pizz:'弦乐拨奏'},
  ambient:{deepPad:'低音合成器',cloudPad:'合成弦乐',glassKeys:'玻璃音色合成器',airKeys:'气声合成器'},
  china:{wood:'木鱼',flute:'竹笛',pluck:'琵琶',bell:'编钟',organ:'笙',sine:'笙',strings:'二胡',reed:'唢呐',triangle:'古筝',square:'唢呐',sawtooth:'唢呐'},
  europe:{wood:'木琴',strings:'大提琴',pluck:'竖琴',organ:'管风琴',bell:'管钟',reed:'双簧管',sine:'低音提琴',flute:'长笛',triangle:'竖琴',square:'管风琴',sawtooth:'弦乐'},
  arab:{wood:'木质打击',oud:'乌德琴',reed:'奈伊笛',qanun:'卡农琴',triangle:'乌德琴低音',sine:'持续低音',bell:'金属打击',organ:'持续簧管',pluck:'乌德琴'},
  modern:{wood:'电子木琴',pluck:'电子拨弦',bell:'电子钟琴',sine:'合成贝斯',triangle:'电子键盘',square:'合成主奏',sawtooth:'合成弦乐'},
  neutral:{wood:'中性木击',bell:'中性钟音',sine:'中性持续音',triangle:'中性拨弦',square:'中性打击'}
};
for(const [key,preset] of Object.entries(profiles)){
  preset.names=preset.voices.map(voice=>instruments[key][voice]);
}
// Hornbostel–Sachs (MIMO revision) classifies the instrument represented, not the
// playback synthesizer. Map the named core instruments, never a whole tradition.
export const soundFamilies={
  strings:{label:'弦鸣',explanation:'琴弦振动，包括拉弦、拨弦和击弦',examples:'二胡、琵琶、扬琴'},
  air:{label:'气鸣',explanation:'空气振动，包括吹管和簧管',examples:'曲笛、笙、管风琴'},
  solid:{label:'体鸣',explanation:'乐器本体振动，包括金属、石材和木材',examples:'编钟、编磬、木琴'},
  skin:{label:'膜鸣',explanation:'张紧的鼓膜振动',examples:'塔布拉鼓'},
  electric:{label:'电鸣',explanation:'电子或机电系统参与产生声音',examples:'合成器、电钢琴'}
};
const familyByInstrument=new Map();
for(const [family,names] of Object.entries({
  strings:'琵琶 二胡 扬琴 竖琴 大提琴 小提琴 中提琴 低音提琴 乌德琴 卡农琴 西塔琴 坦布拉琴 古筝 电贝斯 电吉他 毡音钢琴 钢琴',
  air:'笙 竹笛 曲笛 箫 陶笛 管风琴 奈伊笛 班苏里笛 萨克斯',
  solid:'编钟 编磬 马林巴 木鼓 木琴 管钟 颤音琴', // logdrum represents a wooden slit drum
  skin:'塔布拉鼓',
  electric:'电钢琴 合成弦乐 合成主奏 电子键盘 合成贝斯 电子鼓组 磁带电钢琴 鼓机 低音合成器 玻璃音色合成器 气声合成器'
}))for(const name of names.split(' '))familyByInstrument.set(name,family);
export function matchingInstruments(key,family){
  const preset=profiles[key];
  if(!preset||!soundFamilies[family]||key==='neutral')return [];
  const seen=new Set();
  for(const index of [2,1,0,3]){
    const name=preset.names[index].replace('乌德琴低音','乌德琴');
    // Pizzicato is a technique, already represented by the named strings.
    if(familyByInstrument.get(name)===family)seen.add(name);
  }
  return [...seen];
}
function instrumentFor(voice,style){return (instruments[style]||instruments.neutral)[voice]||'电子音色'}

// A desk describes the musical function; a player is one physical component.
export const desks={
  foundation:{label:'低音',register:48,color:'#cfac7b'},
  pedal:{label:'持续',register:48,color:'#99b7a8'},
  lead:{label:'主旋',register:72,color:'#eacf88'},
  counter:{label:'对位',register:60,color:'#b5a5cb'},
  echo:{label:'应答',register:60,color:'#9ebacb'},
  rhythm:{label:'律动',register:72,color:'#d3a49a'}
};
export function eventTimbre(component,event,style) {
  const mapped=componentTimbre(component,style);
  const voiceId=component.mix?.voice;
  const named=Object.hasOwn(instruments,style)&&Object.hasOwn(instruments[style],voiceId);
  if(named){
    mapped.voice=voiceId;
    mapped.instrument=instruments[style][voiceId];
  }
  if(!event?.layer)return {...mapped,range:event?.range};
  const palette=profiles[style]||profiles.neutral;
  const override=Object.hasOwn(instruments[style]||{},event.arrangedVoice)?event.arrangedVoice:null;
  const voice=named?mapped.voice:override||(event.colorIndex===-1?mapped.voice:palette.voices[event.colorIndex]);
  const instrument=instrumentFor(voice,style);
  const range=event.range||(midi(event,profiles[style]||profiles.neutral)>=84?'高音':midi(event,profiles[style]||profiles.neutral)<60?'低音':'中音');
  const duty={foundation:'支撑',pedal:'持续和声',lead:'主旋',counter:'对位',echo:'应答',rhythm:'节奏'}[event.layer];
  const label=instrument+' · '+range+duty;
  return {...mapped,voice,instrument,function:duty,range,label};
}

// Presentation shares the resolved instrument, including user-loaded sample overrides.
export function mappingAnnotation(component,timbre){
  const componentName=componentDetail(component).name;
  return {componentName,mappingLabel:componentName+'—'+timbre.instrument,
    functionLabel:[timbre.range,timbre.function].filter(Boolean).join(' · ')};
}

function playersFor(components,graph,direction,identities) {
  const parts=new Map(components.map(c=>[c.id,c]));
  const span=key=>Math.max(...graph.nodes.map(n=>n[key]))-Math.min(...graph.nodes.map(n=>n[key]));
  const vertical=direction==='up'||(!direction && span('x')<span('y')*.28);
  const anchor=[...graph.nodes].sort((a,b)=>b.area-a.area||a.id.localeCompare(b.id))[0];
  const position=n=>direction==='outward'?Math.hypot(n.x-anchor.x,n.y-anchor.y):vertical?1-n.y:n.x;
  // Parts in the same narrow bay enter from the supporting member upwards.
  const ordered=[...graph.nodes].sort((a,b)=>Math.round(position(a)*100)-Math.round(position(b)*100)
    || (vertical?a.x-b.x:b.y-a.y) || a.id.localeCompare(b.id));
  const first=Math.round(position(ordered[0])*100),last=Math.round(position(ordered.at(-1))*100);
  const starts=ordered.map((n,i)=>{
    const distance=(Math.round(position(n)*100)-first)/Math.max(1,last-first);
    const rank=i/Math.max(1,ordered.length-1);
    const t=distance*.64+rank*.36;
    return Math.round((.22*t+.78*t*t*(3-2*t))*26*64)/64;
  });
  const links=new Map();
  for(const link of graph.links){
    links.set(link.from+'|'+link.to,link.type);
    links.set(link.to+'|'+link.from,link.type);
  }
  const families=new Map(), exits=new Map();let foundationChosen=false;
  const low=Math.max(...ordered.map(n=>n.y)), high=Math.min(...ordered.map(n=>n.y));
  const band=n=>Math.min(2,Math.floor((n.y-high)/Math.max(.001,low-high)*3));

  return ordered.map((n,i)=>{
    const kind=componentTimbre(parts.get(n.id)).kind;
    const narrowRoof=kind==='roof' && n.w<.42*Math.max(...ordered.filter(p=>p.role===n.role).map(p=>p.w));
    const family=kind+'|'+n.role+(narrowRoof?'|short':''), ordinal=families.get(family)||0;
    families.set(family,ordinal+1);
    const functions={roof:['lead','counter','echo'],base:['foundation','pedal'],column:['pedal','counter','echo'],
      railing:['counter','echo','rhythm'],frame:['rhythm','echo'],panel:['echo','counter'],bracket:['rhythm','echo'],beam:['pedal','counter'],finial:['echo'],
      window:['rhythm','echo','counter'],door:['counter','pedal'],detail:['echo','rhythm']};
    const choices=narrowRoof?['rhythm','echo']:functions[kind];
    const layer=identities?.get(n.id)?.layer||choices[ordinal%choices.length];
    const recent=ordered.slice(Math.max(0,i-6),i).filter(p=>exits.get(p.id)>starts[i]);
    const distance=p=>Math.hypot(n.x-p.x,n.y-p.y);
    const relation=p=>links.get(p.id+'|'+n.id)||(Math.abs(n.x-p.x)<.05?'stack':'adjacent');
    const rank=p=>distance(p)+({repeat:0,mirror:.025,contains:.025,support:.035,stack:.045,adjacent:.1}[relation(p)]??.1);
    const parent=recent.sort((a,b)=>rank(a)-rank(b)||b.x-a.x)[0];
    const start=starts[i];
    // Keep a small local ensemble behind the front. Dense facades use shorter overlapping phrases.
    // Let several overlapping tiers or neighbouring bays ring together at a dense crossing.
    // An isolated part retires on the ordinary handoff schedule.
    let chordEnd=start;
    for(let j=i+1;j<Math.min(i+7,ordered.length);j++){
      const next=ordered[j];
      const overlap=vertical?Math.min(n.y1,next.y1)-Math.max(n.y0,next.y0):Math.min(n.x1,next.x1)-Math.max(n.x0,next.x0);
      if(overlap>=0 || Math.abs(position(next)-position(n))<=.105)chordEnd=starts[j]+2;
    }
    const localEnd=Math.min(BEATS,starts[i+(direction==='outward'?12:7)]??BEATS,Math.max((starts[i+1]??BEATS)+.3,
      Math.min(start+8,starts[i+4]??BEATS),starts[i+2]??BEATS,chordEnd,direction==='outward'?start+14:0));
    const supporting=layer==='foundation' && !foundationChosen;
    if(supporting)foundationChosen=true;
    const end=supporting?BEATS:localEnd;
    exits.set(n.id,end);
    const colorIndex=identities?.get(n.id)?.colorIndex??(ordinal%3===0?-1:({lead:2,counter:1,foundation:0,pedal:0,rhythm:3,echo:2})[layer]);
    return {node:n,index:i,start,end,layer,colorIndex,register:identities?.get(n.id)?.register??[12,0,-12][band(n)],range:identities?.get(n.id)?.range??['高音','中音','低音'][band(n)],axis:vertical?'up':'right',
      parentId:parent?.id??null,relation:parent?relation(parent):'opening'};
  });
}

export function arrangeEvents(components,options={}) {
  const raw=makeEvents(components,options);
  if(!raw.length||options.structural===false)return raw;
  const graph=structure(components), sources=new Map(), score=[];
  for(const e of raw){
    if(!sources.has(e.componentId))sources.set(e.componentId,[]);
    sources.get(e.componentId).push(e);
  }
  const rhythms={foundation:[2.5,1.5],pedal:[3,1],lead:[1.5,1,.5,1],counter:[.75,1.25,1.5,.5],
    echo:[.75,.5,1.25,1.5],rhythm:[.5,.75,.25,1]};
  const motif=[0,2,1,3], motives=new Map(), roots=[0,0,3,3,1,3,4,0];
  for(const p of playersFor(components,graph,options.direction,options.identities)){
    const n=p.node, source=sources.get(n.id);
    const parentNotes=motives.get(p.parentId)||[];
    const handoff=parentNotes.find(e=>e.beat+e.duration>p.start)||parentNotes.at(-1);
    const rhythmFamily=p.relation==='repeat'?handoff.rhythmFamily:p.layer;
    const rhythm=rhythms[rhythmFamily];
    const inherited=handoff?.motifStep??0;
    const phase=p.relation==='repeat'?inherited:(inherited+1)%motif.length;
    const line=[];motives.set(n.id,line);
    const brightness=clamp(.25+(.9-n.y)*.55+n.w*.25,.2,1);
    for(let beat=p.start,i=0;beat<p.end-1e-8;i++){
      const e=source[i%source.length], step=rhythm[(phase+i)%rhythm.length];
      const length=Math.min(step,p.end-beat), base=roots[Math.min(7,Math.floor(beat/4))];
      const contour=Math.round((source[0].geometry.y-pathAt(e.path,.5)[1])*9);
      const low=p.layer==='foundation'||p.layer==='pedal';
      const motion=motif[(phase+i)%4];
      const contrary=p.relation==='mirror'||p.layer==='counter';
      let degree=base+(low?(i%3===2?2:0):contrary?3-motion:motion)+contour;
      // While stacked players overlap, harmonize with the pitch actually sounding below.
      const support=['stack','support','contains'].includes(p.relation) && parentNotes.find(other=>other.beat<=beat && beat<other.beat+other.duration);
      if(support)degree=support.degree+(n.y<=support.geometry.y?2:-2);
      const gain=low?.73:p.layer==='lead'?.79:p.layer==='rhythm'?.56:.63;
      line.push({...e,id:`player-${p.index}-${i}`,sourceEventId:e.id,reason:'structural-'+p.layer,
        beat,duration:length,degree:clamp(degree,0,14),velocity:round(gain*(i%3===0?1:.87)),
        layer:p.layer,playerId:n.id,entry:p.start,exit:p.end,order:p.index,motifStep:(phase+i)%4,rhythmFamily,
        register:p.register,range:p.range,parentId:p.parentId,relation:p.relation,axis:p.axis,colorIndex:p.colorIndex,brightness});
      beat+=length;
    }
    score.push(...line);
  }
  return score.sort((a,b)=>a.beat-b.beat||a.order-b.order);
}

// Traverse neighbouring bays and their vertical relationships in one evolving route.
function continuousRoute(players,graph){
  const xs=players.map(p=>p.node.x), ys=players.map(p=>p.node.y);
  const width=Math.max(...xs)-Math.min(...xs), height=Math.max(...ys)-Math.min(...ys);
  const bays=width<height*.28?1:Math.min(6,Math.ceil(Math.sqrt(players.length)));
  const bay=p=>Math.min(bays-1,Math.floor((p.node.x-Math.min(...xs))/Math.max(.001,width)*bays));
  const linked=new Set(graph.links.flatMap(l=>[l.from+'|'+l.to,l.to+'|'+l.from]));
  const route=[];
  for(let i=0;i<bays;i++){
    const remaining=players.filter(p=>bay(p)===i);
    while(remaining.length){
      const previous=route.at(-1);
      const cost=p=>previous
        ? Math.hypot(p.node.x-previous.node.x,p.node.y-previous.node.y)
          +(p.node.y>previous.node.y?.08:0)
          -(linked.has(previous.node.id+'|'+p.node.id)?.025:0)
        : 1-p.node.y;
      remaining.sort((a,b)=>cost(a)-cost(b)||a.index-b.index);
      route.push(remaining.shift());
    }
  }
  return route;
}

// A single harmonic clock, recurring theme and overlapping players span the entire piece.
function applyMix(events,components) {
  const mixById=new Map(components.filter(c=>c.mix).map(c=>[c.id,c.mix]));
  if(!mixById.size)return events;
  return events.map(event=>{
    const mix=mixById.get(event.componentId);
    if(!mix)return event;
    const volume=Number.isFinite(mix.volume)?clamp(mix.volume,0,150)/100:1;
    const note={...event,velocity:event.velocity*volume};
    if(['低音','中音','高音'].includes(mix.range)){
      const center=desks[event.layer]?.register??(event.role==='bass'?36:event.role==='melody'?60:48);
      note.range=mix.range;
      note.register=({'低音':48,'中音':60,'高音':72})[mix.range]-center;
    }
    return note;
  });
}

// Bar patterns are independent of image coordinates. Each pattern is clipped
// to the entrance and handoff windows in the structural score.
const stylePatterns={
  citypop:{
    roots:[3,4,2,5,3,4,2,5,1,4,3,0],bass:[0,1.5,2,2.75,3.5],walk:[0,4,7,4,2],
    comp:[.5,1.5,2.75,3.5],chord:[2,4,6],line:[0,.75,1.5,2.5,3.5],
    answer:[.5,1.5,2.5,3.75],rhythm:[.5,1.5,2.25,2.5,3.5],
    motif:[4,6,5,2,4,5,6,7],compVoice:'epiano',gate:.75
  },
  guofeng:{
    roots:[0,0,3,2,0,3,1,2,3,1,2,0],bass:[0,1.5,2.5,3],walk:[0,0,2,0],
    comp:[0,1,1.5,2,3],line:[0,.5,1,2,2.75,3.5],
    answer:[.5,1.25,2.5,3],rhythm:[0,.5,1,1.5,2,2.75,3,3.5],
    motif:[0,1,2,4,3,2,1,0],compVoice:'guzheng',drum:'beatKit',gate:.89
  },
  lofi:{
    roots:[0,3,0,3,0,3,5,3,0,3,4,0],bass:[0,1.64,2.5],walk:[0,4,2],
    comp:[.07,2.66],chord:[0,2,4,6],line:[.08,1.63,2.12,3.65],
    answer:[.62,2.11,3.65],rhythm:[0,.61,1.08,1.63,2,2.62,3.08,3.64],
    motif:[4,6,4,2,4,6,4,0],compVoice:'tapeKeys',drum:'dustKit',gate:.75
  },
  minimal:{
    roots:[0,0,0,3,3,5,5,3,3,1,4,0],bass:[0],walk:[0],
    comp:[0,.5,1,1.5,2,2.5,3,3.5],line:[0,.5,1,1.5,2,2.5,3,3.5],
    answer:[.5,1.5,2.5,3.5],rhythm:[0,1,2,3],
    motif:[0,4,2,4,0,4,2,5],compVoice:'feltPiano',gate:.93
  },
  ambient:{
    roots:[0,0,2,2,3,3,1,1,3,2,1,0],bass:[0],walk:[0],
    comp:[0],chord:[0,2,4],line:[0,2.75],answer:[1.5,3.5],rhythm:[.5,2.5],
    motif:[0,2,3,4,2,3,1,2],compVoice:'cloudPad',gate:1
  },
  jazz:{
    roots:[0,3,0,0,3,3,0,5,1,4,1,0],bass:[0,1,2,3],walk:[0,2,4,5],
    comp:[2/3,2,3+2/3],chord:[2,4,6],line:[0,2/3,1,2,2+2/3,3+2/3],
    answer:[2/3,1+2/3,2.5,3],rhythm:[0,1,1+2/3,2,3,3+2/3],
    motif:[0,2,4,6,5,4,2,1],compVoice:'epiano',gate:.82
  },
  india:{
    roots:Array(12).fill(0),bass:[0],walk:[0],
    comp:[0,2.5],chord:[0,4],line:[0,.5,.75,1.5,2,3,3.5],
    answer:[.25,1,2.5,3.25],rhythm:[0,.5,1,1.75,2,2.5,3,3.75],
    motif:[0,1,2,3,4,2,1,0],compVoice:'bansuri',drum:'tabla',gate:.96
  }
};

function phraseTicks(entry,end,slots,style,support,density){
  const ticks=[];
  for(let bar=Math.floor(entry/4);bar*4<end;bar++){
    if(support&&style==='ambient'&&bar%2)continue;
    for(let j=0;j<slots.length;j++){
      if(!support&&density<.9&&j%2)continue;
      if(style==='minimal'&&bar<4&&j%2)continue;
      const onset=bar*4+slots[j];
      if(onset>=entry&&onset<end-.1)ticks.push({onset,j,bar});
      if(density>1.1&&!support&&style!=='ambient'&&j%2===0){
        const gap=(slots[j+1]??4)-slots[j],half=onset+gap/2;
        if(gap>=.48&&half>=entry&&half<end-.1)ticks.push({onset:half,j,bar});
      }
    }
  }
  // Enter at the measured position even on short or very sparse spans.
  if(!ticks.length||ticks[0].onset-entry>.35)ticks.unshift({onset:entry,j:0,bar:Math.floor(entry/4)});
  else ticks[0].onset=entry;
  return ticks;
}

// Use the sounding support part for a quiet pulse when a span has no
// dedicated percussionist. Preserve its geometry, mix, mute and entry window.
function supportPulse(notes,pattern,anchor,style,density){
  const busy=new Set(),unisons=new Map();
  for(const n of notes){
    if(n.arrangedVoice!==pattern.drum)continue;
    busy.add(Math.floor(n.beat/2));
    const key=Math.round(n.beat*100);
    if(!unisons.has(key))unisons.set(key,[]);
    unisons.get(key).push(n);
  }
  for(const hits of unisons.values()){
    if(hits.length>1)for(const hit of hits)hit.velocity/=hits.length;
  }
  if(!anchor)return;
  const end=Math.min(anchor.exit,PERFORMANCE_BEATS-14);
  for(let bar=0;bar*4<end;bar++){
    for(const [j,slot] of pattern.rhythm.entries()){
      const beat=bar*4+slot;
      if(beat<anchor.entry||beat>=end||busy.has(Math.floor(beat/2)))continue;
      if(j%2 && (density<.9||bar%2===0||beat<4||beat>=76))continue;
      const energy=(.32+.12*Math.sin(Math.PI*beat/84))*(j%2?.66:1);
      notes.push({...anchor,beat,duration:j%2?.15:.37,id:'pulse-'+anchor.id+'-'+bar+'-'+j,
        degree:j%3,velocity:energy*clamp((end-beat)/6),layer:'rhythm',register:-12,range:'中音',
        arrangedVoice:pattern.drum,accompaniment:true,rhythmFamily:style+'-rhythm',
        harmony:pattern.roots[Math.floor(beat/8)],motifStep:j});
    }
  }
}

function arrangeStyle(events,style,density,parts){
  const pattern=stylePatterns[style];
  if(!pattern)return events;
  const gestures=new Map(),out=[];
  for(const note of events){
    if(!gestures.has(note.gestureId))gestures.set(note.gestureId,[]);
    gestures.get(note.gestureId).push(note);
  }
  const voices=profiles[style].voices,ambient=style==='ambient';
  const anchor=events.find(n=>{
    if(n.focus!=='support'||n.layer!=='foundation')return false;
    const mix=parts.get(n.componentId)?.mix;
    return !mix?.duty&&!Object.hasOwn(instruments[style],mix?.voice);
  });
  // A single detected surface can carry both bass and harmony. Keep a
  // single gesture and component; leave the original last note by itself.
  if(anchor&&parts.size===1){
    gestures.set('harmony',[{...anchor,layer:'pedal',velocity:.28,accompaniment:true}]);
  }
  for(const group of gestures.values()){
    const {entry,exit,order,layer,focus}=group[0];
    const support=focus==='support',bass=support&&layer==='foundation',comp=support&&layer==='pedal';
    const drum=layer==='rhythm'&&pattern.drum;
    // Retain the existing staggered cadence. No extra attacks during the tail.
    if(focus==='closing'){
      out.push(...group.map(n=>({...n,arrangedVoice:voices[2]})));
      continue;
    }
    const voice=bass?voices[0]:comp?pattern.compVoice:drum||null;
    const scoring={arrangedVoice:voice,...(comp?{register:0,range:'中音'}:{})};
    for(const n of group)if(n.releaseBeats)out.push({...n,...scoring});
    const end=Math.min(exit,PERFORMANCE_BEATS-8);
    const line=bass?'bass':comp?'comp':layer==='rhythm'?'rhythm':
      layer==='counter'||layer==='echo'?'answer':'line';
    const ticks=phraseTicks(entry,end,pattern[line],style,support,density);
    let src=0;
    for(let i=0;i<ticks.length;i++){
      const {onset:beat,j,bar}=ticks[i];
      while(src+1<group.length&&group[src+1].beat<=beat+1e-7)src++;
      const ref=group[src],length=(ticks[i+1]?.onset??end)-beat;
      const root=pattern.roots[Math.floor(beat/8)];
      const offset=layer==='echo'?2:layer==='counter'?4:0;
      const step=(j+offset+order%3+(style==='minimal'?Math.floor(bar/4):bar%2))%8;
      const contour=clamp(Math.round((ref.geometry.y-pathAt(ref.path,.5)[1])*4),-1,1);
      let tones=[pattern.motif[step]+contour];
      if(bass)tones=[pattern.walk[j]];
      else if(comp)tones=pattern.chord||[pattern.motif[step]];
      else if(drum)tones=[j%3];
      else if(layer==='pedal'||layer==='foundation')tones=[layer==='pedal'?2:0];
      const smooth=ambient||bass||(layer==='pedal'&&!comp)||(style==='india'&&comp);
      const gate=smooth?1:comp&&style==='citypop'?.47:layer==='rhythm'?.58:pattern.gate;
      const duration=Math.min(end-beat,length*gate+(smooth?.07:0));
      const fade=clamp((beat-76)/12);
      const strength=(j===0?1:.86)*(1-.35*fade);
      const gain=ambient?.83:style==='minimal'?.82:1;
      for(let k=0;k<tones.length;k++){
        const degree=clamp(root+tones[k],0,14);
        out.push({...ref,...scoring,id:ref.gestureId+'-'+style+'-'+line+'-'+i+'-'+k,beat,duration,degree,
          velocity:ref.velocity*strength*gain/Math.sqrt(tones.length),
          harmony:root,motifStep:step,rhythmFamily:style+'-'+line});
      }
    }
  }
  if(pattern.drum)supportPulse(out,pattern,anchor,style,density);
  return out.sort((a,b)=>a.beat-b.beat||a.order-b.order||a.id.localeCompare(b.id));
}

export function composePerformance(components,{structural=true,density=1,style='neutral',lockScale=false}={}) {
  const raw=makeEvents(components,{structural});
  if(!raw.length)return [];
  if(!structural)return applyMix(raw.map(e=>({...e,id:e.id+'-continuous',beat:e.beat*3,duration:e.duration*3})),components);
  const graph=structure(components);
  const players=playersFor(components,graph,'right').map(p=>({...p}));
  const sources=new Map(players.map(p=>[p.node.id,raw.filter(e=>e.componentId===p.node.id)]));
  const bass=players.find(p=>p.layer==='foundation')||[...players].sort((a,b)=>b.node.y-a.node.y||a.index-b.index)[0];
  bass.layer='foundation';bass.colorIndex=0;bass.register=-12;bass.range='低音';
  const pad=players.filter(p=>p!==bass).sort((a,b)=>{
    const cost=p=>Math.hypot(p.node.x-bass.node.x,p.node.y-bass.node.y)+(p.colorIndex===0?.2:0);
    return cost(a)-cost(b)||a.index-b.index;
  })[0];
  if(pad){pad.layer='pedal';pad.colorIndex=2}
  const partsById=new Map(components.map(c=>[c.id,c]));
  for(const player of players){
    const duty=partsById.get(player.node.id).mix?.duty;
    if(Object.hasOwn(desks,duty))player.layer=duty;
  }
  const route=continuousRoute(players,graph);
  const travelled=[0];
  for(let i=1;i<route.length;i++){
    const a=route[i-1].node,b=route[i].node;
    travelled.push(travelled.at(-1)+Math.max(.08,Math.hypot(a.x-b.x,a.y-b.y)));
  }
  const entries=travelled.map(v=>Math.round(v/Math.max(.001,travelled.at(-1))*76*8)/8);
  const harmony=[0,0,3,3,1,1,4,4,3,1,4,0];
  const theme=[0,2,1,3,2,1,0,2];
  const rhythms={foundation:[2.5,1.5],pedal:[3,1],lead:[1.5,1,.5,1],counter:[.75,1.25,1.5,.5],
    echo:[.75,.5,1.25,1.5],rhythm:[.5,.75,.25,1]};
  const tonicBeat=PERFORMANCE_BEATS-8, pickupBeat=tonicBeat-3.5;
  const prominents=players.filter(p=>p!==bass&&p!==pad)
    .sort((a,b)=>b.node.area-a.node.area||a.index-b.index);
  const closingLead=prominents.find(p=>p.layer==='lead')||prominents.find(p=>p.layer!=='rhythm');
  const lastBeatFor=p=>{
    if(p===closingLead)return pickupBeat;
    // Retire short attacks first, with a stagger among the remaining desks.
    const rest={rhythm:5,echo:3.5,counter:2,pedal:1,foundation:1,lead:.75}[p.layer];
    return tonicBeat-rest-(p.index%3)*.25;
  };
  const score=[];
  let gesture=0;
  function phrase(player,entry,exit,focus,replyTo=null){
    if(exit-entry<.04)return;
    const notes=sources.get(player.node.id), phraseId='gesture-'+gesture++;
    const held=['foundation','pedal','lead'].includes(player.layer);
    const bed=focus==='support';
    const closing=focus==='closing';
    const rhythm=rhythms[player.layer];
    let previous=null;
    for(let beat=entry,i=0;beat<exit-1e-8;i++){
      const source=notes[i%notes.length];
      const root=harmony[Math.min(11,Math.floor(beat/8))];
      const motifStep=Math.floor(beat*2)%theme.length;
      const tonic=beat>=tonicBeat&&(bed||closing);
      const windingDown=clamp((beat-(tonicBeat-12))/12);
      let step=rhythm[(Math.floor(beat*2)+player.index)%rhythm.length]*(1+.55*windingDown);
      if(!bed&&!closing)step/=clamp(density,.6,1.6);
      if(tonic)step=exit-beat;
      else if(bed)step=8-beat%8;
      else if(closing)step=i===0?1.5:tonicBeat-beat;
      const length=Math.min(step,exit-beat);
      const anchor=player.layer==='foundation'?0:player.layer==='pedal'?2:null;
      const contour=Math.round((player.node.y-pathAt(source.path,.5)[1])*4);
      let degree=anchor===null?root+theme[motifStep]+contour:root+anchor;
      if(player.layer==='counter')degree=root+3-theme[motifStep];
      if(closing&&!tonic)degree=i===0?2:1;
      if(tonic)degree=player===pad?2:0;
      degree=clamp(degree,0,14);
      const boundary=(bed||closing)&&!tonic?Math.min(exit,tonicBeat):exit;
      const duration=Math.min(length+(held?.18:.035),boundary-beat);
      const intensity=.78+.22*Math.sin(Math.PI*beat/PERFORMANCE_BEATS);
      const velocity=tonic?(player===bass?.49:player===pad?.33:.42)
        :closing?(i===0?.47:.40)
        :bed?(player===bass?.50:.35)
        :(focus==='reprise'?.43:player.layer==='lead'?.69:.57)*(1-.42*windingDown);
      if(previous && held && !tonic && previous.degree===degree){
        previous.duration=beat+duration-previous.beat;
      }else{
        previous={...source,id:'continuous-'+phraseId+'-'+i,sourceEventId:source.id,form:'continuous',
          playerId:player.node.id,gestureId:phraseId,focus,replyTo,beat,duration,entry,exit,degree,
          velocity:round(velocity*intensity),layer:player.layer,colorIndex:player.colorIndex,
          register:player.register,range:player.range,order:player.index,
          harmony:root,motifStep,rhythmFamily:player.layer,reason:'structural-'+player.layer,
          ...(tonic?{releaseBeats:player===bass?3.25:player===pad?2.75:3.75}:{}),
          axis:focus==='support'?'right':player.node.h>player.node.w?'up':'right',
          brightness:clamp(.25+(.9-player.node.y)*.55+player.node.w*.25,.2,1)};
        score.push(previous);
      }
      beat+=length;
    }
  }
  // These voices retain their harmonic position through every former section boundary.
  phrase(bass,0,PERFORMANCE_BEATS-(closingLead ? .5 : 0),'support');
  if(pad)phrase(pad,.75,PERFORMANCE_BEATS-1.5,'support',bass.node.id);
  const foreground=route.map((player,i)=>({player,entry:entries[i]})).filter(g=>g.player!==bass&&g.player!==pad);
  foreground.forEach(({player:p,entry},i)=>{
    const tail=i>=foreground.length-7 && entry>=64;
    const exit=tail?lastBeatFor(p):Math.min(lastBeatFor(p),Math.max((foreground[i+1]?.entry??80)+4,
      Math.min(entry+10,foreground[i+6]?.entry??(entry+10))));
    phrase(p,entry,exit,'foreground',foreground[Math.max(0,i-1)].player.node.id);
  });
  // The opening idea returns within the existing harmony while the frame opens out.
  prominents.slice(0,3).forEach((p,i)=>{
    const last=score.filter(e=>e.playerId===p.node.id).reduce((end,e)=>Math.max(end,e.exit),0);
    const entry=Math.max(70+i*2.5,last+2);
    const exit=lastBeatFor(p);
    if(exit-entry>=2)phrase(p,entry,exit,'reprise');
  });
  if(closingLead)phrase(closingLead,pickupBeat,PERFORMANCE_BEATS,'closing',bass.node.id);
  score.sort((a,b)=>a.beat-b.beat||a.order-b.order||a.id.localeCompare(b.id));
  return applyMix(lockScale?score:arrangeStyle(score,style,density,partsById),components);
}
