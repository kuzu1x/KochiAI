@echo off
cd /d "%~dp0\..\engine"
set PYTHON_CMD=python
if exist ".venv\Scripts\python.exe" set PYTHON_CMD=.venv\Scripts\python.exe
%PYTHON_CMD% -m uvicorn api:app --host 127.0.0.1 --port 8000 --reload
