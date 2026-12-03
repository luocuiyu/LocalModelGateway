@echo off
setlocal
cd /d "%~dp0"
start "Local Model Gateway" /min node server.mjs
for /l %%i in (1,1,30) do (
  powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8780/healthz -TimeoutSec 1 | Out-Null; exit 0 } catch { exit 1 }" >nul 2>nul
  if not errorlevel 1 goto ready
  timeout /t 1 /nobreak >nul
)
:ready
start "" http://127.0.0.1:8780/
endlocal
