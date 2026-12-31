import {buildVisualPhrases,visualStates,visualSlice,buildPerformanceTracks,buildPerformanceGroups,performanceGeometry,performanceCamera,performanceShots} from './visual.mjs?v=0.9.4';
import {seedSegment} from './segmentation.mjs?v=0.9.4';
import {matchUploadedPhoto} from './style-match.mjs?v=0.9.11';
import {roles,desks,instruments,profiles,mainStyles,componentDetail,componentHierarchy,mappingAnnotation,PERFORMANCE_BEATS,SECONDS_PER_BEAT,composePerformance,planPlaybackEnding,endingLevel,makeEvents,arrangeEvents,componentTimbre,eventTimbre,midi,features,defaultPath,structure,validateComponents,activeLead} from './engine.mjs?v=0.9.16';
const $=id=>document.getElementById(id),cv=$('view'),ctx=cv.getContext('2d'),sc=$('score'),sx=sc.getContext('2d');let seedMode=0,roiPoints=[],seedPoint=null,candidate=null,cvPixels=null;let image=new Image(),components=[],events=[],points=[],drawing=false,audio,start=0,playing=false,master,nodes=[],muted=new Set(),source='manual-reference',graph=structure([]),samples=new Map(),rootNotes=new Map(),photoFile=null,photoRevision=0,offset=0,editingId=null,undoStack=[],sampleBank={},sampleBuffers=new Map(),playTicket=0,imageMetadata={},visualPhrases=[],performanceTracks=[],performanceGroups=[],shots=[];const colors={bass:'#d1a66b',pulse:'#a6d1c4',melody:'#f0d68b',detail:'#d1a7be'},labels={bass:'低音',pulse:'节奏',melody:'旋律',detail:'装饰'};
let spb=SECONDS_PER_BEAT, duration=PERFORMANCE_BEATS*spb;
let scorePaper=null,scoreKey='',scoreEvents=null;
const scoreMargin=150;
let displayImage=null,photoLoading=false,componentRevision=0;
let analysisTicket=0,analysisRequest=null,analysisBusy=false;
let modelStatus='正在检查识别服务。';
let scheduleServiceCheck=()=>{}, recoverResults=false;
const uploadPurpose=$('uploadPurpose').textContent;
const backendNames={'sam3-torch':'SAM 3','sam3-mlx':'SAM 3 MLX','grounding-dino-sam2':'Grounding DINO + SAM 2.1'};
function showService(ready){
  const previous=modelStatus;
  modelStatus=ready?'照片识别已就绪。':'识别服务暂时离线。';
  $('uploadPurpose').textContent=ready?uploadPurpose:'音乐生成暂时离线';
  // A library photo is also a File. Refresh a stale health label, but keep
  // any specific analysis result or user-edit message already on screen.
  if(!photoFile||$('aiStatus').textContent===previous)$('aiStatus').textContent=modelStatus;
}
const partColors={foundation:'#527663',pedal:'#839373',lead:'#bc672a',counter:'#986b82',echo:'#637da6',rhythm:'#aa7048'};
const previewLayers=['lead','echo','counter','rhythm','pedal','foundation'];
const defaultLayer={bass:'foundation',pulse:'rhythm',melody:'lead',detail:'echo'};
const partLayer=n=>Object.hasOwn(partColors,n.layer)?n.layer:defaultLayer[n.role]||'counter';
let focusId=null,showFocus=false;
let catalog=[],sceneTitle='',sceneKey='',sceneCredit='';
let shelfPhotos=Promise.resolve({}),catalogReady=Promise.resolve();
let exportSession=null,proofFrame=null;
let titleKey='';
let matchedStyle=null, manualStyle=null;
const titleCache=new Map();
const query=new URLSearchParams(location.search);
const hosted=location.hostname.endsWith('.chatgpt.site');
const ordinary=!window.BUILDINGSCORE_STANDALONE&&(query.get('mode')==='listen'||(hosted&&!query.has('mode')));
const viewSettings={width:1,opacity:1,zoom:1,labels:'all'};
const stage=document.querySelector('.stage');
const originalHome=$('stageHome');
const focusControls=['partVoice','partRange','partDuty','partLevel'];
const supportVoices=new Map();
let audibleEvents=[], ending=planPlaybackEnding([]), playbackLimit=duration, scoreMix=null;
function drawPartScore(w){
  const key=$('style').value+'|'+[...muted].join(',')+'|'+[...samples.keys()].join(',');
  if(scoreEvents!==events || scoreKey!==key){
    scoreKey=key;scoreEvents=events;
    const ordered=[...new Map(events.filter(e=>e.playerId).map(e=>[e.playerId,e])).values()].sort((a,b)=>a.order-b.order);
    const rows=ordered.length?ordered.map(e=>e.playerId):roles;
    const parts=new Map(components.map(c=>[c.id,c]));
    $('scoreCaption').textContent=ordered.length
      ? '连续结构合奏 · '+ordered.length+' 份构件分谱'
      : '几何乐谱按构件角色显示。';
    const index=new Map(rows.map((id,i)=>[id,i])), rowHeight=30;
    sc.height=Math.max(100,rows.length*rowHeight);
    scorePaper=document.createElement('canvas');scorePaper.width=sc.width;scorePaper.height=sc.height;
    const g=scorePaper.getContext('2d');
    rows.forEach((id,i)=>{
      const e=ordered[i];g.fillStyle='#c4c6c4';
      const timbre=e?displayTimbre(parts.get(id),e):null;
      g.font='10px system-ui';g.fillText(timbre?.mappingLabel||labels[id],3,i*rowHeight+12,scoreMargin-9);
      if(timbre){g.font='9px system-ui';g.fillStyle='#959f9d';g.fillText(timbre.functionLabel,3,i*rowHeight+25,scoreMargin-9)}
      g.strokeStyle='#323738';g.strokeRect(scoreMargin,i*rowHeight+1,w,rowHeight-2);
    });
    for(const e of events){
      const row=index.get(e.playerId||e.role);
      g.fillStyle=muted.has(e.role)?'#444':(desks[e.layer]?.color||colors[e.role]);
      g.fillRect(scoreMargin+e.beat/PERFORMANCE_BEATS*w,row*rowHeight+15-e.degree*.32,Math.max(1,e.duration/PERFORMANCE_BEATS*w),5);
    }
  }
  sx.drawImage(scorePaper,0,0);
}
function setAnalysisBusy(busy){
  analysisBusy=busy;
  $('analyze').disabled=busy||photoLoading;
  $('segment').disabled=busy||photoLoading;
  $('generationSpinner').hidden=!busy&&!photoLoading;
  document.body.classList.toggle('generating',busy||photoLoading);
  updateAvailability();
}

function beginPhotoLoad(){
  const revision=++photoRevision;
  photoLoading=true;
  stop();setAnalysisBusy(false);
  $('play').disabled=true;
  status('正在读取照片…');
  return revision;
}

async function loadPhoto(src, revision, scene){
  const nextImage=new Image();
  nextImage.src=src;
  try{await nextImage.decode()}catch{throw Error('无法读取照片，请选择有效的 JPG、PNG 或 WebP 文件。')}
  if(revision!==photoRevision)return false;
  const {naturalWidth:width,naturalHeight:height}=nextImage;
  if(scene.uploaded&&width*height>25_000_000)throw Error('照片最多支持 2500 万像素。');
  validateComponents(scene.components);

  image=nextImage;photoFile=scene.file??null;
  const backdrop=$('portraitTone');
  if(width<height)backdrop.getContext('2d').drawImage(image,0,0,backdrop.width,backdrop.height);
  else backdrop.getContext('2d').clearRect(0,0,backdrop.width,backdrop.height);
  sceneKey=scene.id??(scene.uploaded?'upload':'temple');
  if(!scene.uploaded || titleKey!==scene.workId){
    matchedStyle=null;
    manualStyle=null;
  }
  titleKey=scene.uploaded?scene.workId:'sample.'+sceneKey;
  sceneTitle=readName(titleKey);
  sceneCredit=scene.credit||'';
  showFocus=false;focusId=null;
  imageMetadata=scene.metadata??{};
  components=scene.components;source=scene.source;
  undoStack=[];editingId=null;drawing=false;points=[];cvPixels=null;
  $('undo').disabled=true;resetSeed();
  const scale=Math.min(1,2048/Math.max(width,height));
  cv.width=Math.max(1,Math.round(width*scale));cv.height=Math.max(1,Math.round(height*scale));
  cv.style.setProperty('--image-ratio',width/height);
  displayImage=image;
  if(scale<1){
    displayImage=document.createElement('canvas');
    displayImage.width=cv.width;displayImage.height=cv.height;
    displayImage.getContext('2d').drawImage(image,0,0,cv.width,cv.height);
  }
  $('building').value=scene.id??'';
  $('source').textContent=scene.description;
  $('credit').hidden=!scene.credit;
  if(scene.credit)$('credit').href=scene.credit;
  $('aiStatus').textContent=modelStatus;
  $('analyze').hidden=!scene.uploaded||Boolean(window.BUILDINGSCORE_STANDALONE);
  if(scene.style)selectStyle(scene.style);
  else if(scene.uploaded&&!window.BUILDINGSCORE_STANDALONE)selectStyle(manualStyle||matchedStyle?.key||'modern');
  else if(!scene.uploaded)selectStyle('china');
  photoLoading=false;setAnalysisBusy(false);refresh();
  return true;
}

function photoLoadFailed(revision,error){
  if(revision!==photoRevision)return;
  photoLoading=false;setAnalysisBusy(false);
  $('play').disabled=!audibleEvents.length;
  status(error.message);
}
// Silent rehearsal has its own monotonic transport, including on machines without an audio device.
let silentClock = false, silentStart = 0;
function playbackPosition() {
  const clock=silentClock?performance.now()/1000-silentStart:audio.currentTime-start;
  // Audio is scheduled with a short lead-in. Keep the frame at the seek point until it begins.
  return Math.max(offset,clock);
}
function status(message){
  $('statusText').textContent=message;
  $('listenStatus').textContent=message;
  $('listenStatus').hidden=analysisBusy||photoLoading||message.startsWith('已生成结构乐谱')||message.includes('秒演奏，点击播放');
}
function stop(reset=true){
  playTicket++;
  if(!reset&&playing)offset=Math.min(playbackLimit,playbackPosition());
  if(reset)offset=0;
  playing=false;
  for(const node of nodes){try{node.stop()}catch{}}
  nodes=[];
  master?.disconnect();
  scoreMix?.disconnect();
  master=null;scoreMix=null;
  $('play').textContent=offset>=playbackLimit?'▶ 重播':offset?'▶ 继续':'▶ 播放';
}

function selectAudibleEvents(){
  audibleEvents=events.filter(event=>!muted.has(event.role)&&event.velocity>0);
  ending=planPlaybackEnding(audibleEvents);
  playbackLimit=ending.end?Math.min(duration,ending.end*spb):duration;
  $('seek').max=String(Number(playbackLimit.toFixed(2)));
  $('play').disabled=photoLoading||!audibleEvents.length;
  updateAvailability();
  paintWave();
  paintPartPreview();
}

function refreshAudition(){
  stop();
  selectAudibleEvents();
  if(components.length)status(audibleEvents.length?'已生成结构乐谱，可播放或导出。':'请开启一个有音符的声部。');
  render();
}

