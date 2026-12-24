@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo Run 1_install.bat first.
  pause
  exit /b 1
)
call npm start
if errorlevel 1 pause
