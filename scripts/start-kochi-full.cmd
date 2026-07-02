@echo off
cd /d "%~dp0\.."
set "ROOT=%CD%"
set "CLEAN_CACHE=0"
set "DO_RESTART=0"
for %%A in (%*) do (
  if /i "%%~A"=="--clean" set "CLEAN_CACHE=1"
  if /i "%%~A"=="--restart" set "DO_RESTART=1"
)

if "%DO_RESTART%"=="1" call "%~dp0stop-kochi.cmd"

set "ENGINE_PID="
for /f "tokens=5" %%P in ('netstat -ano ^| findstr /R /C:":8000 .*LISTENING"') do set "ENGINE_PID=%%P"
if defined ENGINE_PID (
  echo Port 8000 is already in use by PID %ENGINE_PID% - probably a leftover engine.
  echo Closing a server window does NOT reliably kill it on Windows.
  echo Run scripts\stop-kochi.cmd, or pass --restart to this script.
) else (
  echo Starting Kochi Engine. Uvicorn --reload is intentional for local engine edits.
  start "Kochi Engine" cmd /k "cd /d ""%ROOT%\engine"" && if exist "".venv\Scripts\python.exe"" ( "".venv\Scripts\python.exe"" -m uvicorn api:app --host 127.0.0.1 --port 8000 --reload ) else ( python -m uvicorn api:app --host 127.0.0.1 --port 8000 --reload )"
  set "ENGINE_STARTED=1"
)

if defined ENGINE_STARTED (
  echo Waiting for engine at http://127.0.0.1:8000/health ...
  powershell -noprofile -command "for ($i=0;$i -lt 15;$i++) { try { $r=(Invoke-WebRequest http://127.0.0.1:8000/health -TimeoutSec 1 -UseBasicParsing).StatusCode; if($r -eq 200){Write-Host 'Engine ready.';exit} } catch {} ; Start-Sleep 1 }; Write-Host 'Engine did not respond in 15s — starting web anyway.'"
)

set "WEB_PID="
for /f "tokens=5" %%P in ('netstat -ano ^| findstr /R /C:":3000 .*LISTENING"') do set "WEB_PID=%%P"
if defined WEB_PID (
  echo Port 3000 is already in use by PID %WEB_PID% - probably a leftover web server.
  echo It keeps growing in memory the longer it lives, which slows the whole PC down.
  echo Run scripts\stop-kochi.cmd, or pass --restart to this script.
) else (
  if "%CLEAN_CACHE%"=="1" if exist ".next" (
    echo Clearing Next.js cache because --clean was passed...
    rmdir /s /q ".next"
  )
  echo Starting Kochi Web. Next.js dev mode includes Fast Refresh.
  start "Kochi Web" cmd /k "cd /d ""%ROOT%"" && npm run dev -- --hostname 127.0.0.1 --port 3000"
)
