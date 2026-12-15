@echo off
setlocal
node "%~dp0scripts\dev\lorsain-local.mjs" start %*
if errorlevel 1 pause
