# Chalkboard Wallpaper - yardımcı program kurulumu / helper setup
# Yönetici izni gerekmez / No admin rights needed. Ne yaptığı / What it does:
#   1) ChalkboardHelper.ps1 dosyasını %LOCALAPPDATA%\ChalkboardWallpaper klasörüne kopyalar
#   2) Başlangıç klasörüne "Chalkboard Wallpaper Helper" kısayolunu koyar (Windows açılınca başlar)
#   3) Duvar kâğıdı eşleşmesini sıfırlar ve yardımcıyı şimdi başlatır
# Genelde "Kurulum - Setup.cmd" çağırır; tek başına da çalışır.
param([switch]$FromSetup)
$ErrorActionPreference = 'Stop'
$tr = ((Get-UICulture).TwoLetterISOLanguageName -eq 'tr')
function Say([string]$t, [string]$e, [string]$color = '') {
    $m = if ($tr) { $t } else { $e }
    if ($color) { Write-Host $m -ForegroundColor $color } else { Write-Host $m }
}
$src = Split-Path -Parent $MyInvocation.MyCommand.Path
$dst = Join-Path $env:LOCALAPPDATA 'ChalkboardWallpaper'
$url = 'http://127.0.0.1:51777'
New-Item -ItemType Directory -Force -Path $dst | Out-Null

# Çalışan eski kopyayı kibarca kapat / stop a running older copy
try { Invoke-RestMethod -Method Post -Uri "$url/quit" -TimeoutSec 3 | Out-Null; Start-Sleep -Seconds 1 } catch {}

# Eski sürümün kalıntılarını temizle / clean up files of older versions
$startup = [Environment]::GetFolderPath('Startup')
$lnkPath = Join-Path $startup 'Chalkboard Wallpaper Helper.lnk'
Remove-Item (Join-Path $dst 'start-helper.vbs') -Force -ErrorAction SilentlyContinue
Remove-Item $lnkPath -Force -ErrorAction SilentlyContinue

# Eşleşmeyi sıfırla: yardımcı, bundan sonra ilk bağlanan Chalkboard sayfasıyla eşleşir
# Reset pairing: the helper pairs with the first Chalkboard page that connects next
Remove-Item (Join-Path $dst 'data\origin.txt') -Force -ErrorAction SilentlyContinue

$helper = Join-Path $dst 'ChalkboardHelper.ps1'
Copy-Item (Join-Path $src 'ChalkboardHelper.ps1') $helper -Force
Unblock-File -Path $helper

$ps = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
$psArgs = "-NoProfile -ExecutionPolicy RemoteSigned -WindowStyle Hidden -File `"$helper`""

$ws = New-Object -ComObject WScript.Shell
$lnk = $ws.CreateShortcut($lnkPath)
$lnk.TargetPath = $ps
$lnk.Arguments = $psArgs
$lnk.WorkingDirectory = $dst
$lnk.WindowStyle = 7   # simge durumunda / minimized
$lnk.Description = 'Chalkboard Wallpaper: saving, backups, lock screen, folders'
$lnk.Save()

Start-Process -FilePath $ps -ArgumentList $psArgs -WindowStyle Hidden
Start-Sleep -Seconds 3

Write-Host ''
try {
    $r = Invoke-RestMethod -Uri "$url/ping" -TimeoutSec 5
    Say "  Kurulum tamam. Yardimci program calisiyor (surum $($r.version))." "  Done. The helper app is running (version $($r.version))." 'Green'
    if (-not $r.lockscreen) { Say '  Uyari: kilit ekrani ozelligi bu Windows surumunde acilamadi (helper.log dosyasina bakin).' '  Note: the lock screen feature could not start on this Windows version (see helper.log).' 'Yellow' }
} catch {
    Say '  Yardimci program yanit vermedi. Kayit dosyasi:' '  The helper app did not respond. Log file:' 'Yellow'
    Write-Host "  $dst\helper.log"
    Say '  (Eski surum hala calisiyor olabilir: bilgisayari yeniden baslatip tekrar deneyin.)' '  (An older copy may still be running: restart your PC and try again.)'
}
if ($FromSetup) { return }
Write-Host ''
Say "  Kurulum klasoru  : $dst" "  Install folder : $dst"
Say "  Otomatik baslatma: $lnkPath" "  Starts with Windows: $lnkPath"
Say '  Yedekler ve PNG  : Belgeler\Chalkboard' '  Backups and PNGs: Documents\Chalkboard'
Write-Host ''
