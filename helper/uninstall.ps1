# Chalkboard Wallpaper - yardımcı programı kaldır
$dst = Join-Path $env:LOCALAPPDATA 'ChalkboardWallpaper'
try { Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:51777/quit' -TimeoutSec 3 | Out-Null } catch {}

$lnkPath = Join-Path ([Environment]::GetFolderPath('Startup')) 'Chalkboard Wallpaper Helper.lnk'
Remove-Item $lnkPath -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path $dst 'ChalkboardHelper.ps1'), (Join-Path $dst 'start-helper.vbs') -Force -ErrorAction SilentlyContinue

Write-Host ''
Write-Host '  Yardimci program durduruldu ve otomatik baslatma kaldirildi.' -ForegroundColor Green
Write-Host "  Cizim yedegin silinmedi: $dst\data"
Write-Host '  (Tamamen silmek istersen bu klasoru elle silebilirsin.)'
Write-Host ''
