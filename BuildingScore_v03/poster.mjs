// The on-screen proof, video frames and downloadable cover share one layout.
export const formats=[
  {id:'threeFour',ratio:'3:4',w:960,h:1280},
  {id:'square',ratio:'1:1',w:1080,h:1080},
  {id:'fourFive',ratio:'4:5',w:960,h:1200},
  {id:'portrait',ratio:'9:16',w:720,h:1280},
  {id:'fourThree',ratio:'4:3',w:1280,h:960},
  {id:'landscape',ratio:'16:9',w:1280,h:720}
];
export const templates=[
  {id:'plain',name:'无模板'},
  {id:'album',name:'光影专辑'},
  {id:'scroll',name:'云笺长卷'},
  {id:'cyan',name:'蓝晒图纸'},
  {id:'cinema',name:'银幕留影'},
  {id:'score',name:'声谱构成'},
  {id:'folio',name:'建筑画报'},
  {id:'pass',name:'现场票根'},
  {id:'gallery',name:'展览画框'},
  {id:'noir',name:'夜场放映'},
  {id:'vinyl',name:'蓝调唱片'},
  {id:'note',name:'旅行手札'}
];
const serif='Georgia,"Songti SC","Noto Serif CJK SC",serif';
const sans='"Helvetica Neue","PingFang SC",system-ui,sans-serif';
const memo='"Kaiti SC","STKaiti","Songti SC",serif';
const mono='"SFMono-Regular",Menlo,monospace';
// Only the work title follows this selection. Keep credits, elapsed time and
// the scan instruction in their original, legible typefaces.
export const titleFaces=[
  {id:'auto',name:'随模板'},
  {id:'song',name:'雅宋',family:serif,weight:550},
  {id:'hei',name:'简黑',family:sans,weight:600},
  {id:'xiaowei',name:'小薇',label:'站酷小薇',family:'"BS XiaoWei",'+serif,weight:400},
  {id:'qingke',name:'黄油',label:'站酷庆科黄油',family:'"BS QingKe",'+sans,weight:400},
  {id:'brush',name:'毛笔',label:'马善政毛笔',family:'"BS MaShan",'+memo,weight:400}
];
const facesById=Object.fromEntries(titleFaces.map(f=>[f.id,f]));
const editionFaces={scroll:'brush',pass:'qingke',vinyl:'xiaowei',note:'xiaowei',
  score:'hei',album:'hei',gallery:'song',folio:'song',cinema:'song',cyan:'song',noir:'song'};
