# Copyright (c) Meta Platforms, Inc. and affiliates. All Rights Reserved

"""
SAM 3 text tokenizer and FP32 image preprocessing.

Adapted from MedMLX/sam3-mlx v0.4.2 tokenizer_ve.py and sam3_image_processor.py.
This subset has no MLX dependency. See SAM-LICENSE.txt and THIRD_PARTY_NOTICES.md.

Copied and lightly adapted from VE repo, which in turn copied
from open_clip and openAI CLIP. Their MIT copyright and permission notices
are retained in THIRD_PARTY_NOTICES.md.
"""

import gzip
import html
import io
import os
from functools import lru_cache
from typing import TypeAlias

import numpy as np
import numpy.typing as npt
import ftfy
import regex as re


@lru_cache()
def bytes_to_unicode() -> dict[int, str]:
    """Return a dict mapping each UTF-8 byte value to a printable unicode character.

    The BPE vocab works over unicode strings, so bytes are remapped to printable
    unicode, avoiding the whitespace/control characters the BPE code cannot handle.
    """
    bs = (
        list(range(ord("!"), ord("~") + 1))
        + list(range(ord("¡"), ord("¬") + 1))
        + list(range(ord("®"), ord("ÿ") + 1))
    )
    cs = bs[:]
    n = 0
    for b in range(2**8):
        if b not in bs:
            bs.append(b)
            cs.append(2**8 + n)
            n += 1
    cs = [chr(n) for n in cs]
    return dict(zip(bs, cs))


def get_pairs(word: tuple[str, ...]) -> set[tuple[str, str]]:
    """Return set of symbol pairs in a word.
    Word is represented as tuple of symbols (symbols being variable-length strings).
    """
    pairs: set[tuple[str, str]] = set()
    prev_char = word[0]
    for char in word[1:]:
        pairs.add((prev_char, char))
        prev_char = char
    return pairs


def basic_clean(text: str) -> str:
    """Fix mojibake with ftfy, unescape HTML entities (twice) and strip."""
    text = ftfy.fix_text(text)
    text = html.unescape(html.unescape(text))
    return text.strip()


def whitespace_clean(text: str) -> str:
    """Collapse whitespace runs to single spaces and strip the ends."""
    text = re.sub(r"\s+", " ", text)
    text = text.strip()
    return text


class SimpleTokenizer:
    """CLIP byte-pair-encoding tokenizer for the shared SAM 3 vocabulary.

    Text is cleaned (ftfy, HTML unescape, whitespace collapse) and lowercased
    before encoding.

    Args:
        bpe_path: Path to the gzipped BPE merges file (``bpe_simple_vocab_16e6.txt.gz``).
    """

    def __init__(self, bpe_path: str | os.PathLike[str]) -> None:
        """Load the gzipped merge table and build the byte, vocab and regex tables."""
        self.byte_encoder = bytes_to_unicode()
        with open(bpe_path, "rb") as fh:
            bpe_bytes = io.BytesIO(fh.read())
            merge_lines = gzip.open(bpe_bytes).read().decode("utf-8").split("\n")
        merge_lines = merge_lines[1 : 49152 - 256 - 2 + 1]
        merges = [tuple(merge.split()) for merge in merge_lines]
        vocab = list(bytes_to_unicode().values())
        vocab = vocab + [v + "</w>" for v in vocab]
        for merge in merges:
            vocab.append("".join(merge))
        special_tokens = ["<start_of_text>", "<end_of_text>"]
        vocab.extend(special_tokens)
        self.encoder: dict[str, int] = dict(zip(vocab, range(len(vocab))))
        self.bpe_ranks: dict[tuple[str, ...], int] = dict(
            zip(merges, range(len(merges)))
        )
        self.cache: dict[str, str] = {t: t for t in special_tokens}
        special = "|".join(special_tokens)
        self.pat = re.compile(
            special + r"""|'s|'t|'re|'ve|'m|'ll|'d|[\p{L}]+|[\p{N}]|[^\s\p{L}\p{N}]+""",
            re.IGNORECASE,
        )
        self.sot_token_id = self.encoder["<start_of_text>"]
        self.eot_token_id = self.encoder["<end_of_text>"]

    def bpe(self, token: str) -> str:
        """Merge one byte-encoded token using the ranked BPE merge table.

        Returns the merged symbols joined by spaces, with a trailing ``</w>`` on
        the final symbol; results are cached per token.
        """
        if token in self.cache:
            return self.cache[token]
        word = tuple(token[:-1]) + (token[-1] + "</w>",)
        pairs = get_pairs(word)
        if not pairs:
            return token + "</w>"
        while True:
            bigram = min(pairs, key=lambda pair: self.bpe_ranks.get(pair, float("inf")))
            if bigram not in self.bpe_ranks:
                break
            first, second = bigram
            new_word: list[str] = []
            i = 0
            while i < len(word):
                try:
                    j = word.index(first, i)
                    new_word.extend(word[i:j])
                    i = j
                except ValueError:
                    new_word.extend(word[i:])
                    break
                if word[i] == first and i < len(word) - 1 and word[i + 1] == second:
                    new_word.append(first + second)
                    i += 2
                else:
                    new_word.append(word[i])
                    i += 1
            merged_word = tuple(new_word)
            word = merged_word
            if len(word) == 1:
                break
            else:
                pairs = get_pairs(word)
        word = " ".join(word)
        self.cache[token] = word
        return word

    def encode(self, text: str) -> list[int]:
        """Return BPE ids for ``text`` without start/end tokens or padding."""
        bpe_tokens: list[int] = []
        text = whitespace_clean(basic_clean(text)).lower()
        for token in re.findall(self.pat, text):
            token = "".join(self.byte_encoder[b] for b in token.encode("utf-8"))
            bpe_tokens.extend(
                self.encoder[bpe_token] for bpe_token in self.bpe(token).split(" ")
            )
        return bpe_tokens


