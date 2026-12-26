"""Find architectural objects at two scales and segment their contours on CPU."""
import argparse
from collections import Counter
from dataclasses import dataclass
import hashlib
import json
import os
from pathlib import Path
import re
import time

import numpy as np
from PIL import Image, ImageOps

from building_analysis import Detection, box_area, choose_subject, focus_parts, mask_box, merge_parts, overlap_box
from local_models import BACKEND_LABELS, DINO_MODEL, SAM2_MODEL
from segment_mlx import PROMPTS, convert

BACKEND = BACKEND_LABELS["cpu"]
VERSION = "4"
SCENE = {
    "building": "building", "person": "person", "tree": "tree",
    "water": "water", "waterfall": "waterfall", "barrier": "barricade",
}
BACKGROUND = frozenset(SCENE) - {"building"}
OVERVIEW = {
    "roof": "roof", "tower": "tower", "staircase": "stairs", "arch": "arch",
    "column": "column", "wall": "wall", "terrace": "terrace", "railing": "railing",
}
FACADE = {
    "roof": "roof", "window": "window", "door": "door", "column": "column",
    "arch": "arch", "railing": "railing", "staircase": "staircase", "balcony": "balcony",
    "beam": "beam", "glass facade": "glass facade", "wall": "wall",
}
UPPER_DETAILS = {
    "roof": "roof", "roof eave": "eaves", "window": "window", "column": "column",
    "arch": "arch", "railing": "railing", "beam": "beam", "finial": "finial",
}
LOWER_DETAILS = {
    "window": "window", "door": "door", "column": "column", "arch": "arch",
    "railing": "railing", "staircase": "stairs", "balcony": "balcony",
    "glass facade": "glass wall", "wall": "wall",
}
BASE_DETAILS = {
    "door": "door", "column": "column", "staircase": "stairs", "railing": "railing",
    "stone balustrade": "stone balustrade", "arch": "arch", "terrace": "terrace",
}
ROOFLINE_DETAILS = {"roof": "roof", "roof eave": "roof eaves", "signboard": "plaque", "beam": "beam"}
ENHANCED_ENTRANCE = {"column": "wooden column", "door": "door", "window": "window", "beam": "beam"}
BALUSTRADE_DETAILS = {"railing": "railing", "stone balustrade": "stone balustrade", "staircase": "stairs"}
MAX_BOXES = 48
MAX_DETAIL_BOXES = 64
MAX_BACKGROUND = 12
MASK_BATCH = 8
AUTO_THRESHOLD = .23


@dataclass(frozen=True)
class Candidate:
    label: str
    phrase: str
    box: tuple
    score: float
    stage: str
    threshold: float | None = None


def padded_bounds(boxes, width, height):
    """Zoom in only when the whole-image detections give a reliable area to inspect."""
    if not boxes:
        return (0, 0, width, height)
    left = min(item.box[0] for item in boxes)
    top = min(item.box[1] for item in boxes)
    right = max(item.box[2] for item in boxes)
    bottom = max(item.box[3] for item in boxes)
    if box_area((left, top, right, bottom)) < .16 * width * height:
        return (0, 0, width, height)
    return (max(0, int(left - .08 * width)), max(0, int(top - .08 * height)),
            min(width, round(right + .08 * width)), min(height, round(bottom + .10 * height)))


