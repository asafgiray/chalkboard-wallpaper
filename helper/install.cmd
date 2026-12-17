@echo off
rem Indirilen dosyalarin "internetten geldi" isaretini kaldir, sonra calistir
powershell.exe -NoProfile -Command "Get-ChildItem -LiteralPath '%~dp0' -Filter *.ps1 | Unblock-File"
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0install.ps1"
pause
