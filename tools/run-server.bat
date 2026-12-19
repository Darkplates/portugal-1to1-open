@echo off
setlocal
cd /d "%~dp0.." || goto failure
where node.exe >nul 2>nul || goto node_error
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" || goto node_error
if not exist "server\server.mjs" (
  echo Missing server\server.mjs.
  goto failure
)
if not exist "client\index.html" (
  echo Missing client\index.html. Build the client before using this launcher.
  goto failure
)
set "TILE_ARGS="
rem Prefer the newest national bake (data\tiles-vN with the highest N).
for /l %%V in (30,-1,2) do (
  if not defined TILE_ARGS if exist "data\tiles-v%%V\manifest.json" set "TILE_ARGS=--tiles data/tiles-v%%V"
)
if defined TILE_ARGS (
  echo Serving %TILE_ARGS%
  goto serve
)
if exist "data\tiles-lisbon\." set "TILE_ARGS=--tiles data/tiles-lisbon"
if exist "data\tiles\." set "TILE_ARGS=%TILE_ARGS% --tiles data/tiles"
if exist "data\tiles-lisbon-flat\." set "TILE_ARGS=%TILE_ARGS% --tiles data/tiles-lisbon-flat"
if not defined TILE_ARGS (
  echo No tile data found. Run bake-lisbon.bat or bake-all.bat first.
  goto failure
)
:serve
node server/server.mjs --port 8080 --open %TILE_ARGS%
if errorlevel 1 goto failure
exit /b 0

:node_error
echo Node.js 24 or newer is required and must be on PATH.
:failure
echo Server launcher failed.
pause
exit /b 1