def local_views(region, candidates, photo_width, photo_height):
    left, top, right, bottom = region
    width, height = right - left, bottom - top
    core = next((c.box for c in sorted(candidates, key=lambda c: -c.score)
                 if c.label == "building" and c.score >= .34
                 and .10 < (c.box[2]-c.box[0]) / photo_width < .57
                 and .22 < (c.box[3]-c.box[1]) / photo_height < .73), None)
    if core is None:
        roofs = [c for c in candidates if c.label == "roof" and c.score >= .23
                 and .12 < (c.box[2]-c.box[0]) / photo_width < .58
                 and c.box[3] < photo_height * .69]
        if len(roofs) >= 2:
            anchor = max(roofs, key=lambda c: c.score)
            aligned = [c for c in roofs if abs(c.box[0]+c.box[2]-anchor.box[0]-anchor.box[2]) < .23 * photo_width]
            if len(aligned) >= 2:
                core = (min(c.box[0] for c in aligned), min(c.box[1] for c in aligned),
                        max(c.box[2] for c in aligned), max(c.box[3] for c in aligned))
    if core is not None:
        x0, y0, x1, y1 = core
        return (
            ("upper", (max(0, round(x0-.10*photo_width)), max(0, round(y0-.03*photo_height)),
                       min(photo_width, round(x1+.10*photo_width)), min(photo_height, round(y1+.12*photo_height))),
             UPPER_DETAILS),
            ("lower", (left, max(0, round(y1-.11*photo_height)), right,
                       min(photo_height, round(y1+.30*photo_height))), BASE_DETAILS),
        )
    # Overlap crops so components close to the cut are visible in at least one view.
    if width > 1.75 * height:
        return (
            ("left", (left, top, left + round(.66 * width), bottom), FACADE),
            ("right", (left + round(.34 * width), top, right, bottom), FACADE),
        )
    return (
        ("upper", (left, top, right, top + round(.66 * height)), UPPER_DETAILS),
        ("lower", (left, top + round(.34 * height), right, bottom), LOWER_DETAILS),
    )


def roof_and_platform_views(region, candidates, width, height):
    """Refine a detected stacked roof and its entrance, including each side of the stair."""
    roofs = [part for part in candidates if part.label == "roof"
             and part.score >= .22 and .12 * width < part.box[2] - part.box[0] < .68 * width]
    if not roofs:
        return []
    principal = max(roofs, key=lambda part: part.score).box
    aligned = [part.box for part in roofs
               if abs(part.box[0] + part.box[2] - principal[0] - principal[2]) < .22 * width]
    if len(aligned) < 2 or max(box[3] for box in aligned) - min(box[3] for box in aligned) < .095 * height:
        return []

    # Snap the anchors before deriving crops. Small processor-dependent changes
    # at a detector box boundary must not move a search window by a pixel.
    def snap(box):
        return tuple(round(128 * edge / side) * side / 128 for edge, side in zip(box, (width, height) * 2))

    roof_left, roof_top, roof_right, roof_bottom = snap((
        min(box[0] for box in aligned), min(box[1] for box in aligned),
        max(box[2] for box in aligned), max(box[3] for box in aligned),
    ))
    center = (roof_left + roof_right) / 2
    stairs = [part for part in candidates
              if part.label == "staircase" and part.score >= .23
              and abs((part.box[0] + part.box[2]) / 2 - center) < .11 * width
              and roof_bottom - .035 * height < part.box[1] < roof_bottom + .20 * height
              and .06 * height < part.box[3] - part.box[1] < .36 * height
              and part.box[2] - part.box[0] < .35 * width]
    if not stairs:
        return []
    stair_left, stair_top, stair_right, stair_end = snap(max(stairs, key=lambda part: part.score).box)
    stair_height = stair_end - stair_top
    stair_center = (stair_left + stair_right) / 2
    upper = snap(min(aligned, key=lambda box: box[1]))
    crown_x = (upper[0] + upper[2]) / 2
    crown_half_width = .39 * (upper[2] - upper[0])
    views = []

    def add(stage, bounds, prompts, threshold):
        x0, y0, x1, y1 = bounds
        view = (max(0, round(x0)), max(0, round(y0)), min(width, round(x1)), min(height, round(y1)))
        if view[2] - view[0] >= 24 and view[3] - view[1] >= 24:
            views.append((stage, view, prompts, threshold))

    add("roofline", (roof_left - .055 * width, roof_top - .025 * height,
                     roof_right + .055 * width, roof_bottom + .065 * height), ROOFLINE_DETAILS, .195)
    add("crown", (crown_x - crown_half_width, upper[1] - .04 * height,
                  crown_x + crown_half_width, upper[1] + .42 * (upper[3] - upper[1])),
        {"finial": "ornament"}, .195)
    add("entrance", (roof_left - .005 * width, roof_bottom - .025 * height,
                     roof_right + .005 * width, stair_top - .015 * height), ENHANCED_ENTRANCE, .19)

    left, _, right, _ = region
    wings = ((left, stair_center - .022 * width), (stair_center + .022 * width, right))
    # Overlapping strips follow the scale of the observed stair. The masks are
    # still inferred in the whole photo, so a strip never becomes a drawn edge.
    for side, (x0, x1) in zip(("left", "right"), wings):
        for tier, (start, end) in enumerate(((-.32, .18), (-.02, .44), (.25, .75))):
            prompts = BALUSTRADE_DETAILS if tier == 0 else {"stone balustrade": "stone balustrade"}
            add(f"platform-{side}-{tier}", (x0, stair_top + start * stair_height,
                                           x1, stair_top + end * stair_height), prompts, .18)
    return views


