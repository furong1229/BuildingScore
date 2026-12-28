"""Extract playable strokes and outlines from verified binary instance masks."""
import cv2
import numpy as np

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
