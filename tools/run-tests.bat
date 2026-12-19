@echo off
setlocal
cd /d "%~dp0.." || goto failure
where node.exe >nul 2>nul || goto node_error
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" || goto node_error
if not exist "test\." (
  echo Missing test directory.
  goto failure
)
if not exist "data\." (
  echo Missing data directory. Restore the workspace data directory before running tests.
  goto failure
)
node --test
if errorlevel 1 goto failure
exit /b 0

:node_error
echo Node.js 24 or newer is required and must be on PATH.
:failure
echo Tests failed.
pause
exit /b 1
