"""Set up user-local Python dependencies and models, then launch the local web app."""
import argparse
from contextlib import contextmanager
import hashlib
import os
from pathlib import Path
import platform
import subprocess
import sys

PROJECT = Path(__file__).resolve().parents[1]
APP = PROJECT / "BuildingScore_v03"
sys.path.insert(0, str(APP))
from local_models import SAM3_MODEL, data_path, model_path


@contextmanager
def setup_lock(directory):
    directory.mkdir(parents=True, exist_ok=True)
    with (directory / "setup.lock").open("a+b") as lock:
        try:
            if os.name == "nt":
                import msvcrt
                lock.seek(0)
                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as error:
            raise RuntimeError("另一个窗口正在安装 BuildingScore，请在那个窗口等待安装完成。") from error
        yield


def runtime_paths():
    requirements = PROJECT / "requirements-local-sam3.txt"
    digest = hashlib.sha256(requirements.read_bytes()).hexdigest()[:12]
    directory = data_path() / "environments" / f"sam3-{sys.implementation.cache_tag}-{digest}"
    python = directory / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    return requirements, directory, python


def install_environment(uv, requirements, directory, python):
    if not python.is_file():
        print("正在创建本机 Python 环境…", flush=True)
        subprocess.run([uv, "venv", "--no-config", "--python", sys.executable,
                        "--allow-existing", str(directory)], check=True)
    ready = directory / "buildingscore-installed"
    if not ready.is_file():
        print("正在安装本机识别依赖…", flush=True)
        command = [uv, "pip", "install", "--no-config", "--python", str(python),
                   "--only-binary", ":all:", "-r", str(requirements)]
        if sys.platform != "darwin":
            command += ["--index", "https://download.pytorch.org/whl/cpu"]
        subprocess.run(command, check=True)


def launch(args):
    if sys.platform == "win32" and platform.machine().lower() not in {"amd64", "x86_64"}:
        raise RuntimeError("Windows 启动包需要 x64（Intel 或 AMD）环境。")
    os.environ.setdefault("HF_HOME", str(data_path() / "huggingface"))
    os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
    os.environ.setdefault("HF_HUB_DISABLE_IMPLICIT_TOKEN", "1")
    requirements, directory, python = runtime_paths()

    def models_ready():
        return SAM3_MODEL.ready(model_path())

    if not args.catalog_only and (not (directory / "buildingscore-installed").is_file()
                                  or not python.is_file() or not models_ready()):
        print("\n首次安装需要联网。Python、依赖和模型保存在本机用户目录。")
        if models_ready():
            print("已找到 SAM 3 权重，校验通过后直接复用。")
        else:
            print("将下载约 3.4 GB 的 SAM 3 权重。")
        print("模型条款 https://huggingface.co/facebook/sam3/blob/main/LICENSE")
        proceed = args.prepare
        if not args.prepare:
            try:
                reply = input("安装后即可上传照片。按回车开始，输入 N 仅打开曲库 [Y/n] ").strip().lower()
                proceed = reply in {"", "y", "yes"}
            except EOFError:
                proceed = False
        if proceed:
            with setup_lock(data_path()):
                install_environment(args.uv, requirements, directory, python)
                subprocess.run([str(python), str(PROJECT / "tools/install_models.py")], check=True)
                if not models_ready():
                    raise RuntimeError("模型文件未下载完整，请重新启动。")
                (directory / "buildingscore-installed").touch()
            print("本机识别已就绪。", flush=True)
        else:
            args.catalog_only = True
    if args.prepare:
        print("BuildingScore 已安装。下次双击可直接启动。", flush=True)
        return

    # The plain Python runtime can still serve the library when setup is skipped.
    interpreter = sys.executable if args.catalog_only else str(python)
    command = [interpreter, str(APP / "server.py"), "--port", str(args.port)]
    if not args.no_browser:
        command.append("--open-browser")
    if os.name != "nt":
        os.execv(interpreter, command)
    return subprocess.run(command).returncode


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--uv", required=True)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--prepare", action="store_true", help="Install dependencies and models, then exit.")
    modes.add_argument("--catalog-only", action="store_true", help="Start the library with no recognition setup.")
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--port", type=int, default=0)
    try:
        return launch(parser.parse_args())
    except KeyboardInterrupt:
        return 130
    except (OSError, RuntimeError, subprocess.CalledProcessError) as error:
        print(f"\n启动未完成。{error}", file=sys.stderr)
        print("检查网络或上方安装提示后，重新双击启动。", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