function scoreForStyle(style){
  return composePerformance(components,{style,structural:$('structureMode').checked,
    density:Number($('density').value),lockScale:$('lockScale').checked});
}
function refresh(){
  stop();
  graph=structure(components);
  const hierarchy=new Map(graph.hierarchy?.map(part=>[part.id,part]));
  spb=60/Number($('bpm').value);
  duration=PERFORMANCE_BEATS*spb;
  events=scoreForStyle($('style').value);
  supportVoices.clear();
  for(const note of events){
    if(note.focus!=='support'||!note.arrangedVoice)continue;
    const voices=supportVoices.get(note.componentId)||new Map();
    if(!voices.has(note.arrangedVoice))voices.set(note.arrangedVoice,note);
    supportVoices.set(note.componentId,voices);
  }
  selectAudibleEvents();
  visualPhrases=buildVisualPhrases(events,spb);
  performanceTracks=buildPerformanceTracks(components,events.filter(e=>e.velocity>0));
  performanceGroups=buildPerformanceGroups(performanceTracks);
  shots=performanceShots(performanceTracks,imageMetadata.analysis?.subject?.bounds);
  $('parts').replaceChildren(...components.map(c=>{
    const row=document.createElement('div');row.className='part';
    const title=document.createElement('span');
    const partPath=hierarchy.get(c.id)?.path.slice(1).join(' / ')||c.id;
    title.textContent=partPath+' · '+labels[c.role]
      +(Number.isFinite(c.confidence)?' '+Math.round(c.confidence*100)+'%':'')
      +(c.reviewStatus==='reviewed'?' ✓':'');
    const role=document.createElement('select');
    role.setAttribute('aria-label','构件角色 '+c.id);
    for(const name of roles){
      const option=document.createElement('option');
      option.value=name;option.textContent=labels[name];option.selected=name===c.role;
      role.append(option);
    }
    role.onchange=()=>{
      if(photoLoading)return;
      checkpoint();c.reviewStatus='edited';c.role=role.value;
      if(!c.provenance?.backend?.startsWith('sam3'))c.path=defaultPath(c);
      source+='-edited';refresh();
    };
    const remove=document.createElement('button');remove.textContent='删除';
    remove.onclick=()=>{
      if(photoLoading)return;
      checkpoint();components=components.filter(x=>x!==c);refresh();
    };
    const edit=document.createElement('button');edit.textContent='重画';
    edit.onclick=()=>{
      if(photoLoading)return;
      stop();resetSeed();editingId=c.id;drawing=true;points=[];$('role').value=c.role;
      status('重新点击轮廓顶点，完成后替换此构件。');
    };
    const review=document.createElement('button');review.textContent='复核';
    review.onclick=()=>{
      if(photoLoading)return;
      checkpoint();c.reviewStatus='reviewed';refresh();
    };
    const choose=document.createElement('button');
    choose.textContent='配器';
    choose.onclick=()=>selectComponent(c.id,true);
    row.append(title,role,choose,edit,review,remove);return row;
  }));
  updateInspector();
  updateScene();
  const metrics=features(components);
  $('metrics').textContent=components.length+' 个构件 · '+events.length+' 个音符事件 · 节奏间距 '+(metrics.pulse.gaps.join(' / ')||'—');
  $('groups').replaceChildren(...graph.groups.map(group=>{
    const row=document.createElement('div');
    const regularity=group.regularity===null?'—':Math.round(group.regularity*100)+'% 等距性';
    row.textContent=labels[group.role]+' · '+group.ids.length+' 构件 · '
      +(group.repeated?'重复组':'普通组')+' · '+group.mirrorPairs.length+' 镜像对 · '+regularity;
    return row;
  }));
  if(!analysisBusy&&!photoLoading){
    status(audibleEvents.length?'已生成结构乐谱，可播放或导出。'
      :components.length?'请开启一个有音符的声部。':'当前照片暂无可播放构件。');
  }
  render();
}
async function demo(preset=false){
  const revision=beginPhotoLoad();
  try{
    const d=await (await fetch('./demo.json')).json();
    if(revision!==photoRevision)return;
    if(preset)applyDemoSettings();
    const loaded=await loadPhoto('./reference.png',revision,{
      components:d.components,metadata:{imageId:d.imageId,orientation:d.orientation},
      source:d.source,description:'天坛实景 · Charlie fong / Public domain · SAM 3 MLX 真实分割，尚未人工复核',
    });
    if(loaded&&preset)$('play').onclick();
  }catch(error){photoLoadFailed(revision,error)}
}
$('demo').onclick=()=>demo();
function applyDemoSettings(){
  selectStyle('china');$('structureMode').checked=true;$('lockScale').checked=false;
  $('camera').checked=true;$('continuousVisual').checked=true;$('silentPreview').checked=false;
  $('outline').checked=false;$('relations').checked=false;
  muted.clear();document.querySelectorAll('#tracks input').forEach(el=>el.checked=true);
  document.body.classList.add('art');$('artMode').textContent='退出沉浸';
}
$('demoPlay').onclick=()=>{stop();samples.clear();rootNotes.clear();demo(true).catch(e=>status(e.message))};
$('uploadPhoto').onclick=()=>$('photo').click();
$('photo').onchange=event=>{
  const file=event.target.files[0];
  event.target.value='';
  openPhoto(file);
};
async function openPhoto(file){
  if(!file||exportSession||$('release').open)return;
  if(!file.size||file.size>20*1024*1024){status('请选择一张 20 MB 以内的照片。');return}
  const revision=beginPhotoLoad(),url=URL.createObjectURL(file);
  try{
    const workId=await photoNameKey(file,revision);
    if(revision!==photoRevision)return;
    const loaded=await loadPhoto(url,revision,{
      file,workId,uploaded:true,components:[],source:'manual-upload',description:'用户上传的建筑照片',
    });
    if(!loaded)return;
    if(window.BUILDINGSCORE_STANDALONE)status('照片已载入。启动本地网页可自动识别，也可在此手工标注。');
    else recognizePhoto('auto');
  }catch(error){photoLoadFailed(revision,error)}
  finally{URL.revokeObjectURL(url)}
};
$('data').onchange=async event=>{
  const file=event.target.files[0],revision=photoRevision;
  event.target.value='';
  if(!file||photoLoading)return;
  try{
    const d=JSON.parse(await file.text());
    if(revision!==photoRevision)return;
    validateComponents(d.components);
    if(d.imageWidth&&d.imageHeight&&(d.imageWidth!==image.naturalWidth||d.imageHeight!==image.naturalHeight))throw Error('JSON 尺寸与当前照片不匹配');
    checkpoint();
    components=d.components;imageMetadata={imageId:d.imageId,orientation:d.orientation,analysis:d.analysis};
    source=d.source||'imported';
    if(typeof d.workTitle==='string'&&cleanName(d.workTitle))saveName(d.workTitle);
    $('source').textContent='已导入构件，请核对照片与轮廓。';refresh();
  }catch(error){if(revision===photoRevision)status('导入失败：'+error.message)}
};
$('draw').onclick=()=>{editingId=null;stop();resetSeed();drawing=true;points=[];status('点击照片上的多边形顶点。')};$('cancel').onclick=()=>{editingId=null;drawing=false;points=[];render()};cv.onclick=e=>{let r=cv.getBoundingClientRect(),p=[Math.max(0,Math.min(.99999,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(.99999,(e.clientY-r.top)/r.height))];if(seedMode){seedClick(p);return}if(!drawing){pickAt(p);return}points.push(p);render()};$('save').onclick=()=>{if(points.length<3){status('至少需要三个顶点');return}let c={id:editingId||'part_'+Date.now(),role:$('role').value,polygon:points,reviewStatus:'edited',provenance:{backend:'manual-polygon'}};c.path=defaultPath(c);try{validateComponents([...components.filter(x=>x.id!==editingId),c])}catch(e){status(e.message);return}const old=components.find(item=>item.id===editingId);
if(old){c.mix=old.mix;c.semanticLabel=old.semanticLabel;c.label=old.label}
checkpoint();components=components.filter(x=>x.id!==editingId);components.push(c);editingId=null;points=[];drawing=false;refresh()};
function download(data,name){let u=URL.createObjectURL(new Blob([JSON.stringify({...data,workTitle:currentTitle()},null,2)],{type:'application/json'})),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}$('export').onclick=()=>download({schemaVersion:2,...imageMetadata,source,imageWidth:image.naturalWidth,imageHeight:image.naturalHeight,components,hierarchy:componentHierarchy(components)},'building.json');$('events').onclick=()=>download({bpm:Number($('bpm').value),density:Number($('density').value),beats:PERFORMANCE_BEATS,form:'continuous',style:$('style').value,lockScale:$('lockScale').checked,events:events.map(e=>({...e,timbre:actualTimbre(components.find(c=>c.id===e.componentId),e),midi:midi(e,profiles[$('style').value],$('lockScale').checked)}))},'score.json');$('graph').onclick=()=>download(graph,'structure.json');$('structureMode').onchange=refresh;$('artMode').onclick=()=>{document.body.classList.toggle('art');$('artMode').textContent=document.body.classList.contains('art')?'退出沉浸':'沉浸模式'};
function scheduleClosingGain(param,event,time,length,level,attack){
  const release=event.releaseBeats*spb;
  // Seeking into the tail starts at its remaining level instead of striking again at full volume.
  const peak=level*Math.min(1,length/release)**2;
  const end=time+length;
  const fadeStart=Math.max(time+attack,end-release);
  param.setValueAtTime(0,time);
  param.linearRampToValueAtTime(peak,time+attack);
  param.setValueAtTime(peak,fadeStart);
  for(const part of [1/3,2/3,1]){
    param.linearRampToValueAtTime(peak*(1-part)**2,fadeStart+(end-fadeStart)*part);
  }
}

function startScoreMix(){
  scoreMix=audio.createGain();
  scoreMix.connect(master);
  const from=Math.max(ending.fadeStart,offset/spb);
  const remaining=ending.end-from;
  if(remaining<=1e-8)return;
  const curve=Float32Array.from({length:33},(_,i)=>endingLevel(from+remaining*i/32,ending));
  scoreMix.gain.value=curve[0];
  scoreMix.gain.setValueCurveAtTime(curve,start+from*spb,remaining*spb);
}

// Transient, partials and envelopes for original synthesized approximations.
// [waveform, attack (s), sustain, partial ratio, partial level, pitch drift (cents)].
const voiceModels={
  electricBass:['triangle',.009,.37,2,.32,-3], funkGuitar:['triangle',.003,.045,3,.32,3],
  subBass:['sine',.018,.73,2,.21,-2], guzheng:['triangle',.006,.10,4.012,.29,-9],
  softBass:['sine',.023,.58,2,.28,-4], tapeKeys:['sine',.018,.28,2.003,.24,10],
  piano:['triangle',.005,.12,2.005,.26,-2], feltPiano:['sine',.011,.19,2.001,.30,2],
  deepPad:['sine',.39,.91,1.498,.23,3], cloudPad:['triangle',.5,.87,2.004,.21,6],
  glassKeys:['sine',.16,.61,3.008,.16,4], airKeys:['sine',.32,.83,1.999,.18,-5],
  dizi:['triangle',.032,.73,3,.20,6], erhu:['sawtooth',.07,.82,2,.24,11],
  pipa:['triangle',.004,.06,5,.31,-5], yangqin:['sine',.003,.13,3.99,.39,2],
  xiao:['sine',.092,.78,2,.13,5], sheng:['triangle',.045,.90,2,.36,2],
  zhong:['sine',.006,.19,2.76,.42,0], qing:['sine',.002,.045,3.89,.48,0],
  ocarina:['sine',.038,.72,2,.07,7], logdrum:['sine',.003,.016,2.32,.41,0],
  mallet:['sine',.003,.046,3.02,.27,0], marimba:['sine',.005,.11,4.01,.23,-3],
  cello:['sawtooth',.09,.87,2,.27,4], viola:['triangle',.067,.9,3,.24,6],
  violin:['sawtooth',.053,.79,3,.21,9], pizz:['triangle',.008,.08,2,.24,2],
  tanpura:['triangle',.048,.71,1.5,.32,6], tabla:['sine',.004,.055,2.03,.38,0],
  sitar:['sawtooth',.008,.16,2.006,.30,-14], bansuri:['sine',.049,.81,3,.18,9],
  sax:['sawtooth',.034,.78,2,.31,-9], epiano:['sine',.009,.32,3.01,.25,-2],
  bassPizz:['triangle',.012,.19,2,.31,-4], vibes:['sine',.005,.47,4.03,.28,5],
  oud:['triangle',.005,.12,2,.29,-6], qanun:['triangle',.003,.095,4.03,.28,3],
  organ:['sine',.026,.91,2,.41,0], flute:['sine',.042,.74,3,.15,-4],
  strings:['sawtooth',.074,.81,2,.24,5], reed:['triangle',.046,.78,3,.27,7]
};
// A short pitch sweep and filtered noise make a kick, rim and hat.
// The same onset drives the stroke, audition and real-time recording.
let drumNoise=null;
function electronicHit(e,t,d,voice,output,scheduled){
  const soft=voice==='dustKit',position=Math.floor((e.beat%4)*2+.08);
  const hat=position%2===1,rim=!hat&&position%4===2;
  const length=Math.min(d,hat?.084:rim?.155:.27);
  const peak=e.velocity*(hat?.045:rim?.118:.20);
  if(length<.004||e.elapsed>=length||peak<=0)return;
  const gain=audio.createGain();
  gain.gain.setValueAtTime(.00001,t);
  gain.gain.linearRampToValueAtTime(peak,t+Math.min(.003,length*.15));
  gain.gain.exponentialRampToValueAtTime(.00001,t+length);
  gain.connect(output);
  if(!hat){
    const tone=audio.createOscillator(),pitch=rim?192:soft?51:60;
    tone.frequency.setValueAtTime(pitch*(rim?1.44:2.8),t);
    tone.frequency.exponentialRampToValueAtTime(pitch,t+length*.32);
    tone.connect(gain);tone.start(t);tone.stop(t+length);scheduled.push(tone);
  }
  if(rim||hat){
    if(!drumNoise||drumNoise.sampleRate!==audio.sampleRate){
      drumNoise=audio.createBuffer(1,Math.round(.2*audio.sampleRate),audio.sampleRate);
      const channel=drumNoise.getChannelData(0);
      let state=127;
      for(let i=0;i<channel.length;i++){
        state=(1664525*state+1013904223)>>>0;channel[i]=state/2147483648-1;
      }
    }
    const noise=audio.createBufferSource(),band=audio.createBiquadFilter();
    noise.buffer=drumNoise;
    band.type=hat?'highpass':'bandpass';
    band.frequency.value=hat?(soft?4800:7200):(soft?1250:2200);
    band.Q.value=.62;
    noise.connect(band).connect(gain);noise.start(t);noise.stop(t+length);scheduled.push(noise);
  }
}
function ensembleSound(e,t,d,hz,voice,output,scheduled) {
  if(voice==='beatKit'||voice==='dustKit')return electronicHit(e,t,d,voice,output,scheduled);
  const model=voiceModels[voice];
  const atmospheric=['deepPad','cloudPad','glassKeys','airKeys'].includes(voice);
  const drum=voice==='logdrum'||voice==='tabla';
  const layer=e.layer;
  const level=e.velocity*({foundation:.14,pedal:.105,echo:.12,lead:.12,counter:.15,rhythm:.13})[layer];
  const gain=audio.createGain(), filter=audio.createBiquadFilter();
  const reed=model?model[0]==='sawtooth':['sawtooth','square'].includes(voice);
  const plucked=['pluck','oud','qanun','wood'].includes(voice), bell=voice==='bell';
  const bowed=['strings','organ','flute','reed'].includes(voice);
  const attack=Math.min(d*.18,model?model[1]:plucked||bell?.006:bowed?.055:({foundation:.026,pedal:.095,echo:.025,lead:.052,counter:.013,rhythm:.004})[layer]);
  const release=atmospheric?Math.min(d*.46,.93):Math.min(d*.28,.09);
  const ringing=model?model[2]<.55:plucked||bell||(!bowed&&['rhythm','counter','echo'].includes(layer));
  if(e.releaseBeats){
    scheduleClosingGain(gain.gain,e,t,d,level,attack);
  }else{
    gain.gain.setValueAtTime(.00001,t);
    gain.gain.linearRampToValueAtTime(level,t+attack);
    if(ringing)gain.gain.exponentialRampToValueAtTime(level*(model?.[2]??(layer==='rhythm'?.035:.34)),t+d-release);
    else gain.gain.linearRampToValueAtTime(level*(model?.[2]??.82),t+d-release);
    gain.gain.linearRampToValueAtTime(0,t+d);
  }
  filter.type='lowpass';
  const ceiling=voice==='tapeKeys'||voice==='softBass'?2100:atmospheric?4200:8500;
  filter.frequency.setValueAtTime(Math.min(ceiling,hz*(reed?6:9)*(.72+e.brightness*.75)),t);
  filter.frequency.exponentialRampToValueAtTime(Math.min(ceiling*.88,hz*(ringing?2.6:4.2)*(.76+e.brightness*.6)),t+d);
  filter.Q.value=.65;
  const pan=audio.createStereoPanner();
  const seat={foundation:0,pedal:-.04,echo:.08,lead:-.04,counter:.07,rhythm:-.06}[layer];
  pan.pan.value=Math.max(-.7,Math.min(.7,seat+(e.geometry.x-.5)*.7));
  filter.connect(gain).connect(pan).connect(output);
  function partial(wave,ratio,amplitude) {
    const o=audio.createOscillator(), mix=audio.createGain();
    o.type=wave;mix.gain.value=amplitude;
    const frequency=hz*ratio;
    if(frequency>audio.sampleRate*.48)return;
    o.frequency.setValueAtTime(frequency*(drum?1.55:1),t);
    if(drum)o.frequency.exponentialRampToValueAtTime(frequency, t+Math.min(.065,d*.4));
    else if(model?.[5]){
      o.detune.setValueAtTime(-model[5],t);
      o.detune.linearRampToValueAtTime(model[5]*.35,t+Math.min(.12,d*.45));
      o.detune.linearRampToValueAtTime(0,t+d);
    }
    o.connect(mix).connect(filter);o.start(t);o.stop(t+d);scheduled.push(o);
  }
  if(model){
    partial(model[0],1,reed?.63:.84);
    partial('sine',model[3],model[4]);
    if(atmospheric)partial('sine',1.004,.24);
    if(voice==='tapeKeys')partial('sine',.994,.19);
    return;
  }
  const wave=reed?'sawtooth':['pluck','triangle','oud','qanun'].includes(voice)?'triangle':'sine';
  partial(wave,1,reed?.65:.88);
  const ratio=voice==='wood'?4.2:bell?2.76:plucked?3:layer==='rhythm'?3.72:layer==='counter'?3:2;
  partial('sine',ratio,layer==='foundation'?.44:layer==='lead'?.18:.33);
}
function sound(e,profile,{style=$('style').value,origin=start,output=scoreMix,scheduled=nodes}={}){
  const t=origin+e.beat*spb,d=e.duration*spb;
  const component=components.find(c=>c.id===e.componentId);
  const voice=eventTimbre(component,e,style).voice;
  const pitch=midi(e,profile,$('lockScale').checked),hz=440*2**((pitch-69)/12);
  const sample=samples.get(e.role);
  if(sample){
    const node=audio.createBufferSource(),gain=audio.createGain();
    const held=Boolean(e.releaseBeats)||['lead','foundation','pedal'].includes(e.layer);
    node.buffer=sample;
    node.playbackRate.value=2**((pitch-(rootNotes.get(e.role)??60))/12);
    node.loop=held;
    let skip=(e.elapsed||0)*node.playbackRate.value;
    if(held)skip%=sample.duration;
    const length=held?d:Math.min(d,(sample.duration-skip)/node.playbackRate.value);
    if(length<=0)return;
    const attack=Math.min(.01,length/4);
    if(e.releaseBeats){
      scheduleClosingGain(gain.gain,e,t,d,e.velocity*.3,attack);
    }else{
      gain.gain.setValueAtTime(.0001,t);
      gain.gain.linearRampToValueAtTime(e.velocity*.3,t+attack);
      if(held)gain.gain.setValueAtTime(e.velocity*.26,t+length-Math.min(.09,length/3));
      gain.gain.linearRampToValueAtTime(0,t+length);
    }
    node.connect(gain).connect(output);
    node.start(t,skip);node.stop(t+length);scheduled.push(node);
    return;
  }
  if(e.layer||profile.parts){
    const part=e.layer?e:{...e,layer:partLayer(e),brightness:.5,geometry:{x:component.polygon[0][0]}};
    ensembleSound(part,t,d,hz,voice,output,scheduled);return;
  }
  const sampled=styleSamples[style]?.[e.role],kind=componentTimbre(component,style).kind;
  const sampleKind=({china:{detail:'detail'},arab:{bass:'base'},europe:{pulse:'window',melody:'roof'}}[style]?.[e.role]);
  if(!Object.hasOwn(instruments[style],component.mix?.voice)&&sampleBuffers.has(sampled)&&sampleKind===kind){playSample(e,sampled,t,d,profile,output,scheduled);return}
  const o=audio.createOscillator(),g=audio.createGain();
  o.type=({wood:'triangle',pluck:'triangle',flute:'sine',bell:'sine',organ:'sine',strings:'triangle',oud:'triangle',reed:'sawtooth',qanun:'triangle'})[voice]||voice;
  o.frequency.setValueAtTime(hz,t);
  g.gain.setValueAtTime(0,t);
  g.gain.linearRampToValueAtTime(e.velocity*.09,t+.012);
  g.gain.exponentialRampToValueAtTime(.001,t+Math.max(.03,d*(['pluck','bell','oud','qanun'].includes(voice)?.5:.98)));
  o.connect(g).connect(output);o.start(t);o.stop(t+d+.04);scheduled.push(o);
  if(['bell','organ','strings','flute','oud','reed','qanun'].includes(voice)){
    const harmonic=audio.createOscillator(),gain=audio.createGain();
    harmonic.type='sine';harmonic.frequency.value=hz*(voice==='bell'?2.76:voice==='oud'?3:voice==='qanun'?4:2);
    gain.gain.setValueAtTime(.0001,t);
    gain.gain.linearRampToValueAtTime(.015,t+.012);
    gain.gain.exponentialRampToValueAtTime(.0001,t+d);
    harmonic.connect(gain).connect(output);
    harmonic.start(t);harmonic.stop(t+d+.04);scheduled.push(harmonic);
  }
}
$('play').onclick=async()=>{
  if(playing){stop(false);render();return}
  if(photoLoading||!audibleEvents.length){status('没有可播放的构件');return}
  if(offset>=playbackLimit)offset=0;
  try{
    const ticket=++playTicket;
    audio??=new (window.AudioContext||window.webkitAudioContext)();
    await audio.resume();
    await loadStyleSamples($('style').value);
    if(ticket!==playTicket)return;
    master=audio.createGain();
    master.gain.value=$('silentPreview').checked&&!exportSession?0:.75;
    const limiter=audio.createDynamicsCompressor();
    limiter.threshold.value=-12;
    limiter.knee.value=12;
    limiter.ratio.value=8;
    master.connect(limiter);
    if(exportSession)limiter.connect(exportSession.audioOut);
    else limiter.connect(audio.destination);
    start=audio.currentTime+.12-offset;
    startScoreMix();
    const profile=profiles[$('style').value];
    for(const event of audibleEvents){
      if(event.beat+event.duration<=offset/spb)continue;
      const elapsed=Math.max(0,offset/spb-event.beat);
      sound({...event,beat:event.beat+elapsed,duration:event.duration-elapsed,elapsed:elapsed*spb},profile);
    }
    silentClock=$('silentPreview').checked&&!exportSession;
    silentStart=performance.now()/1000+.12-offset;
    playing=true;
    $('play').textContent='Ⅱ 暂停';
  }catch(error){
    stop(false);
    status(error.message);
  }
};
$('stop').onclick=()=>{stop();render()};
$('seek').oninput=()=>{stop(false);offset=Number($('seek').value);render()};
function changeStyle(key,manual=true){
  if(manual&&sceneKey==='upload')manualStyle=key===matchedStyle?.key?null:key;
  const resume=playing;
  stop(false);
  const at=offset;
  selectStyle(key);
  refresh();
  positionAt(at);
  if(resume&&audibleEvents.length&&offset<playbackLimit)$('play').click();
}
for(const name of ['style','instrumentation'])$(name).onchange=()=>changeStyle($(name).value);
$('lockScale').onchange=()=>changeStyle($('style').value,false);
for(let r of roles){let l=document.createElement('label'),c=document.createElement('input');c.type='checkbox';c.checked=true;c.onchange=()=>{c.checked?muted.delete(r):muted.add(r);refreshAudition()};l.append(c,labels[r]);let solo=document.createElement('button');solo.textContent=labels[r]+'独奏';solo.onclick=()=>{muted=new Set(roles.filter(x=>x!==r));document.querySelectorAll('#tracks input').forEach((el,i)=>el.checked=roles[i]===r);refreshAudition()};$('tracks').append(l,solo);let b=document.createElement('button'),f=document.createElement('input');f.type='file';f.accept='audio/*';b.textContent=labels[r]+'音源';b.onclick=()=>f.click();f.onchange=async()=>{try{stop();audio??=new (window.AudioContext||window.webkitAudioContext)();samples.set(r,await audio.decodeAudioData(await f.files[0].arrayBuffer()));b.textContent=labels[r]+' ✓';status('已加载 '+f.files[0].name)}catch(e){status('音源加载失败：'+e.message)}};let root=document.createElement('input');root.type='number';root.min=0;root.max=127;root.value=60;root.style.width='55px';root.setAttribute('aria-label',labels[r]+'采样根音');root.onchange=()=>{rootNotes.set(r,Math.max(0,Math.min(127,Number(root.value)||60)));stop()};let wrap=document.createElement('div');wrap.append(b,f,root);$('samples').append(wrap)}
function poly(p,close=false){if(!p.length)return;ctx.beginPath();p.forEach((a,i)=>i?ctx.lineTo(a[0]*cv.width,a[1]*cv.height):ctx.moveTo(a[0]*cv.width,a[1]*cv.height));if(close)ctx.closePath()}
function along(p,t){let lens=p.slice(1).map((b,i)=>Math.hypot(b[0]-p[i][0],b[1]-p[i][1])),sum=lens.reduce((a,b)=>a+b,0),v=sum*Math.max(0,Math.min(1,t));for(let i=0;i<lens.length;i++){if(v<=lens[i]||i===lens.length-1){let q=lens[i]?v/lens[i]:0;return p[i].map((a,j)=>a+(p[i+1][j]-a)*q)}v-=lens[i]}return p[0]}
$('camera').checked=!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
if(new URLSearchParams(location.search).get('mode')==='performance')applyDemoSettings();
function render(proofTime,fixedFrame=false){
  const proof=Number.isFinite(proofTime);
  let elapsed=proof?proofTime:playing?playbackPosition():offset;
  if(!proof&&elapsed>=playbackLimit){
    if(playing)stop(false);
    offset=playbackLimit;elapsed=playbackLimit;
  }
  const beat=elapsed/spb,showPerformance=proof||playing||offset>0;
  if(!proof)$('act').textContent=photoLoading?'读取照片':analysisBusy&&!events.length?'识别中'
    :elapsed>=playbackLimit?'演奏结束':playing?'演奏中':offset?'已暂停':'准备演奏';
  ctx.clearRect(0,0,cv.width,cv.height);
  ctx.save();
  // A user-selected crop stays in photo coordinates throughout the performance.
  const frameBounds=fixedFrame||exportSession?.fixedFrame;
  const camera=frameBounds?{zoom:1,x:0,y:0,frameBounds}:currentCamera(beat,showPerformance);
  ctx.scale(camera.zoom,camera.zoom);
  ctx.translate(-camera.x*cv.width,-camera.y*cv.height);
  if(displayImage)ctx.drawImage(displayImage,0,0,cv.width,cv.height);
  const scale=Math.max(.65,cv.width/500);
  if(!proof&&!exportSession&&$('relations').checked){
    ctx.save();ctx.strokeStyle='#f1c980';ctx.setLineDash([4*scale,4*scale]);
    poly([[graph.axis,0],[graph.axis,1]]);ctx.stroke();
    const nodes=new Map(graph.nodes.map(node=>[node.id,node]));
    for(const link of graph.links){
      const a=nodes.get(link.from),b=nodes.get(link.to);
      ctx.strokeStyle=link.type==='mirror'?'#f1c980':'#86d5c3';
      poly([[a.x,a.y],[b.x,b.y]]);ctx.stroke();
    }
    ctx.restore();
  }
  const tail=endingLevel(beat,ending);
  if($('continuousVisual').checked){
    if(showPerformance&&tail>0)drawContinuous(elapsed,camera,tail);
  }else{
    const active=playing||proof?audibleEvents.filter(e=>e.beat<=beat&&beat<e.beat+e.duration):[];
    drawLegacy(active,activeLead(events,beat,muted),beat,scale,tail);
  }
  if(showFocus&&!proof&&!exportSession&&!playing&&!drawing&&!seedMode&&!document.body.classList.contains('listening')){
    const part=components.find(c=>c.id===focusId);
    if(part){
      ctx.save();poly(part.polygon,true);ctx.fillStyle='rgba(237,196,117,.22)';ctx.fill();
      ctx.strokeStyle='#ffde9e';ctx.lineWidth=2*scale;ctx.stroke();ctx.restore();
    }
  }
  if(!proof&&!exportSession)drawSeedOverlay();
  if(points.length&&!proof&&!exportSession){
    poly(points);ctx.strokeStyle='#8de3db';ctx.lineWidth=2*scale;ctx.stroke();
    for(const p of points){
      ctx.fillStyle='#8de3db';ctx.fillRect(p[0]*cv.width-2,p[1]*cv.height-2,4,4);
    }
  }
  ctx.restore();
  if(proof)return;
  tickPlayer(elapsed);
  sx.clearRect(0,0,sc.width,sc.height);
  const width=sc.width-scoreMargin-5;
  drawPartScore(width);
  if(playing){
    sx.fillStyle='#fff';sx.fillRect(scoreMargin+beat/PERFORMANCE_BEATS*width,0,2,sc.height);
  }
  if(document.activeElement!==$('seek'))$('seek').value=Math.max(0,elapsed);
  $('time').textContent=Math.max(0,elapsed).toFixed(1)+' / '+playbackLimit.toFixed(1)+' s';
}
function frame(now){
  if(proofFrame)proofFrame(now||performance.now());else render();
  requestAnimationFrame(frame);
}
const initialSample=query.get('sample')||(ordinary?'temple':'');
if(window.BUILDINGSCORE_STANDALONE||!initialSample)demo();

function analysisStatus(message){
  $('aiStatus').textContent=message;
  status(message);
}

function analysisProblem(response,result){
  const code=response.status;
  if(typeof result?.error==='string'&&result.error.trim())return result.error;
  if(code===413)return '文件过大，请导出较小的 JPG 或 PNG 后重新上传。';
  if(code===415)return '请选择静态 JPG、PNG 或 WebP 照片。动图请先导出单帧。';
  if(code===429||code===409)return '识别任务较多，请稍后再试。';
  if(code===401||code===403)return '网站未能接收照片，请在浏览器重新打开原链接再试。';
  if(code===404||code===405)return '当前地址没有识别接口，请从 BuildingScore 启动页或分享链接打开。';
  if(code===503)return '识别电脑暂时离线，请稍后重试。';
  if(code>=500)return '识别连接暂时中断，请稍后重试（'+code+'）。';
  return '没有收到完整的识别结果，请刷新页面后重新上传。';
}

async function analysisReply(endpoint,file,isCurrent,localJob){
  // Only repeat a read, never the photo upload. Retrying a POST could enqueue
  // the same picture twice, or replace a newer selection.
  const headers={'Content-Type':'application/octet-stream'};
  if(localJob)headers['X-BuildingScore-Job']=localJob;
  let response,result;
  try{
    response=await fetch(endpoint,{method:'POST',body:file,headers});
    result=await response.json().catch(()=>null);
    if(response.status!==202){
      if(!localJob||result?.error||result?.building||![200,502,504].includes(response.status)){
        return {response,result};
      }
    }
  }catch(error){
    if(!localJob||!(error instanceof TypeError))throw error;
  }
  const jobId=response?.status===202?result?.jobId:localJob;
  if(!/^\d{13}-[a-f0-9-]{36}$/.test(jobId||'')){
    throw Error('识别服务未返回有效任务，请重试。');
  }
  const deadline=Date.now()+(localJob?660_000:215_000);
  let failures=0;
  while(isCurrent()){
    if(Date.now()>deadline)throw Error('识别等待超时，请重试。');
    await new Promise(resolve=>setTimeout(resolve,failures?800*2**failures:850));
    if(!isCurrent())break;
    try{
      response=await fetch('/api/jobs/'+encodeURIComponent(jobId),{
        headers:localJob?{'X-BuildingScore-Job':localJob}:{},
        cache:'no-store',signal:globalThis.AbortSignal?.timeout?.(15_000)
      });
      result=await response.json().catch(()=>null);
      if(response.status===202&&result?.jobId===jobId){
        if(failures&&isCurrent())analysisStatus('连接已恢复，正在等待识别结果…');
        failures=0;
        continue;
      }
      if(result?.building||result?.error||![200,202,408,429,500,502,503,504].includes(response.status)){
        return {response,result};
      }
    }catch(error){
      if(!(error instanceof TypeError)&&!['AbortError','TimeoutError'].includes(error?.name))throw error;
      response=null;
    }
    if(!isCurrent())break;
    if(++failures>3)throw Error(response?analysisProblem(response,result):'获取识别结果时连接中断，请检查网络后重试。');
    analysisStatus('连接不稳定，正在重新获取识别结果（'+failures+'/3）…');
  }
  return {response,result};
}

async function recognizePhoto(mode){
  if(window.BUILDINGSCORE_STANDALONE){
    analysisStatus('此为离线预览。可在本地网页使用自动识别，或在此手工标注。');
    return;
  }
  if(photoLoading||!photoFile){analysisStatus('请先上传一张建筑照片。');return}
  let endpoint='/api/analyze';
  if(mode==='manual'){
    const prompts=$('prompts').value.split(',').map(prompt=>prompt.trim()).filter(Boolean);
    const threshold=Number($('threshold').value);
    if(!prompts.length||prompts.length>12||!Number.isFinite(threshold)||threshold<.05||threshold>.95){
      analysisStatus('请输入 1–12 个构件提示词，置信度阈值设为 0.05–0.95。');
      return;
    }
    endpoint='/api/segment?'+new URLSearchParams({prompts:prompts.join(','),threshold});
  }

  const revision=photoRevision,edit=componentRevision,file=photoFile,ticket=++analysisTicket;
  const isCurrent=()=>revision===photoRevision&&ticket===analysisTicket;
  const previous=analysisRequest;
  const progress='正在生成音乐… 正在识别建筑整体和构件细节';
  setAnalysisBusy(true);
  analysisStatus(previous?'正在生成音乐… 等待上一张识别完成':progress);
  const running=(async()=>{
    try{
      await previous;
      if(!isCurrent())return;
      if(edit!==componentRevision){analysisStatus('已保留当前构件修改。');return}
      analysisStatus(progress);
      const localJob=recoverResults&&globalThis.crypto?.randomUUID?Date.now()+'-'+crypto.randomUUID():null;
      const {response,result}=await analysisReply(endpoint,file,isCurrent,localJob);
      if(isCurrent() && result?.reference?.exact && !catalog.length)await catalogReady;
      if(!isCurrent())return;
      if(response.status===503){showService(false);scheduleServiceCheck(5000);}
      if(edit!==componentRevision){analysisStatus('已保留当前构件修改。');return}
      if(!response.ok||!result?.building)throw Error(analysisProblem(response,result));
      showService(true);
      const d=result.building;
      validateComponents(d.components);
      if(d.imageWidth!==image.naturalWidth||d.imageHeight!==image.naturalHeight)throw Error('识别结果与照片方向或尺寸不一致，请换一张照片重试。');
      if(!d.components.length){
        analysisStatus('未识别到可演奏构件。可换一张主体清楚的建筑照片，或进入编辑区补充标注。');
        return;
      }
      analysisStatus('正在生成音乐… 正在编排构件声部');
      checkpoint();
      drawing=false;editingId=null;points=[];resetSeed();
      components=d.components;
      imageMetadata={imageId:d.imageId,orientation:d.orientation,analysis:d.analysis};
      if(sceneKey==='upload'){
        // Apply only inside the successful, current request, before the score is built.
        matchedStyle=matchUploadedPhoto(components,structure(components),result.reference,titleKey,catalog);
        selectStyle(manualStyle||matchedStyle.key);
      }
      const backend=d.analysis?.backend||d.components[0].provenance?.backend;
      const engine=backendNames[backend]||'AI';
      source=d.source;$('source').textContent='用户照片 · '+engine+' 构件识别 · 待复核';
      refresh();
      const names=[...new Set(components.map(c=>componentDetail(c).name))];
      const examples=names.slice(0,4).join('、')+(names.length>4?'等':'');
      const sparse=components.length<3||(backend==='grounding-dino-sam2'&&components.length<6);
      const message=!audibleEvents.length?'已生成乐谱，请开启一个有音符的声部。':sparse
        ? `识别到 ${components.length} 个构件，可播放试听。若想补充细节，可裁近建筑后重传，或在专业版补充。`
        : `识别到 ${components.length} 个构件（${examples}），已生成 ${Number(playbackLimit.toFixed(1))} 秒演奏，点击播放。`;
      analysisStatus(message);
    }catch(error){
      if(isCurrent())scheduleServiceCheck(5000);
      if(isCurrent())analysisStatus('识别未完成。'+(error instanceof TypeError?'识别连接中断，请重试。':error.message));
    }finally{
      if(isCurrent())setAnalysisBusy(false);
    }
  })();
  analysisRequest=running;
  await running;
  if(analysisRequest===running)analysisRequest=null;
}

$('analyze').onclick=()=>recognizePhoto('auto');
$('segment').onclick=()=>recognizePhoto('manual');

function resetSeed(){seedMode=0;roiPoints=[];seedPoint=null;candidate=null;$('seedAccept').disabled=true;$('seedStatus').textContent='未开始 · 非 AI 语义识别'}
$('seedStart').onclick=()=>{if(!image.naturalWidth)return;stop();drawing=false;points=[];resetSeed();seedMode=1;$('seedStatus').textContent='点击限定区域的左上和右下角（或任意两个对角）。'};
$('seedCancel').onclick=resetSeed;
function seedClick(p){if(seedMode===1){roiPoints.push(p);if(roiPoints.length===2){if(Math.abs(roiPoints[0][0]-p[0])<.02||Math.abs(roiPoints[0][1]-p[1])<.02){roiPoints=[];$('seedStatus').textContent='框选太小，请重新选择两个角。';return}seedMode=2;$('seedStatus').textContent='点击框内构件的代表性颜色区域。'}}else{seedPoint=p;computeSeed()}}
function computeSeed(){if(!seedPoint||roiPoints.length!==2)return;try{if(!cvPixels){let tmp=document.createElement('canvas');let ratio=Math.min(1,640/Math.max(image.naturalWidth,image.naturalHeight));tmp.width=Math.max(1,Math.round(image.naturalWidth*ratio));tmp.height=Math.max(1,Math.round(image.naturalHeight*ratio));let c=tmp.getContext('2d',{willReadFrequently:true});c.drawImage(image,0,0,tmp.width,tmp.height);cvPixels=c.getImageData(0,0,tmp.width,tmp.height)}let w=cvPixels.width,h=cvPixels.height,[a,b]=roiPoints;let roi=[Math.min(a[0],b[0])*w,Math.min(a[1],b[1])*h,Math.max(a[0],b[0])*w,Math.max(a[1],b[1])*h];candidate=seedSegment(cvPixels.data,w,h,[Math.floor(seedPoint[0]*w),Math.floor(seedPoint[1]*h)],roi,Number($('tolerance').value));let c={id:'candidate',role:$('role').value,polygon:candidate.polygon};validateComponents([c]);$('seedAccept').disabled=false;$('seedStatus').textContent=`候选掩膜 · ${Math.round(candidate.coverage*100)}% 框内像素 · ${candidate.polygon.length} 轮廓点（请人工复核）`;if(candidate.coverage>.95)$('seedStatus').textContent+=' · 警告：几乎填满选区';}catch(e){candidate=null;$('seedAccept').disabled=true;$('seedStatus').textContent=e.message}}
$('tolerance').oninput=()=>{$('tolValue').textContent=$('tolerance').value;computeSeed()};
$('seedAccept').onclick=()=>{if(!candidate)return;let c={id:'cv_'+Date.now(),role:$('role').value,label:'local-cv-reviewed',polygon:candidate.polygon};c.path=defaultPath(c);try{validateComponents([...components,c]);checkpoint();c.reviewStatus='reviewed';c.provenance={backend:'region-growing',neural:false};components.push(c);source+='-local-cv';$('source').textContent='已加入人工确认的像素分割构件';resetSeed();refresh()}catch(e){$('seedStatus').textContent=e.message}};
function drawSeedOverlay(){if(!seedMode)return;ctx.save();ctx.strokeStyle='#a0e7d5';ctx.lineWidth=Math.max(1,cv.width/450);ctx.setLineDash([4,3]);if(roiPoints.length===2){let [a,b]=roiPoints;ctx.strokeRect(a[0]*cv.width,a[1]*cv.height,(b[0]-a[0])*cv.width,(b[1]-a[1])*cv.height)}else if(roiPoints.length===1){let [a]=roiPoints;ctx.strokeRect(a[0]*cv.width-3,a[1]*cv.height-3,6,6)}ctx.setLineDash([]);if(candidate){poly(candidate.polygon,true);ctx.fillStyle='#52d7b94a';ctx.fill();ctx.strokeStyle='#9af6e1';ctx.stroke()}if(seedPoint){ctx.beginPath();ctx.arc(seedPoint[0]*cv.width,seedPoint[1]*cv.height,3,0,2*Math.PI);ctx.fillStyle='#fff';ctx.fill()}ctx.restore()}

function checkpoint(){
  componentRevision++;
  undoStack.push(structuredClone({components,source,imageMetadata,description:$('source').textContent}));
  if(undoStack.length>30)undoStack.shift();
  $('undo').disabled=false;
}
$('undo').onclick=()=>{
  const state=undoStack.pop();
  if(state){
    componentRevision++;
    ({components,source,imageMetadata}=state);
    $('source').textContent=state.description;
    refresh();
  }
  $('undo').disabled=!undoStack.length;
};
const styleSamples={china:{detail:'gong'},arab:{bass:'frame'},europe:{pulse:'harp',melody:'recorder'}};
async function loadStyleSamples(style){
  if(window.BUILDINGSCORE_STANDALONE)return;
  const keys=Object.values(styleSamples[style]||{});
  if(!keys.length||audibleEvents.every(e=>e.layer)){
    $('audioStatus').textContent='合奏使用合成音色，自载音源优先。';return;
  }
  try{
    if(!Object.keys(sampleBank).length)sampleBank=await(await fetch('assets/samples/manifest.json')).json();
    for(const key of keys){
      if(sampleBuffers.has(key))continue;
      const response=await fetch(sampleBank[key].url);
      if(!response.ok)throw Error('采样文件不可用');
      const buffer=await audio.decodeAudioData(await response.arrayBuffer());
      let peak=0;
      for(let ch=0;ch<buffer.numberOfChannels;ch++)
        for(const value of buffer.getChannelData(ch))peak=Math.max(peak,Math.abs(value));
      sampleBank[key].peak=peak;sampleBuffers.set(key,buffer);
    }
    $('audioStatus').textContent='原始构件音符可用实录采样，合奏使用合成音色，自载音源优先。';
  }catch(e){$('audioStatus').textContent='采样未加载，使用合成音色。'+e.message}
}
function actualTimbre(c,event){
  const mapped=eventTimbre(c,event,$('style').value);
  let resolved={...mapped,source:'synthesized'};
  if(samples.has(c.role)){
    resolved={...mapped,voice:null,instrument:'自载音源',source:'user-sample',label:'自载乐器 · '+(event?.range||'')+(desks[event?.layer]?.label||labels[c.role])};
  }else if(!event?.layer&&!Object.hasOwn(instruments[$('style').value],c.mix?.voice)){
    const key=styleSamples[$('style').value]?.[c.role];
    const kind=({china:{detail:'detail'},arab:{bass:'base'},europe:{pulse:'window',melody:'roof'}}[$('style').value]?.[c.role]);
    if(sampleBuffers.has(key)&&mapped.kind===kind){
      const instrument=sampleBank[key].label;
      resolved={...mapped,voice:null,instrument,source:'recorded-sample',label:instrument+' / 实录'};
    }
  }
  return {...resolved,...mappingAnnotation(c,resolved)};
}
// Keep labels steady when a supporting element plays short percussion
// alongside the bass. Per-note JSON and sound still use the individual voice.
function displayTimbre(c,event){
  const parts=supportVoices.get(c.id);
  if(event?.focus!=='support'||!parts||parts.size<2||samples.has(c.role))return actualTimbre(c,event);
  const notes=[...parts.values()].map(note=>actualTimbre(c,note));
  const instrument=notes.map(n=>n.instrument).join(' / ');
  const duty=notes.map(n=>n.function).join(' / ');
  const combined={...notes[0],instrument,function:duty};
  return {...combined,...mappingAnnotation(c,combined)};
}
function componentVoiceLabel(c,event){
  const timbre=actualTimbre(c,event);
  if(viewSettings.labels==='none')return '';
  const title=viewSettings.labels==='instrument'?timbre.instrument:timbre.mappingLabel;
  return title+(timbre.functionLabel&&viewSettings.labels!=='names'?' · '+timbre.functionLabel:'');
}
function playSample(e,key,t,d,profile,output,scheduled){
  const info=sampleBank[key],buffer=sampleBuffers.get(key);
  const node=audio.createBufferSource(),gain=audio.createGain();
  node.buffer=buffer;
  node.playbackRate.value=info.unpitched?1:2**((midi(e,profile,$('lockScale').checked)-info.root)/12);
  const skip=(e.elapsed||0)*node.playbackRate.value;
  const length=Math.min(d,(buffer.duration-skip)/node.playbackRate.value);
  if(length<=0)return;
  const level=e.velocity*.16/Math.max(.05,info.peak??1);
  const attack=Math.min(.01,length/4),release=Math.min(.08,length/3);
  gain.gain.setValueAtTime(0,t);
  gain.gain.linearRampToValueAtTime(level,t+attack);
  gain.gain.setValueAtTime(level,t+length-release);
  gain.gain.linearRampToValueAtTime(0,t+length);
  node.connect(gain).connect(output);
  node.start(t,skip);node.stop(t+length);scheduled.push(node);
}
if(!window.BUILDINGSCORE_STANDALONE){
  let serviceRetry;
  scheduleServiceCheck=delay=>{clearTimeout(serviceRetry);serviceRetry=setTimeout(checkService,delay)};
  async function checkService(){
    clearTimeout(serviceRetry);
    const ticket=analysisTicket;
    if(analysisBusy)return;
    let health;
    try{
      health=await (await fetch('/api/health',{cache:'no-store',signal:globalThis.AbortSignal?.timeout?.(9000)})).json();
    }catch{}
    if(ticket!==analysisTicket)return;
    const threshold=$('threshold');
    // Detector and SAM 3 scores use different calibrations. Apply the backend
    // default only while the user has left the field at its original value.
    if(health?.backend==='grounding-dino-sam2'&&threshold.value===threshold.defaultValue){
      threshold.defaultValue='0.25';
    }
    recoverResults=health?.recoverResults===true;
    showService(Boolean(health?.modelReady));
    if(!health?.modelReady&&!document.hidden)scheduleServiceCheck(15000);
  }
  checkService();
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkService()});
  const startupRevision=photoRevision;
  // The small previews can arrive independently. Full-size photos and scores
  // are only requested on selection, so filtering need not load the entire atlas.
  shelfPhotos=fetch('assets/cards-097.json',{signal:AbortSignal.timeout?.(12000)})
    .then(response=>response.ok?response.json():{}).catch(()=>({}));
  catalogReady=fetch('assets/library-0911.json',{signal:AbortSignal.timeout?.(12000)}).then(r=>r.json()).then(items=>{
    for(const item of items){
      if(!mainStyles.includes(item.style)||item.style==='neutral')throw Error('曲库配器版本不一致，请刷新网页。');
    }
    for(const item of items){
      $('building').add(new Option(item.name+' · '+item.architecture,item.id));
    }
    $('building').onchange=async()=>{
      const item=items.find(x=>x.id===$('building').value);
      if(!item)return;
      const revision=beginPhotoLoad();
      let objectUrl;
      try{
        const [response,result]=await Promise.all([fetch(item.image),fetch(item.score||'assets/'+item.id+'.json')]);
        if(!response.ok)throw Error('照片加载失败');
        const blob=await response.blob();
        const d=result.ok?await result.json():{components:[],source:'licensed-photo-unsegmented'};
        if(revision!==photoRevision)return;
        objectUrl=URL.createObjectURL(blob);
        const loaded=await loadPhoto(objectUrl,revision,{
          id:item.id,file:new File([blob],item.image.split('/').at(-1),{type:blob.type||'image/jpeg'}),
          components:d.components,source:d.source,style:item.style,credit:item.source,
          metadata:{imageId:d.imageId,orientation:d.orientation},
          description:[item.title,item.architecture,[item.author,item.license].filter(Boolean).join(' / ')].join(' · ')
            +(d.source==='sam3-mlx-curated-edits'?' · SAM 3 分割与按照片补绘的构件':d.source==='sam3-mlx-plus-manual-review'?' · SAM 3 候选与人工补绘构件':d.components.length?' · SAM 3 构件待复核':''),
        });
        if(loaded&&!components.length){
          $('analyze').hidden=false;
          analysisStatus('这张照片的已有识别结果为0个构件。可点击重新识别，或手工标注。');
        }
      }catch(error){photoLoadFailed(revision,error)}
      finally{if(objectUrl)URL.revokeObjectURL(objectUrl)}
    };
    catalog=items;initLibrary();updateScene();
    const sample=initialSample;
    if(sample&&photoRevision===startupRevision){
      if(items.some(item=>item.id===sample)){
        $('building').value=sample;
        $('building').onchange();
        revealCurrentTile([...$('shelf').children].find(b=>b.dataset.id===sample));
      }
      else demo().catch(e=>status(e.message));
    }
  }).catch(e=>{if(!photoFile){status('建筑样例列表加载失败：'+e.message);if(!displayImage)demo()}});
}

