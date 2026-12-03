@echo off
chcp 65001 > nul
title Lasung Energy - start
cd /d "%~dp0.."
rem preview server (annotation board) + GitHub auto sync, each in its own minimized window
start "Lasung - dev preview" /min powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0preview.ps1" -NoOpen
start "Lasung - GitHub auto sync" /min powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0autosync.ps1"
echo.
echo   Preview   : http://localhost:8772/_dev/
echo   Auto sync : running (minimized window "Lasung - GitHub auto sync")
echo.
timeout /t 4 > nul
