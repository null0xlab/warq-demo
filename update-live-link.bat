@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title WarQ demo - update the live project link
chcp 65001 >nul

if not exist "%~dp0update-live-link.ps1" (
  echo.
  echo [ERROR] update-live-link.ps1 is missing from this folder.
  echo.
  pause
  exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0update-live-link.ps1"
set WARQ_LIVE_EXIT=%ERRORLEVEL%

echo.
echo Press any key to close this window.
pause >nul
endlocal
exit /b %WARQ_LIVE_EXIT%
