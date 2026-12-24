@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install the LTS version from https://nodejs.org and run this file again.
  pause
  exit /b 1
)
echo Installing... this takes a few minutes the first time.
call npm install
if not exist fonts\NotoSansKR.ttf call npm run font
if exist node_modules\electron\dist\electron.exe goto done
echo.
echo Setting up Electron...
set "V="
for /f "usebackq delims=" %%v in (`node -p "require('./node_modules/electron/package.json').version"`) do set "V=%%v"
if not defined V goto fail
set "ZIP="
for /r "%LOCALAPPDATA%\electron\Cache" %%f in (electron-v%V%-win32-x64.zip) do if exist "%%f" set "ZIP=%%f"
if defined ZIP goto unzip
echo Downloading Electron %V% (about 100 MB)...
set "ZIP=%TEMP%\electron-v%V%-win32-x64.zip"
curl -L -f -o "%ZIP%" "https://github.com/electron/electron/releases/download/v%V%/electron-v%V%-win32-x64.zip"
if errorlevel 1 goto fail
:unzip
echo Unpacking %ZIP%
if not exist node_modules\electron\dist mkdir node_modules\electron\dist
tar -xf "%ZIP%" -C node_modules\electron\dist
if not exist node_modules\electron\dist\electron.exe goto fail
<nul set /p ="electron.exe" > node_modules\electron\path.txt
:done
if not exist node_modules\electron\path.txt <nul set /p ="electron.exe" > node_modules\electron\path.txt
echo.
echo Done. Now double-click 2_start.bat
pause
exit /b 0
:fail
echo.
echo Install FAILED. Send a screenshot of this window.
pause
exit /b 1
