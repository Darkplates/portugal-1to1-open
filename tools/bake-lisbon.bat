@echo off
setlocal
cd /d "%~dp0.." || goto failure
where node.exe >nul 2>nul || goto node_error
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" || goto node_error
if not exist "pipeline\bake\run.mjs" (
  echo Missing pipeline\bake\run.mjs.
  goto failure
)
set "FEATURES="
if exist "data\features\." set "FEATURES=data/features"
if exist "data\features-lisbon\." set "FEATURES=data/features-lisbon"
if not defined FEATURES (
  echo Missing data\features-lisbon and data\features. Run the OSM pipeline first.
  goto failure
)
set "TERRAIN=data/terrain"
set "OUTPUT=data/tiles-lisbon"
if not exist "data\terrain\." (
  echo No terrain store found. Baking the Lisbon slice with flat terrain.
  set "TERRAIN=none"
  set "OUTPUT=data/tiles-lisbon-flat"
)
node pipeline/bake/run.mjs --features "%FEATURES%" --terrain "%TERRAIN%" --out "%OUTPUT%" --zone 0 --bbox "-9.24,38.67,-9.07,38.80"
if errorlevel 1 goto failure
exit /b 0

:node_error
echo Node.js 24 or newer is required and must be on PATH.
:failure
echo Lisbon bake failed.
pause
exit /b 1
