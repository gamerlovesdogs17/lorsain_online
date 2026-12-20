@echo off
setlocal
cd /d "%~dp0"
node "%~dp0scripts\dev\lorsain-local.mjs" start %*
if errorlevel 1 pause
