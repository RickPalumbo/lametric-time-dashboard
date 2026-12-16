@echo off
chcp 65001 >nul
title LaMetric TIME Local Dashboard
echo ============================================================================
echo   LaMetric TIME (Pre-2022) Local Dashboard - Windows Launcher
echo ============================================================================
echo.
where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Node.js was not found in your Windows PATH.
    echo Install Node.js LTS from https://nodejs.org/ and try again.
    pause
    exit /b 1
)
echo Opening http://localhost:3000 in your default browser...
start "" http://localhost:3000
node "%~dp0..\server.js"
pause
