# Chalkboard Wallpaper - tek tıkla kurulum / one-click setup
#
# "Kurulum - Setup.cmd" bu dosyayı çalıştırır. Yönetici izni gerekmez (yalnız Lively yoksa ve
# kurulmasına izin verirseniz Windows bir kez izin sorabilir). Sırayla:
#   1) Lively Wallpaper'ı bulur; yoksa sorup winget ya da Microsoft Store ile kurar
#   2) Lively'yi kibarca kapatır, ayarlarını yedekler ve iki ayarı açar:
#      klavye girişi (notlara yazabilmek için) ve tarayıcı disk önbelleği (ek kayıt güvencesi)
#   3) Yardımcı programı kurar (kalıcı kayıt, yedek, klasörler, kilit ekranı)
#   4) Duvar kâğıdını Lively kütüphanesine kopyalar (eski kopya varsa yerinde günceller)
#   5) Lively'yi açar ve duvar kâğıdını uygular; bağlantıyı doğrular
#   6) İsterseniz: iki ekrana yayma, masaüstü simgelerini gizleme, kilit ekranı
# Hiçbir şey internetten indirilmez (Lively'yi kurmayı seçmediğiniz sürece) ve virüs koruması kapatılmaz.
$ErrorActionPreference = 'Stop'
$Test = [bool]$env:CHALKBOARD_SETUP_TEST          # yalnız otomatik testler
if ($Test) { try { [Console]::OutputEncoding = New-Object Text.UTF8Encoding($false) } catch {} }
$tr = ((Get-UICulture).TwoLetterISOLanguageName -eq 'tr')
if ($env:CHALKBOARD_SETUP_LANG) { $tr = ($env:CHALKBOARD_SETUP_LANG -eq 'tr') }
$LocalAppData = $env:LOCALAPPDATA

function L([string]$t, [string]$e) { if ($tr) { $t } else { $e } }
function Say([string]$t, [string]$e, [string]$color = 'Gray') { Write-Host ('  ' + (L $t $e)) -ForegroundColor $color }
$script:StepNo = 0
function Step([string]$t, [string]$e) {
    $script:StepNo++
    Write-Host ''
    Write-Host ("  [$($script:StepNo)/6] " + (L $t $e)) -ForegroundColor Cyan
}
function Good([string]$t, [string]$e) { Say ('√ ' + $t) ('√ ' + $e) 'Green' }
function Ok([string]$msg) { Write-Host ('  √ ' + $msg) -ForegroundColor Green }
function Warn([string]$t, [string]$e) { Say ('! ' + $t) ('! ' + $e) 'Yellow' }
function Stop-Setup([string]$t, [string]$e) {
    Write-Host ''
    Say ('X ' + $t) ('X ' + $e) 'Red'
    Write-Host ''
    exit 1
}

# Evet/Hayır sorusu: küçük bir pencere (komut satırına yazmak gerekmez)
$script:Answers = @()
if ($Test -and $env:CHALKBOARD_SETUP_ANSWERS) { $script:Answers = @($env:CHALKBOARD_SETUP_ANSWERS -split ',') }
function Ask([string]$t, [string]$e, [bool]$default = $true) {
    $q = L $t $e
    if ($Test) {
        $a = if ($script:Answers.Count) { $script:Answers[0] } else { '' }
        $script:Answers = @($script:Answers | Select-Object -Skip 1)
        $r = if ($a -eq 'y') { $true } elseif ($a -eq 'n') { $false } else { $default }
        Write-Host "  ? $q -> $r"
        return $r
    }
    Add-Type -AssemblyName System.Windows.Forms
    $btn = [System.Windows.Forms.MessageBoxButtons]::YesNo
    $def = if ($default) { [System.Windows.Forms.MessageBoxDefaultButton]::Button1 } else { [System.Windows.Forms.MessageBoxDefaultButton]::Button2 }
    $r = [System.Windows.Forms.MessageBox]::Show($q, 'Chalkboard Wallpaper', $btn, [System.Windows.Forms.MessageBoxIcon]::Question, $def)
    return ($r -eq [System.Windows.Forms.DialogResult]::Yes)
}

