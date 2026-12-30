@echo off
cd /d "%~dp0"
if not defined P001_SAP_FULL_V1_2 set "P001_SAP_FULL_V1_2=1"
python -B -X utf8 start.py
if errorlevel 1 pause
