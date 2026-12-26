#!/bin/bash
set -u
root="$(cd "$(dirname "$0")" && pwd)" || exit 1
exec "$root/Start-BuildingScore.command" --backend mlx "$@"
