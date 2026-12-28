"""Compare the real browser outputs of the two local downloads."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

from test_local_upload import PHOTOS, prepare_photos


def check_original_trial(result):
    """Guard against both defaults agreeing on an equally degraded result.

    These fingerprints come from the 960-wide Mac trial's browser export.
    They are only used in the test harness and cannot supply any detections.
    """
    def digest(rows):
        data = json.dumps(sorted(rows), ensure_ascii=True, separators=(",", ":"))
        return hashlib.sha256(data.encode()).hexdigest()

    assert result["imageId"] == "e860e5afe5cd1d8a564875dcb52eea7d7dddb4088ec750c5f496e5677853e686", (
        "The input pixels differ from the trial fixture")
    parts = result["components"]
    events = result["score"]["events"]
    assert (len(parts), result["peak"], len(events)) == (29, 11, 348), "Original trial density changed"
    strokes = digest((p["id"], p["semanticLabel"], p["role"], p["path"]) for p in parts)
    music = digest((n["componentId"], n["midi"], n["timbre"]["instrument"], n["beat"], n["duration"])
                   for n in events)
    assert strokes == "06c399da519ff4b13946a6d24df70652074aef59e13a53914318423239611c6d", (
        "Labels, roles or animation paths differ from the original trial", strokes)
    assert music == "bfb38402e2d46702bbae5b933d28479de52f9e56d22e93be231fa4a1f61fbe6f", (
        "Note assignment, instrument, pitch or timing differs from the original trial", music)


def outline(part):
    size = 512
    mask = Image.new("1", (size, size))
    draw = ImageDraw.Draw(mask)
    for fill, rings in ((1, part.get("contours") or [part["polygon"]]), (0, part.get("holes", []))):
        for ring in rings:
            draw.polygon([(round(x * (size - 1)), round(y * (size - 1))) for x, y in ring], fill=fill)
    return mask


def pair_components(left, right):
    left_masks = {part["id"]: outline(part) for part in left}
    right_masks = {part["id"]: outline(part) for part in right}
    pairs = []
    for a in left:
        for b in right:
            if (a["semanticLabel"], a["role"]) != (b["semanticLabel"], b["role"]):
                continue
            a_id, b_id = a["id"], b["id"]
            overlap = ImageChops.logical_and(left_masks[a_id], right_masks[b_id]).histogram()[255]
            if not overlap:
                continue
            union = ImageChops.logical_or(left_masks[a_id], right_masks[b_id]).histogram()[255]
            iou = overlap / union
            same_layout = a.get("layoutBounds") is not None and a["layoutBounds"] == b.get("layoutBounds")
            # A narrow railing can lose edge pixels with its detected position unchanged.
            if iou >= .80 or (same_layout and iou >= .75):
                pairs.append((iou, a_id, b_id))
    matched, used = {}, set()
    similarities = []
    for similarity, a_id, b_id in sorted(pairs, reverse=True):
        if a_id not in used and b_id not in matched:
            matched[b_id] = a_id
            used.add(a_id)
            similarities.append(similarity)
    return matched, similarities


def notes(score, part_ids):
    return Counter(
        (part_ids.get(note["componentId"]), note["midi"], note["timbre"]["instrument"],
         note["beat"], note["duration"])
        for note in score["events"]
    )


def compare(mac, win):
    assert mac.keys() == win.keys() == PHOTOS.keys(), "Both reports need the full photo set"
    for report in (mac, win):
        check_original_trial(report["temple"])
    for name, left in mac.items():
        right = win[name]
        assert left["photoSha256"] == right["photoSha256"], (name, "different upload files")
        assert left["imageId"] == right["imageId"], (name, "different decoded pixels")
        for key in ("version", "modelInputSize", "backend", "modelRevision", "encoderEdge", "promptPlan"):
            assert left["analysis"][key] == right["analysis"][key], (name, key)
        assert left["reference"] == right["reference"], (name, "different atlas match")
        a, b = left["components"], right["components"]
        mapping, similarities = pair_components(a, b)
        assert len(mapping) == len(a) == len(b), (name, "component coverage", len(mapping), len(a), len(b))
        paths = {part["id"]: part["path"] for part in a}
        matched_paths = sum(paths[mapping[part["id"]]] == part["path"] for part in b)
        assert matched_paths >= .95 * len(a), (name, "stroke paths", matched_paths, len(a))
        average = sum(similarities) / len(similarities)
        assert average >= .99, (name, "component alignment", average)
        assert left["peak"] == right["peak"], (name, "different ensemble size")
        a_score, b_score = left["score"], right["score"]
        for key in ("style", "bpm", "beats", "density", "lockScale"):
            assert a_score[key] == b_score[key], (name, key)
        a_notes = notes(a_score, {part["id"]: part["id"] for part in a})
        b_notes = notes(b_score, mapping)
        count_a, count_b = sum(a_notes.values()), sum(b_notes.values())
        same = sum((a_notes & b_notes).values()) / max(count_a, count_b)
        assert same == 1, (name, "different score", same, count_a, count_b)
        print(f"{name}: {len(a)}/{len(b)} components, {len(mapping)} matched, "
              f"mean contour IoU {average:.2%}, {matched_paths}/{len(a)} exact motion paths, "
              f"{count_a}/{count_b} notes, {same:.2%} agreement, "
              f"{left['peak']}/{right['peak']} simultaneous tracks, {a_score['style']}", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest="action", required=True)
    photos = actions.add_parser("photos")
    photos.add_argument("directory", type=Path)
    results = actions.add_parser("compare")
    results.add_argument("mac", type=Path)
    results.add_argument("windows", type=Path)
    args = parser.parse_args()
    if args.action == "photos":
        prepare_photos(Path(__file__).resolve().parents[1], args.directory)
    else:
        compare(json.loads(args.mac.read_text(encoding="utf-8")),
                json.loads(args.windows.read_text(encoding="utf-8")))


if __name__ == "__main__":
    main()
