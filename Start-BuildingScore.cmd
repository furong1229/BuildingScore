@echo off
setlocal DisableDelayedExpansion
pushd "%~dp0" || exit /b 1

set "BS_UV=%CD%\runtime\uv.exe"
if exist "%BS_UV%" goto start
where uv.exe >nul 2>nul
if errorlevel 1 goto missing
set "BS_UV=uv.exe"

:start
if not defined BUILDINGSCORE_DATA_DIR set "BUILDINGSCORE_DATA_DIR=%LOCALAPPDATA%\BuildingScore"
if not defined UV_CACHE_DIR set "UV_CACHE_DIR=%BUILDINGSCORE_DATA_DIR%\uv-cache"
if not defined UV_PYTHON_INSTALL_DIR set "UV_PYTHON_INSTALL_DIR=%BUILDINGSCORE_DATA_DIR%\python"
set "PYTHONUTF8=1"
set "PYTHONNOUSERSITE=1"
set "PYTHONDONTWRITEBYTECODE=1"
echo BuildingScore is preparing the local environment...
"%BS_UV%" run --no-config --no-project --managed-python --python 3.13.18 tools\launch_local.py --uv "%BS_UV%" %*
set "BS_STATUS=%ERRORLEVEL%"
if not "%BS_STATUS%"=="0" if "%~1"=="" pause
popd
exit /b %BS_STATUS%

:missing
echo Download and fully extract the Windows x64 launcher ZIP.
echo https://github.com/furong1229/BuildingScore/releases/latest
if "%~1"=="" pause
popd
exit /b 1