# ---------- Paket dosyaları ----------
$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$WallSrc = Join-Path $Root 'wallpaper'
$HelperSrc = Join-Path $Root 'helper'
if (-not (Test-Path (Join-Path $WallSrc 'LivelyInfo.json')) -or -not (Test-Path (Join-Path $HelperSrc 'ChalkboardHelper.ps1'))) {
    Stop-Setup 'Kurulum dosyaları eksik. ZIP dosyasını tamamen çıkarın (sağ tık > Tümünü ayıkla) ve "Kurulum - Setup.cmd" dosyasını çıkan klasörden çalıştırın.' `
               'Setup files are missing. Fully extract the ZIP (right-click > Extract All) and run "Kurulum - Setup.cmd" from the extracted folder.'
}

Write-Host ''
Write-Host '  ===============================================' -ForegroundColor DarkGray
Write-Host ('   Chalkboard Wallpaper - ' + (L 'Kurulum' 'Setup')) -ForegroundColor White
Write-Host '  ===============================================' -ForegroundColor DarkGray
Say 'Birkaç soru küçük pencerelerde sorulacak. Toplam 1-2 dakika sürer.' 'A few questions will pop up in small windows. It takes 1-2 minutes.'

# ---------- Lively'yi bul ----------
$StoreFamily = '12030rocksdanister.LivelyWallpaper_97hta09mmv6hy'
function Find-Lively {
    if ($Test) {
        if ($env:CHALKBOARD_SETUP_LIVELY -eq 'store') { return [pscustomobject]@{ Kind = 'store'; Exe = $null; Data = (Join-Path $LocalAppData "Packages\$StoreFamily\LocalCache\Local\Lively Wallpaper") } }
        if ($env:CHALKBOARD_SETUP_LIVELY -and (Test-Path $env:CHALKBOARD_SETUP_LIVELY)) { return [pscustomobject]@{ Kind = 'classic'; Exe = $env:CHALKBOARD_SETUP_LIVELY; Data = (Join-Path $LocalAppData 'Lively Wallpaper') } }
        return $null
    }
    $cands = @()
    $key = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{E3E43E1B-DEC8-44BF-84A6-243DBA3F2CB1}_is1'
    foreach ($root in @("HKCU:\$key", "HKLM:\$key", ($('HKLM:\' + $key) -replace 'Software\\Microsoft', 'Software\WOW6432Node\Microsoft'))) {
        try { $loc = (Get-ItemProperty -Path $root -ErrorAction Stop).InstallLocation; if ($loc) { $cands += (Join-Path $loc 'Lively.exe') } } catch {}
    }
    $cands += (Join-Path $LocalAppData 'Programs\Lively Wallpaper\Lively.exe')
    if ($env:ProgramFiles) { $cands += (Join-Path $env:ProgramFiles 'Lively Wallpaper\Lively.exe') }
    foreach ($c in $cands) { if (Test-Path -LiteralPath $c) { return [pscustomobject]@{ Kind = 'classic'; Exe = $c; Data = (Join-Path $LocalAppData 'Lively Wallpaper') } } }
    try {
        if (Get-AppxPackage -Name '12030rocksdanister.LivelyWallpaper' -ErrorAction Stop) {
            return [pscustomobject]@{ Kind = 'store'; Exe = $null; Data = (Join-Path $LocalAppData "Packages\$StoreFamily\LocalCache\Local\Lively Wallpaper") }
        }
    } catch {}
    return $null
}
function Get-LivelyProcess {
    if ($Test) { if (Test-Path (Join-Path $LocalAppData 'fake-lively-running')) { return 1 } else { return $null } }
    return (Get-Process -Name 'Lively' -ErrorAction SilentlyContinue)
}
# Lively'nin komut satırı: çalışan Lively'ye komut iletir (https://github.com/rocksdanister/lively/wiki/Command-Line-Controls)
function Invoke-Lively([string[]]$argv) {
    $line = ($argv | ForEach-Object { if ($_ -match '\s') { '"' + $_ + '"' } else { $_ } }) -join ' '
    if ($Test) {
        Add-Content -Path (Join-Path $LocalAppData 'fake-lively.log') -Value $line -Encoding UTF8
        if ($line -eq 'app --shutdown true') { Remove-Item (Join-Path $LocalAppData 'fake-lively-running') -Force -ErrorAction SilentlyContinue }
        return
    }
    $p = Start-Process -FilePath $Lively.Exe -ArgumentList $line -PassThru -WindowStyle Hidden
    [void]$p.WaitForExit(15000)
}
function Start-Lively {
    if ($Test) { Set-Content (Join-Path $LocalAppData 'fake-lively-running') '1'; Add-Content (Join-Path $LocalAppData 'fake-lively.log') 'START' -Encoding UTF8; return }
    Start-Process -FilePath $Lively.Exe | Out-Null
}
function Wait-Until([scriptblock]$cond, [int]$seconds) {
    $end = (Get-Date).AddSeconds($seconds)
    while ((Get-Date) -lt $end) { if (& $cond) { return $true }; Start-Sleep -Milliseconds 500 }
    return [bool](& $cond)
}

Step 'Lively Wallpaper denetleniyor' 'Checking Lively Wallpaper'
$Lively = Find-Lively
if (-not $Lively) {
    Say 'Lively Wallpaper bulunamadı. Bu duvar kâğıdını çalıştıran ücretsiz ve açık kaynak programdır.' 'Lively Wallpaper was not found. It is the free, open-source app that runs this wallpaper.'
    if (-not (Ask 'Lively Wallpaper kurulu değil. Şimdi kurulsun mu? (ücretsiz, açık kaynak)' 'Lively Wallpaper is not installed. Install it now? (free, open source)')) {
        Stop-Setup 'Lively olmadan duvar kâğıdı çalışmaz. Kurmak isterseniz bu dosyayı yeniden çalıştırın.' 'The wallpaper needs Lively. Run this file again whenever you want to install it.'
    }
    $winget = if ($Test) { $null } else { Get-Command winget.exe -ErrorAction SilentlyContinue }
    if ($winget) {
        Say 'Kuruluyor (winget). Windows izin isterse "Evet" deyin...' 'Installing with winget. If Windows asks for permission, click "Yes"...'
        & $winget.Source install -e --id rocksdanister.LivelyWallpaper --source winget --accept-package-agreements --accept-source-agreements --silent
        $Lively = Find-Lively
    }
    $tries = 0
    while (-not $Lively -and $tries -lt 3) {
        $tries++
        Say 'Microsoft Store açılıyor: "Al" ya da "Yükle" düğmesine basın.' 'Opening the Microsoft Store: click "Get" or "Install".'
        if (-not $Test) { Start-Process 'ms-windows-store://pdp/?productid=9NTM2QC6QWS7' }
        Say 'Kurulum bitince bu pencereye dönüp Enter tuşuna basın.' 'When it has finished, come back to this window and press Enter.' 'White'
        if (-not $Test) { [void](Read-Host) }
        $Lively = Find-Lively
    }
    if (-not $Lively) { Stop-Setup 'Lively Wallpaper hâlâ bulunamadı. Kurduktan sonra bu dosyayı yeniden çalıştırın.' 'Lively Wallpaper still was not found. Run this file again after installing it.' }
}
$IsStore = ($Lively.Kind -eq 'store')
Ok (L "Lively bulundu ($(if ($IsStore) { 'Microsoft Store sürümü' } else { $Lively.Exe }))" "Found Lively ($(if ($IsStore) { 'Microsoft Store version' } else { $Lively.Exe }))")

# ---------- Sorular (en başta, sonra kesintisiz devam eder) ----------
$screens = 1
if ($Test) { if ($env:CHALKBOARD_SETUP_SCREENS) { $screens = [int]$env:CHALKBOARD_SETUP_SCREENS } }
else { try { Add-Type -AssemblyName System.Windows.Forms; $screens = [System.Windows.Forms.Screen]::AllScreens.Count } catch {} }
$Span = $false
if ($screens -gt 1) {
    $Span = Ask "$screens ekranınız var. Tahta tüm ekranlara tek parça olarak yayılsın mı?`n`n(Hayır derseniz her ekranda ayrı bir tahta olur.)" `
                "You have $screens screens. Stretch one board across all of them?`n`n(If you choose No, each screen gets its own board.)"
}
$HideIcons = Ask "Masaüstü simgeleri tahtanın önünde durur ve tıklamaları yakalar. Simgeler gizlensin mi?`n`n(İstediğiniz zaman geri açabilirsiniz: masaüstüne sağ tık > Görünüm > Masaüstü simgelerini göster. Klasörlerinizi tahtaya da ekleyebilirsiniz.)" `
                 "Desktop icons sit on top of the board and catch your clicks. Hide them?`n`n(You can bring them back any time: right-click the desktop > View > Show desktop icons. You can also add your folders to the board.)" $false
$LockScreen = Ask 'Kilit ekranında (Win + L) da tahtanız görünsün mü?' 'Show your board on the lock screen too (Win + L)?' $true

# ---------- Lively'yi kapat, ayarları yap ----------
Step 'Lively ayarlanıyor' 'Configuring Lively'
$SettingsFile = Join-Path $Lively.Data 'Settings.json'
if (-not $IsStore) {
    if (-not (Test-Path $SettingsFile)) {
        # İlk kez kuruldu: ayar dosyasını oluşturması için bir kez açılsın
        Say 'Lively ilk kez açılıyor...' 'Starting Lively for the first time...'
        if (-not (Get-LivelyProcess)) { Start-Lively }
        if ($Test -and $env:CHALKBOARD_SETUP_FAKE_FIRSTRUN) { New-Item -ItemType Directory -Force (Split-Path $SettingsFile) | Out-Null; Set-Content $SettingsFile '{"IsFirstRun":true,"InputForward":1}' }
        if (-not (Wait-Until { Test-Path $SettingsFile } 40)) { Warn 'Lively ayar dosyası oluşmadı; ayarları elle yapmanız gerekebilir (README).' 'Lively did not create its settings file; you may need to set it by hand (README).' }
        Start-Sleep -Seconds 3
    }
    if (Get-LivelyProcess) {
        Say 'Lively kısa bir süre kapatılıyor...' 'Closing Lively for a moment...'
        Invoke-Lively @('closewp', '--monitor', '-1')      # açılışta eski duvar kâğıdı geri gelip eşleşmeyi kapmasın
        Start-Sleep -Milliseconds 800
        Invoke-Lively @('app', '--shutdown', 'true')
        if (-not (Wait-Until { -not (Get-LivelyProcess) } 20)) { Warn 'Lively kapanmadı; ayarlar yine de denenecek.' 'Lively did not close; trying anyway.' }
    }
} elseif (Get-LivelyProcess) {
    if (-not $Test) {
        Add-Type -AssemblyName System.Windows.Forms
        [void][System.Windows.Forms.MessageBox]::Show((L "Lively açık. Lütfen kapatın: saatin yanındaki Lively simgesine sağ tıklayıp 'Çıkış'ı seçin. Sonra Tamam'a basın." "Lively is running. Please close it: right-click the Lively icon next to the clock and choose 'Exit'. Then click OK."), 'Chalkboard Wallpaper')
    }
    [void](Wait-Until { -not (Get-LivelyProcess) } 10)
}

# JSON'u yeniden yazmadan yalnız gereken değerleri değiştir (Lively'nin diğer ayarlarına dokunmaz)
function Set-JsonValue([string]$text, [string]$name, [string]$value) {
    $re = [regex]('("' + [regex]::Escape($name) + '"\s*:\s*)(-?\d+|true|false|null|"[^"]*")')
    if ($re.IsMatch($text)) { return $re.Replace($text, [Text.RegularExpressions.MatchEvaluator] { param($m) $m.Groups[1].Value + $value }, 1) }
    $i = $text.IndexOf('{')
    if ($i -lt 0) { return $text }
    return $text.Substring(0, $i + 1) + "`"$name`": $value," + $text.Substring($i + 1)
}
$WallpaperDir = Join-Path $Lively.Data 'Library'
if (Test-Path $SettingsFile) {
    $bytes = [IO.File]::ReadAllBytes($SettingsFile)
    $bom = ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF)
    $text = [Text.Encoding]::UTF8.GetString($bytes, $(if ($bom) { 3 } else { 0 }), $bytes.Length - $(if ($bom) { 3 } else { 0 }))
    $m = [regex]::Match($text, '"WallpaperDir"\s*:\s*"((?:[^"\\]|\\.)*)"')
    if ($m.Success -and $m.Groups[1].Value) {
        try { $WallpaperDir = (ConvertFrom-Json ('{"d":"' + $m.Groups[1].Value + '"}')).d } catch {}
    }
    $new = Set-JsonValue $text 'InputForward' '2'          # 2 = fare + klavye (notlara yazmak için)
    $new = Set-JsonValue $new 'CefDiskCache' 'true'         # tarayıcı deposu yeniden açılışta silinmesin
    if ($Span) { $new = Set-JsonValue $new 'WallpaperArrangement' '1' }   # 1 = ekranlara yay
    if ($new -ne $text) {
        Copy-Item $SettingsFile "$SettingsFile.chalkboard-backup" -Force
        [IO.File]::WriteAllText($SettingsFile, $new, (New-Object Text.UTF8Encoding($bom)))
    }
    Good 'Klavye girişi ve kayıt güvencesi açıldı (eski ayarlar yedeklendi).' 'Keyboard input and the extra saving safety net are on (old settings backed up).'
    if ($Span) { Good 'Tahta ekranlara yayılacak.' 'The board will span your screens.' }
} else {
    Warn 'Lively ayarları bulunamadı. Lively > Ayarlar > Duvar Kâğıdı > Giriş: "Klavye" seçin.' 'Lively settings not found. In Lively > Settings > Wallpaper > Input, choose "Keyboard".'
}

