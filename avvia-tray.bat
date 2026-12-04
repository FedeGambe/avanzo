@echo off
rem Icona nella tray di Windows con la % della sessione; clic = popup di riepilogo. La tray avvia anche il server, se spento.
start "" /b powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "%~dp0tray\avanzo-tray.ps1"
