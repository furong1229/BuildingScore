// Run in a local browser on the project's preview origin. Only the library's
// public sample files are eligible. The player always uses the full-size source photo.
async () => {
  const list=await (await fetch('assets/library-097.json')).json();
  const canvas=document.createElement('canvas');
  canvas.width=356; canvas.height=220;
  const g=canvas.getContext('2d',{alpha:false});
  const output={};
  for(const {id,image} of list){
    if(!/^[a-z0-9-]+$/.test(id)||image!=='assets/'+id+'.jpg')throw Error('Invalid photo');
    const photo=new Image();photo.src=image;
    await photo.decode();
    const w=photo.naturalWidth,h=photo.naturalHeight;
    const W=canvas.width,H=canvas.height;
    const scale=Math.max(W/w,H/h),x=(W-w*scale)*.5,y=(H-h*scale)*.5;
    g.imageSmoothingEnabled=true;
    g.imageSmoothingQuality='high';
    if(w/h<.95){
      // Keep tall landmarks visible from crown to base, just as in the player.
      g.save();
      g.filter='blur(12px) brightness(0.72)';
      g.drawImage(photo,x-32,y-32,w*scale+64,h*scale+64);
      g.restore();
      g.drawImage(photo,(W-w*H/h)*.5,0,w*H/h,H);
    }else g.drawImage(photo,x,y,w*scale,h*scale);
    const preview=canvas.toDataURL('image/webp',.74);
    if(!preview.startsWith('data:image/webp;'))throw Error('WebP encoder unavailable');
    output[id]=preview;
  }
  return output;
}
