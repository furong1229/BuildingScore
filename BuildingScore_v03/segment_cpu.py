"""Grounding DINO finds candidate objects. SAM 2.1 supplies their actual masks."""
import argparse
from collections import Counter
import hashlib
import json
import os
from pathlib import Path
import re
import time

import numpy as np
from PIL import Image, ImageOps

from building_analysis import Detection, choose_subject, focus_parts, mask_box, merge_parts
from local_models import BACKEND_LABELS, DINO_MODEL, SAM2_MODEL
from segment_mlx import PROMPTS, convert

BACKEND = BACKEND_LABELS["cpu"]
VERSION = "1"
AUTO_PROMPTS = {
    "building": "building",
    "roof": "roof",
    "roof eave": "roof eave",
    "window": "window",
    "column": "column",
    "door": "door",
    "staircase": "stairs",
    "stone balustrade": "stone railing",
    "arch": "arch",
    "beam": "beam",
    "glass facade": "glass facade",
    "curved facade": "curved facade",
    "stone wall": "stone wall",
    "balcony": "balcony",
    "concrete slab": "concrete slab",
    "dome": "dome",
}
MAX_BOXES = 48
MASK_BATCH = 8


def candidate_boxes(result, prompts, width, height):
    """Map model text back to one of the requested phrases."""
    labels = sorted(prompts.items(), key=lambda item: len(item[1]), reverse=True)
    candidates = []
    for label, box, score in zip(result["text_labels"], result["boxes"], result["scores"]):
        words = " " + " ".join(re.findall(r"\w+", label.lower())) + " "
        key = next((name for name, phrase in labels if f" {phrase} " in words), None)
        if key is None:
            continue
        x0, y0, x1, y1 = box.tolist()
        clipped = [max(0, x0), max(0, y0), min(width, x1), min(height, y1)]
        if clipped[2] - clipped[0] < 4 or clipped[3] - clipped[1] < 4:
            continue
        # Avoid assigning the whole building silhouette to a small detail.
        if key != "building" and (clipped[2] - clipped[0]) * (clipped[3] - clipped[1]) > .85 * width * height:
            continue
        candidates.append((key, clipped, float(score)))
    # Keep one candidate from each detected class before filling the remaining slots.
    candidates.sort(key=lambda item: -item[2])
    first_by_label = {}
    others = []
    for candidate in candidates:
        if candidate[0] in first_by_label:
            others.append(candidate)
        else:
            first_by_label[candidate[0]] = candidate
    return (list(first_by_label.values()) + others)[:MAX_BOXES]


def analyze(image, root, prompts, threshold, automatic):
    import torch
    from transformers import AutoModelForZeroShotObjectDetection, AutoProcessor, Sam2Model, Sam2Processor

    torch.set_num_threads(min(4, os.cpu_count() or 1))
    started = time.monotonic()
    original_size = image.size
    identity = hashlib.sha256(f"{image.width}x{image.height}:".encode())
    identity.update(image.tobytes())
    image.thumbnail((1200, 1200), Image.Resampling.LANCZOS)
    width, height = image.size

    detector_path = DINO_MODEL.folder(root)
    detector_processor = AutoProcessor.from_pretrained(detector_path, local_files_only=True)
    detector = AutoModelForZeroShotObjectDetection.from_pretrained(
        detector_path, local_files_only=True, use_safetensors=True
    ).eval()
    # One joint detector pass for all requested labels.
    inputs = detector_processor(
        images=image, text=[list(dict.fromkeys(prompts.values()))],
        size={"shortest_edge": 640, "longest_edge": 1024}, return_tensors="pt",
    )
    with torch.inference_mode():
        logits = detector(**inputs)
        result = detector_processor.post_process_grounded_object_detection(
            logits, inputs.input_ids, threshold=threshold,
            text_threshold=max(.20, threshold - .06), target_sizes=[(height, width)],
        )[0]
    boxes = candidate_boxes(result, prompts, width, height)
    del detector, inputs, logits

    parts = []
    subjects = []
    if boxes:
        model_path = SAM2_MODEL.folder(root)
        processor = Sam2Processor.from_pretrained(model_path, local_files_only=True)
        segmenter = Sam2Model.from_pretrained(model_path, local_files_only=True, use_safetensors=True).eval()
        inputs = processor(images=image, input_boxes=[[box for _, box, _ in boxes]], return_tensors="pt")
        with torch.inference_mode():
            embeddings = segmenter.get_image_embeddings(inputs.pixel_values)
            for offset in range(0, len(boxes), MASK_BATCH):
                batch = boxes[offset:offset + MASK_BATCH]
                prediction = segmenter(
                    image_embeddings=embeddings, input_boxes=inputs.input_boxes[:, offset:offset+len(batch)],
                    multimask_output=False,
                )
                masks = processor.post_process_masks(prediction.pred_masks.cpu(), inputs.original_sizes)[0]
                for index, (label, box, score) in enumerate(batch):
                    mask = np.asarray(masks[index, 0], dtype=bool)
                    if label == "building" and automatic:
                        subjects.append((offset + index, mask, score))
                        continue
                    x0, y0, x1, y1 = box
                    role = PROMPTS.get(label, "melody" if x1 - x0 > 2 * (y1 - y0) else "pulse")
                    part = convert(mask, role, f"cpu-{offset + index}", label)
                    if part is None:
                        continue
                    part.update(semanticLabel=label, confidence=score, reviewStatus="unreviewed",
                                provenance={"backend": BACKEND, "version": VERSION, "prompt": prompts[label],
                                            "threshold": threshold, "detectorScore": score})
                    parts.append(Detection(part, mask, mask_box(mask)))

    parts = merge_parts(parts)
    parts, subject = focus_parts(parts, choose_subject(subjects))
    elapsed = round(time.monotonic() - started, 3)
    building = {
        "schemaVersion": 2, "imageId": identity.hexdigest(), "orientation": "exif-transposed",
        "source": BACKEND + ("-auto-unreviewed" if automatic else "-unreviewed"),
        "imageWidth": original_size[0], "imageHeight": original_size[1],
        "components": [p.part for p in parts],
        "analysis": {"version": VERSION, "backend": BACKEND, "subject": subject,
                     "modelInputSize": [width, height], "seconds": elapsed},
    }
    counts = Counter(p.part["semanticLabel"] for p in parts)
    report = [{"prompt": label, "accepted": counts[label]} for label in prompts]
    return building, report


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("image", type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--models", required=True, type=Path)
    parser.add_argument("--threshold", type=float, default=.27)
    parser.add_argument("--prompts", nargs="+")
    args = parser.parse_args()
    prompts = (AUTO_PROMPTS if args.prompts is None else {
        label.lower(): " ".join(re.findall(r"\w+", label.lower())) for label in args.prompts
    })
    prompts = {key: phrase for key, phrase in prompts.items() if phrase}
    with Image.open(args.image) as source:
        image = ImageOps.exif_transpose(source).convert("RGB")
    building, report = analyze(image, args.models, prompts, args.threshold, args.prompts is None)
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "building.json").write_text(json.dumps(building), encoding="utf-8")
    (args.out / "report.json").write_text(json.dumps(report), encoding="utf-8")


if __name__ == "__main__":
    main()
