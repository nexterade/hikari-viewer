#!/bin/sh
# HIKARI ./VIEWER - run with: sh start-linux.sh [folder]
APP="$(cd "$(dirname "$0")" && pwd)" || exit 1
PY="$(command -v python3 || command -v python)"
[ -n "$PY" ] || { echo "Python 3 was not found. Install it first."; exit 1; }
exec "$PY" "$APP/serve.py" "$@"