IndexArray: TypeAlias = npt.NDArray[np.int64]
WeightArray: TypeAlias = npt.NDArray[np.float32]
ResizeWeights: TypeAlias = tuple[IndexArray, WeightArray]


def _readonly_array[DTypeT: np.generic](
    value: npt.NDArray[DTypeT],
) -> npt.NDArray[DTypeT]:
    """Mark a cached NumPy array read-only and return it."""
    value.setflags(write=False)
    return value


@lru_cache(maxsize=128)
def _resize_weights_1d(in_size: int, out_size: int) -> ResizeWeights:
    """Cache immutable packed antialias indices and FP32 weights for one resize axis."""
    scale = np.float32(in_size / out_size)
    support = max(scale, np.float32(1.0))
    invscale = np.float32(1.0 / float(scale)) if scale >= 1 else np.float32(1.0)
    weights_by_output: list[tuple[IndexArray, WeightArray]] = []
    for out_index in range(out_size):
        # ATen's antialias kernel stores scales, centers, and totals in FP32.
        center = np.float32(float(scale) * (out_index + 0.5))
        start = max(int(float(center - support) + 0.5), 0)
        stop = min(int(float(center + support) + 0.5), in_size)
        indices = np.arange(start, stop, dtype=np.int64)
        offsets = np.asarray(indices - center, dtype=np.float32)
        distances = np.asarray(
            (offsets.astype(np.float64) + 0.5) * float(invscale), dtype=np.float32
        )
        weights = np.maximum(np.float32(1.0) - np.abs(distances), np.float32(0.0))
        total = np.float32(0.0)
        for weight in weights:
            total = np.float32(total + weight)
        weights /= total
        weights_by_output.append((_readonly_array(indices), _readonly_array(weights)))
    taps = max(len(indices) for indices, _ in weights_by_output)
    packed_indices = np.zeros((out_size, taps), dtype=np.int64)
    coefficients = np.zeros((out_size, taps), dtype=np.float32)
    for row, (source_indices, source_weights) in enumerate(weights_by_output):
        packed_indices[row, : len(source_indices)] = source_indices
        coefficients[row, : len(source_weights)] = source_weights
    return _readonly_array(packed_indices), _readonly_array(coefficients)


