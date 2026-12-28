# Copyright (c) Meta Platforms, Inc. and affiliates. All Rights Reserved
"""BuildingScore's FP32 PyTorch adapter for the SAM 3 image/text checkpoint.

Based on the published SAM 3 model and the sam3-mlx v0.4.2 image graph
(see SAM-LICENSE.txt and THIRD_PARTY_NOTICES.md). Only the inference
operations for one image and free-text queries are needed. The checkpoint
is mapped read-only, in its published storage order. No converted copy.
"""
from pathlib import Path

import numpy as np
from safetensors import safe_open
import torch
import torch.nn.functional as F

from sam3_inputs import SimpleTokenizer, resize_rgb

EDGE = 1008
GRID = EDGE // 14
VOCAB = Path(__file__).with_name("bpe_simple_vocab_16e6.txt.gz")


def sine(coords):
    angles = (coords[..., None] * (2 * torch.pi)) / (10000 ** (torch.arange(64) / 64))
    return torch.stack((angles.sin(), angles.cos()), -1).flatten(-2)


def rotate(x, table):
    pairs = torch.view_as_complex(x.unflatten(-1, (-1, 2)))
    return torch.view_as_real(pairs * table).flatten(-2)


class Sam3Torch:
    """One shared image embedding, independent detection and mask scores per prompt."""

    @torch.inference_mode()
    def __init__(self, checkpoint, image):
        torch.set_num_threads(min(8, torch.get_num_threads()))
        self.tokenizer = SimpleTokenizer(VOCAB)
        self.output_size = (image.height, image.width)
        with safe_open(checkpoint, framework="pt", device="cpu") as weights:
            self.w = {k: weights.get_tensor(k) for k in weights.keys()
                      if not k.startswith("backbone.vision_backbone.sam2_convs.")}
        rgb = resize_rgb(np.asarray(image), (EDGE, EDGE)).astype(np.float32)
        normalized = (rgb * np.float32(1 / 255) - .5) / .5
        image_tensor = torch.from_numpy(normalized).permute(2, 0, 1).unsqueeze(0)
        self.pyramid = self.vision(image_tensor)
        self.features = self.pyramid[-1].flatten(2).transpose(1, 2)
        axis = (torch.arange(GRID) + 1.) / GRID
        self.pos = sine(torch.stack(torch.meshgrid(axis, axis, indexing="ij"), -1)).reshape(1, -1, 256)
        self.geometry = self.geometry_token()

    def linear(self, prefix, x):
        return F.linear(x, self.w[prefix + ".weight"], self.w[prefix + ".bias"])

    def norm(self, prefix, x):
        return F.layer_norm(x, (x.shape[-1],), self.w[prefix + ".weight"], self.w[prefix + ".bias"])

    def mlp(self, prefix, x, count=3):
        for i in range(count):
            x = self.linear(f"{prefix}.layers.{i}", x if i == 0 else F.relu(x))
        return x

    def conv(self, prefix, x, stride=1):
        kernel = self.w[prefix + ".weight"].permute(0, 3, 1, 2)
        return F.conv2d(x, kernel, self.w.get(prefix + ".bias"), stride, int(kernel.shape[-1] == 3))

    def double(self, prefix, x):
        kernel = self.w[prefix + ".weight"].permute(3, 0, 1, 2)
        return F.conv_transpose2d(x, kernel, self.w[prefix + ".bias"], stride=2)

    def vision(self, x):
        trunk = "backbone.vision_backbone.trunk"
        x = self.conv(trunk + ".patch_embed.proj", x, 14).permute(0, 2, 3, 1)
        tiles = self.w[trunk + ".pos_embed"][:, 1:].reshape(1, 24, 24, -1)
        x = self.norm(trunk + ".ln_pre", x + tiles.repeat(1, 3, 3, 1))
        # Seven blocks at a time operate on 24x24 windows. Each eighth
        # block sees all 72x72 patches. SDPA avoids a full attention matrix.
        for i in range(32):
            p = f"{trunk}.blocks.{i}."
            if i % 8 == 0:
                x = x.reshape(3, 24, 3, 24, -1).transpose(1, 2).reshape(9, 576, -1)
            if i % 8 == 7:
                x = x.reshape(3, 3, 24, 24, -1).transpose(1, 2).reshape(1, GRID * GRID, -1)
            qkv = self.linear(p + "attn.qkv", self.norm(p + "norm1", x))
            q, k, v = qkv.unflatten(2, (3, 16, 64)).permute(2, 0, 3, 1, 4)
            table = self.w[p + "attn.freqs_cis"]
            attended = F.scaled_dot_product_attention(rotate(q, table), rotate(k, table), v)
            x = x + self.linear(p + "attn.proj", attended.transpose(1, 2).reshape_as(x))
            hidden = self.linear(p + "mlp.fc1", self.norm(p + "norm2", x))
            x = x + self.linear(p + "mlp.fc2", F.gelu(hidden))
            del qkv, q, k, v, attended, hidden
        x = x.reshape(1, GRID, GRID, -1).permute(0, 3, 1, 2)
        levels = []
        for i in range(3):
            p = f"backbone.vision_backbone.convs.{i}."
            y = x
            if i == 0:
                y = self.double(p + "dconv_2x2_0", y)
                y = self.double(p + "dconv_2x2_1", F.gelu(y))
            elif i == 1:
                y = self.double(p + "dconv_2x2", y)
            levels.append(self.conv(p + "conv_3x3", self.conv(p + "conv_1x1", y)))
        return levels

    def attend(self, prefix, q, k, v, heads=8, causal=False, bias=None):
        def project(which, tensor):
            data = self.linear(prefix + "." + which + "_proj", tensor)
            return data.unflatten(-1, (heads, -1)).transpose(1, 2)
        attended = F.scaled_dot_product_attention(
            project("query", q), project("key", k), project("value", v),
            is_causal=causal, attn_mask=bias)
        return self.linear(prefix + ".out_proj", attended.transpose(1, 2).reshape_as(q))

    def language(self, prompt):
        # Causal attention allows omission of the trailing padding tokens.
        ids = [self.tokenizer.sot_token_id, *self.tokenizer.encode(prompt)[:30], self.tokenizer.eot_token_id]
        encoder = "backbone.language_backbone.encoder."
        x = self.w[encoder + "token_embedding.weight"][ids] + self.w[encoder + "positional_embedding"][:len(ids)]
        x = x[None]
        for i in range(24):
            p = f"{encoder}transformer.resblocks.{i}."
            y = self.norm(p + "ln_1", x)
            x = x + self.attend(p + "attn", y, y, y, heads=16, causal=True)
            y = F.gelu(self.linear(p + "mlp.c_fc", self.norm(p + "ln_2", x)))
            x = x + self.linear(p + "mlp.c_proj", y)
        x = self.linear("backbone.language_backbone.resizer", self.norm(encoder + "ln_final", x))
        return torch.cat([x[:, [token != 0 for token in ids]], self.geometry], 1)

    def encode(self, p, x, context, geometry=False):
        v = self.norm(p + "norm1", x)
        q = v if geometry else v + self.pos
        x = x + self.attend(p + "self_attn", q, q, v)
        keys = context + self.pos if geometry else context
        x = x + self.attend(p + "cross_attn_image", self.norm(p + "norm2", x), keys, context)
        y = self.linear(p + "linear1", self.norm(p + "norm3", x))
        return x + self.linear(p + "linear2", F.relu(y))

    def geometry_token(self):
        # Text-only SAM 3 still appends one image-conditioned geometry token.
        p = "geometry_encoder."
        x = self.norm(p + "norm", self.linear(p + "final_proj", self.w[p + "cls_embed.weight"][None]))
        for i in range(3):
            x = self.encode(f"{p}encode.{i}.", x, self.features, geometry=True)
        return self.norm(p + "encode_norm", x)

    def box_bias(self, boxes):
        center, radius = boxes[..., :2], boxes[..., 2:] / 2
        edges = torch.stack([center - radius, center + radius], -1)
        grid = torch.arange(GRID) / GRID
        offsets = 8 * (grid[:, None] - edges.unsqueeze(-2))
        log_bias = offsets.sign() * torch.log2(1 + offsets.abs()) / 3
        x, y = (self.mlp("transformer.decoder.boxRPB_embed_" + axis, log_bias[:, :, i], 2)
                for i, axis in enumerate("xy"))
        grid_bias = (y.unsqueeze(3) + x.unsqueeze(2)).flatten(2, 3)
        return F.pad(grid_bias, (0, 0, 0, 0, 1, 0)).permute(0, 3, 1, 2).contiguous()

    def decode(self, memory, text):
        root = "transformer.decoder."
        boxes = self.w[root + "reference_points.weight"][None].sigmoid()
        x = torch.cat([self.w[root + name + ".weight"] for name in ("presence_token", "query_embed")])[None]
        keys = memory + self.pos
        for i in range(6):
            p = f"{root}layers.{i}."
            encoded = sine(boxes[..., [1, 0, 2, 3]]).flatten(-2)
            pos = F.pad(self.mlp(root + "ref_point_head", encoded, 2), (0, 0, 1, 0))
            x = self.norm(p + "norm2", x + self.attend(p + "self_attn", x + pos, x + pos, x))
            x = self.norm(p + "catext_norm", x + self.attend(p + "ca_text", x + pos, text, text))
            y = self.attend(p + "cross_attn", x + pos, keys, memory, bias=self.box_bias(boxes))
            x = self.norm(p + "norm1", x + y)
            x = self.norm(p + "norm3", x + self.linear(p + "linear2", F.relu(self.linear(p + "linear1", x))))
            queries = self.norm(root + "norm", x[:, 1:])
            if i < 5:
                logit = (boxes.clamp_min(.001) / (1 - boxes).clamp_min(.001)).log()
                boxes = (logit + self.mlp(root + "bbox_embed", queries)).sigmoid()
        presence = self.mlp(root + "presence_token_head", self.norm(root + "presence_token_out_norm", x[:, :1]))
        p = "dot_prod_scoring."
        pooled = self.norm(p + "prompt_mlp.out_norm", text + self.mlp(p + "prompt_mlp", text, 2)).mean(1)
        dot = self.linear(p + "hs_proj", queries) @ self.linear(p + "prompt_proj", pooled).unsqueeze(2)
        scores = (dot / 16).clamp(-12, 12).sigmoid() * presence.sigmoid()
        return queries, scores.flatten()

    def masks(self, memory, text, queries):
        p = "segmentation_head."
        x = memory + self.attend(p + "cross_attend_prompt", self.norm(p + "cross_attn_norm", memory), text, text)
        x = x.transpose(1, 2).reshape_as(self.pyramid[-1])
        for i, level in enumerate(reversed(self.pyramid[:-1])):
            x = self.conv(f"{p}pixel_decoder.conv_layers.{i}", F.interpolate(x, scale_factor=2) + level)
            n = f"{p}pixel_decoder.norms.{i}."
            x = F.relu(F.group_norm(x, 8, self.w[n + "weight"], self.w[n + "bias"]))
        pixels = self.conv(p + "instance_seg_head", x)
        vectors = self.mlp(p + "mask_predictor.mask_embed", queries)
        logits = (vectors @ pixels.flatten(2)).reshape(-1, 1, *pixels.shape[2:])
        batches = [F.interpolate(group, self.output_size, mode="bilinear", align_corners=False)[:, 0] > 0
                   for group in logits.split(8)]
        return torch.cat(batches).numpy()

    @torch.inference_mode()
    def predict(self, prompt, threshold):
        text = self.language(prompt)
        memory = self.features
        for i in range(6):
            memory = self.encode(f"transformer.encoder.layers.{i}.", memory, text)
        queries, scores = self.decode(memory, text)
        keep = scores > threshold
        if not keep.any():
            return np.empty((0, *self.output_size), dtype=bool), np.empty(0, dtype=np.float32)
        return self.masks(memory, text, queries[:, keep]), scores[keep].numpy()
