@echo off
cd /d "%~dp0\..\engine"
set PYTHON_CMD=python
if exist ".venv\Scripts\python.exe" set PYTHON_CMD=.venv\Scripts\python.exe
set "RELOAD_FLAG=--reload"
if /i "%~1"=="--no-reload" set "RELOAD_FLAG="
echo Starting Kochi Engine on http://127.0.0.1:8000
if defined RELOAD_FLAG echo Uvicorn reload is on. Pass --no-reload to disable it.
%PYTHON_CMD% -m uvicorn api:app --host 127.0.0.1 --port 8000 %RELOAD_FLAG%
