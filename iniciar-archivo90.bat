
@echo off
title Archivo90
cd /d "%~dp0"

start "Servidor Archivo90" cmd /k "node server.js"

timeout /t 3 /nobreak >nul

start "" http://localhost:3000