export function titleFace(theme,choice){
  return facesById[!choice||choice==='auto'?editionFaces[theme]:choice]||facesById.song;
}
export const defaultTitleScale=.88;
const pad=v=>String(Math.floor(v)).padStart(2,'0');
const stamp=t=>pad(t/60)+':'+pad(t%60);
function box(g,x,y,w,h,color){
  g.fillStyle=color;
  g.fillRect(x,y,w,h);
}
function text(g,txt,x,y,size,color,width,face=sans,weight=500,align='left'){
  g.fillStyle=color;g.textAlign=align;g.textBaseline='middle';
  g.font=weight+' '+size+'px '+face;
  g.fillText(txt,x,y,width);
}
function heading(g,meta,x,y,w,h,ink,center=false){
  const {title:value,lettering:{family:font,weight:bold},titleScale=defaultTitleScale}=meta;
  const glyphs=typeof Intl.Segmenter==='function'
    ? Array.from(new Intl.Segmenter('zh',{granularity:'grapheme'}).segment(value),o=>o.segment):Array.from(value);
  function measure(s,size){
    g.font=bold+' '+size+'px '+font;
    return g.measureText(s).width;
  }
  const line=h*.8;
  let size=Math.min(line,line*w/Math.max(1,measure(value,line)));
  let rows=[value];
  if(size<line*.49&&glyphs.length>2){
    let at=Math.ceil(glyphs.length/2);
    const spaces=glyphs.map((c,i)=>c===' '?i:-1).filter(i=>i>at*.7&&i<at*1.3);
    if(spaces.length)at=spaces.sort((a,b)=>Math.abs(a-at)-Math.abs(b-at))[0];
    rows=[glyphs.slice(0,at).join('').trim(),glyphs.slice(at).join('').trim()];
    size=Math.max(22,Math.min(h*.42,...rows.map(row=>40*w/Math.max(1,measure(row,40)))));
  }
  size*=titleScale;
  const spacing=Math.min(h/2,size*1.23);
  rows.forEach((s,i)=>text(g,s,x+(center?w/2:0),y+h/2+(i-(rows.length-1)/2)*spacing,size,ink,w,font,bold,center?'center':'left'));
}
function brand(g,x,y,width,ink,accent){
  const f=Math.min(1,width/339);
  for(const [i,h] of [16,29,42,52,36,24,13].entries()){
    box(g,x+i*7*f,y-h*f/2,4*f,h*f,accent);
  }
  text(g,'BuildingScore',x+61*f,y+1,37*f,ink,width-61*f,serif,700);
}
// Size relative to the template's original fit, independently of the source
// crop. The extra margins are the free space before adjacent type or artwork.
export const minPhotoPercent=40;
function fitted(g,source,meta,x,y,w,h,{side=0,top=0,bottom=top,align=.5}={}){
  const fit=Math.min(w/source.width,h/source.height);
  const baseW=source.width*fit,baseH=source.height*fit;
  const max=Math.max(100,Math.floor(100*Math.min((w+side*2)/baseW,(h+top+bottom)/baseH)+1e-6));
  const percent=Math.min(max,Math.max(minPhotoPercent,Math.round(meta.photoPercent||100)));
  const width=baseW*percent/100,height=baseH*percent/100;
  const dx=x+(w-width)/2;
  const dy=y+Math.max(-top,Math.min(h+bottom-height,(h-height)*align));
  // Report what was actually painted, including the tilted postcard.
  // Coordinates are normalized so the controls can live outside the bitmap.
  const m=g.getTransform(),cx=dx+width/2,cy=dy+height/2;
  meta.photoFrame={
    cx:(m.a*cx+m.c*cy+m.e)/g.canvas.width,cy:(m.b*cx+m.d*cy+m.f)/g.canvas.height,
    width:Math.hypot(m.a,m.b)*width/g.canvas.width,height:Math.hypot(m.c,m.d)*height/g.canvas.height,
    angle:Math.atan2(m.b,m.a),percent,max
  };
  return {x:dx,y:dy,w:width,h:height};
}
function card(g,source,meta,x,y,w,h,space,paper,shadow=false){
  const {x:dx,y:dy,w:wide,h:high}=fitted(g,source,meta,x,y,w,h,space);
  g.save();
  if(shadow){g.shadowColor='#140f092d';g.shadowBlur=20;g.shadowOffsetY=10}
  if(paper)box(g,dx-14,dy-14,wide+28,high+28,paper);
  g.shadowColor='transparent';
  g.drawImage(source,dx,dy,wide,high);g.restore();
  return {x:dx,y:dy,w:wide,h:high};
}
function atmosphere(g,source,W,H,meta,album=false,t=0){
  // Make a soft, low-resolution extension behind the intact, uncropped frame.
  if(!meta.haze){
    const buf=document.createElement('canvas');
    buf.width=300;buf.height=300;
    const ctx=buf.getContext('2d');
    ctx.imageSmoothingQuality='high';
    // Low-resolution sample keeps the background soft even where Canvas filters are unavailable.
    const sample=document.createElement('canvas');sample.width=sample.height=6;
    sample.getContext('2d').imageSmoothingQuality='high';
    sample.getContext('2d').drawImage(meta.backdrop||source,0,0,10,10);
    ctx.filter='blur(27px)';ctx.drawImage(sample,-82,-82,464,464);
    meta.haze=buf;
  }
  const drift=album?Math.sin(t*.34):0;
  g.drawImage(meta.haze,W*(-.2+.15*drift),H*(-.25+.13*drift),W*1.4,H*1.5);
  const shade=g.createLinearGradient(0,0,0,H);
  shade.addColorStop(0,album?'#13101c29':'#090e1ad9');
  shade.addColorStop(.44,album?'#15121d4a':'#0e111b90');shade.addColorStop(1,album?'#15121de5':'#090d14fc');
  box(g,0,0,W,H,shade);
}
function wave(g,meta,x,y,w,h,lit,dim,t){
  // Derive bar heights from the actual velocity and duration of the score.
  if(!meta.envelope){
    meta.envelope=Array.from({length:120},(_,i)=>{
      const beat=meta.limit*i/120/meta.spb;
      return Math.min(1,.06+Math.sqrt(meta.notes.reduce((a,n)=>a+(n.beat<beat+.65&&n.beat+n.duration>beat?n.velocity:0),0))/3.5);
    });
  }
  const n=Math.floor(w/10),step=w/n;
  for(let i=0;i<n;i++){
    const v=meta.envelope[Math.floor(i*120/n)]*h;
    box(g,x+i*step,y-v/2,step*.52,v,i/n<=t/meta.limit?lit:dim);
  }
}
function corners(g,r,c){
  for(const x of [0,1])for(const y of [0,1]){
    const dx=r.x+r.w*x,dy=r.y+r.h*y;
    box(g,dx,dy,x?-40:40,y?-3:3,c);box(g,dx,dy,x?-3:3,y?-40:40,c);
  }
}
function record(g,x,y,r,t){
  g.save();g.translate(x,y);
  const circle=(s,ink)=>{g.fillStyle=ink;g.beginPath();g.arc(0,0,s,0,2*Math.PI);g.fill()};
  circle(r,'#11121c');
  for(let a=.46;a<.999;a+=.022){
    g.strokeStyle='#444450';g.lineWidth=1.6;g.beginPath();g.arc(0,0,a*r,0,2*Math.PI);g.stroke();
  }
  if(g.createConicGradient){
    const light=g.createConicGradient(.6,0,0);
    for(const i of [0,.5,1])light.addColorStop(i,'#FFFFFF00');
    for(const i of [.15,.65]){light.addColorStop(i-.12,'#fff0');light.addColorStop(i,'#fee9df40');light.addColorStop(i+.13,'#fff0')}
    circle(r,light);
  }
  g.rotate(t*.7);
  circle(r*.43,'#d2a588');circle(r*.09,'#455a6c');
  for(let i=0;i<12;i++){g.rotate(Math.PI/6);box(g,-2,-r*.35,4,r*(i%3?.05:.14),'#221b39')}
  g.restore();
}
function qrMark(g,qr,right,bottom,edge){
  // Snap to whole output pixels. The four-module quiet zone is part of the QR canvas.
  const unit=g.getTransform().a,modules=qr?qr.width/5:57;
  const size=Math.max(unit>=.7?3:1,Math.round(edge*unit/modules))*modules;
  const x=Math.round(right*unit)-size,y=Math.round(bottom*unit)-size;
  g.save();g.resetTransform();g.imageSmoothingEnabled=false;
  if(qr)g.drawImage(qr,x,y,size,size);
  else{
    box(g,x,y,size,size,'white');
    const s=size/49;
    for(const [a,b] of [[5,5],[5,35],[35,5]]){
      box(g,x+a*s,y+b*s,9*s,9*s,'#272922');
      box(g,x+(a+2)*s,y+(b+2)*s,5*s,5*s,'white');
      box(g,x+(a+3)*s,y+(b+3)*s,3*s,3*s,'#272922');
    }
    for(let a=5;a<44;a+=2)for(let b=5;b<44;b+=2){
      if((a<16&&b<16)||(a<16&&b>32)||(a>32&&b<16))continue;
      if((a*13+b*7+a*b*3)%17<8)box(g,x+a*s,y+b*s,2*s,2*s,'#565852');
    }
    box(g,x+10*s,y+17*s,29*s,15*s,'white');
    text(g,'预览',x+size/2,y+size/2,size*.21,'#222',size*.58,sans,650,'center');
  }
  g.restore();
}
function stampSeal(g,x,y,r){
  g.save();g.translate(x,y);g.rotate(-.18);
  g.strokeStyle='#b1432c';g.lineWidth=3;
  for(const a of [r,r*.88]){g.beginPath();g.arc(0,0,a,0,2*Math.PI);g.stroke()}
  text(g,'LIVE',0,1,r*.58,'#b1432c',r*1.49,serif,700,'center');
  for(const m of [-1,1])box(g,-r*.4,r*.43*m,r*.8,2,'#b1432c');
  g.restore();
}
function ticket(g,meta,x,y,w,ink,soft,t){
  text(g,meta.style+'   /   '+stamp(Math.round(meta.limit)),x,y,26,soft,w,sans,500);
  text(g,'扫码听完整演奏',x,y+55,34,ink,w,sans,600);
}
const backgrounds={album:'#383244',folio:'#f7f4e9',pass:'#e8d4c5',gallery:'#e6eae2',noir:'#11161b',vinyl:'#43596e',note:'#eddfc5',
  scroll:'#f5eddd',cyan:'#143968',cinema:'#101314',score:'#d4dfd3'};
