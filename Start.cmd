@echo off
cd /d "%~dp0" || exit /b 1
if exist runtime\node.exe (
  runtime\node.exe src\manual-start.mjs
) else (
  node src\manual-start.mjs
)
if errorlevel 1 pause
