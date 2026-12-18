@echo off
rem Chalkboard Wallpaper - tek tikla kurulum / one-click setup
rem Bu dosya yalnizca setup\setup.ps1 dosyasini calistirir. Okuyabilirsiniz: Not Defteri ile acin.
title Chalkboard Wallpaper
if not exist "%~dp0setup\setup.ps1" goto :notextracted
set "CB_DIR=%~dp0"
rem Indirilen dosyalardaki "internetten geldi" isaretini kaldir (Windows aksi halde betigi engeller)
powershell.exe -NoProfile -Command "Get-ChildItem -LiteralPath $env:CB_DIR -Recurse -Include *.ps1 | Unblock-File"
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0setup\setup.ps1"
echo.
pause
exit /b

:notextracted
echo.
echo   [TR] Once ZIP dosyasini cikarin: ZIP'e sag tiklayin, "Tumunu ayikla"yi secin.
echo        Sonra cikan klasordeki "Kurulum - Setup" dosyasina cift tiklayin.
echo.
echo   [EN] Extract the ZIP first: right-click it and choose "Extract All".
echo        Then double-click "Kurulum - Setup" in the extracted folder.
echo.
pause
exit /b 1
