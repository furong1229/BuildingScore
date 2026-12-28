"""Common architecture prompts and mask processing for both SAM 3 launchers."""
import argparse
from collections import Counter
from dataclasses import dataclass
import hashlib
import json
from pathlib import Path
import time

import cv2
import numpy as np
from PIL import Image, ImageOps

from mask_parts import PROMPTS, convert
from local_models import ANALYSIS_REVISION, BACKEND, SAM3_MODEL
from segmentation_quality import select_masks


VERSION = ANALYSIS_REVISION
BASE_PROMPTS = ('roof', 'window', 'column', 'door', 'staircase')
ROOF_DETAILS = ('roof eave', 'stone balustrade', 'arch', 'beam')
FACADE_DETAILS = ('glass facade', 'curved facade', 'metal wall', 'balcony',
                  'stone wall', 'concrete slab', 'terrace')
MAX_PARTS = 160
ANALYSIS_EDGE = 1440


@dataclass
class Detection:
    part: dict
    mask: np.ndarray
    box: tuple


def mask_box(mask):
    height, width = mask.shape
    x, y, w, h = cv2.boundingRect(mask.view(np.uint8))
    return (x / width, y / height, (x + w) / width, (y + h) / height)


def box_area(box):
    left, top, right, bottom = box
    return max(0, right - left) * max(0, bottom - top)


def overlap_box(a, b):
    return (max(a[0], b[0]), max(a[1], b[1]), min(a[2], b[2]), min(a[3], b[3]))


def merge_parts(detections):
    kept = []
    for detection in sorted(detections, key=lambda d: -d.part['confidence']):
        duplicate = False
        for old in kept:
            if not box_area(overlap_box(detection.box, old.box)):
                continue
            intersection = np.count_nonzero(detection.mask & old.mask)
            union = np.count_nonzero(detection.mask | old.mask)
            if intersection > .83 * union:
                duplicate = True
                break
        if not duplicate:
            kept.append(detection)
    return kept


def choose_subject(detections):
    candidates = []
    for _, mask, confidence in detections:
        area = float(mask.mean())
        if area < .035 or area > .95:
            continue
        bounds = mask_box(mask)
        x = (bounds[0] + bounds[2]) / 2
        # Prefer a large building near the centre of the photograph.
        rank = confidence * area**.5 * (1 - .48 * abs(x - .5))
        candidates.append((rank, bounds, confidence))
    if not candidates:
        return None
    _, bounds, confidence = max(candidates)
    return {'bounds': bounds, 'confidence': confidence, 'prompt': 'building'}


def focus_parts(parts, subject):
    if not subject:
        return parts, None
    left, top, right, bottom = subject['bounds']
    padding = min(.045, max(.025, (right - left) * .05))
    region = (left - padding, top - .055, right + padding, bottom + .09)
    near = [part for part in parts
            if box_area(overlap_box(part.box, region)) >= .60 * box_area(part.box)]
    # An incomplete subject detection must not discard most of the evidence.
    total_area = sum(p.part['areaRatio'] for p in parts)
    covered_area = sum(p.part['areaRatio'] for p in near)
    if len(near) < max(2, len(parts) * .60) or covered_area < total_area * .65:
        return parts, None
    return near, subject


