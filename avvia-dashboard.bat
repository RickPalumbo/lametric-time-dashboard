@echo off
chcp 65001 >nul
title Dashboard Locale LaMetric TIME (Pre-2022)
echo ============================================================================
echo   Avvio Dashboard Locale per LaMetric TIME (Modelli precedenti al 2022)
echo ============================================================================
echo.
where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo [ERRORE] Node.js non trovato nel PATH di Windows.
    echo Installa Node.js LTS da https://nodejs.org/ e riprova.
    pause
    exit /b 1
)
echo Apertura automatica del browser su http://localhost:3000 ...
start "" http://localhost:3000
node "%~dp0server.js"
pause
