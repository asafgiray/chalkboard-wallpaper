# Chalkboard Wallpaper - yardımcı program kurulumu
# Yönetici izni gerekmez. Ne yaptığı:
#   1) ChalkboardHelper.ps1 dosyasını %LOCALAPPDATA%\ChalkboardWallpaper klasörüne kopyalar
#   2) Başlangıç klasörüne "Chalkboard Wallpaper Helper" kısayolunu koyar
#   3) Duvar kâğıdı eşleşmesini sıfırlar ve yardımcıyı şimdi başlatır
$ErrorActionPreference = 'Stop'
$src = Split-Path -Parent $MyInvocation.MyCommand.Path
$dst = Join-Path $env:LOCALAPPDATA 'ChalkboardWallpaper'
$url = 'http://127.0.0.1:51777'
New-Item -ItemType Directory -Force -Path $dst | Out-Null

# Çalışan eski kopyayı kibarca kapat
try { Invoke-RestMethod -Method Post -Uri "$url/quit" -TimeoutSec 3 | Out-Null; Start-Sleep -Seconds 1 } catch {}

# Eski sürümün (VBS ile başlatan) kalıntılarını temizle
$startup = [Environment]::GetFolderPath('Startup')
$lnkPath = Join-Path $startup 'Chalkboard Wallpaper Helper.lnk'
Remove-Item (Join-Path $dst 'start-helper.vbs') -Force -ErrorAction SilentlyContinue
Remove-Item $lnkPath -Force -ErrorAction SilentlyContinue

# Duvar kâğıdı eşleşmesini sıfırla: yardımcı, bundan sonra ilk bağlanan Chalkboard sayfasıyla eşleşir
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
$lnk.WindowStyle = 7   # simge durumunda
$lnk.Description = 'Chalkboard Wallpaper: yedek, kilit ekrani, klasorler'
$lnk.Save()

Start-Process -FilePath $ps -ArgumentList $psArgs -WindowStyle Hidden
Start-Sleep -Seconds 3

try {
    $r = Invoke-RestMethod -Uri "$url/ping" -TimeoutSec 5
    Write-Host ''
    Write-Host '  Kurulum tamam. Yardimci program calisiyor.' -ForegroundColor Green
    if (-not $r.lockscreen) { Write-Host '  Uyari: kilit ekrani ozelligi bu Windows surumunde acilamadi (helper.log dosyasina bakin).' -ForegroundColor Yellow }
} catch {
    Write-Host ''
    Write-Host '  Yardimci program yanit vermedi. Kayit dosyasi:' -ForegroundColor Yellow
    Write-Host "  $dst\helper.log"
    Write-Host '  (Eski surum hala calisiyor olabilir: bilgisayari yeniden baslatip tekrar deneyin.)'
}
Write-Host ''
Write-Host "  Kurulum klasoru  : $dst"
Write-Host "  Otomatik baslatma: $lnkPath"
Write-Host ''
