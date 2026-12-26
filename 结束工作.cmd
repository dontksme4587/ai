@echo off
chcp 65001 >nul
python -B -X utf8 "%~dp000_共享规范\同步.py" finish
set "rc=%errorlevel%"
pause
exit /b %rc%
