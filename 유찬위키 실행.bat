@echo off
cd /d "%~dp0"
where pwsh >nul 2>&1
if errorlevel 1 goto plain
start "" conhost.exe --headless pwsh.exe -NoProfile -File "%~dp0app\launch.ps1"
exit /b

rem Without PowerShell 7: run in this window
:plain
call npm install --no-audit --no-fund
node app\server.js --open
pause