def eave_band_views(candidates, width, height):
    roof_edges = []
    roofs = [part for part in candidates if part.label == "roof" and part.score >= .21
             and part.stage in {"roofline", "overview", "facade"} and part.box[2] - part.box[0] > .12 * width]
    for part in sorted(roofs, key=lambda item: -item.score):
        if any(abs(part.box[3] - old.box[3]) < .035 * height for old in roof_edges):
            continue
        roof_edges.append(part)
    for index, part in enumerate(sorted(roof_edges[:3], key=lambda item: item.box[3])):
        x0, y0, x1, y1 = (round(128 * edge / side) * side / 128
                          for edge, side in zip(part.box, (width, height) * 2))
        view = (max(0, round(x0 - .027 * width)), max(0, round(y1 - max(.024 * height, .25 * (y1 - y0)))),
                min(width, round(x1 + .027 * width)), min(height, round(y1 + .024 * height)))
        if view[3] - view[1] >= 24:
            yield f"eave-band-{index}", view, {"beam": "beam", "frieze": "decorative band"}, .21


def distinct_boxes(candidates):
    kept = []
    for new in sorted(candidates, key=lambda c: -c.score):
        area = box_area(new.box)
        for old in kept:
            if (old.label in SCENE) != (new.label in SCENE):
                continue
            intersection = box_area(overlap_box(new.box, old.box))
            old_area = box_area(old.box)
            same_opening = {old.label, new.label} <= {"arch", "door", "window"}
            same_object = .70 if old.label == new.label or same_opening else .83
            if intersection > same_object * (area + old_area - intersection):
                break
            if (old.label == new.label and intersection > .93 * min(area, old_area)
                    and min(area, old_area) > .55 * max(area, old_area)):
                break
        else:
            kept.append(new)
    return kept


def select_boxes(candidates, clutter, max_parts=MAX_BOXES):
    subjects, parts = [], []
    for box in distinct_boxes(candidates):
        (subjects if box.label == "building" else parts).append(box)
    # Keep the types that were detected before filling the remaining slots with repeats.
    first = {}
    rest = []
    for box in parts:
        if box.label in first:
            rest.append(box)
        else:
            first[box.label] = box
    background = []
    counts = Counter()
    for box in distinct_boxes(clutter):
        limit = 6 if box.label == "person" else 2
        if counts[box.label] < limit:
            background.append(box)
            counts[box.label] += 1
    return background[:MAX_BACKGROUND] + subjects[:2] + (list(first.values()) + rest)[:max_parts]


