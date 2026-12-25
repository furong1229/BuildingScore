"""Compare a photo with the local atlas. Never infer a location from a style."""
from functools import lru_cache
from pathlib import Path
import hashlib
import io
import json

import cv2
import numpy as np
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent
# Request processing is serialised by the same lock as segmentation.
_RECENT = {}
cv2.setNumThreads(3)


@lru_cache(maxsize=1)
def atlas():
    items = json.loads((ROOT / 'assets/library-0911.json').read_text())
    return {item['id']: item for item in items if (ROOT / item['image']).is_file()}


@lru_cache(maxsize=1)
def originals():
    return {hashlib.sha256((ROOT / item['image']).read_bytes()).digest(): key
            for key, item in atlas().items()}


def features(source):
    with Image.open(source) as raw:
        image = ImageOps.exif_transpose(raw).convert('L')
        image.thumbnail((1024, 1024), Image.Resampling.BILINEAR)
        pixels = np.asarray(image)
    pts, desc = cv2.SIFT_create(nfeatures=2000).detectAndCompute(pixels, None)
    if desc is None or len(pts) < 16:
        return None
    return np.float32([p.pt for p in pts]), desc, image.size


@lru_cache(maxsize=1)
def references():
    return {key: features(ROOT / item['image']) for key, item in atlas().items()}


def inliers(query, reference, matcher):
    if reference is None:
        return 0
    q, qd, size = query
    r, rd, other_size = reference
    near = [a for a, b in matcher.knnMatch(qd, rd, k=2) if a.distance < .75*b.distance]
    if len(near) < 8:
        return 0
    reverse = matcher.match(rd[[a.trainIdx for a in near]], qd)
    pairs = [a for a, b in zip(near, reverse) if a.queryIdx == b.trainIdx]
    if len(pairs) < 8:
        return 0
    src = q[[m.queryIdx for m in pairs]]
    dst = r[[m.trainIdx for m in pairs]]
    transform, mask = cv2.findHomography(src, dst, cv2.RANSAC, 4.0)
    if transform is None:
        return 0
    # A logo, a small piece of lettering or a single line of windows is insufficient.
    keep = mask.ravel().astype(bool)
    for points, (w, h) in ((src[keep], size), (dst[keep], other_size)):
        if cv2.contourArea(cv2.convexHull(points)) < w*h*.02:
            return 0
    return len(np.unique(src[keep].round(1), axis=0))


def closest(query, bank):
    if query is None:
        return None
    matcher = cv2.BFMatcher(cv2.NORM_L2)
    hits = sorted(((inliers(query, ref, matcher), key) for key, ref in bank.items()), reverse=True)
    # Conservative retrieval guards, not confidence percentages.
    if not hits or hits[0][0] < 16 or (len(hits) > 1 and hits[0][0] < 2*hits[1][0]):
        return None
    return hits[0][1]


def match_photo(body):
    digest = hashlib.sha256(body).digest()
    if digest in _RECENT:
        return _RECENT[digest]
    key = originals().get(digest)
    exact = key is not None
    if not exact:
        query = features(io.BytesIO(body))
        if query is not None:
            key = closest(query, references())
    # Return a reference to an existing architectural record, never its preset or masks.
    match = {'id': key, 'architecture': atlas()[key]['architecture'], 'exact': exact} if key else None
    if len(_RECENT) >= 128:
        _RECENT.pop(next(iter(_RECENT)))
    _RECENT[digest] = match
    return match
