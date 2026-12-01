@echo off
rem Avvio di Avanzo (serve Node 22.13 o superiore, nessuna dipendenza).
rem Prima chiude chi ascolta sulla 8766 (un server Avanzo ancora aperto), poi ne avvia uno nuovo.
cd /d "%~dp0"
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 8766 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }"
node dist\cli.js serve --detach %*
