@echo off
cd /d "%~dp0\.."
set "ROOT=%CD%"
start "Kochi Engine" cmd /k "cd /d ""%ROOT%\engine"" && if exist "".venv\Scripts\python.exe"" ( "".venv\Scripts\python.exe"" -m uvicorn api:app --host 127.0.0.1 --port 8000 --reload ) else ( python -m uvicorn api:app --host 127.0.0.1 --port 8000 --reload )"
start "Kochi Web" cmd /k "cd /d ""%ROOT%"" && npm run dev -- --hostname 127.0.0.1 --port 3000"
