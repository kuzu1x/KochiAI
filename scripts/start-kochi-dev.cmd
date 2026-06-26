@echo off
cd /d "%~dp0\.."

set "WEB_PID="
for /f "tokens=5" %%P in ('netstat -ano ^| findstr /R /C:":3000 .*LISTENING"') do set "WEB_PID=%%P"
if defined WEB_PID (
  echo Port 3000 is already in use by PID %WEB_PID%.
  echo Close the existing Kochi Web window or stop that process, then run this again.
  exit /b 1
)

if exist ".next" (
  echo Clearing stale Next.js cache...
  rmdir /s /q ".next"
)

echo Starting Kochi dev server on http://127.0.0.1:3000
"C:\Program Files\nodejs\npm.cmd" run dev -- --hostname 127.0.0.1 --port 3000 >> next-dev.out.log 2>> next-dev.err.log
