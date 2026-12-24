@echo off
cd /d "%~dp0"
if not exist node_modules\electron\dist\electron.exe (
  echo Run 1_install.bat first.
  pause
  exit /b 1
)
echo Building the installer... this takes several minutes.
call npm run dist
echo.
if errorlevel 1 (echo Build FAILED. Send a screenshot of this window.) else (echo Done. The installer is in the "release" folder. & start "" "%~dp0release")
pause
