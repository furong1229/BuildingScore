"""Experimental SAM3 MLX adapter; run on Apple Silicon only. See README."""
import argparse, json, tempfile, time, hashlib
from segmentation_quality import select_masks
from pathlib import Path
import numpy as np
import cv2
from PIL import Image, ImageOps
PROMPTS={'roof':'melody','roof eave':'melody','column':'pulse','window':'pulse','arch':'melody','stone platform':'bass','building ornament':'detail','door':'pulse','tower':'melody','pediment':'melody','facade panel':'pulse','wall':'bass','staircase':'bass','balcony':'pulse','decorative ornament':'detail','stone balustrade':'pulse','railing':'pulse','beam':'pulse','painted beam':'pulse','bracket':'detail','dougong brackets':'detail','pillar':'pulse','window frame':'pulse','glass panel':'pulse','finial':'detail','lattice door':'pulse','metal wall':'melody','curved facade':'melody','glass facade':'pulse','building facade':'melody','terrace':'bass','concrete slab':'bass','stone wall':'bass'}
def convert(mask, role, ident, label='unknown'):
    m=np.asarray(mask).squeeze()
    if m.ndim!=2 or not np.isfinite(m).all() or not np.isin(m,[0,1]).all():raise ValueError('Expected a 2D binary mask')
    m=m.astype(np.uint8); h,w=m.shape
    original=m.copy()
    n, labels, stats, _=cv2.connectedComponentsWithStats(m,8)
    if n<=1:return None
    j=1+np.argmax(stats[1:,cv2.CC_STAT_AREA]); m=(labels==j).astype(np.uint8)
    if m.sum()<max(20,h*w*.0001):return None
    cs,_=cv2.findContours(m,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
    c=max(cs,key=cv2.contourArea); p=cv2.approxPolyDP(c,max(1,cv2.arcLength(c,True)*.003),True).reshape(-1,2)
    if len(p)<3:return None
    x,y,bw,bh=cv2.boundingRect(c)
    if role=='melody':
        path=[]
        for xx in np.unique(np.linspace(x,x+bw-1,17).round().astype(int)):
            yy=np.flatnonzero(m[:,xx]);
            if len(yy):path.append([xx/w,int(yy[0])/h])
    else:
        # Principal axis is approximate; use mask-supported slice medians, not box-only paths.
        path=[]; vertical=bh>bw
        for k in np.unique(np.linspace(y if vertical else x,(y+bh-1) if vertical else (x+bw-1),12).round().astype(int)):
            v=np.flatnonzero(m[k,:] if vertical else m[:,k]);
            if len(v):
                mid=int(v[np.argmin(abs(v-np.median(v)))])
                path.append([mid/w,k/h] if vertical else [k/w,mid/h])
    if len(path)<2:return None
    all_contours,hierarchy=cv2.findContours(original,cv2.RETR_CCOMP,cv2.CHAIN_APPROX_SIMPLE)
    contours=[];holes=[]
    for idx,contour in enumerate(all_contours):
        ring=cv2.approxPolyDP(contour,max(.5,cv2.arcLength(contour,True)*.002),True).reshape(-1,2)
        if len(ring)>=3:
            (holes if hierarchy[0][idx][3]>=0 else contours).append((ring/np.array([w,h])).tolist())
    # Keep only the longest connected path: no strokes across holes or background.
    runs=[];run=[]
    for point in path:
        if run:
            a=np.array(run[-1])*[w,h];b=np.array(point)*[w,h]
            line=np.rint(np.linspace(a,b,max(2,int(np.linalg.norm(b-a)*2)))).astype(int)
            if not all(m[min(h-1,y),min(w-1,x)] for x,y in line):
                runs.append(run);run=[]
        run.append(point)
    runs.append(run);path=max(runs,key=len)
    if len(path)<2:return None
    return {'contours':contours,'holes':holes,'retainedAreaRatio':float(m.sum()/max(1,original.sum())),'id':ident,'role':role,'label':label,'polygon':(p/np.array([w,h])).tolist(),'path':path,'areaRatio':float(m.sum()/(h*w))}
def main():
    ap=argparse.ArgumentParser();ap.add_argument('image');ap.add_argument('--out',default='segmented');ap.add_argument('--threshold',type=float,default=.5);ap.add_argument('--prompts',nargs='+',default=list(PROMPTS));ap.add_argument('--checkpoint',type=Path);a=ap.parse_args()
    from sam3_mlx import run
    out=Path(a.out);out.mkdir(parents=True,exist_ok=True); im=ImageOps.exif_transpose(Image.open(a.image)).convert('RGB');im.save(out/'input.png'); w,h=im.size
    parts=[]; accepted=[]; report=[]
    for k,prompt in enumerate(a.prompts):
        role=PROMPTS.get(prompt.lower()); t=time.monotonic(); target=out/f'prompt_{k:02d}';target.mkdir(exist_ok=True)
        # Separate prompts retain their own scores and masks for review.
        run(image_path=str(out/'input.png'),prompt=prompt,output_dir=str(target),confidence_threshold=a.threshold,
            weights_path=a.checkpoint.parent if a.checkpoint else None)
        masks=np.load(target/'masks.npy',allow_pickle=False); count=0
        prediction=json.loads((target/'prediction.json').read_text())
        for i,m,confidence in select_masks(masks,prediction['scores'],(h,w),a.threshold):
            if m.shape!=(h,w):raise ValueError(f'Mask size mismatch: {m.shape}')
            if any((m&old).sum()/max(1,(m|old).sum())>.85 for old in accepted):continue
            ys,xs=np.where(m); inferred=role or ('melody' if len(xs) and (xs.max()-xs.min())>2*(ys.max()-ys.min()+1) else 'pulse'); c=convert(m,inferred,f'{k}_{i}',prompt)
            if c:
                c.update(semanticLabel=prompt,confidence=confidence,provenance={'backend':'sam3-mlx','version':'0.4.15','prompt':prompt,'threshold':a.threshold},reviewStatus='unreviewed')
                parts.append(c);accepted.append(m);count+=1
        report.append({'prompt':prompt,'raw':len(masks),'accepted':count,'seconds':round(time.monotonic()-t,2)})
        print(report[-1],flush=True)
    (out/'building.json').write_text(json.dumps({'schemaVersion':2,'imageId':hashlib.sha256((out/'input.png').read_bytes()).hexdigest(),'orientation':'exif-transposed','source':'sam3-mlx-unreviewed','imageWidth':w,'imageHeight':h,'components':parts},indent=2));(out/'report.json').write_text(json.dumps(report,indent=2))
if __name__=='__main__':main()
