@echo off
setlocal
set "SCRIPT=%~dp0launch_start.ps1"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT%"
set "RC=%ERRORLEVEL%"
if not "%RC%"=="0" (
  echo Start script failed with exit code %RC%. Window stays open for details.
  pause
)
exit /b %RC%