function drawLegacy(active,lead,beat,scale,tail){for(let c of components){let a=active.filter(e=>e.componentId===c.id),main=a.some(e=>e.id===lead?.id);if(main||$('outline').checked){for(let ring of [...(c.contours||[c.polygon]),...(c.holes||[])]){poly(ring,true);ctx.save();ctx.strokeStyle='#fff';ctx.globalAlpha=main?.08:.05;ctx.lineWidth=.65*scale;ctx.shadowBlur=0;ctx.stroke();ctx.restore()}}for(let e of a){ctx.save();let t=(beat-e.beat)/e.duration,p=e.path;ctx.globalAlpha=tail*viewSettings.opacity*Math.min(1,t*8,(1-t)*8);let line=Array.from({length:12},(_,i)=>along(p,t-.22+.22*i/11));poly(line);ctx.strokeStyle='white';ctx.lineCap='round';ctx.lineWidth=2.5*scale*viewSettings.width;ctx.stroke();let h=along(p,t);ctx.font=`${10*scale}px system-ui`;ctx.fillStyle='white';ctx.shadowColor='#000';ctx.shadowBlur=3;ctx.fillText(componentVoiceLabel(c,e),h[0]*cv.width+4,h[1]*cv.height-4);ctx.shadowBlur=0;ctx.restore()}}}