# ---------- Yardımcı program ----------
Step 'Yardımcı program kuruluyor' 'Installing the helper app'
if ($Test -and $env:CHALKBOARD_SETUP_SKIP_HELPER) { Say '(test: atlandı)' '(test: skipped)' }
else { & (Join-Path $HelperSrc 'install.ps1') -FromSetup }

# ---------- Duvar kâğıdını kütüphaneye kopyala ----------
Step 'Duvar kâğıdı kopyalanıyor' 'Copying the wallpaper'
$LibWalls = Join-Path $WallpaperDir 'wallpapers'
New-Item -ItemType Directory -Force -Path $LibWalls | Out-Null
# Daha önce eklenmiş bir Chalkboard varsa onu yerinde güncelle: kütüphanede çift kopya olmaz,
# duvar kâğıdının adresi (ve tarayıcı deposu) aynı kalır
$Target = $null
foreach ($d in (Get-ChildItem -LiteralPath $LibWalls -Directory -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending)) {
    $info = Join-Path $d.FullName 'LivelyInfo.json'
    if ((Test-Path -LiteralPath $info) -and (Test-Path -LiteralPath (Join-Path $d.FullName 'js\storage.js'))) {
        try { if ((Get-Content -LiteralPath $info -Raw -Encoding UTF8) -match '"Title"\s*:\s*"Chalkboard') { $Target = $d.FullName; break } } catch {}
    }
}
$updated = [bool]$Target
if (-not $Target) { $Target = Join-Path $LibWalls 'chalkboard-wallpaper' }
New-Item -ItemType Directory -Force -Path $Target | Out-Null
Copy-Item -Path (Join-Path $WallSrc '*') -Destination $Target -Recurse -Force
try { Get-ChildItem -LiteralPath $Target -Recurse -File | Unblock-File } catch {}   # (Windows dışında desteklenmez)
Ok (L $(if ($updated) { "Önceki kopya güncellendi: $Target" } else { "Kütüphaneye eklendi: $Target" }) $(if ($updated) { "Updated the existing copy: $Target" } else { "Added to the library: $Target" }))

