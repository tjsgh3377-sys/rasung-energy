@echo off
chcp 65001 > nul
title Lasung Energy - Move Repository
cd /d "%~dp0.."
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0새 저장소로 옮기기.ps1"