def _fused_multiply_add_float32(
    multiplicand: object, multiplier: object, addend: object
) -> npt.NDArray[np.float32]:
    """Approximate fused multiply-add by evaluating in float64 and rounding to float32."""
    return np.asarray(
        np.asarray(multiplicand, dtype=np.float64)
        * np.asarray(multiplier, dtype=np.float64)
        + np.asarray(addend, dtype=np.float64),
        dtype=np.float32,
    )


def _resample_antialiased_axis(
    image: npt.NDArray[np.float32], weights: ResizeWeights, *, axis: int
) -> npt.NDArray[np.float32]:
    """Apply cached weights in strips, preserving each pixel's FP32 FMA sequence.

    Each FP64 image temporary is at most 4 MiB, except when a single output
    strip is larger. The float32 destination contains the complete resized image.
    """
    indices, coefficients = weights
    taps = indices.shape[1]
    shape = (-1, 1, 1) if axis == 0 else (1, -1, 1)
    output_shape = list(image.shape)
    output_shape[axis] = len(indices)
    output = np.empty(output_shape, dtype=np.float32)
    across = 1 - axis
    strip_size = max(1, (4 * 1024**2) // (8 * len(indices) * image.shape[2]))
    for start in range(0, image.shape[across], strip_size):
        window = [slice(None)] * 3
        window[across] = slice(start, start + strip_size)
        region = tuple(window)
        source = image[region]
        tile = np.take(source, indices[:, 0], axis=axis) * coefficients[:, 0].reshape(
            shape
        )
        for tap in range(1, taps):
            tile = _fused_multiply_add_float32(
                np.take(source, indices[:, tap], axis=axis),
                coefficients[:, tap].reshape(shape),
                tile,
            )
        output[region] = tile
    return output


def resize_rgb(
    image: npt.NDArray[np.uint8],
    size: tuple[int, int],
) -> npt.NDArray[np.uint8]:
    """Resize HWC uint8 RGB with the FP32 bilinear reference and uint8 rounding."""

    out_h, out_w = size
    if image.ndim != 3 or image.shape[2] != 3:
        raise ValueError("Torchvision-style resize expects an RGB image array.")
    in_h, in_w, _ = image.shape
    if (in_h, in_w) == (out_h, out_w):
        return image.copy()

    image_f = image.astype(np.float32)
    if out_h >= in_h and out_w >= in_w:
        scale_y = np.float32(in_h / out_h)
        scale_x = np.float32(in_w / out_w)
        x_source = (
            np.arange(out_w, dtype=np.float32) + np.float32(0.5)
        ) * scale_x - np.float32(0.5)
        x0_raw = np.floor(x_source).astype(np.int64)
        x_weight = (x_source - x0_raw.astype(np.float32)).astype(np.float32)
        x0 = np.clip(x0_raw, 0, in_w - 1)
        x1 = np.clip(x0_raw + 1, 0, in_w - 1)
        inv_x_weight = np.float32(1.0) - x_weight
        y_source = (
            np.arange(out_h, dtype=np.float32) + np.float32(0.5)
        ) * scale_y - np.float32(0.5)
        y0_raw = np.floor(y_source).astype(np.int64)
        y_weight = (y_source - y0_raw.astype(np.float32))[:, None, None]
        y0 = np.clip(y0_raw, 0, in_h - 1)
        y1 = np.clip(y0_raw + 1, 0, in_h - 1)

        # Interpolate each source row along x once, then blend the two source
        # rows of every output row; each element sees the same FP32 operations.
        rows = _fused_multiply_add_float32(
            image_f[:, x1],
            x_weight[:, None],
            np.float32(image_f[:, x0] * inv_x_weight[:, None]),
        )
        top = rows[y0]
        resized = _fused_multiply_add_float32(
            rows[y1],
            y_weight,
            np.float32(top * (np.float32(1.0) - y_weight)),
        )
        return np.rint(resized).clip(0, 255).astype(np.uint8)

    # ATen applies horizontal then vertical passes with FP32 fused accumulation.
    tmp = _resample_antialiased_axis(image_f, _resize_weights_1d(in_w, out_w), axis=1)
    resized = _resample_antialiased_axis(tmp, _resize_weights_1d(in_h, out_h), axis=0)
    return np.rint(resized).clip(0, 255).astype(np.uint8)
