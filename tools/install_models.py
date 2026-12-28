"""Download only the pinned weights and processor files needed for local uploads."""
import hashlib
import os
from pathlib import Path
import platform
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "BuildingScore_v03"))
from local_models import SAM3_MODEL, model_path


def prepare() -> None:
    # Detect missing Windows runtimes or tokenizer data before the large download.
    import cv2
    from sam3_torch import SimpleTokenizer, VOCAB

    tokenizer = SimpleTokenizer(VOCAB)
    if tokenizer.encode("stone balustrade") != [2441, 38093, 48968]:
        raise RuntimeError("构件词表不匹配，请重新解压安装包。")
    root = model_path()
    model = SAM3_MODEL
    folder = model.folder(root)
    weights = folder / "model.safetensors"
    if not model.ready(root):
        from huggingface_hub import hf_hub_download

        folder.mkdir(parents=True, exist_ok=True)
        print(f"正在下载 {model.repo}（{model.weight_bytes / 1e9:.2f} GB）…", flush=True)
        hf_hub_download(model.repo, weights.name, revision=model.revision, local_dir=folder)
    print("正在核对 SAM 3 权重…", flush=True)
    with weights.open("rb") as stream:
        actual = hashlib.file_digest(stream, "sha256").hexdigest()
    if not model.ready(root) or actual != model.weight_sha256:
        raise RuntimeError("模型校验失败。请将受损文件移出模型目录后重新启动。"
                           + str(weights))
    print("SAM 3 已准备好。", flush=True)


if __name__ == "__main__":
    os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
    os.environ.setdefault("HF_HUB_DOWNLOAD_TIMEOUT", "180")
    os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
    try:
        prepare()
    except (ImportError, OSError) as error:
        if platform.system() == "Windows" and isinstance(error, OSError) and getattr(error, "winerror", None) in (126, 127, 1114):
            print("Windows 缺少运行库。请安装 Microsoft Visual C++ x64 运行库后重试。")
            print("https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist")
        raise
