# Third-party notices

The SAM License in [SAM-LICENSE.txt](SAM-LICENSE.txt) governs the SAM components. It does not replace
the retained licenses of third-party components below.

## SAM 3 image inference

BuildingScore implements text-prompt inference in PyTorch for the public
[image checkpoint](https://huggingface.co/mlx-community/sam3-image/tree/b72a14d8127e17e6f2a3d2e075bbbf4307ba146e).
The adapter follows [Meta SAM 3](https://github.com/facebookresearch/sam3)
and the [MedMLX image graph](https://github.com/MedMLX/sam3-mlx/tree/v0.4.2).
The NumPy resize and tokenizer in sam3_inputs.py are adapted from that release.
The included OpenAI CLIP vocabulary bpe_simple_vocab_16e6.txt.gz matches the
one bundled in sam3-mlx 0.4.2 (SHA-256 `924691ac288e54409236115652ad4aa250f48203de50a9e4722a6ecd48d6804a`).

## Text tokenizer

`sam3_mlx/model/tokenizer_ve.py` adapts Meta SAM 3's tokenizer, whose header
identifies VE, open_clip and OpenAI CLIP ancestry. The tokenizer header at the
project's official source reference
[`2814fa619404a722d03e9a012e083e4f293a4e53`](https://github.com/facebookresearch/sam3/blob/2814fa619404a722d03e9a012e083e4f293a4e53/sam3/model/tokenizer_ve.py)
records the same ancestry. This identifies the inspected SAM reference; it does
not establish the historical CLIP/open_clip revision from which VE copied code.

Upstream copyright and MIT permission notices are retained in full:

- [OpenAI CLIP](#full-license-openai-clip-mittxt), from
  <https://github.com/openai/CLIP/blob/main/LICENSE>.
- [open_clip](#full-license-openclip-mittxt), from
  <https://github.com/mlfoundations/open_clip/blob/main/LICENSE>.

These notices accompany source and binary distributions alongside the SAM terms.
Checkpoint weights retain their separate publisher terms and are not included.

## Full license: OpenAI-CLIP-MIT.txt

MIT License

Copyright (c) 2021 OpenAI

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.



<a id="openclip-license"></a>

## Full license: OpenCLIP-MIT.txt

Copyright (c) 2012-2021 Gabriel Ilharco, Mitchell Wortsman,
Nicholas Carlini, Rohan Taori, Achal Dave, Vaishaal Shankar,
John Miller, Hongseok Namkoong, Hannaneh Hajishirzi, Ali Farhadi,
Ludwig Schmidt

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
