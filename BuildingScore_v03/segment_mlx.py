"""Experimental SAM3 MLX adapter; run on Apple Silicon only. See README."""
import argparse, json, tempfile, time, hashlib
from segmentation_quality import select_masks
from pathlib import Path
import numpy as np
import cv2
from PIL import Image, ImageOps
from mask_parts import PROMPTS, convert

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
