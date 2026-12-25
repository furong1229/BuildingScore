"""Download only the pinned weights and processor files needed for local uploads."""
import argparse
import hashlib
import os
from pathlib import Path
import platform
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "BuildingScore_v03"))
from local_models import MODELS, model_path


def prepare(backend: str) -> None:
    # Verify that the native libraries load before starting a large download.
    import cv2
    if backend == "mlx":
        import sam3_mlx
    else:
        from transformers import AutoModelForZeroShotObjectDetection, Sam2Model

    root = model_path(backend)
    for model in MODELS[backend]:
        if model.ready(root):
            print(f"已找到 {model.repo}。", flush=True)
            continue

        from huggingface_hub import hf_hub_download

        folder = model.folder(root)
        folder.mkdir(parents=True, exist_ok=True)
        print(f"正在下载 {model.repo}（{model.weight_bytes / 1e9:.2f} GB）…", flush=True)
        for name in model.files:
            hf_hub_download(
                model.repo, name, revision=model.revision, local_dir=folder,
            )
        with (folder / "model.safetensors").open("rb") as stream:
            actual = hashlib.file_digest(stream, "sha256").hexdigest()
        if not model.ready(root) or actual != model.weight_sha256:
            # Keep any previous copy on disk for diagnosis. Download again on the next run.
            weights = folder / "model.safetensors"
            weights.replace(folder / "model.safetensors.invalid")
            raise RuntimeError("模型校验失败。重新启动后可再次下载。")
        print(f"{model.repo} 已准备好。", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("backend", choices=MODELS)
    args = parser.parse_args()
    os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
    os.environ.setdefault("HF_HUB_DOWNLOAD_TIMEOUT", "180")
    os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
    try:
        prepare(args.backend)
    except (ImportError, OSError) as error:
        if platform.system() == "Windows" and isinstance(error, OSError) and getattr(error, "winerror", None) in (126, 127, 1114):
            print("Windows 缺少运行库。请安装 Microsoft Visual C++ x64 运行库后重试。")
            print("https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist")
        raise
