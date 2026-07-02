@echo off
for %%I in ("%~dp0..") do set "ROOT=%%~fI"

echo Stopping Kochi servers...

rem 1) Tree-kill whatever is listening on the web (3000) and engine (8000) ports.
for %%Q in (3000 8000) do (
  for /f "tokens=5" %%P in ('netstat -ano ^| findstr /R /C:":%%Q .*LISTENING"') do (
    echo   Port %%Q: killing PID %%P and its child processes
    taskkill /PID %%P /T /F >nul 2>&1
  )
)

rem 2) Sweep orphans. "next dev" and "uvicorn --reload" both run the real server in a
rem    child process that survives closing the console window on Windows: windowless,
rem    still holding the port, memory growing forever. Kill any node/python process
rem    whose command line or executable lives in this project, plus any engine started
rem    from elsewhere (agent runtimes run "uvicorn api:app" with their own python).
rem    Note: this also kills an in-flight "npm test"/tsc from this folder and any
rem    agent-run engine, so run it when work is idle.
powershell -noprofile -command "Get-CimInstance Win32_Process | Where-Object { ($_.Name -eq 'node.exe' -or $_.Name -eq 'python.exe') -and ( (($_.CommandLine + ' ' + $_.ExecutablePath) -like '*%ROOT%*') -or ($_.CommandLine -like '*uvicorn api:app*') ) } | ForEach-Object { Write-Host ('  Orphan: ' + $_.Name + ' PID ' + $_.ProcessId); taskkill /PID $_.ProcessId /T /F 2>&1 | Out-Null }"

rem 3) Confirm the ports are actually free.
set "STILL="
for %%Q in (3000 8000) do (
  for /f "tokens=5" %%P in ('netstat -ano ^| findstr /R /C:":%%Q .*LISTENING"') do set "STILL=%%P"
)
if defined STILL (
  echo A process still holds a Kochi port: PID %STILL%. Check Task Manager.
  exit /b 1
)
echo All Kochi servers stopped. Ports 3000 and 8000 are free.
