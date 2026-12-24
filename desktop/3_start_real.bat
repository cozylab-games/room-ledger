@echo off
cd /d "%~dp0"
if not exist node_modules\electron\dist\electron.exe (
  echo Run 1_install.bat first.
  pause
  exit /b 1
)
call npm run start:real
if errorlevel 1 pause
