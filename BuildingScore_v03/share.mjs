import {formats,templates,paintCover,baseColor,creditLine,titleFaces,titleFace,defaultTitleScale,defaultPaper,paperStyles,minPhotoPercent} from './poster.mjs?v=0.9.9';
import {whole,isWhole,frameRatio,fitRatio,movieSize,cropImage,chooseFrame} from './framing.mjs?v=0.9.5';
import qrcode from './qrcode.mjs?v=2.0.4';

const $=id=>document.getElementById(id);
const root=location.hostname.endsWith('.chatgpt.site')?location.origin:'https://buildingscore-performance.zihao2219218631.chatgpt.site';
const libraryKey='BuildingScore.published.v1';
const leftPad=v=>String(Math.floor(v)).padStart(2,'0');
const clock=t=>Math.floor(t/60)+':'+leftPad(t%60);
let cancelJob,liveId;
const downloads=new Set();

export function chooseExcerpt(notes,spb,limit,seconds){
  let from=0,best=-1;
  const length=seconds/spb;
  for(let b=0;b*spb<=limit-seconds;b+=4){
    const group=notes.filter(e=>e.beat>=b&&e.beat<b+length);
    const count=key=>new Set(group.map(n=>n[key])).size;
    const coverage=new Set(group.map(n=>Math.floor(n.beat-b))).size;
    const weight=group.reduce((s,n)=>s+Math.sqrt(n.velocity),0)
      +count('componentId')*1.4+count('layer')*4+coverage*2;
    if(weight>best){best=weight;from=b*spb}
  }
  return Math.min(limit-seconds,Math.round(from*10)/10);
}
function makeQR(url){
  const qr=qrcode(0,'Q');
  qr.addData(url);qr.make();
  const canvas=$('matrix'),n=qr.getModuleCount();
  canvas.width=canvas.height=(n+8)*5;
  const g=canvas.getContext('2d');
  g.fillStyle='white';g.fillRect(0,0,canvas.width,canvas.height);
  g.fillStyle='#101610';
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)
    if(qr.isDark(y,x))g.fillRect((x+4)*5,(y+4)*5,5,5);
  return canvas;
}
function surface(w,h){
  const target=document.createElement('canvas');
  target.width=w;target.height=h;
  return target;
}
function fit(g,input,x,y,w,h){
  const ratio=Math.min(w/input.width,h/input.height);
  const rw=ratio*input.width,rh=ratio*input.height;
  g.drawImage(input,x+(w-rw)/2,y+(h-rh)/2,rw,rh);
}
function paintMovie(target,source,meta){
  const g=target.getContext('2d'),w=target.width,h=target.height;
  g.fillStyle='#191c18';g.fillRect(0,0,w,h);
  fit(g,source,0,0,w,h-(meta.credit?34:0));
  if(meta.credit){
    g.font='16px system-ui';g.fillStyle='#d3d4cd';g.textBaseline='middle';
    g.fillText(meta.credit,12,h-16,w-24);
  }
}
function fileTitle(title){
  return title.replace(/[\\\/:*?"<>|]/g,'-').replace(/^\.+|[. ]+$/g,'')||'BuildingScore';
}
function readChoice(id,list,fallback=list[0]){
  try{return list.find(x=>x.id===localStorage.getItem('BuildingScore.share.'+id))||fallback}catch{return fallback}
}
function remember(id,choice){
  try{localStorage.setItem('BuildingScore.share.'+id,choice.id)}catch{}
}

function createRecorder(canvas,track,type,rate){
  const stream=canvas.captureStream(25);
  stream.addTrack(track);
  const rec=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:rate,audioBitsPerSecond:128000});
  const chunks=[];
  const finished=new Promise((resolve,reject)=>{
    rec.ondataavailable=e=>{if(e.data?.size)chunks.push(e.data)};
    rec.onerror=e=>reject(e.error||Error('录制失败。'));
    rec.onstop=()=>resolve(new Blob(chunks,{type:type.split(';')[0]}));
  });
  return {rec,finished,dispose(){
    if(rec.state==='recording')rec.stop();
    stream.getTracks().forEach(track=>track.stop());
  }};
}
function recorderType(){
  return ['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm']
    .find(t=>window.MediaRecorder?.isTypeSupported(t));
}
async function capture(meta,qr,from,seconds,format,theme,signal){
  const type=recorderType();
  if(!type||!meta.canvas.captureStream)throw Error('此浏览器无法录制带声音的视频，请使用桌面版 Chrome 打开。');
  const audio=meta.context();
  await audio.resume();
  if(signal.aborted)throw signal.reason;
  const {canvas,limit}=meta;
  const {w:width,h:height}=movieSize(frameRatio(meta.photo,meta.selection));
  const buffer=surface(1,1);
  const movie=surface(width,height),clip=surface(format.w,format.h);
  let still;
  const preview=$('recordingPreview'),pg=preview.getContext('2d');
  const main=audio.createMediaStreamDestination(),excerpt=audio.createMediaStreamDestination();
  const mix=audio.createGain(),fade=audio.createGain();
  mix.connect(main);mix.connect(fade).connect(excerpt);
  const full=createRecorder(movie,main.stream.getAudioTracks()[0],type,1800000);
  const part=createRecorder(clip,excerpt.stream.getAudioTracks()[0],type,2900000);
  let done=false,begun=false,short=false,last=-1,watch;
  const result=new Promise((resolve,reject)=>{
    function fail(e){done=true;reject(e)}
    signal.addEventListener('abort',()=>fail(signal.reason),{once:true});
    // Under load the audio clock may progress slower than wall time. Only abort a stalled recording.
    function checkProgress(){
      clearTimeout(watch);
      watch=setTimeout(()=>fail(Error('录制进度停滞，请保持页面在前台后重试。')),30000);
    }
    checkProgress();
    const media=Promise.all([full.finished,part.finished]);
    media.catch(fail);
    const session={audioOut:mix,fixedFrame:meta.fixedFrame,displayWidth:Math.max(360,Math.min(660,1280*canvas.width/canvas.height)),frame(t,playing,start){
      if(done||(!begun&&(!playing||audio.currentTime<start)))return;
      if(t<last+1/32&&t<limit)return;
      if(Math.floor(t)>Math.floor(last))checkProgress();
      last=t;
      try{
        const photo=meta.photoOnly?meta.backdrop:cropImage(canvas,meta.selection,buffer);
        if(theme==='plain')paintCover(movie,photo,meta,null,theme,t);
        else paintMovie(movie,photo,meta);
        if(!begun){
          begun=true;
          const edge=Math.min(.5,seconds/4);
          fade.gain.setValueAtTime(0,start+from);
          fade.gain.linearRampToValueAtTime(1,start+from+edge);
          fade.gain.setValueAtTime(1,start+from+seconds-edge);
          fade.gain.linearRampToValueAtTime(0,start+from+seconds-Math.min(.09,edge/2));
          full.rec.start();
        }
        if(t>=from&&!short){
          paintCover(clip,photo,meta,qr,theme,t,(t-from)/seconds);
          if(!still&&(t-from>=Math.min(seconds*.35,.75)||t>=limit)){
            still=new Promise(resolve=>clip.toBlob(resolve,'image/png'));
          }
          if(part.rec.state==='inactive')part.rec.start();
          if(t>=from+seconds-.005||t>=limit){short=true;part.rec.stop()}
        }
        pg.fillStyle='#191c18';pg.fillRect(0,0,preview.width,preview.height);
        fit(pg,t>=from&&!short?clip:movie,0,0,preview.width,preview.height);
        $('recordingProgress').value=t/limit;
        $('makingStatus').textContent='正在录制  '+clock(t)+' / '+clock(Math.round(limit))+'，请保持页面在前台。';
        if(t>=limit){
          done=true;full.rec.stop();
          if(part.rec.state==='recording')part.rec.stop();
          media.then(resolve,reject);
        }
      }catch(e){fail(e)}
    }};
    meta.run(session).catch(fail);
  });
  try{return [...await result,await still]}
  finally{
    clearTimeout(watch);
    meta.finish();
    mix.disconnect();fade.disconnect();full.dispose();part.dispose();
  }
}
function history(){
  try{return JSON.parse(localStorage.getItem(libraryKey)||'[]')}catch{return []}
}
function save(list){
  try{localStorage.setItem(libraryKey,JSON.stringify(list));return true}catch{return false}
}
function error(message=''){
  $('releaseError').hidden=!message;$('releaseError').textContent=message;
}
function panel(id){
  $('release').dataset.panel=id;
  for(const view of ['prepare','making','released'])$(view).hidden=id!==view;
}
function refreshHistory(){
  const entries=history();
  $('historyPanel').hidden=!entries.length;
  $('historyList').replaceChildren(...entries.map(entry=>{
    const row=document.createElement('div'),button=document.createElement('button'),link=document.createElement('a');
    link.href=root+'/w/'+entry.id;link.target='_blank';link.rel='noopener';link.textContent=entry.title+' · '+entry.date+' ↗';
    button.textContent='撤销链接';
    button.onclick=async()=>{
      if(!confirm('确定撤销这场演奏的链接？之前分享的二维码也会同时失效。'))return;
      button.disabled=true;
      try{
        const response=await fetch(root+'/api/works/'+entry.id,{method:'DELETE',headers:{'X-Work-Key':entry.key}});
        if(!response.ok&&response.status!==404)throw Error();
        save(history().filter(r=>r.id!==entry.id));
        refreshHistory();
        if(liveId===entry.id){panel('prepare');discard();startPreview?.()}
        error('已撤销这场演奏的公开链接。');
      }catch{error('撤销失败，请检查网络再试。')}
      finally{button.disabled=false}
    };
    row.append(link,button);return row;
  }));
}
function discard(){
  const player=$('clipPlayer');
  player.pause();player.removeAttribute('src');player.load();
  for(const href of downloads)URL.revokeObjectURL(href);
  downloads.clear();liveId=null;
}
function download(link,blob,name){
  const href=URL.createObjectURL(blob);
  downloads.add(href);link.href=href;link.download=name+(blob.type==='video/mp4'?'.mp4':'.webm');
  return href;
}
async function publish(meta,seconds,format,theme){
  const controller=new AbortController();
  const {signal}=controller;
  const abort=reason=>controller.abort(Error(reason));
  const visibility=()=>{if(document.hidden)abort('页面进入后台，录制已停止。请保持页面在前台重试。')};
  cancelJob=()=>abort('已取消。');
  error();panel('making');$('historyPanel').hidden=true;
  $('recordingProgress').value=0;$('makingStatus').textContent='正在准备乐谱与声音…';
  const id=crypto.randomUUID(),key=crypto.randomUUID()+crypto.randomUUID();
  const url=root+'/w/'+id;
  try{
    if(!save(history()))throw Error('需要允许此浏览器保存撤销凭据后才能发布。');
    document.addEventListener('visibilitychange',visibility);
    const [full,clip,cover]=await capture(meta,makeQR(url),Number($('clipStart').value),seconds,format,theme,signal);
    document.removeEventListener('visibilitychange',visibility);
    if(!full.size||!clip.size)throw Error('视频录制不完整。请在桌面浏览器重试。');
    if(full.size>32*1024*1024)throw Error('录制文件过大，无法发布。请尝试使用 Chrome。');
    $('makingStatus').textContent='已完成录制，正在上传完整演奏…';
    if(signal.aborted)throw signal.reason;
    const entry={id,key,title:meta.title,theme,ratio:format.ratio,date:new Date().toLocaleDateString('zh-CN')};
    if(!save([entry,...history()]))throw Error('本机无法保存撤销凭据，未发布。');
    const res=await fetch(root+'/api/works/'+id,{method:'PUT',body:full,signal,
      headers:{'Content-Type':full.type,'X-Work-Key':key,'X-Work-Title':encodeURIComponent(meta.title)}});
    if(!res.ok){
      save(history().filter(e=>e.id!==id));
      throw Error('上传未完成，请检查网络或更换浏览器后重新发布。');
    }
    liveId=id;
    const name=fileTitle(meta.title),suffix='-'+format.ratio.replace(':','x');
    $('finishedTitle').textContent=meta.title;
    $('clipPlayer').src=download($('clipDownload'),clip,name+'-高光'+suffix);
    download($('fullDownload'),full,name+'-完整演奏');
    $('posterDownload').hidden=!cover;
    $('posterDownload').textContent=theme==='plain'?'保存画面':'保存海报';
    if(cover){
      const url=URL.createObjectURL(cover);
      downloads.add(url);
      $('posterDownload').href=url;$('posterDownload').download=name+'-海报'+suffix+'.png';
    }
    $('permalink').href=url;
    $('qrDownload').href=$('matrix').toDataURL('image/png');
    $('qrDownload').download=name+'-二维码.png';
    $('copyLink').textContent='复制链接';
    $('copyLink').onclick=async()=>{
      try{await navigator.clipboard.writeText(url);$('copyLink').textContent='已复制'}
      catch{$('copyLink').textContent=url}
    };
    panel('released');
  }catch(e){
    panel('prepare');error(signal.aborted?signal.reason.message:e.message);
  }finally{
    document.removeEventListener('visibilitychange',visibility);
    cancelJob=null;refreshHistory();
  }
}
// Drag in the photograph's local axes. The artwork keeps its centre and aspect
// ratio; neither source crop coordinates nor the output canvas are resized.
function photoSizing(mock,change){
  const outline=$('photoBounds'),slider=$('photoSize'),reset=$('resetPhotoSize');
  const listeners=new AbortController(),options={signal:listeners.signal};
  let current=null,drag=null,previous='',percent=100;
  slider.min=minPhotoPercent;
  function place(){
    if(!current)return;
    const box=mock.getBoundingClientRect();
    const {cx,cy,width,height,angle}=current,w=width*box.width,h=height*box.height;
    const dx=(cx-.5)*box.width,dy=(cy-.5)*box.height;
    outline.style.width=w+'px';outline.style.height=h+'px';
    outline.style.transform='translate(-50%,-50%) translate('+dx+'px,'+dy+'px) rotate('+angle+'rad)';
    outline.classList.toggle('narrow',w<62);
    outline.classList.toggle('short',h<62);
  }
  const observer=new ResizeObserver(place);
  observer.observe(mock);
  function show(value){
    percent=value;
    slider.value=value;
    $('photoPercent').value=value+'%';
    reset.disabled=value===100;
    slider.setAttribute('aria-valuetext',value+'%，相对于模板默认照片大小');
  }
  function apply(value){
    if(!current)return;
    const next=Math.max(minPhotoPercent,Math.min(current.max,Math.round(value)));
    if(next===percent)return;
    show(next);
    change(next);
  }
  function release(revert=false){
    if(!drag)return;
    const start=drag;
    drag=null;
    outline.classList.remove('resizing');
    if(start.handle.hasPointerCapture(start.id))start.handle.releasePointerCapture(start.id);
    if(revert)apply(start.percent);
  }
  outline.addEventListener('pointerdown',e=>{
    const edge=e.target.dataset.edge;
    if(!current||!edge||drag||e.button!==0||!e.isPrimary)return;
    e.preventDefault();
    const rect=mock.getBoundingClientRect();
    const vx=(edge.includes('e')?1:edge.includes('w')?-1:0)*current.width*rect.width/2;
    const vy=(edge.includes('s')?1:edge.includes('n')?-1:0)*current.height*rect.height/2;
    const a=current.angle,cos=Math.cos(a),sin=Math.sin(a);
    if(vx*vx+vy*vy<1)return;
    drag={handle:e.target,id:e.pointerId,x:e.clientX,y:e.clientY,percent:current.percent,
      vx:vx*cos-vy*sin,vy:vx*sin+vy*cos};
    e.target.setPointerCapture(e.pointerId);
    outline.classList.add('resizing');
  },options);
  function move(e){
    if(e.pointerId!==drag?.id)return;
    const {vx,vy,x,y}=drag;
    const extension=((e.clientX-x)*vx+(e.clientY-y)*vy)/(vx*vx+vy*vy);
    apply(drag.percent*(1+extension));
  }
  outline.addEventListener('pointermove',move,options);
  outline.addEventListener('pointerup',e=>{if(e.pointerId===drag?.id){move(e);release()}},options);
  outline.addEventListener('pointercancel',e=>{if(e.pointerId===drag?.id)release(true)},options);
  outline.addEventListener('lostpointercapture',e=>{if(e.pointerId===drag?.id)release()},options);
  $('release').addEventListener('cancel',e=>{if(drag){e.preventDefault();release(true)}},options);
  slider.addEventListener('input',()=>apply(Number(slider.value)),options);
  reset.addEventListener('click',()=>apply(100),options);
  return {
    prepare(plain){
      release();previous='';current=null;
      outline.hidden=true;$('photoSizing').hidden=plain;
    },
    update(frame){
      if(!frame)return;
      const key=[frame.width,frame.height,frame.cx,frame.cy,frame.angle,frame.percent,frame.max].join('/');
      if(previous===key)return;
      current=frame;previous=key;
      slider.max=frame.max;
      show(frame.percent);place();outline.hidden=false;
    },
    dispose(){
      release();listeners.abort();observer.disconnect();outline.hidden=true;
    }
  };
}
let startPreview=null;
export function openRelease(meta){
  if(cancelJob||$('release').open)return;
  discard();panel('prepare');error();refreshHistory();
  const seconds=Math.min(12,meta.limit);
  const field=$('releaseName'),slider=$('clipStart'),mock=$('mockup');
  let printFormat=readChoice('format',formats),theme=readChoice('template',templates,templates[1]);
  let selection=whole,lock='free',format,plainFormat=null;
  const picture=surface(1,1),buffer=surface(1,1);
  const isPlain=()=>theme.id==='plain';
  const colors=new Map(),papers=new Map();
  meta.titleFace='auto';
  meta.titleScale=defaultTitleScale;
  const options=[
    ['默认',''],['米白','#f6f1e5'],['墨黑','#171918'],['松绿','#224f40'],
    ['雾蓝','#b1c9db'],['陶红','#a04028'],['杏黄','#f2c077'],['藕粉','#e5b7b6']
  ];
  let running=!matchMedia('(prefers-reduced-motion: reduce)').matches;
  let origin=performance.now(),cursor=.45,last=-Infinity,redraw=true,tilesDirty=true;
  const sizes=new Map(),sizeKey=(id=theme.id)=>id+'/'+printFormat.id;
  let activeTileDirty=false;
  const sizing=photoSizing(mock,value=>{
    meta.photoPercent=value;
    sizes.set(sizeKey(),value);
    redraw=activeTileDirty=true;
  });
  const thumbs=new Map();
  const buttons=(parent,list,selected,choose,make)=>{
    const group=$(parent);
    group.replaceChildren(...list.map(item=>{
      const button=document.createElement('button');
      button.type='button';button.dataset.choice=item.id;
      button.setAttribute('aria-pressed',String(item===selected));
      button.onclick=()=>{
        for(const other of group.children)other.setAttribute('aria-pressed',String(other===button));
        choose(item);redraw=true;
      };
      make(button,item);
      return button;
    }));
  };
  // Load on first use, never during ordinary playback. Lock each face to
  // a stable fallback if unavailable, including the timed export.
  const faces=titleFaces.filter(f=>f.label);
  const unavailable=new Set(),loading=new Set(faces.map(f=>f.id));
  meta.unavailableFaces=unavailable;
  function showFace(){
    const selected=titleFace(theme.id,meta.titleFace);
    const note=$('typeNote');
    note.textContent=unavailable.has(selected.id)?'该字型未能加载，已使用系统字体。':
      loading.has(selected.id)?'正在加载标题字体…':'';
    note.hidden=!note.textContent;
    $('publishWork').disabled=!field.value.trim()||(!isPlain()&&loading.has(selected.id));
  }
  async function loadFace(face){
    const family=face.family.split(',')[0];
    let timer;
    try{
      const timeout=new Promise(resolve=>{timer=setTimeout(()=>resolve([]),12000)});
      const matches=await Promise.race([document.fonts?.load('400 32px '+family,face.name),timeout]);
      if(!matches?.length)unavailable.add(face.id);
    }catch{unavailable.add(face.id)}
    finally{clearTimeout(timer)}
    loading.delete(face.id);
    if($('release').open&&startPreview===startSession){
      redraw=tilesDirty=true;
      showFace();
    }
  }
  buttons('typeChoices',titleFaces,titleFaces[0],face=>{
    meta.titleFace=face.id;tilesDirty=true;showFace();
  },(b,face)=>{
    b.textContent=face.name;b.title=face.label||face.name;
    if(face.family){b.style.fontFamily=face.family;b.style.fontWeight=face.weight}
  });
  $('titleSize').value=Math.round(defaultTitleScale*100);
  $('titleSize').oninput=()=>{
    meta.titleScale=Number($('titleSize').value)/100;
    $('sizeText').value=$('titleSize').value+'%';redraw=tilesDirty=true;
  };
  $('titleSize').oninput();
  function updatePaper(value){
    colors.set(theme.id,value);meta.background=value;
    const auto=defaultPaper(theme.id);
    const modes=auto==='photo'?[{id:'photo',name:'取色'},...paperStyles]:paperStyles;
    meta.paperStyle=papers.get(theme.id)||(auto==='photo'&&value?'solid':auto);
    $('paperChoices').classList.toggle('withPhoto',auto==='photo');
    buttons('paperChoices',modes,modes.find(v=>v.id===meta.paperStyle),mode=>{
      papers.set(theme.id,mode.id);
      updatePaper(mode.id==='photo'?'':colors.get(theme.id));
      $('paperChoices').querySelector('[aria-pressed=true]').focus({preventScroll:true});
    },(b,mode)=>{
      const mark=document.createElement('i');mark.setAttribute('aria-hidden','true');
      b.append(mark,document.createTextNode(mode.name));
    });
    $('customColor').value=value||baseColor(theme.id);
    $('paperChoices').style.setProperty('--paper',value||baseColor(theme.id));
    const chosen=options.find(o=>o[1]===value);
    $('colorName').textContent=chosen?(value?chosen[0]:meta.paperStyle==='photo'?'跟随照片':'模板默认'):value.toUpperCase();
    for(const b of $('swatches').children)b.setAttribute('aria-pressed',String(b.dataset.color===value));
    $('mixColor').classList.toggle('picked',!chosen);
    redraw=tilesDirty=true;
  }
  $('swatches').replaceChildren(...options.map(([label,value])=>{
    const b=document.createElement('button');b.type='button';b.title=label;
    b.dataset.color=value;b.setAttribute('aria-label',label);
    if(value)b.style.backgroundColor=value;
    else b.textContent='默认';
    b.onclick=()=>{
      if(!value||meta.paperStyle==='photo')papers.delete(theme.id);
      updatePaper(value);
    };return b;
  }));
  $('customColor').oninput=e=>{
    if(meta.paperStyle==='photo')papers.delete(theme.id);
    updatePaper(e.target.value);
  };
  function refreshFrame(){
    const plain=isPlain();
    sizing.prepare(plain);
    meta.photoPercent=plain?100:sizes.get(sizeKey())??100;
    const r=plain&&plainFormat?fitRatio(meta.photo,selection,plainFormat.w/plainFormat.h):selection;
    meta.selection=r;meta.fixedFrame=plain||!isWhole(r)?r:null;
    meta.photoOnly=plain&&!$('showLines').checked;
    meta.backdrop=cropImage(meta.photo,r,picture);
    meta.haze=null;
    const free={id:'native',ratio:isWhole(selection)?'原图':'选区',...movieSize(frameRatio(meta.photo,selection))};
    format=plain?(plainFormat||free):printFormat;
    mock.width=format.w;mock.height=format.h;
    $('formatSize').textContent=format.w+' × '+format.h;
    $('workInfo').textContent=format.ratio+'  ·  静音预览';
    $('templateName').textContent=theme.name;
    $('backgroundTools').hidden=plain;$('plainTools').hidden=!plain;
    $('framingStatus').textContent=isWhole(r)?'完整照片':'已裁剪';
    $('uncrop').hidden=isWhole(r);
    $('savePhoto').textContent=isWhole(r)?'只保存照片':'保存裁剪照片';
    $('publishInfo').textContent=(plain?'二维码单独保存。'+(meta.needsCredit?'这张曲库照片保留署名。':''):'海报和短片带二维码。')+
      (isWhole(r)?'':'完整演奏也只显示选区。')+'录制约需一分钟。点击发布会将完整视频上传至 BuildingScore 在线站，持链接者均可观看。请确认照片和音乐可公开使用。';
    $('formatChoices').classList.toggle('withPhoto',plain);
    buttons('formatChoices',plain?[free,...formats]:formats,format,item=>{
      if(plain)plainFormat=item===free?null:item;
      else {printFormat=item;remember('format',item)}
      refreshFrame();
      $('formatChoices').querySelector('[aria-pressed=true]').focus({preventScroll:true});
    },(button,item)=>{
      const rect=document.createElement('i');
      rect.style.aspectRatio=item.w+' / '+item.h;
      rect.style[item.w>item.h?'width':'height']='18px';
      button.append(rect,document.createTextNode(item.ratio));
    });
    updatePaper(colors.get(theme.id)||'');showFace();
  }
  $('showLines').checked=true;
  $('showLines').onchange=refreshFrame;
  $('uncrop').onclick=()=>{selection=whole;lock='free';plainFormat=null;refreshFrame()};
  $('editCrop').onclick=()=>{
    meta.preview(()=>{});
    chooseFrame(meta.photo,meta.selection,formats,isPlain()&&plainFormat?plainFormat.id:lock,(next,ratioId)=>{
      selection=next;lock=ratioId;
      plainFormat=formats.find(f=>f.id===lock)||null;
      refreshFrame();
    },()=>{if($('release').open&&!cancelJob&&!$('prepare').hidden)startPreview?.()});
  };
  $('savePhoto').onclick=()=>{
    const photo=cropImage(meta.photo,meta.selection,surface(1,1),true);
    if(meta.needsCredit)creditLine(photo.getContext('2d'),meta.credit.replace('动画改编','照片选段'),photo.width,photo.height);
    const name=fileTitle(meta.title);
    photo.toBlob(blob=>{
      if(!blob){error('照片保存失败，请缩小选区再试。');return}
      const link=document.createElement('a'),href=URL.createObjectURL(blob);
      link.href=href;link.download=name+'-照片.png';link.click();
      setTimeout(()=>URL.revokeObjectURL(href),60000);
    },'image/png');
  };
  buttons('covers',templates,theme,item=>{
    theme=item;remember('template',item);refreshFrame();
  },(button,item)=>{
    const tile=surface(256,256);
    thumbs.set(item,tile);tile.setAttribute('aria-hidden','true');
    button.append(tile,document.createTextNode(item.name));
  });
  refreshFrame();
  field.value=meta.title;
  function updateTitle(){
    $('releaseLength').textContent=field.value.length+' / 32';
    showFace();
    meta.title=field.value.trim()||'未命名作品';
    redraw=tilesDirty=true;
  }
  field.oninput=updateTitle;
  field.onchange=()=>{
    if(field.value.trim())field.value=meta.rename(field.value);
    updateTitle();
  };
  field.onkeydown=event=>{if(event.key==='Enter'&&!event.isComposing)field.blur()};
  updateTitle();
  slider.max=String(Math.floor((meta.limit-seconds)*10)/10);
  slider.value=String(chooseExcerpt(meta.notes,meta.spb,meta.limit,seconds));
  const fmt=t=>clock(t)+'.'+Math.floor((t+.00001)*10)%10;
  slider.oninput=()=>{
    const start=Number(slider.value);
    $('clipTime').textContent=fmt(start)+' – '+fmt(start+seconds);
    cursor=0;origin=performance.now();redraw=tilesDirty=true;
  };
  slider.oninput();
  $('clipLabel').textContent='高光片段 · '+Number(seconds.toFixed(1))+' 秒';
  function updateButton(){
    const button=$('previewAction'),label=running?'暂停预览':'播放预览';
    button.textContent=running?'Ⅱ':'▶';
    button.title=label;button.setAttribute('aria-label',label);
  }
  updateButton();
  $('previewAction').onclick=()=>{running=!running;origin=performance.now();updateButton();redraw=true};
  function draw(now){
    if(!redraw&&(!running||now-last<1000/20))return;
    last=now;redraw=false;
    if(running)cursor=(cursor+Math.max(0,now-origin)/1000)%seconds;
    origin=now;
    const at=Number(slider.value)+cursor;
    if(!meta.photoOnly)meta.renderAt(at,meta.fixedFrame);
    const source=meta.photoOnly?meta.backdrop:cropImage(meta.canvas,meta.selection,buffer);
    const frame=paintCover(mock,source,meta,null,theme.id,at,cursor/seconds);
    if(frame){
      if(frame.percent!==meta.photoPercent){
        meta.photoPercent=frame.percent;sizes.set(sizeKey(),frame.percent);
      }
      sizing.update(frame);
    }
    $('clipProgress').value=cursor/seconds;
    if(tilesDirty||activeTileDirty){
      for(const [item,tile] of thumbs){
        if(!tilesDirty&&item!==theme)continue;
        const photo=meta.backdrop;
        if(item.id==='plain'){
          const side=Math.min(photo.width,photo.height);
          tile.getContext('2d').drawImage(photo,(photo.width-side)/2,(photo.height-side)/2,side,side,0,0,tile.width,tile.height);
        }else paintCover(tile,photo,{...meta,photoPercent:sizes.get(sizeKey(item.id))??100,
          background:colors.get(item.id),paperStyle:papers.get(item.id)},null,item.id,at,cursor/seconds);
      }
      tilesDirty=activeTileDirty=false;
    }
  }
  function startSession(){
    origin=performance.now();redraw=tilesDirty=true;meta.preview(draw);
  }
  startPreview=startSession;
  $('release').onclose=()=>{
    sizing.dispose();
    cancelJob?.();startPreview=null;discard();meta.preview(null);meta.onDismiss();
  };
  $('closeRelease').onclick=()=>$('release').close();
  $('stopRelease').onclick=()=>cancelJob?.();
  $('publishWork').onclick=async()=>{
    if(cancelJob||!field.value.trim()||$('publishWork').disabled)return;
    meta.title=meta.rename(field.value);
    meta.preview(null);
    await publish(meta,seconds,format,theme.id);
    if($('release').open&&!$('prepare').hidden)startPreview?.();
  };
  $('release').showModal();$('release').scrollTop=0;
  for(const face of faces)loadFace(face);
  startPreview();
}