$('silentPreview').onchange=()=>{
  const silent=$('silentPreview').checked;
  if(playing){
    const position=Math.max(0,playbackPosition());
    if(!silent && Math.abs(position-(audio.currentTime-start))>.08){
      stop(false);$('play').click();return;
    }
    silentStart=performance.now()/1000-position;
    silentClock=silent;
  }
  if(master&&audio)master.gain.setTargetAtTime(silent?0:.75,audio.currentTime,.02);
};
$('continuousVisual').onchange=render;
function drawContinuous(time,camera,tail){
  const displayScale=cv.width/Math.max(1,exportSession?.displayWidth||(proofFrame?Math.max(360,Math.min(660,1280*cv.width/cv.height)):cv.getBoundingClientRect().width))/camera.zoom;
  const crop=camera.frameBounds;
  const viewport=crop?{left:crop.x*cv.width,top:crop.y*cv.height,
    right:(crop.x+crop.w)*cv.width,bottom:(crop.y+crop.h)*cv.height}:
    {left:camera.x*cv.width,top:camera.y*cv.height,
    right:(camera.x+1/camera.zoom)*cv.width,bottom:(camera.y+1/camera.zoom)*cv.height};
  const stroke=(path,width,opacity,contrast=false)=>{
    if(path.length<2||opacity<=0)return;
    width*=viewSettings.width;opacity*=viewSettings.opacity;
    poly(path);
    if(contrast){ctx.strokeStyle='#101719';ctx.globalAlpha=.55*opacity;ctx.lineWidth=(width+1.8)*displayScale;ctx.stroke()}
    ctx.strokeStyle='#fff';ctx.globalAlpha=opacity;ctx.lineWidth=width*displayScale;ctx.stroke();
  };
  ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
  const labelled=[];
  for(const group of performanceGroups){
    if(muted.has(group.role))continue;
    const geometry=performanceGeometry(group,Math.max(0,time*SECONDS_PER_BEAT/spb));
    for(const {track,path,activePath,state} of geometry.rails){
      if($('outline').checked||(state.visible&&state.accent>.05)){
        const c=components.find(c=>c.id===track.id);
        for(const ring of [...(c.contours||[c.polygon]),...(c.holes||[])]){
          poly(ring,true);ctx.strokeStyle='#fff';ctx.globalAlpha=$('outline').checked?.04:state.accent*.025;ctx.lineWidth=.65*displayScale;ctx.stroke();
        }
      }
      // No persistent rail or cross-component connector: the phrase can end cleanly.
      const layer=state.sounding?.layer;
      const width=({foundation:4.1,lead:3.4,counter:2.5,rhythm:1.8})[layer]??2.1;
      const ink=layer==='counter'&&activePath.length?visualSlice(activePath,state.progress*.34,.68+state.progress*.32):activePath;
      stroke(ink,width+(state.shortHit?2.2:.65)*state.accent,state.opacity*tail,true);
      if(ink.length && state.sounding?.playerId){
        const [hx,hy]=ink.at(-1), radius=(2.2+1.1*state.accent)*displayScale;
        ctx.beginPath();ctx.arc(hx*cv.width,hy*cv.height,radius,0,Math.PI*2);
        ctx.globalAlpha=state.opacity*tail*viewSettings.opacity;ctx.fillStyle='#fff';ctx.fill();
        ctx.strokeStyle='rgba(27,34,38,.65)';ctx.lineWidth=.85*displayScale;ctx.stroke();
      }
    }

    if(viewSettings.labels==='none')continue;
    for(const activeRail of geometry.rails.filter(r=>r.state.visible)){
      const note=activeRail.state.sounding, desk=note?.layer||group.role;

      const timbre=displayTimbre(components.find(c=>c.id===activeRail.track.id),note),bounds=activeRail.track.bounds;
      if(bounds[2]*cv.width<viewport.left||bounds[0]*cv.width>viewport.right||bounds[3]*cv.height<viewport.top||bounds[1]*cv.height>viewport.bottom)continue;
      if(viewSettings.labels==='instrument')timbre.mappingLabel=timbre.instrument;
      if(viewSettings.labels==='names')timbre.functionLabel='';
      const font=11.5*displayScale,small=9.5*displayScale,gap=13*displayScale;
      ctx.font=`${font}px system-ui`;
      const primaryWidth=ctx.measureText(timbre.mappingLabel).width;
      ctx.font=`${small}px system-ui`;
      const textWidth=Math.max(primaryWidth,ctx.measureText(timbre.functionLabel).width);
      if(crop&&(textWidth+14*displayScale>viewport.right-viewport.left||font+gap+14*displayScale>viewport.bottom-viewport.top))continue;
      const left=desk==='counter'||desk==='rhythm';
      const anchor=left?bounds[0]*cv.width-textWidth-7*displayScale:bounds[2]*cv.width+7*displayScale;
      const margin=6*displayScale,x=Math.max(viewport.left+margin,Math.min(viewport.right-textWidth-margin,anchor));
      const preferred=(bounds[1]+bounds[3])/2*cv.height;
      let y;
      for(const shift of [0,-gap*2,gap*2,-gap*4,gap*4]){
        const candidate=Math.max(viewport.top+font+margin,Math.min(viewport.bottom-gap-margin,preferred+shift));
        if(!labelled.some(box=>box.x<x+textWidth+margin && box.right+margin>x && box.top<candidate+gap+margin && box.bottom+margin>candidate-font)){
          y=candidate;break;
        }
      }
      if(y===undefined)continue;
      labelled.push({x,right:x+textWidth,top:y-font,bottom:y+gap});
      ctx.fillStyle='#fff';ctx.shadowColor='#000';ctx.shadowBlur=2*displayScale;
      ctx.strokeStyle='rgba(24,30,33,.8)';ctx.lineWidth=2.5*displayScale;
      ctx.font=`${font}px system-ui`;ctx.globalAlpha=.92*activeRail.state.opacity*tail;
      ctx.strokeText(timbre.mappingLabel,x,y);ctx.fillText(timbre.mappingLabel,x,y);
      ctx.font=`${small}px system-ui`;ctx.globalAlpha=.76*activeRail.state.opacity*tail;
      ctx.strokeText(timbre.functionLabel,x,y+gap);ctx.fillText(timbre.functionLabel,x,y+gap);ctx.shadowBlur=0;
    }
  }
  ctx.restore();
}

