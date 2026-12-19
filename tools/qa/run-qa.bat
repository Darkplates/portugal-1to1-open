@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0..\.." || goto failure
where node.exe >nul 2>nul || goto node_error
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" || goto node_error

set "PTQA_EDGE="
for /f "delims=" %%B in ('node tools/qa/browser-selfcheck.mjs --find-edge') do set "PTQA_EDGE=%%B"
if not defined PTQA_EDGE goto edge_error
if not exist "%PTQA_EDGE%" goto edge_error
node tools/qa/browser-selfcheck.mjs --browser "%PTQA_EDGE%" --transport port || goto failure

node tools/qa/run.mjs --base http://localhost:8080 --browser "%PTQA_EDGE%" --transport port --expect-manifest data/tiles-v4/manifest.json --out logs/qa || goto failure
exit /b 0

:node_error
echo Node.js 24 or newer is required and must be on PATH.
goto failure
:edge_error
echo Microsoft Edge could not be located.
goto failure
:failure
echo QA failed.
pause
exit /b 1
