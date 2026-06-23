@echo off
cd /d "%~dp0\.."
echo Starting Kochi dev server on http://127.0.0.1:3000
"C:\Program Files\nodejs\npm.cmd" run dev -- --hostname 127.0.0.1 --port 3000 >> next-dev.out.log 2>> next-dev.err.log
