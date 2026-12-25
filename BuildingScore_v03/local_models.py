"""Paths and download pins for the two local recognition backends."""
from dataclasses import dataclass
import os
from pathlib import Path
import platform
import sys

PROJECT = Path(__file__).resolve().parent.parent


@dataclass(frozen=True)
class Model:
    repo: str
    revision: str
    directory: str
    files: tuple[str, ...]
    weight_bytes: int
    weight_sha256: str

    def folder(self, root: Path) -> Path:
        return root / self.directory

    def ready(self, root: Path) -> bool:
        folder = self.folder(root)
        try:
            return ((folder / "model.safetensors").stat().st_size == self.weight_bytes
                    and all((folder / name).is_file() and (folder / name).stat().st_size
                            for name in self.files))
        except OSError:
            return False


MLX_MODEL = Model(
    "mlx-community/sam3-image", "b72a14d8127e17e6f2a3d2e075bbbf4307ba146e",
    "sam3/mlx-community--sam3-image", ("model.safetensors",),
    3402867661, "0ad4c3f42ecf706c4cda63cf58d621699491ed65012b3999284ea370984f7173",
)
DINO_MODEL = Model(
    "IDEA-Research/grounding-dino-tiny", "a2bb814dd30d776dcf7e30523b00659f4f141c71",
    "grounding-dino-tiny/a2bb814",
    ("config.json", "preprocessor_config.json", "tokenizer.json", "tokenizer_config.json",
     "special_tokens_map.json", "added_tokens.json", "vocab.txt", "model.safetensors"),
    689359096, "1a2412ef99bd74bcd3c2a246fa1e48581f8889a1300c9051974741314fc042f3",
)
SAM2_MODEL = Model(
    "facebook/sam2.1-hiera-tiny", "de431c4043854a71d8101e17995dfe596bf101a5",
    "sam2.1-hiera-tiny/de431c4",
    ("config.json", "preprocessor_config.json", "processor_config.json", "model.safetensors"),
    155908064, "48c14467e5cf9e51870511feb72c89688e82dd74523142c0538b663e193ac2a7",
)
MODELS = {"mlx": (MLX_MODEL,), "cpu": (DINO_MODEL, SAM2_MODEL)}
BACKEND_LABELS = {"mlx": "sam3-mlx", "cpu": "grounding-dino-sam2"}


def default_backend() -> str:
    return "mlx" if sys.platform == "darwin" and platform.machine() == "arm64" else "cpu"


def data_path() -> Path:
    return Path(os.environ.get("BUILDINGSCORE_DATA_DIR", PROJECT / ".cache")).expanduser().resolve()


def model_path(backend: str) -> Path:
    # Retain compatibility with a previously installed SAM 3 cache.
    override = "MEDMLX_ASSET_CACHE" if backend == "mlx" else "BUILDINGSCORE_CPU_MODELS"
    return Path(os.environ.get(override, data_path() / "models")).expanduser().resolve()
