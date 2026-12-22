@echo off
cd /d "%~dp0" || exit /b 1
if exist runtime\node.exe (
  runtime\node.exe src\start.mjs
) else (
  if not exist node_modules\playwright-core\package.json call npm ci --ignore-scripts --no-audit --no-fund
  node src\start.mjs
)
if errorlevel 1 pause
