@echo off
rem Icona nella tray di Windows con la % della sessione; clic = popup di riepilogo. Il server si avvia con avvia.bat.
start "" /b powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "%~dp0tray\avanzo-tray.ps1"