export function baseColor(id){return backgrounds[id]||'#faf9f6'}
export const paperStyles=[
  {id:'solid',name:'纯色'},{id:'gradient',name:'柔光渐变'},{id:'organic',name:'不规则色块'}
];
const finishes={pass:'gradient',score:'organic',vinyl:'gradient',noir:'photo',album:'photo'};
export function defaultPaper(theme){return finishes[theme]||'solid'}
function paperFinish(g,W,H,meta,theme,paper,ink){
  const mode=meta.paperStyle||defaultPaper(theme);
  if(mode!=='gradient'&&mode!=='organic')return;
  const dark=ink==='#ffffff';
  // Color shifts are restrained on the text side. The shapes are stationary
  // in poster coordinates, so they never flicker or reframe during a take.
  const soft=g.createLinearGradient(0,0,W*.82,H);
  if(!meta.background&&theme==='vinyl'){
    soft.addColorStop(0,'#526b7d');soft.addColorStop(.54,'#3c5168');soft.addColorStop(1,'#243649');
  }else if(!meta.background&&theme==='pass'){
    soft.addColorStop(0,'#f4eade');soft.addColorStop(.58,'#e6d2c1');soft.addColorStop(1,'#d9bcae');
  }else{
    soft.addColorStop(0,dark?'#d8edf824':'#fffdf083');
    soft.addColorStop(.54,paper);soft.addColorStop(1,dark?'#08152350':'#5945341d');
  }
  box(g,0,0,W,H,soft);
  if(mode==='gradient'){
    const light=g.createRadialGradient(W*.18,H*.39,0,W*.18,H*.39,W*.72);
    light.addColorStop(0,dark?'#c7dded44':'#fff6dc7d');light.addColorStop(1,'#ffffff00');
    box(g,0,0,W,H,light);return;
  }
  g.save();g.scale(W,H);
  const shapes=[
    [[.41,0],[.84,.06,.56,.29,1,.34],[1,0],dark?'#f3e4ce22':'#fff6e4b5'],
    [[0,.79],[.22,.63,.27,1,.76,.78],[.92,.71,.87,.52,1,.46],[1,1],[0,1],dark?'#07142045':'#465f591c'],
    [[0,.94],[.29,.75,.43,1.1,.7,.87],[.86,.75,.97,.89,1,.76],[1,1],[0,1],dark?'#c5ddee18':'#fcf6dc6e']
  ];
  for(const coords of shapes){
    g.beginPath();g.moveTo(...coords[0]);
    for(const c of coords.slice(1,-1))if(c.length===6)g.bezierCurveTo(...c);else g.lineTo(...c);
    g.closePath();g.fillStyle=coords.at(-1);g.fill();
  }
  g.restore();
}
function contrastInk(hex){
  const c=hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  return .2126*c[0]+.7152*c[1]+.0722*c[2]>.18?'#141510':'#ffffff';
}
function albumDesign(g,source,meta,W,H,wide,ink,soft,t){
  const left=wide?W*.61:50,room=W-left-50;
  const available=wide?{x:42,y:48,w:left-87,h:H-96}:{x:44,y:44,w:W-88,h:H-455};
  const {x,y,w,h}=fitted(g,source,meta,available.x,available.y,available.w,available.h,
    wide?{side:24,top:26}:{side:28,top:28,bottom:54,align:.53});
  const radius=Math.min(36,.045*Math.min(w,h));
  g.save();g.beginPath();g.roundRect(x,y,w,h,radius);
  g.shadowColor='#09081061';g.shadowOffsetY=21;g.shadowBlur=52*g.getTransform().a;
  g.fillStyle='#222';g.fill();g.shadowColor='transparent';g.clip();g.drawImage(source,x,y,w,h);g.restore();
  const extra=wide?0:Math.max(0,y+h-(H-411));
  const space=1-extra/145;
  const titleY=wide?H*.29:Math.min(H-404+extra,y+h+21);
  heading(g,meta,left,titleY,room,wide?150:92*space,ink,!wide);
  text(g,meta.style,wide?left:W/2,titleY+(wide?186:113*space),31*(.35+.65*space),soft,room,sans,500,wide?'left':'center');
  if(wide)brand(g,left,149,room,ink,ink);
  wave(g,meta,left,wide?H*.615:H-237,wide?room:W-376,53,ink,ink+'55',t);
  if(!wide)brand(g,left,H-165,330,ink,ink);
  else text(g,stamp(t)+' / '+stamp(Math.round(meta.limit)),left,H-183,22,soft,room-202,mono);
  text(g,'扫码听完整演奏',left,H-99,28,soft,room-198);
}
function galleryDesign(g,source,meta,W,H,wide,ink,soft,t){
  const left=wide?W*.635:52,room=W-left-52;
  const frame=wide?{x:42,y:44,w:left-90,h:H-88}:{x:40,y:40,w:W-80,h:H-350};
  g.save();box(g,frame.x,frame.y,frame.w,frame.h,'#fffdf6');
  card(g,source,meta,frame.x+19,frame.y+19,frame.w-38,frame.h-38,{side:13,top:13});g.restore();
  const titleY=wide?270:H-284;
  if(wide)brand(g,left,112,room,ink,ink);
  heading(g,meta,left,titleY,wide?room:room-211,wide?155:90,ink);
  text(g,meta.style+'   /   '+stamp(t),left,titleY+(wide?214:131),26,soft,wide?room:room-215);
  box(g,left,wide?569:H-125,room-197,2,soft);
  if(wide)wave(g,meta,left,647,room,62,ink,ink+'55',t);
  else text(g,'BuildingScore',left,H-85,31,ink,(room-200)*.5,serif,600);
  text(g,'扫码听完整演奏',wide?left:left+(room-200)*.53,wide?H-148:H-85,25,soft,wide?room-204:(room-200)*.46);
}
function livePass(g,source,meta,W,H,wide,ink,soft,t){
  const split=wide?W*.603:H-287,left=wide?split+40:40,room=W-left-40;
  const edge=wide?split-36:W-34;
  if(meta.paperStyle==='gradient')box(g,wide?split:0,wide?0:split,wide?W-split:W,wide?H:H-split,ink+'0d');
  box(g,34,32,edge-34,78,ink);
  text(g,'BuildingScore',56,71,44,contrastInk(ink),Math.max(200,edge-350),serif,700);
  text(g,'LIVE  /  '+stamp(t),edge-23,71,24,contrastInk(ink),220,mono,700,'right');
  const high=wide?H-177:split-276;
  card(g,source,meta,34,137,edge-34,high,{side:17,top:16,bottom:wide?18:5});
  const titleY=wide?87:split-130;
  heading(g,meta,wide?left:36,titleY,wide?room:W-72,wide?181:100,ink);
  const infoY=wide?350:split+70;
  text(g,meta.style,left,infoY,31,ink,wide?room:room-490,sans,600);
  text(g,'ADMIT ONE',wide?left:left+room-266,wide?431:infoY,26,soft,wide?room:222,mono,550,wide?'left':'right');
  wave(g,meta,left,wide?559:split+134,wide?room:room-212,wide?105:50,ink,ink+'44',t);
  text(g,'扫码听完整演奏',left,H-99,30,ink,room-215,sans,600);
  g.save();g.setLineDash([13,9]);g.lineWidth=2.5;g.strokeStyle=ink;
  g.beginPath();
  if(wide){g.moveTo(split,0);g.lineTo(split,H)}else{g.moveTo(0,split);g.lineTo(W,split)}
  g.stroke();
  for(const end of [0,1]){
    g.beginPath();g.arc(wide?split:W*end,wide?H*end:split,22,0,2*Math.PI);g.fillStyle=ink;g.fill();
  }
  g.restore();
}
function circle(g,x,y,r,c){
  g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fillStyle=c;g.fill();
}
let fiber;
function paperGrain(g,W,H){
  if(!fiber){
    fiber=document.createElement('canvas');fiber.width=fiber.height=272;
    const c=fiber.getContext('2d'),pixels=c.createImageData(272,272);
    let seed=38;
    for(let i=0;i<pixels.data.length;i+=4){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const v=seed&0x10000?255:0;
      pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=v;pixels.data[i+3]=(seed>>>24)*.065;
    }
    c.putImageData(pixels,0,0);
  }
  box(g,0,0,W,H,g.createPattern(fiber,'repeat'));
}
function scrollCover(g,source,meta,W,H,ink,t){
  paperGrain(g,W,H);
  const red=ink==='#ffffff'?'#ffd09d':'#b13d28';
  const side=195,top=64,end=H-287;
  const frame=fitted(g,source,meta,32,top+46,W-side-49,end-top-22,{side:14,top:22});
  const radius=Math.min(127,frame.w*.19,frame.h*.29);
  circle(g,frame.x+frame.w*.24,frame.y+radius*.12,radius,red);
  g.drawImage(source,frame.x,frame.y,frame.w,frame.h);
  // A fine vertical title with a separate running signature keeps the photo clear.
  const chars=Array.from(meta.title),cjk=/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}·。 、，・]+$/u.test(meta.title);
  const room=end-top-88;
  let letteringHeight=room;
  if(cjk){
    const count=Math.min(3,Math.ceil(chars.length/Math.max(9,Math.floor(room/54))));
    const rows=Math.ceil(chars.length/count);
    const font=Math.min(96,room/rows/1.18,160/count/1.18)*(meta.titleScale||defaultTitleScale);
    letteringHeight=rows*font*1.18;
    const first=W-109+(count-1)*font*.59;
    for(let col=0;col<count;col++){
      const run=chars.slice(col*rows,(col+1)*rows);
      const step=font*1.18;
      run.forEach((glyph,i)=>text(g,glyph,first-col*font*1.18,top+step*(i+.5),font,ink,font*1.1,meta.lettering.family,meta.lettering.weight,'center'));
    }
  }else{
    g.save();g.translate(W-35,top);g.rotate(Math.PI/2);
    heading(g,meta,0,0,room,148,ink);g.restore();
  }
  const x=W-109,y=top+letteringHeight+50;
  box(g,x-26,y-25,52,52,red);
  text(g,'樂',x,y+2,39,ink==='#ffffff'?'#442215':'#fff6e8',48,serif,650,'center');
  const low=H-216;
  const length=W-365;
  box(g,60,low,length,1.6,ink+'55');circle(g,60+length*t/meta.limit,low,6,red);
  text(g,meta.style,60,low+52,37,ink,length*.55,serif,550);
  text(g,stamp(t),60+length,low+52,24,ink,length*.35,mono,400,'right');
  text(g,'BuildingScore',60,H-91,37,ink,length*.52,serif,650);
  text(g,'扫码听完整演奏',60+length,H-91,24,ink,length*.46,sans,500,'right');
}
const plans=new WeakMap();
function drawPlan(g,meta,source,window,ink,t){
  if(!meta.outlines?.length)return;
  const r=meta.selection||{x:0,y:0,w:1,h:1};
  let entries=plans.get(meta.outlines);
  if(!entries||entries.rect!==r||entries.windowWidth!==window.w||entries.windowHeight!==window.h){
    let minX=1,minY=1,maxX=0,maxY=0;
    for(const {rings} of meta.outlines){
      for(const ring of rings){
        if(!ring?.length)continue;
        let l=1,u=1,v=0,d=0;
        for(const [x,y] of ring){
          l=Math.min(l,x);u=Math.min(u,y);v=Math.max(v,x);d=Math.max(d,y);
        }
        if(v<r.x||l>r.x+r.w||d<r.y||u>r.y+r.h)continue;
        minX=Math.min(minX,Math.max(l,r.x));minY=Math.min(minY,Math.max(u,r.y));
        maxX=Math.max(maxX,Math.min(v,r.x+r.w));maxY=Math.max(maxY,Math.min(d,r.y+r.h));
      }
    }
    const mx=((maxX+minX)*.5-r.x)/r.w,my=((maxY+minY)*.5-r.y)/r.h;
    const k=Math.min(window.w/(source.width*Math.max(.35,(maxX-minX)/r.w)),
      window.h/(source.height*Math.max(.35,(maxY-minY)/r.h)));
    const w=source.width*k,h=source.height*k;
    const paths=meta.outlines.map(({id,rings})=>{
      const p=new Path2D();
      for(const ring of rings){
        if(!ring?.length)continue;
        for(let i=0;i<ring.length;i++){
          const px=(ring[i][0]-r.x)*w/r.w,py=(ring[i][1]-r.y)*h/r.h;
          if(i)p.lineTo(px,py);else p.moveTo(px,py);
        }
        p.closePath();
      }
      return {id,path:p};
    });
    entries={rect:r,w,h,paths,mx,my,windowWidth:window.w,windowHeight:window.h};plans.set(meta.outlines,entries);
  }
  const {w,h,mx,my}=entries;
  const b=t/meta.spb;
  const playing=new Set(meta.notes.filter(n=>n.beat<=b&&n.beat+n.duration>b).map(n=>n.componentId));
  g.save();
  g.beginPath();g.rect(window.x-1,window.y-1,window.w+2,window.h+2);g.clip();
  g.translate(window.x+window.w/2-mx*w,window.y+window.h/2-my*h);g.beginPath();g.rect(0,0,w,h);g.clip();
  for(const entry of entries.paths){
    const on=playing.has(entry.id);
    if(on){g.fillStyle=ink+'48';g.fill(entry.path,'evenodd')}
    g.lineWidth=on?2.6:1.55;g.strokeStyle=ink+(on?'ff':'ab');g.stroke(entry.path);
  }
  g.restore();
}
function cyanCover(g,source,meta,W,H,ink,t){
  g.save();
  const grid=42;
  for(let i=0;i*grid<W;i++)box(g,i*grid,0,1,H,ink+(i%5?'14':'28'));
  for(let i=0;i*grid<H;i++)box(g,0,i*grid,W,1,ink+(i%5?'14':'28'));
  const x=54;
  text(g,'BuildingScore',x,78,44,ink,380,serif,650);
  text(g,'FACADE   /   '+stamp(t),W-x,76,24,ink,W-545,mono,550,'right');
  box(g,x,121,W-x*2,1.8,ink);
  const w=W-108,h=H-441,side=w/h>source.width/source.height;
  const room=side?{x:54,y:166,w:w*.63-28,h}:{x:54,y:166,w,h:h*.67-15};
  const diagram=side?{x:54+w*.63+25,y:166,w:w*.37-25,h}:{x:54,y:166+h*.67+22,w,h:h*.33-22};
  const frame=fitted(g,source,meta,room.x,room.y,room.w,room.h,{side:12,top:10});
  drawPlan(g,meta,source,diagram,ink,t);
  const rim=11;
  g.lineWidth=1.65;g.strokeStyle=ink;
  g.strokeRect(frame.x-rim,frame.y-rim,frame.w+rim*2,frame.h+rim*2);
  g.drawImage(source,frame.x,frame.y,frame.w,frame.h);
  for(const horizontal of [false,true]){
    g.save();g.translate(frame.x,frame.y);
    if(!horizontal){g.translate(frame.w,0);g.rotate(Math.PI/2)}
    const len=horizontal?frame.w:frame.h;
    for(let n=0;n<=20;n++)box(g,len*n/20-1,-rim,1.5,n%5?-8:-21,ink);
    g.restore();
  }
  const width=W-381;
  heading(g,meta,x,H-254,width,108,ink);
  text(g,meta.style,x,H-99,29,ink,width*.55,sans);
  text(g,'扫码听完整演奏',x+width,H-99,24,ink,width*.45,sans,500,'right');
  g.restore();
}
function cinemaCover(g,source,meta,W,H,ink,t,paper){
  const height=H-329,top=92;
  const area=fitted(g,source,meta,0,top,W,height);
  g.save();g.beginPath();g.rect(0,top,W,height);g.clip();
  g.drawImage(source,area.x,area.y,area.w,area.h);
  // Fade the two edges into the same ink as the matte, without recropping the picture.
  const vertical=area.y-top>=area.x;
  const span=vertical?area.h:area.w;
  const start=vertical?area.y:area.x;
  for(const far of [false,true]){
    const edge=start+(far?span:0);
    const reach=Math.min(span*.107,96)*(far?-1:1);
    const fade=vertical?g.createLinearGradient(0,edge,0,edge+reach):g.createLinearGradient(edge,0,edge+reach,0);
    fade.addColorStop(0,paper);fade.addColorStop(.12,paper+'f5');
    fade.addColorStop(.52,paper+'73');fade.addColorStop(1,paper+'00');
    if(vertical)box(g,0,edge,W,reach,fade);else box(g,edge,top,reach,height,fade);
  }
  g.restore();
  text(g,'BuildingScore',54,50,39,ink,W*.47,serif,600);
  circle(g,W-313,50,7,ink==='#ffffff'?'#ee7c51':'#a33516');
  text(g,'LIVE  /  '+stamp(t),W-54,50,25,ink,230,mono,500,'right');
  const w=W-374;
  heading(g,meta,50,H-227,w,107,ink);
  text(g,meta.style,54,H-90,31,ink,w*.52,serif);
  text(g,'扫码听完整演奏',w+52,H-90,24,ink+'dc',w*.46,sans,500,'right');
  box(g,0,H-238,W*Math.min(1,t/meta.limit),2,ink+'bc');
}
function scoreCover(g,source,meta,W,H,ink,t){
  const wide=W>H,split=wide?W*.568:W;
  const x=wide?split+33:47,y=wide?48:50;
  const room=W-x-47;
  // A Swiss-style type block and six real score lanes, with a moving playhead.
  const tag=196;
  text(g,'BuildingScore',x,y+16,42,ink,room*.63,serif,700);
  text(g,stamp(t),x+room,y+15,26,ink,room*.32,mono,550,'right');
  heading(g,meta,x-3,wide?tag-50:83,room,wide?175:124,ink);
  if(wide){
    card(g,source,meta,0,0,split-16,H);
  }else{
    card(g,source,meta,0,216,W,H-488,{top:8,bottom:12});
  }
  const ty=wide?H*.437:H-240,span=wide?room:room-225;
  const rows=['lead','echo','counter','rhythm','pedal','foundation'];
  const step=wide?35:18;
  const max=Math.max(meta.limit/meta.spb,1);
  for(let i=0;i<rows.length;i++)box(g,x,ty+i*step+step*.32,span,1.5,ink+'33');
  const head=t/meta.spb;
  for(const event of meta.notes){
    const row=Math.max(0,rows.indexOf(event.layer)),a=span*event.beat/max;
    if(a>=span)continue;
    const length=Math.min(span-a,Math.max(3,span*event.duration/max-1));
    box(g,x+a,ty+row*step,length,step*.68,ink+(event.beat<=head?'ff':'6c'));
  }
  const marker=x+span*head/max;
  box(g,marker-1,ty-11,2,step*6+19,ink);
  circle(g,marker,ty-11,5,ink);
  if(wide){
    text(g,meta.style,x,H-192,34,ink,room-240,sans,650);
    text(g,'扫码听完整演奏',x,H-104,25,ink,room-240,sans,500);
  }else{
    text(g,meta.style,x,H-86,30,ink,span*.49,sans,650);
    text(g,'扫码听完整演奏',x+span,H-86,24,ink,span*.49,sans,500,'right');
  }
}
const editions={scroll:scrollCover,cyan:cyanCover,cinema:cinemaCover,score:scoreCover};
const editionsInk={scroll:'#302e26',cyan:'#f1f7f7',cinema:'#f0dfbd',score:'#16251c'};
export function creditLine(g,credit,W,H){
  if(!credit)return;
  const h=Math.max(18,Math.min(W,H)*.036);
  box(g,0,H-h,W,h,'#101216b8');
  text(g,credit,h*.42,H-h/2,h*.52,'#fff',W-h);
}
export function paintCover(target,source,meta,qr,theme,t,progress=0){
  meta.photoFrame=null;
  const g=target.getContext('2d',{alpha:false});
  const scale=Math.min(target.width,target.height)/960,W=target.width/scale,H=target.height/scale;
  const wide=W>H*1.2, margin=48;
  const tall=H>1500&&source.width/source.height>1.34;
  const phrase=meta.phraseAt(t);
  const night=theme==='noir',blue=theme==='vinyl',note=theme==='note';
  const custom=meta.background,album=theme==='album',paper=custom||baseColor(theme);
  const ink=contrastInk(paper);
  const fg=custom?ink:editionsInk[theme]||(night||album?'#fffdfa':blue?'#fffaf0':note?'#403427':'#203931');
  const soft=custom||editions[theme]||album||theme==='gallery'||theme==='pass'?fg+'dc':night?'#dddddf':blue?'#e2e8ff':note?'#886a4a':'#55675b';
  const accent=custom?ink:night?'#ffb069':blue?'#e5c3a8':note?'#b1432c':'#a84629';
  g.save();g.setTransform(scale,0,0,scale,0,0);
  box(g,0,0,W,H,paper);
  if(theme==='plain'){
    g.drawImage(source,0,0,W,H);
    if(meta.needsCredit)creditLine(g,meta.credit,W,H);
    g.restore();return;
  }
  const face=titleFace(theme,meta.titleFace);
  meta.lettering=meta.unavailableFaces?.has(face.id)
    ? {...face,family:face.family.slice(face.family.indexOf(',')+1)} : face;
  if(!custom&&(night||album)&&(meta.paperStyle||'photo')==='photo')atmosphere(g,source,W,H,meta,album,t);
  else paperFinish(g,W,H,meta,theme,paper,ink);
  if(note){
    for(let line=20;line<H;line+=35)box(g,0,line,W,1.1,'#89664222');
    box(g,24,0,2,H,'#b46f4a44');
  }
  const shelf=W*(W>H*1.52?.638:.605);
  const qBottom=H-54;
  if(editions[theme])editions[theme](g,source,meta,W,H,fg,t,paper);
  else if(album)albumDesign(g,source,meta,W,H,wide,fg,soft,t);
  else if(theme==='pass')livePass(g,source,meta,W,H,wide,fg,soft,t);
  else if(theme==='gallery')galleryDesign(g,source,meta,W,H,wide,fg,soft,t);
  else if(wide){
    const left=shelf+36,right=W-margin,room=right-left;
    const top=night?80:76;
    let r;
    if(blue){
      const radius=Math.min(307,shelf*.376);
      record(g,shelf-radius+14,H*.5,radius,t);
    }
    if(note){
      g.save();g.translate(shelf*.51,H*.48);g.rotate(-.035);
      card(g,source,meta,-(shelf-74)/2,-392,shelf-74,784,{side:10,top:30},'#fffdf3',true);
      g.restore();stampSeal(g,shelf-70,156,68);
    }else{
      r=card(g,source,meta,night?0:34,42,shelf-(night?0:34)-(blue?156:0),H-84,
        {side:night?0:14,top:18},blue?'#f2eddf':null,blue);
      if(night)corners(g,r,accent);
    }
    brand(g,left,top,room,fg,accent);
    box(g,left,135,room,2,fg+'66');
    text(g,night?'●  LIVE SESSION':blue?'SIDE A     /     LIVE':note?'CITY  POSTCARD':'ARCHITECTURE  IN  SOUND',left,200,25,accent,room,mono,600);
    heading(g,meta,left,242,room,156,fg);
    wave(g,meta,left,487,room,93,accent,fg+'55',t);
    text(g,phrase,left,598,26,fg,room);
    box(g,left,656,room,1,soft);
    ticket(g,meta,left,757,room-(W>1600?249:214),fg,soft,t);
  }else if(blue){
    brand(g,margin,70,343,fg,accent);
    text(g,'SIDE A   /   '+stamp(t),W-margin,70,26,fg,330,mono,600,'right');
    heading(g,meta,margin,tall?177:102,W-margin*2,tall?186:112,fg);
    const low=H-302,mid=(low+240)/2;
    record(g,W*.78,mid,Math.min(tall?386:338,(low-225)*.52),t);
    card(g,source,meta,48,238,W*.81-42,low-240,{side:25,top:5},'#fbf9ef',true);
    if(tall){
      text(g,'—   BUILDINGSCORE   /   SESSIONS   —',W/2,430,27,fg,W-110,mono,500,'center');
      text(g,phrase||meta.style,W/2,H-387,33,fg,W-100,sans,550,'center');
    }
    wave(g,meta,margin,H-260,W-355,47,accent,fg+'66',t);
    ticket(g,meta,margin,H-180,W-335,fg,soft,t);
  }else if(night){
    brand(g,margin,74,355,fg,fg);
    text(g,'●  LIVE    '+stamp(t),W-margin,74,26,accent,330,mono,600,'right');
    const r=card(g,source,meta,0,119,W,H-440,{top:10});
    corners(g,r,fg);
    if(tall){
      text(g,'B U I L D I N G S C O R E    /    L I V E',W/2,r.y-86,22,fg,W-120,mono,500,'center');
      text(g,phrase||meta.style,W/2,r.y+r.h+100,32,fg,W-125,sans,500,'center');
    }
    heading(g,meta,margin,H-(tall?451:307),H>1500&&!tall?W-340:W-2*margin,tall?142:80,fg);
    wave(g,meta,margin,H-193,W-355,tall?76:46,accent,fg+'55',t);
    text(g,meta.style+'    /    扫码听完整演奏',margin,H-100,29,fg,W-338);
  }else if(note){
    brand(g,margin,72,314,fg,accent);
    text(g,'CITY  POSTCARD',W-margin,69,26,soft,300,mono,500,'right');
    const high=H-480,mid=135+high/2;
    g.save();g.translate(W*.5,mid);g.rotate(-.031);
    const frame=card(g,source,meta,-W/2+52,-high/2,W-104,high,{side:14,top:9},'#fffef7',true);
    g.fillStyle='#dfbf86ae';g.rotate(.09);g.fillRect(-94,frame.y-36,190,45);g.restore();
    stampSeal(g,W-122,tall?mid+frame.h/2+25:H-381,61);
    if(tall){
      text(g,'POSTCARD    /    '+stamp(t),margin,292,25,soft,480,mono,550);
      text(g,phrase||meta.style,margin,350,32,fg,W-190,memo,550);
      wave(g,meta,margin,H-312,W-338,45,accent,fg+'55',t);
    }
    heading(g,meta,margin,H-(tall?537:312),H>1500&&!tall?W-340:W-2*margin,tall?152:82,fg);
    g.setLineDash([10,10]);g.strokeStyle='#9a805e';g.lineWidth=1.6;g.beginPath();g.moveTo(margin,H-212);g.lineTo(W-281,H-212);g.stroke();g.setLineDash([]);
    ticket(g,meta,margin,H-168,W-340,fg,soft,t);
  }else{
    brand(g,margin,71,355,fg,accent);
    text(g,'ARCHITECTURE  IN  SOUND',W-margin,72,22,fg,415,mono,500,'right');
    box(g,margin,117,W-2*margin,2,fg);
    heading(g,meta,margin,tall?189:122,W-margin*2,tall?177:102,fg);
    const high=H-483,r=card(g,source,meta,31,232,W-62,high,{side:20,top:8},null);
    if(tall){
      text(g,'LIVE    /    '+stamp(t),margin,r.y-73,29,accent,W/2,mono,600);
      text(g,meta.style,W-margin,r.y-73,32,soft,W/2,serif,550,'right');
      text(g,phrase||'建筑即乐谱',W/2,Math.min(H-369,r.y+r.h+102),37,fg,W-2*margin,serif,550,'center');
      box(g,margin,H-314,W-2*margin,2,fg);
    }else if(high-r.h>182){
      text(g,phrase||meta.style,W/2,r.y+r.h+57,26,soft,W-2*margin,sans,500,'center');
      text(g,'—    LIVE    SESSION    —',W/2,r.y-55,22,accent,W-2*margin,mono,500,'center');
    }
    wave(g,meta,margin,H-205,W-352,72,accent,fg+'55',t);
    text(g,meta.style+'    /    '+stamp(Math.round(meta.limit)),margin,H-138,25,soft,W-347);
    text(g,'扫码听完整演奏',margin,H-86,32,fg,W-338,sans,600);
  }
  qrMark(g,qr,W-margin,qBottom,180);
  if(meta.credit)text(g,meta.credit,margin,H-26,18,soft,(wide&&theme==='pass'?W*.54:W)-margin*2,sans,400);
  else text(g,stamp(t)+'   /   '+stamp(Math.round(meta.limit)),margin,H-28,19,soft,W-margin*2,mono);
  if(!editions[theme]&&!album&&!['gallery','pass'].includes(theme))box(g,0,H-6,W*Math.min(1,Math.max(0,progress)),6,accent);
  g.restore();
  return meta.photoFrame;
}
