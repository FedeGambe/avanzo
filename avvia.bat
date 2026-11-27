@echo off
rem Avvio di Tempo (solo Python, niente dipendenze).
cd /d "%~dp0"
start "" pythonw src\server.py %*
