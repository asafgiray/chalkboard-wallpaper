# Chalkboard Wallpaper - yardımcı programı kaldır
$dst = Join-Path $env:LOCALAPPDATA 'ChalkboardWallpaper'
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" |
    Where-Object { $_.CommandLine -like '*ChalkboardHelper.ps1*' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

$lnkPath = Join-Path ([Environment]::GetFolderPath('Startup')) 'Chalkboard Wallpaper Helper.lnk'
Remove-Item $lnkPath -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path $dst 'ChalkboardHelper.ps1'), (Join-Path $dst 'start-helper.vbs') -Force -ErrorAction SilentlyContinue

Write-Host ''
Write-Host '  Yardımcı program durduruldu ve otomatik başlatma kaldırıldı.' -ForegroundColor Green
Write-Host "  Çizim yedeğin silinmedi: $dst\data"
Write-Host '  (Tamamen silmek istersen bu klasörü elle silebilirsin.)'
Write-Host ''
