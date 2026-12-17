@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0IMPORT-AESAStudy-Windows.ps1"
echo.
if errorlevel 1 (echo Import did not complete. Read the error above.) else (echo Import finished successfully.)
echo.
pause
