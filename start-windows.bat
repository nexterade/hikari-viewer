@echo off
rem HIKARI ./VIEWER - double-click to run; drop a folder on this file to open it
cd /d "%~dp0"
set "PY="
py -3 -c "" >nul 2>&1 && set "PY=py -3"
if not defined PY python -c "" >nul 2>&1 && set "PY=python"
if not defined PY (
  echo Python 3 was not found. Install it from https://www.python.org/downloads/
  echo and tick "Add python.exe to PATH" during setup.
  pause
  exit /b 1
)
%PY% serve.py %*
if errorlevel 1 pause
