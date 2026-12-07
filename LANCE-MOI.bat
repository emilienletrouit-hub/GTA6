@echo off
title VICE HORIZON - Lanceur
echo.
echo   VICE HORIZON - demarrage du jeu...
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0game\server.ps1"
pause
