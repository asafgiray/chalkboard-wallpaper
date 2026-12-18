# Chalkboard Wallpaper - yardımcı programı kaldır / remove the helper app
$tr = ((Get-UICulture).TwoLetterISOLanguageName -eq 'tr')
function Say([string]$t, [string]$e, [string]$color = '') {
    $m = if ($tr) { $t } else { $e }
    if ($color) { Write-Host $m -ForegroundColor $color } else { Write-Host $m }
}
$dst = Join-Path $env:LOCALAPPDATA 'ChalkboardWallpaper'
try { Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:51777/quit' -TimeoutSec 3 | Out-Null } catch {}

$lnkPath = Join-Path ([Environment]::GetFolderPath('Startup')) 'Chalkboard Wallpaper Helper.lnk'
Remove-Item $lnkPath -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path $dst 'ChalkboardHelper.ps1'), (Join-Path $dst 'start-helper.vbs') -Force -ErrorAction SilentlyContinue

Write-Host ''
Say '  Yardımcı program durduruldu ve otomatik başlatma kaldırıldı.' '  The helper app was stopped and removed from startup.' 'Green'
Say "  Tahtaların silinmedi: $dst\data" "  Your boards were not deleted: $dst\data"
Say '  Yedeklerin: Belgeler\Chalkboard' '  Your backups: Documents\Chalkboard'
Say '  (Tamamen silmek istersen bu klasörleri elle silebilirsin.)' '  (To remove everything, delete these folders yourself.)'
Write-Host ''
