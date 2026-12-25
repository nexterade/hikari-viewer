#!/bin/sh
# HIKARI ./VIEWER - double-click in Finder to run
APP="$(cd "$(dirname "$0")" && pwd)" || exit 1
PY="$(command -v python3 || command -v python)"
[ -n "$PY" ] || { echo "Python 3 was not found. Install it first."; printf "Press Enter to close."; read _; exit 1; }
exec "$PY" "$APP/serve.py" "$@"