class Detector:
    def __init__(self, directory):
        import torch
        from transformers import AutoModelForZeroShotObjectDetection, AutoProcessor

        self.torch = torch
        self.processor = AutoProcessor.from_pretrained(directory, local_files_only=True)
        self.model = AutoModelForZeroShotObjectDetection.from_pretrained(
            directory, local_files_only=True, use_safetensors=True,
        ).eval()

    def search(self, photo, view, prompts, threshold, stage):
        if not prompts:
            return []
        left, top, right, bottom = view
        width, height = right - left, bottom - top
        caption = ""
        spans = {}
        for label, phrase in prompts.items():
            spans[label] = (len(caption), len(caption) + len(phrase))
            caption += phrase + ". "
        caption = caption.strip()
        # Grounding DINO predicts scores per text token. Assemble the score for each
        # supplied phrase from its own tokens, even when several phrases hit one box.
        offsets = self.processor.tokenizer(caption, return_offsets_mapping=True)["offset_mapping"]
        inputs = self.processor(
            images=photo.crop(view), text=caption,
            size={"shortest_edge": 640, "longest_edge": 1024}, return_tensors="pt",
        )
        with self.torch.inference_mode():
            output = self.model(**inputs)
            probabilities = output.logits[0].sigmoid().numpy()
        by_phrase = {}
        for label, (start, end) in spans.items():
            indices = [i for i, (a, b) in enumerate(offsets[:probabilities.shape[1]])
                       if start <= a < b <= end]
            if indices:
                phrase_scores = probabilities[:, indices]
                score = phrase_scores.mean(axis=1)
                # Keep the material-specific name only when the glass token also agrees.
                if label == "glass facade" and stage != "prompt":
                    score[(score < .31) | (phrase_scores[:, 0] < .24)] = -1
                if label == "door" and stage != "prompt":
                    score[score < .25] = -1
                by_phrase[label] = score
        if not by_phrase:
            return []
        labels = tuple(by_phrase)
        scores = np.stack(tuple(by_phrase.values()), axis=1)
        winners = scores.argmax(axis=1)
        proposals = []
        for (cx, cy, w, h), index, score in zip(output.pred_boxes[0].numpy(), winners, scores.max(axis=1)):
            if score < threshold:
                continue
            label = labels[index]
            box = (left + max(0., float((cx - w / 2) * width)),
                   top + max(0., float((cy - h / 2) * height)),
                   left + min(width, float((cx + w / 2) * width)),
                   top + min(height, float((cy + h / 2) * height)))
            if box[2] - box[0] < 4 or box[3] - box[1] < 4:
                continue
            if label != "building" and box_area(box) > .85 * photo.width * photo.height:
                continue
            # Let a neighbouring view supply the complete object when a crop cuts it.
            at_cut = ((left > 0 and box[0] <= left + 2) or (top > 0 and box[1] <= top + 2)
                      or (right < photo.width and box[2] >= right - 2)
                      or (bottom < photo.height and box[3] >= bottom - 2))
            platform_detail = stage.startswith("platform-") and label in {"railing", "stone balustrade", "staircase"}
            if at_cut and not (platform_detail or stage in {"crown", "entrance"} or stage.startswith("eave-band-")):
                continue
            if stage.startswith("platform-") and label == "staircase" and score < .23:
                continue
            if stage == "entrance" and label == "column" and box[1] > top + .64 * height:
                continue
            if stage == "crown" and box[2] - box[0] > .09 * photo.width:
                continue
            proposals.append(Candidate(label, prompts[label], box, float(score), stage, threshold))
        return proposals


def geometry_agrees(label, mask, width, height):
    left, top, right, bottom = mask_box(mask)
    w, h = (right-left) * width, (bottom-top) * height
    if label in {"column", "tower"}:
        return h >= 1.20 * w
    if label in {"roof eave", "railing", "beam"}:
        return w >= 1.45 * h
    if label == "frieze":
        return w >= 2.2 * h and h <= .07 * height
    if label == "finial":
        return w < .12 * width and h < .18 * height
    if label == "glass facade":
        return w * h < .48 * width * height
    if label in {"terrace", "staircase", "wall"} and bottom > .98:
        return w < .44 * width
    return True


