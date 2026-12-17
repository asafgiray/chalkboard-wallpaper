# Chalkboard Wallpaper - yardımcı program kurulumu
# Yönetici izni gerekmez. Her Windows açılışında otomatik başlar.
$ErrorActionPreference = 'Stop'
$src = Split-Path -Parent $MyInvocation.MyCommand.Path
$dst = Join-Path $env:LOCALAPPDATA 'ChalkboardWallpaper'
New-Item -ItemType Directory -Force -Path $dst | Out-Null

# Çalışan eski kopyayı durdur
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" |
    Where-Object { $_.CommandLine -like '*ChalkboardHelper.ps1*' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

Copy-Item (Join-Path $src 'ChalkboardHelper.ps1') $dst -Force
Get-ChildItem $dst -Filter *.ps1 | Unblock-File

# Pencere açmadan başlatan küçük başlatıcı (UTF-16: Türkçe karakterli kullanıcı adlarında da çalışır)
$helper = Join-Path $dst 'ChalkboardHelper.ps1'
$vbs = Join-Path $dst 'start-helper.vbs'
$vbsText = @"
Set sh = CreateObject("WScript.Shell")
sh.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""$helper""", 0, False
"@
Set-Content -Path $vbs -Value $vbsText -Encoding Unicode

# Başlangıç klasörüne kısayol
$startup = [Environment]::GetFolderPath('Startup')
$lnkPath = Join-Path $startup 'Chalkboard Wallpaper Helper.lnk'
$ws = New-Object -ComObject WScript.Shell
$lnk = $ws.CreateShortcut($lnkPath)
$lnk.TargetPath = Join-Path $env:WINDIR 'System32\wscript.exe'
$lnk.Arguments = "`"$vbs`""
$lnk.WorkingDirectory = $dst
$lnk.Description = 'Chalkboard Wallpaper yardımcı programı'
$lnk.Save()

# Şimdi başlat
Start-Process -FilePath (Join-Path $env:WINDIR 'System32\wscript.exe') -ArgumentList "`"$vbs`""
Start-Sleep -Seconds 3

try {
    $r = Invoke-RestMethod -Uri 'http://127.0.0.1:51777/ping' -TimeoutSec 5
    Write-Host ''
    Write-Host '  Kurulum tamam. Yardımcı program çalışıyor.' -ForegroundColor Green
    if (-not $r.lockscreen) { Write-Host '  Uyarı: kilit ekranı özelliği bu Windows sürümünde açılamadı (helper.log dosyasına bakın).' -ForegroundColor Yellow }
} catch {
    Write-Host ''
    Write-Host '  Yardımcı program başlatıldı ama yanıt vermedi. Kayıt dosyası:' -ForegroundColor Yellow
    Write-Host "  $dst\helper.log"
}
Write-Host ''
Write-Host "  Kurulum klasörü : $dst"
Write-Host "  Otomatik başlatma: $lnkPath"
Write-Host ''