function currentCamera(beat,active){
  if(!$('camera').checked||!active||drawing||seedMode)return {zoom:1,x:0,y:0};
  const camera=performanceCamera(shots,beat);
  const amount=viewSettings.zoom;
  const zoom=1+(camera.zoom-1)*amount;
  const proportion=camera.zoom*amount/zoom;
  return {zoom,x:camera.x*proportion,y:camera.y*proportion};
}

function selectedPart(){
  return components.find(c=>c.id===focusId);
}
function selectComponent(id,scroll){
  focusId=id;
  showFocus=true;
  updateInspector();
  if(scroll)$('inspector').scrollIntoView({block:'nearest'});
  render();
}
function pickAt(point){
  if(document.body.classList.contains('listening')||document.body.classList.contains('art'))return;
  const camera=currentCamera((playing?playbackPosition():offset)/spb,playing||offset>0);
  const x=(point[0]/camera.zoom+camera.x)*cv.width;
  const y=(point[1]/camera.zoom+camera.y)*cv.height;
  const hits=components.filter(c=>{
    poly(c.polygon,true);
    return ctx.isPointInPath(x,y);
  });
  const area=c=>graph.nodes.find(n=>n.id===c.id)?.area||0;
  const hit=hits.sort((a,b)=>area(a)-area(b))[0];
  if(hit)selectComponent(hit.id,true);
  else showFocus=false;
}

