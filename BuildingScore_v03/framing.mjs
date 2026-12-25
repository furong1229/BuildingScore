// Bounds are stored in original-photo fractions. Screen pixels and export pixels never mix.
const $=id=>document.getElementById(id);
export const whole={x:0,y:0,w:1,h:1};
export const isWhole=r=>r.w>=.999999&&r.h>=.999999;
const limit=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const sizeOf=source=>[source.naturalWidth||source.width,source.naturalHeight||source.height];
function centered(r,w,h){
  return {x:limit(r.x+(r.w-w)/2,0,1-w),y:limit(r.y+(r.h-h)/2,0,1-h),w,h};
}
export function frameRatio(source,r=whole){
  const [w,h]=sizeOf(source);
  return w*r.w/(h*r.h);
}
export function fitRatio(source,r,ratio){
  if(!ratio)return r;
  const factor=ratio/frameRatio(source);
  return centered(r,Math.min(r.w,r.h*factor),Math.min(r.h,r.w/factor));
}
export function movieSize(ratio){
  const even=n=>Math.max(2,Math.round(640*n)*2);
  return {w:even(Math.min(1,ratio)),h:even(Math.min(1,1/ratio))};
}
export function cropImage(source,r,buffer,fullResolution=false){
  if(isWhole(r)&&source.width&&source.height&&!source.naturalWidth&&!fullResolution)return source;
  const [w,h]=sizeOf(source);
  const scale=fullResolution?1:Math.min(1,2048/Math.max(w*r.w,h*r.h));
  const width=Math.max(1,Math.round(w*r.w*scale)),height=Math.max(1,Math.round(h*r.h*scale));
  if(buffer.width!==width||buffer.height!==height){buffer.width=width;buffer.height=height}
  const g=buffer.getContext('2d');
  g.clearRect(0,0,width,height);
  g.drawImage(source,w*r.x,h*r.y,w*r.w,h*r.h,0,0,width,height);
  return buffer;
}

export function chooseFrame(photo,selection,formats,lock,onApply,onClose){
  const modal=$('cropDialog'),area=$('cropSurface'),stage=$('cropPhoto'),box=$('cropBox');
  const zoom=$('cropZoom'),shape=$('cropRatios'),aspect=frameRatio(photo);
  const options=[{id:'free',ratio:'自由'},{id:'source',ratio:'原比例',w:aspect,h:1},...formats];
  let rect={...selection},ratioId=lock||'free',drag=null;
  const ratio=()=>{const f=options.find(o=>o.id===ratioId);return f.w?f.w/f.h:0};
  cropImage(photo,whole,$('cropSource'));
  function display(){
    for(const [prop,v] of Object.entries({left:rect.x,top:rect.y,width:rect.w,height:rect.h})){
      box.style[prop]=(v*100)+'%';
    }
    const z=1/Math.max(rect.w,rect.h);
    zoom.value=String(z);
    $('zoomReadout').textContent=z.toFixed(2)+'×';
    for(const button of shape.children)button.setAttribute('aria-pressed',String(button.dataset.ratio===ratioId));
  }
  function reset(){ratioId='free';rect={...whole};display()}
  $('cropReset').onclick=reset;
  shape.replaceChildren(...options.map(f=>{
    const button=document.createElement('button');
    button.type='button';button.dataset.ratio=f.id;button.textContent=f.ratio;
    button.onclick=()=>{
      ratioId=f.id;
      if(ratio()){
        const a=fitRatio(photo,whole,ratio()),span=Math.max(rect.w,rect.h);
        rect=centered(rect,a.w*span,a.h*span);
      }
      display();
    };
    return button;
  }));
  function rescale(z){
    const k=1/(limit(z,1,Number(zoom.max))*Math.max(rect.w,rect.h));
    rect=centered(rect,rect.w*k,rect.h*k);display();
  }
  zoom.oninput=()=>rescale(Number(zoom.value));
  const move=(start,dx,dy)=>({...start,x:limit(start.x+dx,0,1-start.w),y:limit(start.y+dy,0,1-start.h)});
  box.onkeydown=e=>{
    const n=e.shiftKey?.05:.008;
    const delta={ArrowUp:[0,-n],ArrowDown:[0,n],ArrowLeft:[-n,0],ArrowRight:[n,0]}[e.key];
    if(delta)rect=move(rect,...delta);
    else if(['+','=','-'].includes(e.key))rescale(Number(zoom.value)+(e.key==='-'?-.1:.1));
    else return;
    e.preventDefault();display();
  };
  box.onpointerdown=e=>{
    if(drag||e.button!==0)return;
    e.preventDefault();box.focus({preventScroll:true});
    box.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,grip:e.target.dataset.grip,x:e.clientX,y:e.clientY,start:rect};
  };
  box.onpointermove=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const {width,height}=stage.getBoundingClientRect();
    const {grip,start:r}=drag,dx=(e.clientX-drag.x)/width,dy=(e.clientY-drag.y)/height;
    if(!grip)rect=move(r,dx,dy);
    else{
      const west=grip.includes('w'),north=grip.includes('n');
      const ax=west?r.x+r.w:r.x,ay=north?r.y+r.h:r.y;
      const maxW=west?ax:1-ax,maxH=north?ay:1-ay;
      let w=r.w+(west?-dx:dx),h=r.h+(north?-dy:dy);
      // Constrain both edges against their opposite corner, even with a portrait photo in landscape.
      if(ratio()){
        const a=ratio()/aspect,max=Math.min(maxH,maxW/a);
        const projected=(w*a*width*width+h*height*height)/(a*a*width*width+height*height);
        h=limit(projected,Math.min(max,Math.max(.125/Math.max(1,a),30/height,30/(width*a))),max);
        w=h*a;
      }else{
        w=limit(w,Math.min(maxW,Math.max(.125,34/width)),maxW);
        h=limit(h,Math.min(maxH,Math.max(.125,34/height)),maxH);
      }
      rect={x:west?ax-w:ax,y:north?ay-h:ay,w,h};
    }
    display();
  };
  box.onlostpointercapture=box.onpointerup=box.onpointercancel=e=>{if(e.pointerId===drag?.id)drag=null};
  $('cropCancel').onclick=()=>modal.close();
  $('cropApply').onclick=()=>{onApply(rect,ratioId);modal.close()};
  function layout(){
    const w=Math.min(area.clientWidth-36,(area.clientHeight-36)*aspect);
    stage.style.width=w+'px';stage.style.height=w/aspect+'px';
  }
  const watcher=new ResizeObserver(layout);
  modal.onclose=()=>{watcher.disconnect();drag=null;onClose()};
  modal.showModal();watcher.observe(area);layout();display();
}
