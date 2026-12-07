#!/bin/sh
# Creates the `hikari-viewer` command (Termux) -> run once.
cd "$(dirname "$0")" || exit 1
exec "$(command -v python3 || command -v python)" serve.py --install
