@echo off
setlocal
node "%~dp0scripts\dev\lorsain-local.mjs" commit %*
pause