function updateInspector(){
  if(!selectedPart())focusId=components[0]?.id??null;
  const part=selectedPart();
  const selection=$('focusPart');
  selection.replaceChildren(...components.map((c,i)=>new Option(
    String(i+1).padStart(2,'0')+'  '+componentDetail(c).name+
      (Number.isFinite(c.confidence)?' · '+Math.round(c.confidence*100)+'%':''),c.id)));
  selection.value=part?.id??'';
  const available=Boolean(part);
  for(const id of [...focusControls,'focusPart','resetPart','seekPart'])$(id).disabled=!available;
  $('partDuty').disabled=!available||!$('structureMode').checked;
  $('density').disabled=!$('structureMode').checked;
  $('partInfo').textContent=available?'':'选择照片或在画面中标注一个构件。';
  if(!available)return;
  const voices=instruments[$('style').value];
  const options=[new Option('跟随配器','')];
  const used=new Set();
  for(const [voice,name] of Object.entries(voices)){
    if(used.has(name))continue;
    used.add(name);
    options.push(new Option(name,voice));
  }
  $('partVoice').replaceChildren(...options);
  const mix=part.mix||{};
  $('partVoice').value=Object.hasOwn(voices,mix.voice)?mix.voice:'';
  $('partDuty').value=mix.duty||'';
  $('partRange').value=mix.range||'';
  $('partLevel').value=mix.volume??100;
  $('partLevel').oninput();
  const note=events.find(e=>e.componentId===part.id);
  $('seekPart').disabled=!note;
  if(note){
    const timbre=displayTimbre(part,note);
    $('partInfo').textContent=[timbre.mappingLabel,timbre.functionLabel,(note.beat*spb).toFixed(1)+' 秒进入'].filter(Boolean).join(' · ');
  }
}
function positionAt(value,resume=false){
  const current=playing;
  stop(false);
  offset=Math.max(0,Math.min(value,playbackLimit));
  render();
  if(resume&&current)$('play').click();
}
function changePartMix(field,value){
  const part=selectedPart();
  if(!part||photoLoading)return;
  const at=playing?playbackPosition():offset;
  const resume=playing;
  checkpoint();
  if(field)part.mix={...part.mix,[field]:value};
  else delete part.mix;
  part.reviewStatus='edited';
  refresh();
  positionAt(at);
  if(resume&&audibleEvents.length)$('play').click();
}
for(const [key,desk] of Object.entries(desks))$('partDuty').add(new Option(desk.label,key));
$('focusPart').onchange=()=>selectComponent($('focusPart').value,false);
$('partLevel').oninput=()=>document.querySelector('output[for=partLevel]').value=$('partLevel').value+'%';
for(const [id,key] of Object.entries({partVoice:'voice',partRange:'range',partDuty:'duty',partLevel:'volume'})){
  $(id).onchange=()=>changePartMix(key,key==='volume'?Number($(id).value):$(id).value);
}
$('resetPart').onclick=()=>changePartMix();
$('seekPart').onclick=()=>{
  const note=events.find(e=>e.componentId===focusId);
  if(note)positionAt(note.beat*spb);
};
$('bpm').onchange=()=>{
  const beat=(playing?playbackPosition():offset)/spb;
  const resume=playing;
  $('bpm').value=Math.max(96,Math.min(115,Math.round(Number($('bpm').value)||100)));
  refresh();
  positionAt(beat*spb);
  if(resume)$('play').click();
};
$('density').onchange=refresh;
$('annotations').onchange=()=>{viewSettings.labels=$('annotations').value;render()};
for(const [id,key] of Object.entries({strokeWidth:'width',ink:'opacity',zoomAmount:'zoom'})){
  $(id).oninput=()=>{
    viewSettings[key]=Number($(id).value)/100;
    document.querySelector('output[for='+id+']').value=$(id).value+'%';
    render();
  };
}
sc.onclick=event=>{
  const box=sc.getBoundingClientRect();
  const x=(event.clientX-box.left)/box.width*sc.width;
  const row=Math.floor((event.clientY-box.top)/box.height*sc.height/30);
  const ids=[...new Map(events.filter(e=>e.playerId).map(e=>[e.playerId,e])).values()].sort((a,b)=>a.order-b.order);
  if(ids[row])selectComponent(ids[row].componentId,true);
  if(x>=scoreMargin)positionAt((x-scoreMargin)/(sc.width-scoreMargin-5)*duration,true);
};

const templeCard={name:'天坛·祈年殿',en:'Hall of Prayer for Good Harvests',place:'北京，中国',architecture:'明清坛庙建筑'};
function selectedBuilding(){
  return catalog.find(c=>c.id===sceneKey)??(sceneKey==='temple'?templeCard:null);
}
const icons={
 edit:'M4 16L16 4Q17 3 18 4L20 6Q21 7 20 8L8 20L3 21ZM14 6L18 10',
 volume:'M3 9h4l5-4v14l-5-4H3ZM16 8q4 4 0 8M19 5q7 7 0 14',
 mute:'M3 9h4l5-4v14l-5-4H3ZM16 9l6 6M22 9l-6 6',
 share:'M12 15V3M7 8l5-5 5 5M7 11H4v10h16V11h-3',
 play:'M7 4L20 12L7 20Z',pause:'M6 4h4v16H6ZM14 4h4v16h-4Z',
 prev:'M18 5L7 12L18 19ZM5 5h2v14H5Z',next:'M6 5L17 12L6 19ZM19 5h-2v14h2Z',
 left:'M20 12H4M10 6l-6 6 6 6',right:'M4 12h16M14 6l6 6-6 6',
 expand:'M9 4H4v5M15 4h5v5M20 15v5h-5M9 20H4v-5',
 shrink:'M4 9h5V4M15 4v5h5M20 15h-5v5M9 20v-5H4',
 pin:'M12 22C4 13 4 11 4 9a8 8 0 1 1 16 0c0 3-2 6-8 13ZM15 9a3 3 0 1 1-6 0a3 3 0 1 1 6 0'
};
function icon(target,name,label){
  if(target.dataset.drawn===name)return;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=72;
  canvas.setAttribute('aria-hidden','true');
  target.replaceChildren(canvas);
  target.dataset.drawn=name;
  const g=canvas.getContext('2d');
  g.scale(3,3);
  g.lineWidth=1.7;g.lineJoin='round';g.lineCap='round';
  g.strokeStyle=g.fillStyle=getComputedStyle(target).color;
  const path=new Path2D(icons[name]);
  if(['play','pause','prev','next'].includes(name))g.fill(path);
  else g.stroke(path);
  if(label){target.title=label;target.setAttribute('aria-label',label)}
}