def segment_candidates(image, root, candidates, threshold, automatic):
    import torch
    from transformers import Sam2Model, Sam2Processor

    if not candidates:
        return [], []
    folder = SAM2_MODEL.folder(root)
    processor = Sam2Processor.from_pretrained(folder, local_files_only=True)
    model = Sam2Model.from_pretrained(folder, local_files_only=True, use_safetensors=True).eval()
    inputs = processor(
        images=image, input_boxes=[[list(candidate.box) for candidate in candidates]], return_tensors="pt",
    )
    parts, subjects = [], []
    background = np.zeros((image.height, image.width), dtype=np.float32)
    with torch.inference_mode():
        embeddings = model.get_image_embeddings(inputs.pixel_values)
        for offset in range(0, len(candidates), MASK_BATCH):
            batch = candidates[offset:offset + MASK_BATCH]
            prediction = model(
                image_embeddings=embeddings, input_boxes=inputs.input_boxes[:, offset:offset + len(batch)],
                multimask_output=False,
            )
            masks = processor.post_process_masks(prediction.pred_masks.cpu(), inputs.original_sizes)[0]
            for i, candidate in enumerate(batch):
                mask = np.asarray(masks[i, 0], dtype=bool)
                mask_quality = float(prediction.iou_scores[0, i, 0])
                if not mask.any() or mask_quality < .48:
                    continue
                if automatic and candidate.label in BACKGROUND:
                    if mask_quality >= .65 and mask.mean() < .50:
                        background[mask] = np.maximum(background[mask], candidate.score)
                    continue
                if automatic and candidate.label == "building":
                    subjects.append((offset + i, mask, candidate.score))
                    continue
                x0, y0, x1, y1 = candidate.box
                margin = .10 * max(x1 - x0, y1 - y0)
                inside = mask[max(0, int(y0-margin)):round(y1+margin)+1,
                              max(0, int(x0-margin)):round(x1+margin)+1]
                # Discard a mask when most of it belongs to another object outside the box.
                if inside.sum() < .72 * mask.sum():
                    continue
                if automatic and (
                    (background[mask] > candidate.score - .015).mean() > .54
                    or not geometry_agrees(candidate.label, mask, image.width, image.height)
                ):
                    continue
                bounds = mask_box(mask)
                if candidate.stage == "entrance" and candidate.label == "beam" and bounds[3] - bounds[1] > .07:
                    continue
                role = "detail" if candidate.label == "frieze" else PROMPTS.get(
                    candidate.label, "melody" if x1 - x0 > 2 * (y1 - y0) else "pulse",
                )
                part = convert(mask, role, f"cpu-{offset + i}", candidate.label)
                if part is None:
                    continue
                # The detector provides the layout of the score. The pixel mask
                # provides the path to draw, including the visible irregularities.
                layout_bounds = [round(128 * edge / dimension) / 128 for edge, dimension in
                                 zip(candidate.box, (image.width, image.height) * 2)]
                part.update(semanticLabel=candidate.label, confidence=candidate.score, reviewStatus="unreviewed",
                            layoutBounds=layout_bounds,
                            provenance={"backend": BACKEND, "version": VERSION, "prompt": candidate.phrase,
                                        "threshold": candidate.threshold if candidate.threshold is not None else threshold,
                                        "detectorScore": candidate.score,
                                        "maskScore": mask_quality, "stage": candidate.stage})
                parts.append(Detection(part, mask, bounds))
    return parts, subjects


def merge_detail_parts(parts):
    """Keep one part for repeated masks at the same architectural location."""
    seen = []
    for part in parts:
        label = part.part["semanticLabel"]
        groups = ({"railing", "stone balustrade"}, {"beam", "frieze"}, {"signboard"}, {"finial"})
        family = next((group for group in groups if label in group), None)
        if family:
            overlap = False
            for old in seen:
                if old.part["semanticLabel"] not in family or not box_area(overlap_box(part.box, old.box)):
                    continue
                intersection = np.count_nonzero(part.mask & old.mask)
                union = np.count_nonzero(part.mask | old.mask)
                smaller = min(np.count_nonzero(part.mask), np.count_nonzero(old.mask))
                same_level = abs(part.box[1] + part.box[3] - old.box[1] - old.box[3]) <= .04
                if intersection >= .72 * union or (same_level and intersection >= .89 * smaller):
                    overlap = True
                    break
            if overlap:
                continue
        seen.append(part)
    return seen


