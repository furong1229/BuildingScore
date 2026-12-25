// Classical, local, seed-based segmentation. Not a trained semantic model.
// Input: RGBA pixels, seed, bounding ROI; output: connected mask and polygon.
export function seedSegment(data,w,h,seed,roi,tolerance=40){
 const [x0,y0,x1,y1]=roi.map((v,i)=>Math.max(0,Math.min(i%2?h-1:w-1,Math.round(v))));
 const x=Math.round(seed[0]),y=Math.round(seed[1]);
 if(x<x0||x>x1||y<y0||y>y1)throw Error('种子必须在限定区域内');
 const rw=x1-x0+1,rh=y1-y0+1,n=rw*rh,mask=new Uint8Array(n),seen=new Uint8Array(n),queue=new Int32Array(n);
 const idx=(a,b)=>4*(b*w+a),seedIdx=idx(x,y),rgb=[data[seedIdx],data[seedIdx+1],data[seedIdx+2]];
 let start=(y-y0)*rw+x-x0,head=0,tail=1;queue[0]=start;seen[start]=1;mask[start]=1;
 function visit(j){if(seen[j])return;seen[j]=1;let p=idx(x0+j%rw,y0+Math.floor(j/rw)),d=Math.hypot(data[p]-rgb[0],data[p+1]-rgb[1],data[p+2]-rgb[2]);if(d<=tolerance){mask[j]=1;queue[tail++]=j}}
 while(head<tail){let j=queue[head++],a=j%rw,b=Math.floor(j/rw);if(a>0)visit(j-1);if(a<rw-1)visit(j+1);if(b>0)visit(j-rw);if(b<rh-1)visit(j+rw)}
 if(tail<16)throw Error('区域太小，请提高容差或更换种子');
 // Directed pixel boundary edges; largest loop is the exterior (holes omitted).
 const stride=rw+1,edges=new Map(),key=(a,b)=>b*stride+a,add=(a,b,c,d)=>{let k=key(a,b);if(!edges.has(k))edges.set(k,[]);edges.get(k).push(key(c,d))};
 for(let j=0;j<n;j++)if(mask[j]){let a=j%rw,b=Math.floor(j/rw);if(b===0||!mask[j-rw])add(a,b,a+1,b);if(a===rw-1||!mask[j+1])add(a+1,b,a+1,b+1);if(b===rh-1||!mask[j+rw])add(a+1,b+1,a,b+1);if(a===0||!mask[j-1])add(a,b+1,a,b)}
 let best=[],bestArea=0;while(edges.size){let s=edges.keys().next().value,c=s,loop=[],guard=0;do{loop.push([c%stride,Math.floor(c/stride)]);let next=edges.get(c);if(!next?.length)break;let k=next.pop();if(!next.length)edges.delete(c);c=k}while(c!==s&&++guard<=4*n);if(c!==s||loop.length<3)continue;let area=Math.abs(loop.reduce((v,p,i)=>{let q=loop[(i+1)%loop.length];return v+p[0]*q[1]-p[1]*q[0]},0));if(area>bestArea){bestArea=area;best=loop}}
 if(best.length<3)throw Error('未获得闭合轮廓');
 let poly=best.filter((p,i)=>{let a=best[(i+best.length-1)%best.length],b=best[(i+1)%best.length];return (p[0]-a[0])*(b[1]-p[1])!==(p[1]-a[1])*(b[0]-p[0])});
 if(poly.length>180)poly=poly.filter((_,i)=>i%Math.ceil(poly.length/180)===0);
 poly=poly.map(p=>[(p[0]+x0)/w,(p[1]+y0)/h]);
 return {polygon:poly,mask,width:rw,height:rh,x0,y0,coverage:tail/n,pixels:tail};
}
