"""Backend-independent validation, confidence ordering and mask overlap suppression."""
import numpy as np

def select_masks(masks, scores, shape, threshold=.5, overlap=.85):
    masks=np.asarray(masks)
    if masks.ndim==4 and masks.shape[1]==1:masks=masks[:,0]
    if masks.ndim!=3 or tuple(masks.shape[1:])!=tuple(shape):
        raise ValueError(f'Invalid mask dimensions: {masks.shape}; expected N,{shape}')
    scores=np.asarray(scores,dtype=float)
    if scores.shape!=(len(masks),) or not np.isfinite(scores).all() or ((scores<0)|(scores>1)).any():
        raise ValueError('Invalid model confidence scores')
    if not np.isfinite(masks).all():raise ValueError('Nonfinite mask pixels')
    # Never interpret negative logits as True.
    if masks.dtype!=bool and not np.isin(masks,[0,1]).all():raise ValueError('Expected binary masks, not logits')
    selected=[]
    for i in np.argsort(-scores,kind='stable'):
        m=masks[i].astype(bool)
        if scores[i]<threshold or m.sum()<20:continue
        if any(np.count_nonzero(m&old)/max(1,np.count_nonzero(m|old))>overlap for _,old,_ in selected):continue
        selected.append((int(i),m,float(scores[i])))
    return selected
