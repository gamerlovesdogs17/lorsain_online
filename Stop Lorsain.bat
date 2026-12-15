@echo off
setlocal
node "%~dp0scripts\dev\lorsain-local.mjs" stop %*
if errorlevel 1 pause
