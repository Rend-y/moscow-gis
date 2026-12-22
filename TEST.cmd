@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
set "NODE_BIN=runtime\node.exe"
if not exist "%NODE_BIN%" set "NODE_BIN=node"
"%NODE_BIN%" --version >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 24 or download the Windows x64 release.
  goto done
)
"%NODE_BIN%" test.js
if errorlevel 1 goto done
"%NODE_BIN%" benchmark.js
:done
pause