def analyze(image, checkpoint, prompts=None, threshold=.5):
    from sam3_torch import EDGE, Sam3Torch

    start = time.monotonic()
    image_width, image_height = image.size
    identity = hashlib.sha256(f'{image_width}x{image_height}:'.encode())
    identity.update(image.tobytes())
    image.thumbnail((ANALYSIS_EDGE, ANALYSIS_EDGE), Image.Resampling.LANCZOS)
    width, height = image.size
    model = Sam3Torch(checkpoint, image)
    prepare_seconds = round(time.monotonic() - start, 3)
    report = []
    detected = []

    def predict(prompt, threshold, stage):
        started = time.monotonic()
        masks, scores = model.predict(prompt, threshold)
        selected = select_masks(masks, scores, (height, width), threshold)
        if stage == 'subject':
            accepted = len(selected)
        else:
            accepted = 0
            for index, mask, confidence in selected:
                part = convert(mask, PROMPTS.get(prompt, 'melody'), f'{len(report)}_{index}', prompt)
                if not part:
                    continue
                part.update(semanticLabel=prompt, confidence=confidence, reviewStatus='unreviewed',
                            provenance={'backend': BACKEND, 'version': VERSION,
                                        'prompt': prompt, 'threshold': threshold,
                                        'stage': stage})
                detected.append(Detection(part, mask, mask_box(mask)))
                accepted += 1
        report.append({'prompt': prompt, 'stage': stage, 'threshold': threshold,
                       'raw': len(masks), 'accepted': accepted,
                       'seconds': round(time.monotonic() - started, 3)})
        return selected if stage == 'subject' else None

    if prompts:
        for prompt in prompts:
            predict(prompt, threshold, 'manual')
        parts, focused_subject = merge_parts(detected), None
        visible_roof = any(d.part['semanticLabel'] == 'roof' for d in parts)
        plan = 'manual'
    else:
        subject = choose_subject(predict('building', .40, 'subject'))
        for prompt in BASE_PROMPTS:
            predict(prompt, .44, 'common')

        subject_area = box_area(subject['bounds']) if subject else .25
        visible_roof = any(d.part['semanticLabel'] == 'roof'
                           and d.part['areaRatio'] >= max(.006, subject_area * .035)
                           for d in detected)
        common_count = len(detected)
        if visible_roof:
            for prompt in ROOF_DETAILS:
                predict(prompt, .36, 'detail')
        # Modern buildings can also have a visible roof. If that route found no details,
        # check for façade articulation as well.
        used_facade_prompts = not visible_roof or len(detected) == common_count
        if used_facade_prompts:
            for prompt in FACADE_DETAILS:
                predict(prompt, .32, 'detail')
        parts, focused_subject = focus_parts(merge_parts(detected), subject)
        if len(parts) < 3 or len({p.part['semanticLabel'] for p in parts}) < 2:
            # Sparse first passes get alternate parts rather than repeated synthetic masks.
            additions = ('dome', 'wall') if visible_roof else ('arch', 'dome', 'wall')
            if not used_facade_prompts:
                additions += ('glass facade', 'curved facade', 'balcony')
            for prompt in additions:
                predict(prompt, .32, 'supplement')
            parts, focused_subject = focus_parts(merge_parts(detected), subject)

        plan = ('roof-and-facade' if visible_roof and used_facade_prompts
                else 'roof-detail' if visible_roof else 'facade-detail')

    types = Counter(p.part['semanticLabel'] for p in parts)
    if parts and len(types) >= 2:
        hint = 'roof-led' if visible_roof and types['roof'] else 'facade-led'
    else:
        hint = 'uncertain'
    components = [d.part for d in parts[:MAX_PARTS]]
    building = {
        'schemaVersion': 2, 'imageId': identity.hexdigest(), 'orientation': 'exif-transposed',
        "source": BACKEND + ("-manual-unreviewed" if prompts else "-auto-unreviewed"),
        'imageWidth': image_width, 'imageHeight': image_height,
        'components': components,
        'analysis': {
            'version': VERSION, 'backend': BACKEND, 'subject': focused_subject,
            'formHint': hint, 'promptPlan': plan,
            'modelRevision': SAM3_MODEL.revision, 'encoderEdge': EDGE,
            'modelInputSize': [width, height], 'prepareSeconds': prepare_seconds,
            'seconds': round(time.monotonic() - start, 3), 'candidateCount': len(parts),
            'truncated': len(parts) > MAX_PARTS,
        },
    }
    return building, report


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('image', type=Path)
    parser.add_argument('--checkpoint', required=True, type=Path)
    parser.add_argument('--out', required=True, type=Path)
    parser.add_argument('--prompts', nargs='+')
    parser.add_argument('--threshold', type=float, default=.5)
    args = parser.parse_args()
    with Image.open(args.image) as source:
        image = ImageOps.exif_transpose(source).convert('RGB')
    building, report = analyze(image, args.checkpoint, args.prompts, args.threshold)
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / 'building.json').write_text(json.dumps(building), encoding='utf-8')
    (args.out / 'report.json').write_text(json.dumps(report), encoding='utf-8')


if __name__ == '__main__':
    main()
