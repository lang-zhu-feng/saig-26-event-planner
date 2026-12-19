@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
set "PYTHONDONTWRITEBYTECODE=1"
set "PYTHONUTF8=1"
if not defined PYTHON_EXE if exist ".venv\Scripts\python.exe" set "PYTHON_EXE=%CD%\.venv\Scripts\python.exe"
if not defined PYTHON_EXE set "PYTHON_EXE=python"
node test_studio.cjs --save
if errorlevel 1 exit /b 1
if not defined TEST_PORT set "TEST_PORT=28127"
node 审阅交付复测.cjs --save
set "STATUS=%errorlevel%"
if not defined SAIG_HEADLESS pause
exit /b %STATUS%