function setEdition(listen){
  document.body.classList.toggle('listening',listen);
  $('workspace').hidden=listen;
  $('listeningRoom').hidden=!listen;
  $('listenMode').setAttribute('aria-pressed',String(listen));
  $('proMode').setAttribute('aria-pressed',String(!listen));
  (listen?$('listenHome'):originalHome).append(stage);
  if(!listen&&document.body.classList.contains('expanded'))expandView();
  if(listen){
    document.body.classList.remove('art');
    $('artMode').textContent='沉浸模式';
  }
  for(const button of document.querySelectorAll('[data-icon]')){
    delete button.dataset.drawn;
    icon(button,button.dataset.icon);
  }
  if(displayImage){updateScene();if(listen&&$('listenPosition').open)buildTimeline();render()}
  if(listen)refreshShelfControls();
}
function updateAvailability(){
  const inactive=analysisBusy||photoLoading||!audibleEvents.length;
  for(const id of ['perform','share','listenSeek','studioShare'])$(id).disabled=inactive;
  $('scan').hidden=!photoLoading&&!analysisBusy;
  $('scanStage').textContent=analysisBusy?'正在识别建筑，生成音乐可视化…':'正在读取照片…';
  if(!photoLoading&&!analysisBusy&&!audibleEvents.length)$('listenStatus').hidden=false;
  $('listenSeek').max=$('positionRange').max=String(playbackLimit);
  $('positionRange').disabled=inactive;
  $('instrumentation').disabled=$('listenCompare').disabled=$('compareStyles').disabled=inactive;
  $('style').disabled=photoLoading||analysisBusy;
  $('restoreStyle').disabled=$('restoreStudioStyle').disabled=inactive;
  $('listenPosition').hidden=inactive;
  if(!inactive&&$('listenPosition').open)buildTimeline();
}
function updateScene(){
  const item=selectedBuilding();
  paintTitle();
  $('subTitle').textContent=item?.en||'';
  $('location').textContent=item?.place||'我的作品';
  $('architecture').hidden=!item?.architecture;
  $('architecture').textContent=item?.architecture||'';
  $('architecture').setAttribute('aria-label','代表建筑风格 '+(item?.architecture||''));
  updateStyleSummary();
  $('count').textContent=components.length?components.length+' 个演奏构件':'';
  const link=$('photoSource');
  link.hidden=!sceneCredit&&sceneKey!=='temple';
  link.href=sceneCredit||'https://commons.wikimedia.org/wiki/File:Hall_of_Prayer_for_Good_Harvest.JPG';
  link.title=item?.origin==='provided'?'用户提供 · 查看原图':item?.author?item.author+' · '+item.license:'照片来源';
  link.textContent=item?.origin==='provided'?'用户提供 · 原图':'照片来源';
  for(const tile of $('shelf').children)tile.setAttribute('aria-current',String(tile.dataset.id===sceneKey));
  $('photoFrame').style.setProperty('--ratio',cv.width/cv.height);
  $('photoFrame').classList.toggle('portrait',cv.width<cv.height);
}
function choosePiece(id){
  if(exportSession||!catalog.length)return;
  $('building').value=id;
  $('building').onchange();
}
function stepPiece(amount){
  const ids=[...$('shelf').children].map(child=>child.dataset.id);
  if(!ids.length)return;
  const current=ids.indexOf(sceneKey);
  const position=current<0?0:(current+amount+ids.length)%ids.length;
  choosePiece(ids[position]);
  revealCurrentTile($('shelf').children[position]);
}
function revealCurrentTile(tile){
  if(!tile||$('shelf').classList.contains('gridView'))return;
  const rail=$('shelf'),bounds=rail.getBoundingClientRect(),rect=tile.getBoundingClientRect();
  if(rect.right>bounds.right+1||rect.left<bounds.left-1)
    rail.scrollBy({left:rect.left-bounds.left-2,behavior:motionBehavior()});
}
function motionBehavior(){
  return matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth';
}
const continents=['亚洲','欧洲','非洲','北美洲','南美洲','大洋洲','南极洲'];
let shelfArea='全部';
function initLibrary(){
  const regions=$('regions');
  regions.replaceChildren();
  for(const area of ['全部','中国',...continents]){
    const button=document.createElement('button');
    button.textContent=area;
    button.onclick=()=>{
      if(shelfArea!==area)$('province').value='';
      buildShelf(area);
    };
    regions.append(button);
  }
  const provinces=[...new Set(catalog.map(item=>item.province).filter(Boolean))].sort(new Intl.Collator('zh-Hans-CN').compare);
  for(const place of provinces)$('province').add(new Option(place,place));
  $('province').onchange=()=>buildShelf('中国');
  $('findPiece').oninput=()=>buildShelf(shelfArea);
  $('resetShelf').onclick=()=>{
    $('findPiece').value='';$('province').value='';
    buildShelf('全部');
    $('findPiece').focus();
  };
  $('galleryToggle').onclick=()=>{
    const expanded=$('shelf').classList.toggle('gridView');
    $('galleryToggle').setAttribute('aria-expanded',String(expanded));
    $('galleryToggle').textContent=expanded?'收起平铺':'平铺查看';
    if(!expanded)revealCurrentTile($('shelf').querySelector('[aria-current=true]'));
    refreshShelfControls();
  };
  buildShelf('全部');
}
function buildShelf(area){
  shelfArea=area;
  const shelf=$('shelf'),search=$('findPiece').value.toLocaleLowerCase().trim().split(/\s+/);
  $('province').hidden=area!=='中国';
  const province=area==='中国'?$('province').value:'';
  const items=catalog.filter(x=>{
    if(area==='中国'?!x.province:(area!=='全部'&&x.region!==area))return false;
    if(province&&x.province!==province)return false;
    const fields=[x.name,x.en,x.place,x.province,x.architecture,x.region,profiles[x.style]?.label,readName('sample.'+x.id)].join(' ').toLocaleLowerCase();
    return search.every(word=>fields.includes(word));
  });
  for(const button of $('regions').children)button.setAttribute('aria-pressed',String(button.textContent===area));
  $('libraryCount').textContent=items.length;
  $('emptyShelf').hidden=items.length!==0;
  shelf.replaceChildren();
  for(const {id,name,place,architecture,image,province:location} of items){
    const tile=document.createElement('button');
    tile.dataset.id=id;tile.title=name+' · '+architecture+' · '+place;
    const thumb=new Image();
    thumb.alt='';thumb.loading='lazy';thumb.decoding='async';
    thumb.onload=()=>thumb.classList.toggle('towerThumb',thumb.naturalHeight>thumb.naturalWidth*1.2);
    shelfPhotos.then(cards=>{
      if(!thumb.isConnected)return;
      const preview=cards?.[id];
      if(typeof preview==='string'&&preview.startsWith('data:image/webp;base64,')){
        thumb.onerror=()=>{thumb.onerror=null;thumb.src=image};
        thumb.src=preview;
      }else thumb.src=image;
    });
    const caption=document.createElement('b');
    caption.textContent=readName('sample.'+id)||name;
    const tag=document.createElement('span');
    tag.className='cardStyle';tag.textContent=architecture;
    const city=document.createElement('small');
    city.textContent=location?[...new Set([location,place.split('，')[0]])].join(' · '):place.replace('，',' · ');
    tile.append(thumb,caption,tag,city);
    tile.setAttribute('aria-current',String(id===sceneKey));
    tile.onclick=()=>{
      choosePiece(id);
      if($('photoFrame').getBoundingClientRect().top<0)
        $('photoFrame').scrollIntoView({block:'start',behavior:motionBehavior()});
    };
    shelf.append(tile);
  }
  shelf.scrollLeft=0;
  refreshShelfControls();
}
function refreshShelfControls(){
  const shelf=$('shelf');
  $('backShelf').hidden=$('nextShelf').hidden=shelf.classList.contains('gridView');
  $('backShelf').disabled=shelf.scrollLeft<=2;
  $('nextShelf').disabled=shelf.scrollLeft+shelf.clientWidth>=shelf.scrollWidth-2;
}
$('shelf').addEventListener('scroll',refreshShelfControls,{passive:true});
new ResizeObserver(refreshShelfControls).observe($('shelf'));
function paintWave(){
  const wave=$('wave'),g=wave.getContext('2d');
  const bars=94;
  const values=Array.from({length:bars},(_,i)=>{
    const beat=i/bars*playbackLimit/spb;
    return audibleEvents.reduce((sum,e)=>{
      if(e.beat>beat+1||e.beat+e.duration<beat)return sum;
      return sum+e.velocity*(Math.abs(e.beat-beat)<.55?2.6:.5);
    },0);
  });
  const peak=Math.max(.01,...values);
  g.clearRect(0,0,wave.width,wave.height);
  const played=wave.dataset.progress=String(Math.round((playing?playbackPosition():offset)/playbackLimit*bars));
  for(let i=0;i<bars;i++){
    const h=4+Math.sqrt(values[i]/peak)*(wave.height-8);
    g.fillStyle=i<Number(played)?'#a4552c':'#b7ac99';g.fillRect(i*wave.width/bars,(wave.height-h)/2,4,h);
  }
}
function clockText(seconds){
  const whole=Math.round(seconds);
  return Math.floor(whole/60)+':'+String(whole%60).padStart(2,'0');
}
function tickPlayer(elapsed){
  if(exportSession)exportSession.frame(elapsed,playing,start);
  if(!document.body.classList.contains('listening'))return;
  const playButton=$('perform');
  icon(playButton,playing?'pause':'play',playing?'暂停':elapsed>=playbackLimit?'重播':'播放');
  icon($('quiet'),$('silentPreview').checked?'mute':'volume',$('silentPreview').checked?'打开声音':'静音');
  $('listenSeek').value=elapsed;
  syncTimeline(elapsed);
  $('elapsed').textContent=clockText(elapsed);
  $('total').textContent=clockText(playbackLimit);
  if(Number($('wave').dataset.progress)!==Math.round(elapsed/playbackLimit*94))paintWave();
}
// One set of choices for both players, the library and the audition dialog.
const styleSelects=[$('style'),$('instrumentation')];
for(const select of styleSelects){
  for(const key of mainStyles)select.add(new Option(profiles[key].label,key));
}
function selectStyle(key){
  if(!mainStyles.includes(key))return;
  for(const select of styleSelects)select.value=key;
}
function representativeVoices(key){
  const preset=profiles[key];
  const names=[preset.names[2],preset.names[1],preset.names[0],preset.names[3]];
  if(key==='china')return '竹笛 · 琵琶 · 编钟';
  if(key==='arab')return '乌德琴 · 奈伊笛 · 卡农琴';
  if(key==='india')return '西塔琴 · 塔布拉鼓 · 坦布拉琴';
  if(key==='lofi')return '磁带电钢琴 · 鼓机 · 电贝斯';
  if(key==='guofeng')return '曲笛 · 古筝 · 电子鼓组';
  if(key==='neutral')return '固定波形 · 对照实验';
  if(key==='modern')return '合成贝斯 · 电子键盘 · 合成主奏';
  return names.slice(0,3).join(' · ');
}
function updateStyleSummary(){
  const key=$('style').value,preset=profiles[key];
  if(!preset)return;
  $('instrumentation').value=key;
  $('styleVoices').textContent=preset.mood;
  $('studioStyleInfo').textContent=preset.mood+'　'+representativeVoices(key);
  for(const [row,restore] of [['styleMatch','restoreStyle'],['studioMatch','restoreStudioStyle']]){
    const box=$(row), button=$(restore);
    box.hidden=!matchedStyle||!components.length||sceneKey!=='upload';
    if(box.hidden)continue;
    const changed=manualStyle && key!==matchedStyle.key;
    const tag=matchedStyle.basis==='fallback'?'默认试听':'自动匹配';
    box.querySelector('span').textContent=changed?'已手动选择':tag+' · '+matchedStyle.reason;
    button.hidden=!changed;
    button.textContent='恢复推荐 · '+profiles[matchedStyle.key].label;
  }
}
function restoreMatchedStyle(){
  if(!matchedStyle||photoLoading||analysisBusy)return;
  manualStyle=null;
  changeStyle(matchedStyle.key,false);
}
$('restoreStyle').onclick=$('restoreStudioStyle').onclick=restoreMatchedStyle;
let comparison=null,previewToken=0,exampleAudio=null;
function endExample(){
  previewToken++;
  if(exampleAudio){
    const {bus,parts,timer,limiter}=exampleAudio;
    clearTimeout(timer);
    const t=audio.currentTime;
    bus.gain.cancelScheduledValues(t);
    bus.gain.setTargetAtTime(0,t,.008);
    for(const part of parts){try{part.stop(t+.04)}catch{}}
    setTimeout(()=>{bus.disconnect();limiter.disconnect()},80);
    exampleAudio=null;
  }
  for(const button of $('presetList').querySelectorAll('.audition[aria-pressed=true]')){
    button.setAttribute('aria-pressed','false');
    button.querySelector('span').textContent='试听';
  }
}
function choosePreset(key){
  comparison.chosen=key;
  for(const option of $('presetList').querySelectorAll('input'))option.checked=option.value===key;
  $('comparisonStatus').textContent='已选 · '+profiles[key].label;
}
async function playExample(key,button){
  const repeating=button.getAttribute('aria-pressed')==='true';
  endExample();
  choosePreset(key);
  if(repeating)return;
  const token=previewToken,{from,length}=comparison;
  button.setAttribute('aria-pressed','true');
  button.querySelector('span').textContent='停止';
  $('comparisonStatus').textContent='准备试听…';
  try{
    audio??=new (window.AudioContext||window.webkitAudioContext)();
    await audio.resume();
    if(token!==previewToken)return;
    await loadStyleSamples(key);
    if(token!==previewToken||!comparison)return;
    const preview=key===comparison.original?audibleEvents:
      scoreForStyle(key).filter(n=>!muted.has(n.role)&&n.velocity>0);
    const bus=audio.createGain(),limiter=audio.createDynamicsCompressor(),parts=[];
    limiter.threshold.value=-12;limiter.knee.value=12;limiter.ratio.value=8;
    bus.connect(limiter).connect(audio.destination);
    const time=audio.currentTime+.08,origin=time-from;
    bus.gain.setValueAtTime(0,time);
    bus.gain.linearRampToValueAtTime(.75,time+Math.min(.1,length*.2));
    bus.gain.setValueAtTime(.75,time+length-Math.min(.36,length*.35));
    bus.gain.linearRampToValueAtTime(0,time+length);
    exampleAudio={bus,parts,limiter};
    const route={style:key,origin,output:bus,scheduled:parts};
    for(const event of preview){
      const on=event.beat*spb,off=on+event.duration*spb;
      if(on>=from+length||off<=from)continue;
      const elapsed=Math.max(0,from-on);
      sound({...event,beat:event.beat+elapsed/spb,duration:(off-on-elapsed)/spb,elapsed},profiles[key],route);
    }
    $('comparisonStatus').textContent='正在试听 · '+profiles[key].label;
    exampleAudio.timer=setTimeout(()=>{
      if(token!==previewToken)return;
      endExample();choosePreset(key);
    },length*1000+95);
  }catch(error){
    if(token!==previewToken)return;
    endExample();
    $('comparisonStatus').textContent='试听未能启动，请重试';
    console.error(error);
  }
}
function openStyles(){
  if(comparison||!audibleEvents.length||photoLoading||analysisBusy||exportSession)return;
  const resume=playing,original=$('style').value;
  stop(false);
  const length=Math.min(5,playbackLimit),last=playbackLimit-length;
  let from=Math.min(last,offset>0&&offset<last?offset:playbackLimit*.24);
  if(!audibleEvents.some(e=>e.beat*spb<from+length&&(e.beat+e.duration)*spb>from))
    from=Math.min(last,audibleEvents[0].beat*spb);
  comparison={resume,original,chosen:original,from,length,revision:photoRevision};
  const recommended=matchedStyle?.key||selectedBuilding()?.style;
  $('chooseTip').textContent='对比同一段 '+(Math.round(length*10)/10)+' 秒音乐，应用后从原位置继续。';
  $('sourceKind').textContent=samples.size?'自载音源优先':audibleEvents.every(e=>e.layer)?'乐器音色由合成器模拟':'合成音色，部分构件可用实录采样';
  const list=$('presetList');list.replaceChildren();
  for(const key of mainStyles){
    const preset=profiles[key],row=document.createElement('div');
    row.className='preset';row.dataset.key=key;
    const label=document.createElement('label'),radio=document.createElement('input');
    radio.type='radio';radio.name='orchestration';radio.value=key;
    radio.onchange=()=>{endExample();choosePreset(key)};
    const copy=document.createElement('span'),heading=document.createElement('strong');
    heading.textContent=preset.label;
    if(key===recommended){
      const hint=document.createElement('small');hint.textContent=matchedStyle?'推荐':'默认';heading.append(hint);
    }
    const players=document.createElement('span');players.className='presetVoices';
    players.textContent=preset.mood;
    const instrumentsText=document.createElement('small');
    instrumentsText.textContent=representativeVoices(key);
    copy.append(heading,players,instrumentsText);
    label.append(radio,copy);
    const button=document.createElement('button');
    button.type='button';button.className='audition';button.dataset.sound=key;
    button.setAttribute('aria-label','试听'+preset.label);
    button.setAttribute('aria-pressed','false');
    const word=document.createElement('span');word.textContent='试听';
    button.append(word);button.onclick=()=>playExample(key,button);
    row.append(label,button);list.append(row);
    if(key===recommended)row.title=matchedStyle?.reason||'这座建筑的默认配器';
  }
  choosePreset(original);
  $('soundChooser').showModal();
  list.scrollTop=0;
  const card=list.querySelector('input:checked')?.closest('.preset');
  if(card && card.getBoundingClientRect().bottom>list.getBoundingClientRect().bottom){
    card.scrollIntoView({block:'center',behavior:'instant'});
  }
}
function closeStyles(apply){
  if(!comparison)return;
  const {original,chosen,resume,revision}=comparison;
  endExample();comparison=null;
  $('soundChooser').close();
  if(photoRevision!==revision)return;
  if(apply&&chosen!==original){
    changeStyle(chosen);
  }
  if(resume&&offset<playbackLimit)$('play').click();
}
$('listenCompare').onclick=$('compareStyles').onclick=openStyles;
$('useSound').onclick=()=>closeStyles(true);
$('cancelSound').onclick=()=>closeStyles(false);
$('soundChooser').oncancel=e=>{e.preventDefault();closeStyles(false)};
$('soundChooser').onclick=e=>{
  if(e.target!==$('soundChooser'))return;
  const r=e.target.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeStyles(false);
};
updateStyleSummary();
$('listenMode').onclick=()=>setEdition(true);
$('proMode').onclick=()=>setEdition(false);
$('newPhoto').onclick=()=>$('photo').click();
$('perform').onclick=()=>$('play').click();
$('quiet').onclick=()=>$('silentPreview').click();
$('listenSeek').oninput=()=>positionAt(Number($('listenSeek').value));
$('prev').onclick=()=>stepPiece(-1);
$('next').onclick=()=>stepPiece(1);
for(const [key,dir] of [['backShelf',-1],['nextShelf',1]]){
  $(key).onclick=()=>$('shelf').scrollBy({left:dir*$('shelf').clientWidth*.85,behavior:'smooth'});
}
function expandView(){
  const expanded=document.body.classList.toggle('expanded');
  icon($('fullView'),expanded?'shrink':'expand',expanded?'退出全屏':'全屏观看');
}
$('fullView').onclick=expandView;
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!$('release').open&&!$('soundChooser').open&&document.body.classList.contains('expanded'))expandView();
});
window.addEventListener('dragover',event=>{
  if(!event.dataTransfer.types.includes('Files')||document.querySelector('dialog[open]')||exportSession)return;
  event.preventDefault();$('dropTarget').hidden=false;
});
window.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('dropTarget').hidden=true});
window.addEventListener('drop',event=>{
  event.preventDefault();$('dropTarget').hidden=true;
  if(!exportSession&&!document.querySelector('dialog[open]'))openPhoto(event.dataTransfer.files[0]);
});
initialiseNames();
initialiseTimeline();
setEdition(ordinary);
frame();