# ---------- Lively'yi aç, duvar kâğıdını uygula ----------
Step 'Duvar kâğıdı uygulanıyor' 'Applying the wallpaper'
$PinFile = Join-Path $LocalAppData 'ChalkboardWallpaper\data\origin.txt'
$applied = $false
if (-not $IsStore) {
    if (-not (Get-LivelyProcess)) { Start-Lively }
    [void](Wait-Until { Get-LivelyProcess } 20)
    Start-Sleep -Seconds $(if ($Test) { 0 } else { 6 })                      # Lively'nin hazır olmasını bekle
    Invoke-Lively @('setwp', '--file', $Target)
    if ($HideIcons) { Invoke-Lively @('app', '--showIcons', 'false') }
    if ($Test -and $env:CHALKBOARD_SETUP_FAKE_PAIR) { New-Item -ItemType Directory -Force (Split-Path $PinFile) | Out-Null; Set-Content $PinFile 'https://x.localhost' }
    if ((Test-Path (Join-Path $LocalAppData 'ChalkboardWallpaper\ChalkboardHelper.ps1')) -or $Test) {
        $applied = Wait-Until { Test-Path $PinFile } $(if ($Test) { 2 } else { 40 })
    }
    if ($applied) { Good 'Duvar kâğıdı çalışıyor ve yardımcı programa bağlandı.' 'The wallpaper is running and connected to the helper app.' }
    else { Warn 'Bağlantı doğrulanamadı. Masaüstünde tahta görünmüyorsa: Lively''yi açın, Kütüphane''de "Chalkboard"a tıklayın.' 'Could not confirm the connection. If you don''t see the board: open Lively and click "Chalkboard" in the Library.' }
} else {
    Warn 'Microsoft Store sürümünde son adım elle yapılır:' 'With the Microsoft Store version, the last step is manual:'
    Say '  1) Lively''yi açın (Başlat menüsü > Lively Wallpaper)' '  1) Open Lively (Start menu > Lively Wallpaper)'
    Say '  2) Kütüphane''de "Chalkboard"a tıklayın' '  2) Click "Chalkboard" in the Library'
    if ($Span) { Say '  3) Ekran seçiminde "Ekranlara yay"ı seçin' '  3) When asked, choose "Span across screens"' }
    if ($HideIcons -and -not $Test) {
        Say '  Masaüstü simgelerini gizlemek için: masaüstüne sağ tık > Görünüm > Masaüstü simgelerini göster' '  To hide desktop icons: right-click the desktop > View > Show desktop icons'
    }
}

# ---------- Kilit ekranı ----------
Step 'Son dokunuşlar' 'Finishing touches'
if ($LockScreen) {
    Say 'Kilit ekranı ayarları açılıyor: "Kilit ekranınızı kişiselleştirin" kutusunda "Resim"i seçin.' 'Opening lock screen settings: under "Personalize your lock screen", choose "Picture".' 'White'
    if (-not $Test) { Start-Process 'ms-settings:lockscreen' }
}
Write-Host ''
Write-Host '  ===============================================' -ForegroundColor DarkGray
Say 'Kurulum bitti!' 'All done!' 'Green'
Say 'Masaüstünün sol üstündeki düğmeye tıklayıp çizmeye başlayın.' 'Click the button at the top left of your desktop and start drawing.' 'White'
Say 'Yedekleriniz: Belgeler\Chalkboard' 'Your backups: Documents\Chalkboard'
Write-Host '  ===============================================' -ForegroundColor DarkGray
Write-Host ''
