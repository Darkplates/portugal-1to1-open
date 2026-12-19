@echo off
setlocal
rem Downloads and unpacks the baked map into data\tiles-v10 (about 8 GB).
rem Extra arguments are passed on, for example: get-map-data.bat --force
cd /d "%~dp0.." || goto failure
where node.exe >nul 2>nul || goto node_error
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" || goto node_error
if not exist "tools\get-map-data.mjs" (
  echo Missing tools\get-map-data.mjs.
  goto failure
)
node tools/get-map-data.mjs %*
if errorlevel 1 goto failure
echo.
echo Map data is ready. Start the game with tools\run-server.bat.
pause
exit /b 0

:node_error
echo Node.js 24 or newer is required and must be on PATH.
:failure
echo Map download failed. Run this launcher again to continue; finished parts are kept.
pause
exit /b 1
