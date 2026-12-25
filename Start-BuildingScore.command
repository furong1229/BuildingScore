#!/bin/bash
set -u
root="$(cd "$(dirname "$0")" && pwd)" || exit 1
cd "$root" || exit 1

if [ "$(uname -s)" != Darwin ] || [ "$(uname -m)" != arm64 ]; then
    printf '%s\n' '此启动包适用于 Apple 芯片 Mac。按回车退出。'
    [ "$#" -ne 0 ] || read -r _
    exit 1
fi

uv="$root/runtime/uv"
if [ ! -x "$uv" ]; then
    uv="$(command -v uv)" || {
        printf '%s\n' '请从 GitHub 的版本下载页下载并完整解压 Mac 启动包。'
        printf '%s\n' 'https://github.com/furong1229/BuildingScore/releases/latest'
        [ "$#" -ne 0 ] || read -r _
        exit 1
    }
fi

export BUILDINGSCORE_DATA_DIR="${BUILDINGSCORE_DATA_DIR:-$HOME/Library/Application Support/BuildingScore}"
export UV_CACHE_DIR="${UV_CACHE_DIR:-$BUILDINGSCORE_DATA_DIR/uv-cache}"
export UV_PYTHON_INSTALL_DIR="${UV_PYTHON_INSTALL_DIR:-$BUILDINGSCORE_DATA_DIR/python}"
export PYTHONUTF8=1 PYTHONNOUSERSITE=1 PYTHONDONTWRITEBYTECODE=1
printf '%s\n' 'BuildingScore 正在准备本机演奏环境…'
"$uv" run --no-config --no-project --managed-python --python 3.13.18 tools/launch_local.py --uv "$uv" "$@"
status=$?
if [ "$status" -ne 0 ] && [ "$#" -eq 0 ]; then
    printf '%s\n' '启动失败。查看上方提示后按回车退出。'
    read -r _
fi
exit "$status"
