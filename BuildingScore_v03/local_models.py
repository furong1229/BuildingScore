"""Shared SAM 3 checkpoint. Older model pins remain for offline research scripts."""
from dataclasses import dataclass
import os
from pathlib import Path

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


SAM3_MODEL = Model(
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
BACKEND = "sam3-torch"
ANALYSIS_REVISION = "sam3-image-fp32-1"


def data_path() -> Path:
    return Path(os.environ.get("BUILDINGSCORE_DATA_DIR", PROJECT / ".cache")).expanduser().resolve()


def model_path() -> Path:
    # Earlier releases installed the same image checkpoint under this path.
    return Path(os.environ.get("MEDMLX_ASSET_CACHE", data_path() / "models")).expanduser().resolve()
