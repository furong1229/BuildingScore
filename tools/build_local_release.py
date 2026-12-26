"""Build the Mac and Windows ZIPs from the tracked project and verified uv releases."""
import argparse
import hashlib
import io
from pathlib import Path
import shutil
import subprocess
import tarfile
from urllib.request import urlopen
import zipfile

PROJECT = Path(__file__).resolve().parents[1]
VERSION = "0.9.16"
UV_VERSION = "0.14.0"
UV_URL = f"https://github.com/astral-sh/uv/releases/download/{UV_VERSION}"
TARGETS = {
    "macOS-AppleSilicon": ("Start-BuildingScore.command", "uv-aarch64-apple-darwin.tar.gz",
                           "9f29a3f22aff771cb5695eb5e3f77e359177e6d09ea0278b0aa3928ec6b63fb1"),
    "Windows-x64": ("Start-BuildingScore.cmd", "uv-x86_64-pc-windows-msvc.zip",
                    "4599e5fcab7f4eb1c1524c2ead0a95f825971b5d32015cdc22477193b4b7e27f"),
}


def checked_file(downloads, name, url, sha):
    dest = downloads / name
    if not dest.is_file():
        downloads.mkdir(parents=True, exist_ok=True)
        temp = dest.with_suffix(dest.suffix + ".download")
        with urlopen(url, timeout=120) as response, temp.open("wb") as sink:
            shutil.copyfileobj(response, sink)
        temp.replace(dest)
    data = dest.read_bytes()
    if hashlib.sha256(data).hexdigest() != sha:
        raise ValueError(f"{name}: official SHA-256 does not match")
    return data


def executable(bundled, target):
    if target == "Windows-x64":
        with zipfile.ZipFile(io.BytesIO(bundled)) as archive:
            return "uv.exe", archive.read("uv.exe")
    with tarfile.open(fileobj=io.BytesIO(bundled), mode="r:gz") as archive:
        with archive.extractfile("uv-aarch64-apple-darwin/uv") as stream:
            return "uv", stream.read()


def get_project_files():
    tracked = subprocess.check_output(["git", "ls-files", "-z"], cwd=PROJECT).decode().split("\0")
    parts = [p for p in tracked if p.startswith("BuildingScore_v03/")
             and not Path(p).name.startswith("test_")]
    return parts + [
        "README.md", "LICENSES.md", "docs/setup.md", "requirements-local-mlx.txt",
        "requirements-local-cpu.txt", "tools/install_models.py", "tools/launch_local.py",
    ]


def build(target, out, downloads):
    launcher, remote, pin = TARGETS[target]
    binary_name, binary = executable(checked_file(downloads, remote, f"{UV_URL}/{remote}", pin), target)
    license_src = f"https://raw.githubusercontent.com/astral-sh/uv/{UV_VERSION}/LICENSE-MIT"
    license_text = checked_file(downloads, "uv-LICENSE-MIT.txt", license_src,
                                "1cc45f0d9906624c92d834f7890c75f1f6fc6e5216743a8a26cb089dd0ca72b3")
    folder = f"BuildingScore-v{VERSION}-{target}"
    loc = out / (folder + ".zip")
    launchers = [launcher]
    mac_hint = ""
    if target == "macOS-AppleSilicon":
        launchers.append("Start-BuildingScore-SAM3.command")
        mac_hint = "若要继续用原来的 Mac SAM 3 识别，请双击 Start-BuildingScore-SAM3.command。\n"
    with zipfile.ZipFile(loc, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        for filename in get_project_files():
            archive.write(PROJECT / filename, f"{folder}/{filename}")
        for shortcut in launchers:
            entry = zipfile.ZipInfo(f"{folder}/{shortcut}")
            entry.create_system = 3
            entry.external_attr = 0o100755 << 16
            script = (PROJECT / shortcut).read_text(encoding="utf-8")
            if target == "Windows-x64":
                script = script.replace("\n", "\r\n")
            archive.writestr(entry, script)
        boot = zipfile.ZipInfo(f"{folder}/runtime/{binary_name}")
        boot.create_system = 3
        boot.external_attr = 0o100755 << 16
        boot.compress_type = zipfile.ZIP_DEFLATED
        archive.writestr(boot, binary)
        archive.writestr(f"{folder}/runtime/uv-LICENSE-MIT.txt", license_text)
        archive.writestr(f"{folder}/runtime/uv-NOTICE.txt", f"uv {UV_VERSION}\n{UV_URL}\nhttps://github.com/astral-sh/uv/tree/{UV_VERSION}\n")
        archive.writestr(f"{folder}/START-HERE.txt", (
            f"BuildingScore {VERSION}\n\n"
            f"完整解压安装包后，双击 {launcher}。\n"
            "首次启动需要联网。按提示安装依赖和照片识别模型。\n"
            "等待浏览器打开，点击「上传建筑照片」，生成后点播放。\n"
            "以后双击同一启动器即可使用。保持启动窗口打开。\n"
            f"{mac_hint}"
            "安装说明请见 docs/setup.md 或 GitHub 版本页。\n"
        ).encode("utf-8-sig"))
    print(loc, flush=True)
    return loc


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--target", choices=[*TARGETS, "all"], default="all")
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--downloads", type=Path)
    args = parser.parse_args()
    out = args.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    downloads = args.downloads or out / "download-cache"
    targets = TARGETS if args.target == "all" else [args.target]
    files = [build(target, out, downloads) for target in targets]
    (out / "SHA256SUMS.txt").write_text(
        "".join(f"{hashlib.sha256(f.read_bytes()).hexdigest()}  {f.name}\n" for f in files),
        encoding="ascii",
    )


if __name__ == "__main__":
    main()
