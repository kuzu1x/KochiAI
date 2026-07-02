@echo off
cd /d "%~dp0\.."

set "CLEAN_CACHE=0"
if /i "%~1"=="--clean" set "CLEAN_CACHE=1"

set "WEB_PID="
for /f "tokens=5" %%P in ('netstat -ano ^| findstr /R /C:":3000 .*LISTENING"') do set "WEB_PID=%%P"
if defined WEB_PID (
  echo Port 3000 is already in use by PID %WEB_PID% - probably a leftover web server.
  echo Closing its window does NOT reliably kill it. Run scripts\stop-kochi.cmd, then run this again.
  exit /b 1
)

if "%CLEAN_CACHE%"=="1" if exist ".next" (
  echo Clearing Next.js cache because --clean was passed...
  rmdir /s /q ".next"
)

echo Starting Kochi dev server on http://127.0.0.1:3000
echo Next.js dev mode includes Fast Refresh. Keep this window open while testing.
npm run dev -- --hostname 127.0.0.1 --port 3000
