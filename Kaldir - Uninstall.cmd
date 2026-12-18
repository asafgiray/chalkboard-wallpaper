@echo off
rem Chalkboard Wallpaper - kaldir / uninstall
title Chalkboard Wallpaper
if not exist "%~dp0helper\uninstall.ps1" goto :notextracted
set "CB_DIR=%~dp0"
powershell.exe -NoProfile -Command "Get-ChildItem -LiteralPath $env:CB_DIR -Recurse -Include *.ps1 | Unblock-File"
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0helper\uninstall.ps1"
echo.
echo   [TR] Duvar kagidini Lively'den kaldirmak icin: Lively'de Chalkboard'a sag tiklayin, "Sil".
echo   [EN] To remove the wallpaper from Lively: right-click Chalkboard in Lively, "Delete".
echo.
pause
exit /b

:notextracted
echo.
echo   [TR] Once ZIP dosyasini cikarin (sag tik, "Tumunu ayikla").
echo   [EN] Extract the ZIP first (right-click, "Extract All").
echo.
pause
exit /b 1