async function openSharing(){
  if(analysisBusy||photoLoading||!audibleEvents.length||exportSession)return;
  if(drawing||seedMode){status('请先完成当前构件的编辑。');return}
  try{
    const {openRelease}=await import('./share.mjs?v=0.9.9');
    const item=catalog.find(c=>c.id===sceneKey);
    const credit=item?.origin==='provided'?'照片由用户提供 · 动画改编':item?[item.author,item.license,'Wikimedia Commons · 动画改编'].filter(Boolean).join(' / '):'';
    const resumeAfter=playing;
    stop(false);
    const savedTime=offset;
    openRelease({
      renderAt:(t,fixed)=>render(t,fixed),preview:cb=>{proofFrame=cb},
      photo:image,needsCredit:Boolean(item&&!/^(CC0|Public domain)$/i.test(item.license)),
      onDismiss(){
        proofFrame=null;
        if(!exportSession)positionAt(savedTime);
        if(resumeAfter&&!exportSession&&savedTime<playbackLimit)$('play').click();
      },
      rename:saveName,canvas:cv,limit:playbackLimit,notes:audibleEvents,spb,credit,
      outlines:components.map(c=>({id:c.id,rings:c.contours?.length?c.contours:[c.polygon]})),
      phraseAt(time){
        if(viewSettings.labels==='none')return '';
        const beat=Math.floor(time/spb/2)*2;
        const notes=audibleEvents.filter(e=>e.beat<beat+2&&e.beat+e.duration>beat)
          .sort((a,b)=>Number(b.layer==='lead')-Number(a.layer==='lead')||b.velocity-a.velocity);
        const names=notes.map(n=>actualTimbre(components.find(c=>c.id===n.componentId),n));
        return [...new Set(names.map(n=>viewSettings.labels==='instrument'?n.instrument:n.mappingLabel))].slice(0,2).join('   /   ');
      },
      title:currentTitle(),style:profiles[$('style').value].label,
      context:()=>audio??=new (window.AudioContext||window.webkitAudioContext)(),
      async run(session){
        stop();
        exportSession=session;
        await $('play').onclick();
        if(!playing)throw Error('无法启动录制，请检查浏览器音频权限。');
      },
      finish(){
        exportSession=null;stop();positionAt(savedTime);
      }
    });
  }catch(err){proofFrame=null;status('分享模块没有加载成功，请刷新页面。');console.error(err)}
}
if(window.BUILDINGSCORE_STANDALONE){
  $('uploadPurpose').textContent='手动标注构件后演奏';
  $('dropTarget').textContent='松开上传建筑照片，手动标注构件';
  $('share').hidden=$('studioShare').hidden=$('revertBar').hidden=true;
  document.querySelector('.collection').hidden=true;
  $('prev').hidden=$('next').hidden=true;
}else{
  if(hosted)$('classicSite').href='/?version=0.4.20';
  $('share').onclick=$('studioShare').onclick=openSharing;
}

// A name belongs to the photograph, separate from the model's image metadata and source credits.
async function photoNameKey(file,revision){
  try{
    const bytes=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
    return 'photo.'+Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
  }catch{return 'temporary.'+revision}
}
function cleanName(txt){
  return String(txt||'').replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,32).replace(/[\uD800-\uDBFF]$/,'');
}
function readName(key){
  if(titleCache.has(key))return titleCache.get(key);
  try{
    if(!key.startsWith('temporary.'))return cleanName(localStorage.getItem('BuildingScore.title.'+key));
  }catch{}
  return '';
}
function defaultName(){return selectedBuilding()?.name||'我的建筑'}
function currentTitle(){return sceneTitle||defaultName()}
function paintTitle(){
  const title=currentTitle();
  $('workTitle').textContent=$('studioTitle').textContent=title;
  $('workTitle').classList.toggle('longTitle',title.length>9);
  $('workTitle').title=title;
  for(const button of $('shelf').children){
    if(button.dataset.id===sceneKey)button.querySelector('b').textContent=title;
  }
}
function saveName(value){
  const title=cleanName(value);
  if(!title||!titleKey)return currentTitle();
  sceneTitle=title===defaultName()?'':title;
  titleCache.set(titleKey,sceneTitle);
  try{
    const key='BuildingScore.title.'+titleKey;
    if(!titleKey.startsWith('temporary.')){
      if(sceneTitle)localStorage.setItem(key,sceneTitle);else localStorage.removeItem(key);
    }
  }catch{}
  paintTitle();
  return currentTitle();
}
function initialiseNames(){
  const dialog=$('renameDialog'),field=$('titleInput');
  field.oninput=()=>{
    $('saveName').disabled=!cleanName(field.value);
    $('titleLength').textContent=field.value.length+' / 32';
  };
  $('renameWork').onclick=$('workTitle').onclick=$('renameStudio').onclick=()=>{
    if(!titleKey||photoLoading)return;
    field.value=currentTitle();field.oninput();
    dialog.showModal();field.select();
  };
  $('cancelRename').onclick=()=>dialog.close();
  $('restoreTitle').onclick=()=>{field.value=defaultName();field.oninput();field.focus()};
  $('titleForm').onsubmit=event=>{
    event.preventDefault();
    if(cleanName(field.value)){saveName(field.value);dialog.close()}
  };
}

// Draw the overview once per score change. Only the playhead moves on an animation frame.
function paintPartPreview(){
  const canvas=$('partPreview'),g=canvas.getContext('2d');
  const {width,height}=canvas;
  g.clearRect(0,0,width,height);
  if(!audibleEvents.length||!playbackLimit)return;
  const step=width*spb/playbackLimit;
  const present=new Set(audibleEvents.map(partLayer));
  const layers=previewLayers.filter(key=>present.has(key));
  const line=(height-8)/layers.length;
  const thickness=Math.min(line*.66,16);
  g.fillStyle='#364f3519';
  for(let row=0;row<layers.length;row++)g.fillRect(0,4+line*(row+.5)-1,width,2);
  for(const note of audibleEvents){
    const layer=partLayer(note),row=layers.indexOf(layer);
    const y=4+(row+.5)*line-thickness/2;
    const bar=Math.max(5,note.duration*step-3);
    g.fillStyle=partColors[layer];
    if(g.roundRect){
      g.beginPath();
      g.roundRect(note.beat*step,y,bar,thickness,Math.min(4,bar/2));
      g.fill();
    }else g.fillRect(note.beat*step,y,bar,thickness);
  }
}

// Use the same audible score and transport as the studio. Keep row labels legible on narrow screens.
function initialiseTimeline(){
  const box=$('listenPosition'),slider=$('positionRange');
  box.ontoggle=()=>{
    $('toggleParts').textContent=box.open?'收起分谱':'展开分谱';
    $('positionHint').textContent=box.open?'点构件名听它入场，点分谱跳转':'查看每个构件的乐器和入场时间';
    if(!box.open)return;
    buildTimeline();
    syncTimeline(playing?playbackPosition():offset);
    // Reveal the first few parts when the disclosure is near the bottom of a small screen.
    requestAnimationFrame(()=>{
      if(!box.open||!box.getClientRects().length)return;
      const top=box.getBoundingClientRect().top,tracks=$('listenTracks').getBoundingClientRect();
      const dy=tracks.top+Math.min(155,tracks.height)+12-innerHeight;
      if(dy>0&&top>12&&top<innerHeight)window.scrollBy({
        top:Math.min(dy,top-12),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'
      });
    });
  };
  let resume=false;
  slider.onpointerdown=()=>{resume=playing};
  slider.oninput=()=>{
    if(playing)resume=true;
    positionAt(Number(slider.value));
  };
  const finish=()=>{
    if(resume&&!playing&&offset<playbackLimit)$('play').click();
    resume=false;
  };
  slider.onchange=finish;
  slider.onpointercancel=()=>{resume=false};
}
function buildTimeline(){
  const rows=$('trackRows'),byId=new Map(components.map(c=>[c.id,c]));
  const groups=new Map();
  for(const n of audibleEvents){
    if(!groups.has(n.componentId))groups.set(n.componentId,[]);
    groups.get(n.componentId).push(n);
  }
  const ordered=[...groups.values()].sort((a,b)=>a[0].beat-b[0].beat||(a[0].order||0)-(b[0].order||0));
  const marks=$('rulerMarks');marks.replaceChildren();
  for(let i=0;i<5;i++){
    const label=document.createElement('span');
    label.textContent=clockText(playbackLimit*i/4);marks.append(label);
  }
  $('voiceCount').textContent=ordered.length+' 个构件';
  const fragment=document.createDocumentFragment();
  for(const notes of ordered){
    const first=notes[0],component=byId.get(first.componentId);
    if(!component)continue;
    const timbre=displayTimbre(component,first);
    const row=document.createElement('div'),name=document.createElement('button');
    row.className='trackRow';
    const detail=document.createElement('small');
    name.textContent=timbre.mappingLabel;
    detail.textContent=timbre.functionLabel||labels[component.role];
    name.append(detail);
    name.title=timbre.mappingLabel+' · '+detail.textContent+' · '+(first.beat*spb).toFixed(1)+' 秒';
    name.onclick=()=>{
      positionAt(first.beat*spb);
      $('play').click();
    };
    const lane=document.createElement('div');lane.className='lane';
    for(const note of notes){
      const bar=document.createElement('i');
      bar.style.left=(note.beat*spb/playbackLimit*100)+'%';
      bar.style.width=(note.duration*spb/playbackLimit*100)+'%';
      bar.style.bottom=(6+Math.min(note.degree,14)*1.6)+'px';
      bar.style.background=partColors[partLayer(note)];
      lane.append(bar);
    }
    lane.onclick=event=>{
      const rect=lane.getBoundingClientRect();
      positionAt((event.clientX-rect.left)/rect.width*playbackLimit,true);
    };
    row.append(name,lane);fragment.append(row);
  }
  rows.replaceChildren(fragment);
  $('listenTracks').scrollTop=0;
}
function syncTimeline(t){
  const box=$('listenPosition');
  if(box.hidden)return;
  const readout=clockText(t)+' / '+clockText(playbackLimit);
  if($('positionTime').textContent!==readout)$('positionTime').textContent=readout;
  const fraction=Math.max(0,Math.min(1,t/playbackLimit));
  const cursor=$('partCursor'),at=(fraction*100).toFixed(3);
  if(cursor.dataset.at!==at){
    cursor.dataset.at=at;
    cursor.style.left=at+'%';
  }
  if(!box.open)return;
  $('positionRange').value=t;
  $('trackRows').style.setProperty('--at',fraction);
}
