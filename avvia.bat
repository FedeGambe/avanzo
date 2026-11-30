@echo off
rem Avvio di Avanzo (solo Python, niente dipendenze).
rem Prima chiude i server Avanzo ancora aperti (quelli di questa cartella e chi ascolta sulla 8766), poi ne avvia uno nuovo.
cd /d "%~dp0"
set "SRV=%~dp0src\server.py"
powershell -NoProfile -Command "$s=$env:SRV; Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^pythonw?\.exe$' -and $_.CommandLine -and $_.CommandLine.Contains($s) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }; Get-NetTCPConnection -LocalPort 8766 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }"
start "" pythonw "%SRV%" %*
