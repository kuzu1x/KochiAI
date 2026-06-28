@echo off
cd /d "%~dp0\.."
set "ROOT=%CD%"
set "CLEAN_CACHE=0"
if /i "%~1"=="--clean" set "CLEAN_CACHE=1"

echo Starting Kochi Engine. Uvicorn --reload is intentional for local engine edits.
start "Kochi Engine" cmd /k "cd /d ""%ROOT%\engine"" && if exist "".venv\Scripts\python.exe"" ( "".venv\Scripts\python.exe"" -m uvicorn api:app --host 127.0.0.1 --port 8000 --reload ) else ( python -m uvicorn api:app --host 127.0.0.1 --port 8000 --reload )"

set "WEB_PID="
for /f "tokens=5" %%P in ('netstat -ano ^| findstr /R /C:":3000 .*LISTENING"') do set "WEB_PID=%%P"
if defined WEB_PID (
  echo Port 3000 is already in use by PID %WEB_PID%.
  echo Kochi Web was not started. Close the existing web server, then run this script again.
) else (
  if "%CLEAN_CACHE%"=="1" if exist ".next" (
    echo Clearing Next.js cache because --clean was passed...
    rmdir /s /q ".next"
  )
  echo Starting Kochi Web. Next.js dev mode includes Fast Refresh.
  start "Kochi Web" cmd /k "cd /d ""%ROOT%"" && npm run dev -- --hostname 127.0.0.1 --port 3000"
)
