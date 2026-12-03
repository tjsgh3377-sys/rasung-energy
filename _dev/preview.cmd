@echo off
chcp 65001 > nul
title Lasung Energy - Dev Preview
cd /d "%~dp0.."
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0preview.ps1"
if errorlevel 1 pause
