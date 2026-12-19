@echo off
setlocal
cd /d "%~dp0.." || goto failure
where node.exe >nul 2>nul || goto node_error
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" || goto node_error
if not exist "pipeline\bake\run.mjs" (
  echo Missing pipeline\bake\run.mjs.
  goto failure
)
if not exist "data\features\." (
  echo Missing data\features. Run the OSM pipeline first.
  goto failure
)
if not exist "data\terrain\." (
  echo Missing data\terrain. Prepare the Copernicus terrain store first.
  goto failure
)
node pipeline/bake/run.mjs --features data/features --terrain data/terrain --out data/tiles
if errorlevel 1 goto failure
exit /b 0

:node_error
echo Node.js 24 or newer is required and must be on PATH.
:failure
echo Full country bake failed.
pause
exit /b 1