def analyze(image, root, prompts=None, threshold=None):
    import torch

    torch.set_num_threads(min(4, os.cpu_count() or 1))
    started = time.monotonic()
    automatic = prompts is None
    threshold = (AUTO_THRESHOLD if automatic else .27) if threshold is None else threshold
    original_size = image.size
    identity = hashlib.sha256(f"{image.width}x{image.height}:".encode())
    identity.update(image.tobytes())
    image.thumbnail((1200, 1200), Image.Resampling.LANCZOS)
    width, height = image.size

    detector = Detector(DINO_MODEL.folder(root))
    whole = (0, 0, width, height)
    passes = []
    boxes = []
    clutter = []

    def search(stage, view, phrases, confidence=threshold):
        found = detector.search(image, view, phrases, confidence, stage)
        boxes.extend(found)
        passes.append({"stage": stage, "candidates": len(found)})

    if automatic:
        scene_candidates = detector.search(image, whole, SCENE, .30, "scene")
        clutter = [candidate for candidate in scene_candidates if candidate.label in BACKGROUND]
        boxes.extend(candidate for candidate in scene_candidates if candidate.label == "building")
        passes.append({"stage": "scene", "candidates": len(scene_candidates)})
        search("overview", whole, OVERVIEW)
        search("facade", whole, FACADE)
        parts = [c for c in distinct_boxes(boxes) if c.label != "building"]
        visible_types = {c.label for c in parts}
        directions = {int(3 * (c.box[0] + c.box[2]) / 2 / width) for c in parts}
        anchors = [candidate for candidate in boxes if candidate.score >= .25]
        region = padded_bounds(anchors, width, height)
        detail_views = roof_and_platform_views(region, distinct_boxes(boxes), width, height)
        if len(parts) < 18 or len(visible_types) < 5 or len(directions) < 3:
            for stage, view, phrases in local_views(region, distinct_boxes(boxes), width, height):
                search(stage, view, phrases)
        for stage, view, phrases, confidence in detail_views:
            search(stage, view, phrases, confidence)
        if detail_views:
            for stage, view, phrases, confidence in eave_band_views(boxes, width, height):
                search(stage, view, phrases, confidence)
        selected = select_boxes(boxes, clutter, MAX_DETAIL_BOXES if detail_views else MAX_BOXES)
    else:
        search("prompt", whole, prompts)
        selected = distinct_boxes(boxes)[:MAX_BOXES]

    del detector
    parts, subjects = segment_candidates(image, root, selected, threshold, automatic)
    masked = len(parts)
    parts = merge_parts(parts)
    if automatic and detail_views:
        parts = merge_detail_parts(parts)
    parts, subject = focus_parts(parts, choose_subject(subjects))
    elapsed = round(time.monotonic() - started, 3)
    building = {
        "schemaVersion": 2, "imageId": identity.hexdigest(), "orientation": "exif-transposed",
        "source": BACKEND + ("-auto-unreviewed" if automatic else "-unreviewed"),
        "imageWidth": original_size[0], "imageHeight": original_size[1],
        "components": [p.part for p in parts],
        "analysis": {"version": VERSION, "backend": BACKEND, "subject": subject,
                     "modelInputSize": [width, height], "seconds": elapsed,
                     "searches": passes, "segmentationPrompts": len(selected), "validMasks": masked},
    }
    counts = Counter(p.part["semanticLabel"] for p in parts)
    report = [{"prompt": label, "accepted": count} for label, count in sorted(counts.items())]
    return building, report


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("image", type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--models", required=True, type=Path)
    parser.add_argument("--threshold", type=float)
    parser.add_argument("--prompts", nargs="+")
    args = parser.parse_args()
    prompts = None
    if args.prompts is not None:
        prompts = {}
        for label in args.prompts:
            phrase = " ".join(re.findall(r"\w+", label.lower()))
            if phrase:
                prompts[label.lower()] = phrase
    with Image.open(args.image) as source:
        image = ImageOps.exif_transpose(source).convert("RGB")
    building, report = analyze(image, args.models, prompts, args.threshold)
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "building.json").write_text(json.dumps(building), encoding="utf-8")
    (args.out / "report.json").write_text(json.dumps(report), encoding="utf-8")


if __name__ == "__main__":
    main()
