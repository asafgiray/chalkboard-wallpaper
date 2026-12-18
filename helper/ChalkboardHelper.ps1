<#
  Chalkboard Wallpaper - Yardımcı Program / Helper (sürüm 4)
  ---------------------------------------------------
  Ne yapar / What it does:
  * Tahtaları diske kaydeder (kalıcı kayıt) -> %LOCALAPPDATA%\ChalkboardWallpaper\data
  * İstenince tek dosyalık yedek ve PNG kaydeder; haftalık otomatik yedek alır -> Belgeler\Chalkboard
    (Saves boards; on request writes one-file backups and PNG exports; weekly auto backup -> Documents\Chalkboard)
  * Tahtaları diskte Windows'un kullanıcıya özel şifrelemesiyle (DPAPI) saklar
  * Tahtanın güncel görüntüsünü Windows kilit ekranı resmi yapar
  * Senin seçtiğin klasörleri Dosya Gezgini'nde açar (yalnız Windows klasör seçme penceresinden
    senin seçtiklerin; sayfa rastgele bir yol ya da program açtıramaz)
  * Masaüstündeki dosya ve kısayolları (adları ve simgeleri) tahtadaki "Masaüstü alanı"na verir ve
    dokununca açar; seçme penceresiyle eklediğin dosya/uygulama kısayollarını açar
    (yalnız o an masaüstünde duranlar ya da senin seçtiklerin; açma işini her zaman Dosya Gezgini yapar)
  * Nottaki bir bağlantıyı (yalnız http/https) sen "Tarayıcıda aç" deyince varsayılan tarayıcıda açar
  * Senin seçtiğin GIF dosyasını duvar kâğıdına verir; tahtaya eklediğin resimleri diskte şifreli saklar

  Ne yapmaz: internete bağlanmaz, klavye/fare okumaz, ekran görüntüsü almaz, program indirmez.
  Kendisi yalnız Dosya Gezgini'ni (explorer.exe) başlatır; masaüstündeki bir kısayolu açmak da
  Dosya Gezgini'nde çift tıklamakla aynıdır.

  Güvenlik:
  * Yalnız 127.0.0.1:51777 (bu bilgisayar) dinlenir.
  * Host başlığı denetlenir (DNS rebinding saldırısına karşı).
  * Tarayıcıdan gelen istek yalnız Lively'nin yerel sayfasından (https://<...>.localhost) kabul edilir
    ve ilk bağlanan sayfayla eşleşilir; başka bir web sitesi ya da başka bir duvar kâğıdı bağlanamaz.
    Eşleşmeyi sıfırlamak için "Kurulum - Setup.cmd"yi (ya da helper\install.cmd) yeniden çalıştır.
  * Eşleşen sayfa her açılışta değişen gizli bir oturum anahtarı alır; anahtarsız istek reddedilir.
  * Tahtalar diskte Windows'un kullanıcıya özel şifrelemesiyle (DPAPI) saklanır.
  * Her istek için boyut sınırı vardır.

  Windows PowerShell 5.1 ile çalışır (powershell.exe).
  Kapatmak için: "Kaldir - Uninstall.cmd" (ya da helper\uninstall.cmd)
#>
$ErrorActionPreference = 'Stop'
$HelperVersion = 6
$Port      = 51777
$Root      = Join-Path $env:LOCALAPPDATA 'ChalkboardWallpaper'
$DataDir   = Join-Path $Root 'data'
$MediaDir  = Join-Path $DataDir 'media'
$StateFile = Join-Path $DataDir 'state.json'
$InkFile   = Join-Path $DataDir 'ink.png'
$FoldersFile = Join-Path $DataDir 'folders.json'
$PinFile   = Join-Path $DataDir 'origin.txt'
$IndexFile = Join-Path $DataDir 'index.json'
$BoardsDir = Join-Path $DataDir 'boards'
$ConfigFile = Join-Path $DataDir 'config.json'
$ImagesDir = Join-Path $DataDir 'images'
$LogFile   = Join-Path $Root 'helper.log'
New-Item -ItemType Directory -Force -Path $MediaDir | Out-Null
New-Item -ItemType Directory -Force -Path $BoardsDir | Out-Null
New-Item -ItemType Directory -Force -Path $ImagesDir | Out-Null
$Utf8 = New-Object System.Text.UTF8Encoding $false

# Windows arayüz dili: Türkçe ise Türkçe, diğerlerinde İngilizce (pencereler ve duvar kâğıdı için)
$UiLang = 'en'
try { $UiLang = ([string](Get-UICulture).TwoLetterISOLanguageName).ToLower() } catch {}
if ($env:CHALKBOARD_TEST_LANG) { $UiLang = $env:CHALKBOARD_TEST_LANG }
if ($UiLang -notmatch '^[a-z]{2,3}$') { $UiLang = 'en' }
$IsTr = ($UiLang -eq 'tr')
function L([string]$tr, [string]$en) { if ($IsTr) { return $tr } else { return $en } }

# Yedeklerin ve PNG'lerin klasörü: Belgeler\Chalkboard (OneDrive'a taşınmış Belgeler dahil)
function Get-DocsDir {
    if ($env:CHALKBOARD_TEST_DOCS) { $d = $env:CHALKBOARD_TEST_DOCS }
    else {
        $docs = [Environment]::GetFolderPath('MyDocuments')
        if (-not $docs) { $docs = Join-Path $env:USERPROFILE 'Documents' }
        $d = Join-Path $docs 'Chalkboard'
    }
    New-Item -ItemType Directory -Force -Path $d | Out-Null
    return $d
}

function Write-Log([string]$msg) {
    try {
        if ((Test-Path $LogFile) -and (Get-Item $LogFile).Length -gt 512KB) { Remove-Item $LogFile -Force }
        [IO.File]::AppendAllText($LogFile, ("{0:yyyy-MM-dd HH:mm:ss}  {1}`r`n" -f (Get-Date), $msg), $Utf8)
    } catch {}
}

# Reddedilen istekler: sel hâlinde gelirse günlük şişmesin (5 sn'de bir satır)
$script:DenyLast = [DateTime]::MinValue; $script:DenyCount = 0
function Write-DenyLog([string]$what) {
    $script:DenyCount++
    if (([DateTime]::UtcNow - $script:DenyLast).TotalSeconds -lt 5) { return }
    $w = if ($what.Length -gt 200) { $what.Substring(0, 200) + '…' } else { $what }
    Write-Log "Reddedildi ($($script:DenyCount)): $w"
    $script:DenyLast = [DateTime]::UtcNow; $script:DenyCount = 0
}

# Derinliği sınırlı JSON okuma: aşırı iç içe veri (JSON bombası) ayrıştırıcıyı çökertemez
function ConvertFrom-SafeJson([string]$text, [int]$maxDepth = 32) {
    if (-not $text) { return $null }
    $d = 0; $inStr = $false; $esc = $false
    foreach ($ch in $text.ToCharArray()) {
        if ($inStr) { if ($esc) { $esc = $false } elseif ($ch -eq '\') { $esc = $true } elseif ($ch -eq '"') { $inStr = $false }; continue }
        if ($ch -eq '"') { $inStr = $true }
        elseif ($ch -eq '{' -or $ch -eq '[') { $d++; if ($d -gt $maxDepth) { throw 'json-depth' } }
        elseif ($ch -eq '}' -or $ch -eq ']') { $d-- }
    }
    return (ConvertFrom-Json $text)
}

# ---------- Tek kopya çalışsın ----------
try {
    $created = $false
    $script:Mutex = New-Object System.Threading.Mutex($true, 'Local\ChalkboardWallpaperHelper', [ref]$created)
    if (-not $created) { exit 0 }
} catch {}

# ---------- Kilit ekranı (WinRT) ----------
$LockScreenReady = $false
try {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $null = [Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
    $null = [Windows.System.UserProfile.LockScreen,Windows.System.UserProfile,ContentType=WindowsRuntime]
    $script:AsTaskOp = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    } | Select-Object -First 1
    $script:AsTaskAction = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and -not $_.IsGenericMethod
    } | Select-Object -First 1
    $LockScreenReady = $true
} catch {
    Write-Log "Kilit ekranı devre dışı: $($_.Exception.Message)"
}
function Wait-Op($op, [Type]$resultType) {
    $task = $script:AsTaskOp.MakeGenericMethod($resultType).Invoke($null, @($op))
    $null = $task.Wait(-1); return $task.Result
}
function Wait-Action($action) {
    $task = $script:AsTaskAction.Invoke($null, @($action)); $null = $task.Wait(-1)
}
$script:Flip = $false
function Set-LockScreenImage([byte[]]$bytes, [string]$ext) {
    if (-not $LockScreenReady) { return }
    # Windows aynı dosya adını önbellekten okuyabildiği için iki ad arasında dönüşümlü yazılır
    $script:Flip = -not $script:Flip
    $name = if ($script:Flip) { "lockscreen_a.$ext" } else { "lockscreen_b.$ext" }
    $path = Join-Path $DataDir $name
    [IO.File]::WriteAllBytes($path, $bytes)
    $file = Wait-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync($path)) ([Windows.Storage.StorageFile])
    Wait-Action ([Windows.System.UserProfile.LockScreen]::SetImageFileAsync($file))
    Write-Log "Kilit ekranı güncellendi ($name, $([math]::Round($bytes.Length/1KB)) KB)"
}

# ---------- Yardımcı işlevler ----------
function New-Id {
    $b = New-Object byte[] 8
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
    return (($b | ForEach-Object { $_.ToString('x2') }) -join '')
}
function ConvertTo-JsonText($obj) { return (ConvertTo-Json -InputObject $obj -Compress -Depth 4) }
function Read-JsonFile([string]$path) {
    if (-not (Test-Path $path)) { return @() }
    try { return @(ConvertFrom-SafeJson (Read-SecureText $path) | ForEach-Object { $_ }) } catch { return @() }
}
function Write-AtomicBytes([string]$path, [byte[]]$bytes) {
    $tmp = "$path.tmp"
    [IO.File]::WriteAllBytes($tmp, $bytes)
    if (Test-Path $path) { Copy-Item $path "$path.bak" -Force }
    Move-Item $tmp $path -Force
}
function Get-Folders { return @(Read-JsonFile $FoldersFile) }
function Save-Folders($list) {
    $json = ConvertTo-JsonText @($list | ForEach-Object { [pscustomobject]@{ id = $_.id; name = $_.name; path = $_.path; kind = $(if ($_.kind -eq 'file') { 'file' } else { 'dir' }) } })
    if (-not $json -or $json -eq 'null') { $json = '[]' }
    Write-Secure $FoldersFile ($Utf8.GetBytes($json))
}

# Windows'un kendi seçme pencereleri (testte ortam değişkeniyle yerine yol verilebilir)
function Show-Picker([string]$kind) {
    if ($kind -eq 'folder' -and $env:CHALKBOARD_TEST_PICK_FOLDER) { return $env:CHALKBOARD_TEST_PICK_FOLDER }
    if ($kind -eq 'media' -and $env:CHALKBOARD_TEST_PICK_MEDIA) { return $env:CHALKBOARD_TEST_PICK_MEDIA }
    if ($kind -eq 'backup' -and $env:CHALKBOARD_TEST_PICK_BACKUP) { return $env:CHALKBOARD_TEST_PICK_BACKUP }
    if ($kind -eq 'file' -and $env:CHALKBOARD_TEST_PICK_FILE) { return $env:CHALKBOARD_TEST_PICK_FILE }
    if ($kind -eq 'image' -and $env:CHALKBOARD_TEST_PICK_IMAGE) { return $env:CHALKBOARD_TEST_PICK_IMAGE }
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    $owner = New-Object System.Windows.Forms.Form
    $owner.TopMost = $true; $owner.ShowInTaskbar = $false; $owner.FormBorderStyle = 'None'; $owner.Opacity = 0
    $owner.StartPosition = 'CenterScreen'; $owner.Size = New-Object System.Drawing.Size(1, 1)
    $owner.Show(); $owner.Activate()
    $d = $null
    try {
        if ($kind -eq 'folder') {
            $d = New-Object System.Windows.Forms.FolderBrowserDialog
            $d.Description = (L 'Tahtaya eklenecek klasörü seç' 'Choose a folder to add to the board')
            $d.ShowNewFolderButton = $true
            if ($d.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { return $d.SelectedPath }
        } elseif ($kind -eq 'backup') {
            $d = New-Object System.Windows.Forms.OpenFileDialog
            $d.Title = (L 'Geri yüklenecek Chalkboard yedeğini seç' 'Choose a Chalkboard backup to restore')
            $d.Filter = (L 'Chalkboard yedeği (*.chalkboard)|*.chalkboard|JSON (*.json)|*.json' 'Chalkboard backup (*.chalkboard)|*.chalkboard|JSON (*.json)|*.json')
            $d.InitialDirectory = (Get-DocsDir)
            $d.Multiselect = $false
            if ($d.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { return $d.FileName }
        } elseif ($kind -eq 'file') {
            $d = New-Object System.Windows.Forms.OpenFileDialog
            $d.Title = (L 'Tahtaya eklenecek dosya ya da uygulamayı seç' 'Choose a file or app to add to the board')
            $d.Filter = (L 'Tüm dosyalar (*.*)|*.*' 'All files (*.*)|*.*')
            $d.DereferenceLinks = $false          # kısayolun (.lnk) kendisi eklensin
            $d.Multiselect = $false
            if ($d.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { return $d.FileName }
        } elseif ($kind -eq 'image') {
            $d = New-Object System.Windows.Forms.OpenFileDialog
            $d.Title = (L 'Tahtaya eklenecek resmi seç' 'Choose a picture to add to the board')
            $d.Filter = (L 'Resim (*.png;*.jpg;*.jpeg;*.webp;*.gif)|*.png;*.jpg;*.jpeg;*.webp;*.gif' 'Picture (*.png;*.jpg;*.jpeg;*.webp;*.gif)|*.png;*.jpg;*.jpeg;*.webp;*.gif')
            $d.Multiselect = $false
            if ($d.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { return $d.FileName }
        } else {
            $d = New-Object System.Windows.Forms.OpenFileDialog
            $d.Title = (L 'Duvar kâğıdı için hareketli resim seç' 'Choose an animated image for the wallpaper')
            $d.Filter = (L 'Hareketli resim (*.gif;*.webp;*.png)|*.gif;*.webp;*.png' 'Animated image (*.gif;*.webp;*.png)|*.gif;*.webp;*.png')
            $d.Multiselect = $false
            if ($d.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { return $d.FileName }
        }
        return $null
    } finally {
        if ($d) { $d.Dispose() }
        $owner.Close(); $owner.Dispose()
    }
}
function Get-ImageType([byte[]]$b) {
    if ($b.Length -lt 12) { return $null }
    if ($b[0] -eq 0x47 -and $b[1] -eq 0x49 -and $b[2] -eq 0x46 -and $b[3] -eq 0x38) { return 'gif' }
    if ($b[0] -eq 0x89 -and $b[1] -eq 0x50 -and $b[2] -eq 0x4E -and $b[3] -eq 0x47) { return 'png' }
    if ($b[0] -eq 0xFF -and $b[1] -eq 0xD8 -and $b[2] -eq 0xFF) { return 'jpg' }
    if ($b[0] -eq 0x52 -and $b[1] -eq 0x49 -and $b[2] -eq 0x46 -and $b[3] -eq 0x46 -and
        $b[8] -eq 0x57 -and $b[9] -eq 0x45 -and $b[10] -eq 0x42 -and $b[11] -eq 0x50) { return 'webp' }
    return $null
}

# ---------- Diskte şifreleme (DPAPI) ----------
# Tahta dosyaları Windows'un kullanıcıya özel anahtarıyla şifrelenir: başka bir Windows kullanıcısı,
# diski başka bilgisayara takan biri ya da kopyalanan dosyalar okunamaz. (Belgeler'deki yedekler
# bilerek şifresizdir: Windows yeniden kurulsa ya da başka bilgisayara geçilse de açılabilsin.)
$EncMagic = [byte[]](0x43, 0x42, 0x45, 0x4E, 0x43, 0x31)          # "CBENC1"
$EncEntropy = $Utf8.GetBytes('ChalkboardWallpaper/data/v5')
$script:Enc = 'none'
if ($env:CHALKBOARD_TEST_FAKE_DPAPI) { $script:Enc = 'test' }       # yalnız otomatik testler (DPAPI'nin olmadığı Linux)
else {
    try {
        Add-Type -AssemblyName System.Security -ErrorAction Stop
        $probe = [Security.Cryptography.ProtectedData]::Protect([byte[]](1, 2, 3), $EncEntropy, 'CurrentUser')
        if (([Security.Cryptography.ProtectedData]::Unprotect($probe, $EncEntropy, 'CurrentUser')).Length -eq 3) { $script:Enc = 'dpapi' }
    } catch { Write-Log "Şifreleme kullanılamıyor, dosyalar şifresiz saklanacak: $($_.Exception.Message)" }
}
function Join-Bytes([byte[]]$a, [byte[]]$b) {
    $r = New-Object byte[] ($a.Length + $b.Length)
    [Array]::Copy($a, 0, $r, 0, $a.Length); [Array]::Copy($b, 0, $r, $a.Length, $b.Length)
    return ,$r
}
function Test-EncMagic([byte[]]$b) {
    if ($null -eq $b -or $b.Length -lt 6) { return $false }
    for ($i = 0; $i -lt 6; $i++) { if ($b[$i] -ne $EncMagic[$i]) { return $false } }
    return $true
}
function Get-TestAes {
    $a = [Security.Cryptography.Aes]::Create()
    $a.Key = [Security.Cryptography.SHA256]::Create().ComputeHash($Utf8.GetBytes('chalkboard-test-only'))
    return $a
}
function Protect-Bytes([byte[]]$plain) {
    if ($script:Enc -eq 'dpapi') { return ,(Join-Bytes $EncMagic ([Security.Cryptography.ProtectedData]::Protect($plain, $EncEntropy, 'CurrentUser'))) }
    if ($script:Enc -eq 'test') {
        $a = Get-TestAes; $a.GenerateIV()
        $c = $a.CreateEncryptor().TransformFinalBlock($plain, 0, $plain.Length)
        return ,(Join-Bytes $EncMagic (Join-Bytes $a.IV $c))
    }
    return ,$plain
}
function Unprotect-Bytes([byte[]]$data) {
    if (-not (Test-EncMagic $data)) { return ,$data }                       # eski, şifresiz dosya
    $body = New-Object byte[] ($data.Length - 6); [Array]::Copy($data, 6, $body, 0, $body.Length)
    if ($script:Enc -eq 'dpapi') { return ,([Security.Cryptography.ProtectedData]::Unprotect($body, $EncEntropy, 'CurrentUser')) }
    if ($script:Enc -eq 'test') {
        $a = Get-TestAes; $iv = New-Object byte[] 16; [Array]::Copy($body, 0, $iv, 0, 16); $a.IV = $iv
        return ,($a.CreateDecryptor().TransformFinalBlock($body, 16, $body.Length - 16))
    }
    throw 'encrypted-but-no-key'
}
function Read-Secure([string]$path) {
    if (-not (Test-Path -LiteralPath $path)) { return $null }
    return ,(Unprotect-Bytes ([IO.File]::ReadAllBytes($path)))
}
function Read-SecureText([string]$path) {
    $b = Read-Secure $path
    if ($null -eq $b) { return $null }
    return $Utf8.GetString($b)
}
function Write-Secure([string]$path, [byte[]]$bytes) { Write-AtomicBytes $path (Protect-Bytes $bytes) }
# Eski sürümlerden kalan şifresiz tahta dosyalarını şifrele (açılışta bir kez)
function Protect-ExistingFiles {
    if ($script:Enc -eq 'none') { return }
    $paths = @(Get-ChildItem $BoardsDir -File -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
    foreach ($p in @($IndexFile, $StateFile, $InkFile, $FoldersFile)) { $paths += $p; $paths += "$p.bak" }
    $files = @($paths | Where-Object { Test-Path -LiteralPath $_ } | ForEach-Object { Get-Item -LiteralPath $_ })
    $n = 0
    foreach ($f in $files) {
        if ($f.Name -like '*.tmp') { continue }
        $b = [IO.File]::ReadAllBytes($f.FullName)
        if (Test-EncMagic $b) { continue }
        if ($f.Name -like '*.bak') { Remove-Item $f.FullName -Force; continue }   # şifresiz eski kopya kalmasın
        $tmp = "$($f.FullName).tmp"
        [IO.File]::WriteAllBytes($tmp, (Protect-Bytes $b)); Move-Item $tmp $f.FullName -Force
        $n++
    }
    if ($n) { Write-Log "$n dosya şifrelendi" }
}

# ---------- Oturum anahtarı ----------
# Her açılışta yeni, tahmin edilemez bir anahtar. Yalnız eşleşmiş duvar kâğıdı /pair ile alır ve
# her istekte X-Chalkboard-Token başlığında gönderir. Başlığı olmayan (ör. başka bir sitenin
# <img>/<form> isteği ya da Origin göndermeyen eski tarayıcı) istekler veriye ulaşamaz.
$tb = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($tb)
$SessionToken = (($tb | ForEach-Object { $_.ToString('x2') }) -join '')
function Test-Token([string]$given) {
    if (-not $given -or $given.Length -ne $SessionToken.Length) { return $false }
    $diff = 0
    for ($i = 0; $i -lt $SessionToken.Length; $i++) { $diff = $diff -bor ([int][char]$given[$i] -bxor [int][char]$SessionToken[$i]) }
    return ($diff -eq 0)
}

# ---------- Tahtalar, yedek, PNG ----------
function Get-BoardFile([string]$id, [string]$ext) { return (Join-Path $BoardsDir "$id.$ext") }
function Get-UniquePath([string]$dir, [string]$base, [string]$ext) {
    $p = Join-Path $dir "$base.$ext"; $i = 2
    while (Test-Path -LiteralPath $p) { $p = Join-Path $dir "$base-$i.$ext"; $i++ }
    return $p
}
function Get-SafeName([string]$name) {
    $n = ($name -replace '[\\/:*?"<>|\x00-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]', '' -replace '\.\.+', '.').Trim().Trim('.')
    if ($n.Length -gt 60) { $n = $n.Substring(0, 60).Trim() }
    if (-not $n -or $n -match '^(CON|PRN|AUX|NUL|COM\d|LPT\d)$') { $n = 'Chalkboard' }
    return $n
}
# Tek dosyalık yedek: dizin + her tahtanın verisi + mürekkebi (base64 PNG). Dönüş: dosya adı
function New-Backup([string]$kind) {
    if (-not (Test-Path $IndexFile)) { return $null }
    $indexText = Read-SecureText $IndexFile
    if (-not $indexText.TrimStart().StartsWith('{')) { return $null }
    $ix = ConvertFrom-SafeJson $indexText
    $docs = Get-DocsDir
    $stamp = Get-Date -Format 'yyyy-MM-dd-HHmm'
    $base = switch ($kind) { 'auto' { "Chalkboard-auto-$stamp" } 'safety' { "Chalkboard-before-restore-$stamp" } default { "Chalkboard-$stamp" } }
    $path = Get-UniquePath $docs $base 'chalkboard'
    $sb = New-Object Text.StringBuilder
    [void]$sb.Append('{"format":"chalkboard-backup","version":1,"app":"helper-' + $HelperVersion + '","created":"' + (Get-Date).ToUniversalTime().ToString('o') + '","index":')
    [void]$sb.Append($indexText.Trim())
    [void]$sb.Append(',"boards":[')
    $first = $true
    foreach ($b in @($ix.boards)) {
        $id = [string]$b.id
        if ($id -notmatch '^[a-z0-9]{8,32}$') { continue }
        $jf = Get-BoardFile $id 'json'
        if (-not (Test-Path $jf)) { continue }
        $st = (Read-SecureText $jf).Trim()
        if (-not $st.StartsWith('{')) { continue }
        $pf = Get-BoardFile $id 'png'
        $ink = if (Test-Path $pf) { [Convert]::ToBase64String((Read-Secure $pf)) } else { '' }
        if (-not $first) { [void]$sb.Append(',') }
        $first = $false
        [void]$sb.Append('{"id":"' + $id + '","state":' + $st + ',"ink":"' + $ink + '"}')
    }
    [void]$sb.Append(']')
    # Tahtalarda kullanılan resimler (4.2+)
    $ids = @{}
    foreach ($b in @($ix.boards)) {
        $jf = Get-BoardFile ([string]$b.id) 'json'
        if (-not (Test-Path $jf)) { continue }
        foreach ($m in [regex]::Matches((Read-SecureText $jf), '"src"\s*:\s*"([a-f0-9]{16})"')) { $ids[$m.Groups[1].Value] = $true }
    }
    [void]$sb.Append(',"images":{')
    $first = $true
    foreach ($id in $ids.Keys) {
        $f = Get-ImageFile $id; if (-not $f) { continue }
        if (-not $first) { [void]$sb.Append(',') }
        $first = $false
        [void]$sb.Append('"' + $id + '":"' + [Convert]::ToBase64String((Read-Secure $f.FullName)) + '"')
    }
    [void]$sb.Append('}}')
    $tmp = "$path.tmp"
    [IO.File]::WriteAllText($tmp, $sb.ToString(), $Utf8)
    Move-Item $tmp $path -Force
    if ($kind -eq 'auto') {
        Get-ChildItem $docs -File -Filter 'Chalkboard-auto-*.chalkboard' | Sort-Object LastWriteTime -Descending |
            Select-Object -Skip 4 | Remove-Item -Force -ErrorAction SilentlyContinue
    }
    if ($kind -eq 'safety') {
        Get-ChildItem $docs -File -Filter 'Chalkboard-before-restore-*.chalkboard' | Sort-Object LastWriteTime -Descending |
            Select-Object -Skip 3 | Remove-Item -Force -ErrorAction SilentlyContinue
    }
    Write-Log "Yedek alındı ($kind): $(Split-Path -Leaf $path)"
    return (Split-Path -Leaf $path)
}
function Get-Config {
    if (Test-Path $ConfigFile) { try { return (ConvertFrom-SafeJson ([IO.File]::ReadAllText($ConfigFile, $Utf8))) } catch {} }
    return [pscustomobject]@{ autoBackup = $false }
}
# Haftalık otomatik yedek (duvar kâğıdının ayarı açıksa)
$AutoDays = 7
if ($env:CHALKBOARD_TEST_AUTO_DAYS) { $AutoDays = [double]$env:CHALKBOARD_TEST_AUTO_DAYS }
$script:NextAutoCheck = (Get-Date).AddSeconds($(if ($env:CHALKBOARD_TEST_AUTO_FIRST_SEC) { [int]$env:CHALKBOARD_TEST_AUTO_FIRST_SEC } else { 90 }))
function Invoke-AutoBackup {
    if (-not (Get-Config).autoBackup) { return }
    if (-not (Test-Path $IndexFile)) { return }
    $docs = Get-DocsDir
    $last = Get-ChildItem $docs -File -Filter 'Chalkboard-auto-*.chalkboard' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if ($last -and ((Get-Date) - $last.LastWriteTime).TotalDays -lt $AutoDays) { return }
    $null = New-Backup 'auto'
}
# Hiçbir tahtada kullanılmayan klasör kayıtlarını temizle (açılışta bir kez)
function Optimize-Folders {
    $files = @(Get-ChildItem $BoardsDir -File -Filter '*.json' -ErrorAction SilentlyContinue)
    if (-not $files.Count) { return }
    $used = @{}
    foreach ($f in $files + @(Get-Item $StateFile -ErrorAction SilentlyContinue)) {
        if (-not $f) { continue }
        $txt = ''; try { $txt = Read-SecureText $f.FullName } catch {}
        foreach ($m in [regex]::Matches([string]$txt, '"(?:fid|lid)"\s*:\s*"([a-f0-9]{16})"')) { $used[$m.Groups[1].Value] = $true }
    }
    $list = @(Get-Folders)
    $keep = @($list | Where-Object { $used.ContainsKey($_.id) })
    if ($keep.Count -ne $list.Count) { Save-Folders $keep; Write-Log "Kullanılmayan $($list.Count - $keep.Count) klasör kaydı temizlendi" }
}

# Hiçbir tahtada kullanılmayan, 3 günden eski resimleri sil (açılışta bir kez; "Geri al" için kısa süre tutulur)
function Optimize-Images {
    $used = @{}
    foreach ($f in @(Get-ChildItem $BoardsDir -File -Filter '*.json' -ErrorAction SilentlyContinue)) {
        $txt = ''; try { $txt = Read-SecureText $f.FullName } catch {}
        foreach ($m in [regex]::Matches([string]$txt, '"src"\s*:\s*"([a-f0-9]{16})"')) { $used[$m.Groups[1].Value] = $true }
    }
    $n = 0
    foreach ($f in @(Get-ChildItem $ImagesDir -File -ErrorAction SilentlyContinue)) {
        $id = [IO.Path]::GetFileNameWithoutExtension($f.Name)
        if (-not $used.ContainsKey($id) -and ((Get-Date) - $f.LastWriteTime).TotalDays -gt 3) { Remove-Item $f.FullName -Force -ErrorAction SilentlyContinue; $n++ }
    }
    if ($n) { Write-Log "Kullanılmayan $n resim silindi" }
}
function Get-ImageFile([string]$id) {
    return (Get-ChildItem $ImagesDir -File -Filter "$id.*" -ErrorAction SilentlyContinue | Where-Object { $_.Extension -match '^\.(png|jpg)$' } | Select-Object -First 1)
}

# ---------- Masaüstü ve kısayollar ----------
function Get-PathId([string]$p) {
    $h = [Security.Cryptography.SHA256]::Create().ComputeHash($Utf8.GetBytes($p.ToLowerInvariant()))
    return (($h[0..7] | ForEach-Object { $_.ToString('x2') }) -join '')
}
function Get-DesktopDirs {
    if ($env:CHALKBOARD_TEST_DESKTOP) { return @($env:CHALKBOARD_TEST_DESKTOP) }
    $d = @()
    foreach ($k in 'Desktop', 'CommonDesktopDirectory') {
        try { $p = [Environment]::GetFolderPath($k); if ($p -and [IO.Directory]::Exists($p) -and $d -notcontains $p) { $d += $p } } catch {}
    }
    return $d
}
# Masaüstündeki görünür dosya ve klasörler (gizli/sistem dosyaları hariç, en fazla 400)
function Get-DesktopItems {
    $out = New-Object System.Collections.ArrayList
    foreach ($dir in @(Get-DesktopDirs)) {
        try { $entries = @([IO.DirectoryInfo]::new($dir).GetFileSystemInfos()) } catch { continue }
        foreach ($e in $entries) {
            if ((([int]$e.Attributes) -band 6) -ne 0) { continue }                    # Gizli (2) ya da Sistem (4)
            if ($e.Name -ieq 'desktop.ini' -or $e.Name -ieq 'thumbs.db' -or $e.Name.StartsWith('~$')) { continue }
            $isDir = (([int]$e.Attributes) -band 16) -ne 0
            $ext = if ($isDir) { '' } else { $e.Extension.TrimStart('.').ToLowerInvariant() }
            $kind = if ($isDir) { 'folder' } elseif ($ext -eq 'lnk') { 'link' } elseif ($ext -eq 'url') { 'url' } elseif ($ext -eq 'exe') { 'app' } else { 'file' }
            $name = if ($kind -eq 'link' -or $kind -eq 'url') { [IO.Path]::GetFileNameWithoutExtension($e.Name) } else { $e.Name }
            [void]$out.Add([pscustomobject]@{ id = (Get-PathId $e.FullName); name = $name; kind = $kind; ext = $ext; m = [string]$e.LastWriteTimeUtc.Ticks; path = $e.FullName })
            if ($out.Count -ge 400) { break }
        }
    }
    return @($out | Sort-Object @{ Expression = { if ($_.kind -eq 'folder') { 0 } else { 1 } } }, @{ Expression = { $_.name } })
}
function Get-DesktopRev($items) {
    $t = ($items | ForEach-Object { $_.id + ':' + $_.m + ':' + $_.name }) -join '|'
    $h = [Security.Cryptography.SHA256]::Create().ComputeHash($Utf8.GetBytes([string]$t))
    return (($h[0..7] | ForEach-Object { $_.ToString('x2') }) -join '')
}
# Yalnız Dosya Gezgini başlatılır; dosyayı Windows'un kendi ilişkilendirmesiyle o açar
function Open-WithExplorer([string]$target) {
    if ($env:CHALKBOARD_TEST_NOOPEN) { Write-Log "TEST açılacaktı: $target"; return }
    Start-Process -FilePath (Join-Path $env:WINDIR 'explorer.exe') -ArgumentList ('"' + $target + '"')
}

# Simgeler: Windows'un kendi küçük resmi (WinRT), olmazsa ilişkili simge (System.Drawing)
$script:ThumbReady = $false
$script:DrawingReady = $false
function Resolve-WinRT([string]$type, [string[]]$asms) {
    foreach ($a in $asms) { try { $t = [Type]::GetType("$type, $a, ContentType=WindowsRuntime"); if ($t) { return $t } } catch {} }
    return $null
}
if ($LockScreenReady -and -not $env:CHALKBOARD_TEST_NO_THUMBS) {
    try {
        $script:TFolder = Resolve-WinRT 'Windows.Storage.StorageFolder' @('Windows.Storage', 'Windows.Foundation')
        $script:TMode = Resolve-WinRT 'Windows.Storage.FileProperties.ThumbnailMode' @('Windows.Storage', 'Windows.Foundation')
        $script:TOpts = Resolve-WinRT 'Windows.Storage.FileProperties.ThumbnailOptions' @('Windows.Storage', 'Windows.Foundation')
        $script:TThumb = Resolve-WinRT 'Windows.Storage.FileProperties.StorageItemThumbnail' @('Windows.Storage', 'Windows.Foundation')
        $script:TDec = Resolve-WinRT 'Windows.Graphics.Imaging.BitmapDecoder' @('Windows.Graphics', 'Windows.Graphics.Imaging', 'Windows.Foundation')
        $script:TEnc = Resolve-WinRT 'Windows.Graphics.Imaging.BitmapEncoder' @('Windows.Graphics', 'Windows.Graphics.Imaging', 'Windows.Foundation')
        $script:TSoft = Resolve-WinRT 'Windows.Graphics.Imaging.SoftwareBitmap' @('Windows.Graphics', 'Windows.Graphics.Imaging', 'Windows.Foundation')
        $script:TFmt = Resolve-WinRT 'Windows.Graphics.Imaging.BitmapPixelFormat' @('Windows.Graphics', 'Windows.Graphics.Imaging', 'Windows.Foundation')
        $script:TAlpha = Resolve-WinRT 'Windows.Graphics.Imaging.BitmapAlphaMode' @('Windows.Graphics', 'Windows.Graphics.Imaging', 'Windows.Foundation')
        $script:TMem = Resolve-WinRT 'Windows.Storage.Streams.InMemoryRandomAccessStream' @('Windows.Storage.Streams', 'Windows.Storage', 'Windows.Foundation')
        $script:TReader = Resolve-WinRT 'Windows.Storage.Streams.DataReader' @('Windows.Storage.Streams', 'Windows.Storage', 'Windows.Foundation')
        if ($script:TFolder -and $script:TMode -and $script:TDec -and $script:TEnc -and $script:TMem -and $script:TReader) { $script:ThumbReady = $true }
    } catch { Write-Log "Simge (WinRT) kullanılamıyor: $($_.Exception.Message)" }
}
# System.Drawing yalnız Windows'ta (türler metinle aranır: başka sistemlerde betik yüklenirken hata vermesin)
if ($env:OS -eq 'Windows_NT' -and -not $env:CHALKBOARD_TEST_NO_THUMBS) {
    try { Add-Type -AssemblyName System.Drawing -ErrorAction Stop; $script:IconType = 'System.Drawing.Icon' -as [type]; $script:PngFormat = ('System.Drawing.Imaging.ImageFormat' -as [type])::Png; $script:DrawingReady = [bool]$script:IconType } catch {}
}
function Get-ThumbPng([string]$path, [bool]$isDir) {
    if ($isDir) { $item = Wait-Op ($script:TFolder::GetFolderFromPathAsync($path)) $script:TFolder }
    else { $sf = 'Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime' -as [type]; $item = Wait-Op ($sf::GetFileFromPathAsync($path)) $sf }
    $thumb = Wait-Op ($item.GetThumbnailAsync($script:TMode::SingleItem, 96, $script:TOpts::ResizeThumbnail)) $script:TThumb
    if (-not $thumb) { return $null }
    try {
        $dec = Wait-Op ($script:TDec::CreateAsync($thumb)) $script:TDec
        $sb = Wait-Op ($dec.GetSoftwareBitmapAsync($script:TFmt::Bgra8, $script:TAlpha::Premultiplied)) $script:TSoft
        $mem = New-Object $script:TMem
        $enc = Wait-Op ($script:TEnc::CreateAsync($script:TEnc::PngEncoderId, $mem)) $script:TEnc
        $enc.SetSoftwareBitmap($sb)
        Wait-Action ($enc.FlushAsync())
        $size = [uint32]$mem.Size
        if ($size -lt 8 -or $size -gt 2MB) { return $null }
        $reader = New-Object $script:TReader ($mem.GetInputStreamAt(0))
        $null = Wait-Op ($reader.LoadAsync($size)) ([uint32])
        $bytes = New-Object byte[] $size
        $reader.ReadBytes($bytes)
        return ,$bytes
    } finally { try { $thumb.Dispose() } catch {} }
}
$script:IconCache = @{}
function Get-IconPng([string]$path) {
    if ($env:CHALKBOARD_TEST_ICON) { return ,([IO.File]::ReadAllBytes($env:CHALKBOARD_TEST_ICON)) }
    $isDir = [IO.Directory]::Exists($path)
    if (-not $isDir -and -not [IO.File]::Exists($path)) { return $null }
    $stamp = if ($isDir) { [IO.Directory]::GetLastWriteTimeUtc($path).Ticks } else { [IO.File]::GetLastWriteTimeUtc($path).Ticks }
    $key = "$path|$stamp"
    if ($script:IconCache.ContainsKey($key)) { return ,$script:IconCache[$key] }
    $bytes = $null
    if ($script:ThumbReady) { try { $bytes = Get-ThumbPng $path $isDir } catch { $bytes = $null } }
    if (-not $bytes -and $script:DrawingReady -and -not $isDir) {
        try {
            $ico = $script:IconType::ExtractAssociatedIcon($path)
            if ($ico) {
                $bmp = $ico.ToBitmap(); $ms = New-Object IO.MemoryStream
                $bmp.Save($ms, $script:PngFormat); $bytes = $ms.ToArray()
                $bmp.Dispose(); $ico.Dispose()
            }
        } catch { $bytes = $null }
    }
    if ($bytes) {
        if ($script:IconCache.Count -gt 400) { $script:IconCache.Clear() }
        $script:IconCache[$key] = $bytes
    }
    return ,$bytes
}
function Find-Shortcut([string]$id) {
    if ($id -notmatch '^[a-f0-9]{16}$') { return $null }
    return (Get-Folders | Where-Object { $_.id -eq $id -and $_.kind -eq 'file' } | Select-Object -First 1)
}
# Bağlantı: yalnız http/https, kullanıcı adı/şifre içermeyen, boşluksuz mutlak adres
function Test-SafeUrl([string]$u) {
    if (-not $u -or $u.Length -gt 7000 -or $u -notmatch '^https?://[^\s"<>`\\^{}|]+$') { return $false }
    $uri = $null
    if (-not [Uri]::TryCreate($u, [UriKind]::Absolute, [ref]$uri)) { return $false }
    if ($uri.Scheme -ne 'http' -and $uri.Scheme -ne 'https') { return $false }
    if ($uri.UserInfo) { return $false }
    return $true
}

# ---------- Erişim denetimi ----------
function Get-Pin { if (Test-Path $PinFile) { return ([IO.File]::ReadAllText($PinFile, $Utf8)).Trim() } else { return '' } }
# Dönüş: ok | local | pair | deny
function Test-Access([string]$origin, [string]$secSite) {
    if ([string]::IsNullOrEmpty($origin)) {
        # Origin yoksa: tarayıcı dışı yerel araç (Sec-Fetch başlığı yok) ya da bir sitenin
        # <img>/<script> isteği (Sec-Fetch-Site: cross-site). İkincisi reddedilir.
        if ($secSite -and $secSite -ne 'none') { return 'deny' }
        return 'local'
    }
    if ($origin -notmatch '^https?://([a-z0-9-]+\.)*localhost(:\d+)?$') { return 'deny' }
    $pin = Get-Pin
    if (-not $pin) {
        [IO.File]::WriteAllText($PinFile, $origin, $Utf8)
        Write-Log "Duvar kâğıdıyla eşleşildi: $origin"
        return 'ok'
    }
    if ($pin -eq $origin) { return 'ok' }
    return 'pair'
}

# ---------- HTTP ----------
$script:Cors = ''
$StatusText = @{200 = 'OK'; 204 = 'No Content'; 400 = 'Bad Request'; 401 = 'Unauthorized'; 403 = 'Forbidden'; 404 = 'Not Found'; 413 = 'Too Large'}
function Send-Response($stream, [int]$code, [byte[]]$body, [string]$type = 'application/json; charset=utf-8') {
    if ($null -eq $body) { $body = [byte[]]@() }
    $head = "HTTP/1.1 $code $($StatusText[$code])`r`nContent-Type: $type`r`nContent-Length: $($body.Length)`r`n" +
            $script:Cors +
            "Cache-Control: no-store`r`nX-Content-Type-Options: nosniff`r`nConnection: close`r`n`r`n"
    $hb = [Text.Encoding]::ASCII.GetBytes($head)
    $stream.Write($hb, 0, $hb.Length)
    if ($body.Length -gt 0) { $stream.Write($body, 0, $body.Length) }
    $stream.Flush()
}
function Json([string]$s) { return $Utf8.GetBytes($s) }

# Yol başına en büyük gövde (bayt)
function Get-BodyLimit([string]$route) {
    switch ($route) {
        'POST /ink'      { return 120MB }
        'POST /snapshot' { return 40MB }
        'POST /state'    { return 8MB }
        'POST /board/*/ink' { return 120MB }
        'POST /board/*'  { return 8MB }
        'POST /index'    { return 1MB }
        'POST /export/png' { return 80MB }
        'POST /image/*'  { return 12MB }
        default          { return 8KB }
    }
}

$script:PendingSnapshot = $null
$script:PendingSince = [DateTime]::MinValue
$script:Quit = $false

function Handle-Client([System.Net.Sockets.TcpClient]$client) {
    # Başlıklar en geç 1,5 sn içinde tamamlanmalı: yarım bırakılan bağlantılar (slowloris) yardımcıyı kilitleyemez
    $client.ReceiveTimeout = 1500; $client.SendTimeout = 15000
    $stream = $client.GetStream()
    $script:Cors = ''
    $buf = New-Object byte[] 65536
    $ms = New-Object IO.MemoryStream
    $headerEnd = -1
    $deadline = [DateTime]::UtcNow.AddMilliseconds(1500)
    while ($headerEnd -lt 0) {
        if ([DateTime]::UtcNow -gt $deadline) { return }
        $n = $stream.Read($buf, 0, $buf.Length)
        if ($n -le 0) { return }
        $ms.Write($buf, 0, $n)
        $len = [Math]::Min([int]$ms.Length, 32768)
        $headerEnd = [Text.Encoding]::ASCII.GetString($ms.GetBuffer(), 0, $len).IndexOf("`r`n`r`n")
        if ($headerEnd -lt 0 -and $ms.Length -gt 32768) { return }
    }
    $client.ReceiveTimeout = 10000                  # gövde: büyük ama kesintisiz yükleme
    $lines = [Text.Encoding]::ASCII.GetString($ms.GetBuffer(), 0, $headerEnd) -split "`r`n"
    $parts = $lines[0] -split ' '
    if ($parts.Count -lt 2) { return }
    $method = $parts[0]; $pq = $parts[1] -split '\?', 2; $path = $pq[0]
    $query = if ($pq.Count -gt 1) { $pq[1] } else { '' }
    $hdr = @{}
    foreach ($l in $lines[1..($lines.Count - 1)]) {
        $i = $l.IndexOf(':'); if ($i -gt 0) { $hdr[$l.Substring(0, $i).Trim().ToLower()] = $l.Substring($i + 1).Trim() }
    }

    # 1) Host: yalnız bu bilgisayarın adresi (DNS rebinding'e karşı)
    $hostHdr = [string]$hdr['host']
    if ($hostHdr -ne "127.0.0.1:$Port" -and $hostHdr -ne "localhost:$Port") {
        Send-Response $stream 403 (Json '{"error":"host"}'); return
    }
    # 2) Kaynak (Origin) ve eşleşme
    $origin = [string]$hdr['origin']
    $access = Test-Access $origin ([string]$hdr['sec-fetch-site'])
    if ($access -eq 'deny') { Write-DenyLog "$origin $method $path"; Send-Response $stream 403 (Json '{"error":"origin"}'); return }
    if ($origin) {
        $script:Cors = "Access-Control-Allow-Origin: $origin`r`nVary: Origin`r`nAccess-Control-Allow-Methods: GET, POST`r`n" +
                       "Access-Control-Allow-Headers: Content-Type, X-Chalkboard-Token`r`nAccess-Control-Allow-Private-Network: true`r`n"
    }
    if ($access -eq 'pair') { Send-Response $stream 403 (Json '{"error":"pair"}'); return }
    if ($method -eq 'OPTIONS') { Send-Response $stream 204 $null; return }

    # 3) Gövde (yola göre sınır)
    $route = "$method $path"
    if ($method -eq 'GET' -and $path -like '/media/*') { $route = 'GET /media/*' }
    $boardId = $null; $itemId = $null
    $icm = [regex]::Match($path, '^/(desktop|shortcut)/icon/([a-f0-9]{16})$')
    if ($icm.Success) { $route = "$method /" + $icm.Groups[1].Value + '/icon/*'; $itemId = $icm.Groups[2].Value }
    $imm = [regex]::Match($path, '^/image/([a-f0-9]{16})$')
    if ($imm.Success) { $route = "$method /image/*"; $itemId = $imm.Groups[1].Value }
    $bm = [regex]::Match($path, '^/board/([a-z0-9]{8,32})(/ink|/delete)?$')
    if ($bm.Success) { $boardId = $bm.Groups[1].Value; $route = "$method /board/*" + $bm.Groups[2].Value }
    elseif ($path -like '/board/*') { Send-Response $stream 400 (Json '{"error":"id"}'); return }
    # 3b) Oturum anahtarı: /ping, /pair ve /quit dışındaki her istekte zorunlu (gövde okunmadan önce)
    if ($route -ne 'GET /ping' -and $route -ne 'POST /pair' -and $route -ne 'POST /quit') {
        if (-not (Test-Token ([string]$hdr['x-chalkboard-token']))) { Send-Response $stream 401 (Json '{"error":"token"}'); return }
    }
    $contentLength = 0
    if ($hdr['content-length']) { $contentLength = [int64]$hdr['content-length'] }
    if ($contentLength -lt 0 -or $contentLength -gt (Get-BodyLimit $route)) { Send-Response $stream 413 (Json '{"error":"size"}'); return }
    $body = New-Object byte[] $contentLength
    if ($contentLength -gt 0) {
        $bodyStart = $headerEnd + 4
        $copy = [Math]::Min([int]$ms.Length - $bodyStart, [int]$contentLength)
        if ($copy -gt 0) { [Array]::Copy($ms.GetBuffer(), $bodyStart, $body, 0, $copy) }
        $got = [Math]::Max(0, $copy)
        while ($got -lt $contentLength) {
            $n = $stream.Read($body, $got, $contentLength - $got)
            if ($n -le 0) { return }
            $got += $n
        }
    }

    switch ($route) {
        'GET /ping' {
            $icons = if ($script:ThumbReady) { 'winrt' } elseif ($script:DrawingReady) { 'drawing' } else { 'none' }
            Send-Response $stream 200 (Json ('{"ok":true,"version":' + $HelperVersion + ',"lockscreen":' + $LockScreenReady.ToString().ToLower() + ',"lang":"' + $UiLang + '","enc":"' + $script:Enc + '","icons":"' + $icons + '"}'))
        }
        'POST /pair' {
            # Anahtar yalnız eşleşmiş duvar kâğıdına verilir (Origin zorunlu; yerel araçlar ve yabancı siteler alamaz)
            if ($access -ne 'ok') { Send-Response $stream 403 (Json '{"error":"origin"}'); break }
            Send-Response $stream 200 (Json ('{"token":"' + $SessionToken + '"}'))
        }
        'GET /state' {
            if (Test-Path $StateFile) { Send-Response $stream 200 (Read-Secure $StateFile) }
            else { Send-Response $stream 404 (Json '{}') }
        }
        'POST /state' {
            if ($body.Length -lt 2 -or $body[0] -ne 0x7B) { Send-Response $stream 400 (Json '{"ok":false}'); break }   # '{' ile başlamalı
            Write-Secure $StateFile $body
            Send-Response $stream 200 (Json '{"ok":true}')
        }
        'GET /ink' {
            if (Test-Path $InkFile) { Send-Response $stream 200 (Read-Secure $InkFile) 'image/png' }
            else { Send-Response $stream 404 (Json '{}') }
        }
        'POST /ink' {
            if ((Get-ImageType $body) -ne 'png') { Send-Response $stream 400 (Json '{"ok":false}'); break }
            Write-Secure $InkFile $body
            Send-Response $stream 200 (Json '{"ok":true}')
        }
        'POST /snapshot' {
            $ext = Get-ImageType $body
            if ($ext -eq 'jpg' -or $ext -eq 'png') {
                $script:PendingSnapshot = @{ Bytes = $body; Ext = $ext }
                $script:PendingSince = Get-Date
                Send-Response $stream 200 (Json '{"ok":true}')
            } else { Send-Response $stream 400 (Json '{"ok":false}') }
        }
        'GET /index' {
            if (Test-Path $IndexFile) { Send-Response $stream 200 (Read-Secure $IndexFile) }
            else { Send-Response $stream 404 (Json '{}') }
        }
        'POST /index' {
            if ($body.Length -lt 2 -or $body[0] -ne 0x7B) { Send-Response $stream 400 (Json '{"ok":false}'); break }
            Write-Secure $IndexFile $body
            Send-Response $stream 200 (Json '{"ok":true}')
        }
        'GET /board/*' {
            $f = Get-BoardFile $boardId 'json'
            if (Test-Path $f) { Send-Response $stream 200 (Read-Secure $f) } else { Send-Response $stream 404 (Json '{}') }
        }
        'POST /board/*' {
            if ($body.Length -lt 2 -or $body[0] -ne 0x7B) { Send-Response $stream 400 (Json '{"ok":false}'); break }
            Write-Secure (Get-BoardFile $boardId 'json') $body
            Send-Response $stream 200 (Json '{"ok":true}')
        }
        'GET /board/*/ink' {
            $f = Get-BoardFile $boardId 'png'
            if (Test-Path $f) { Send-Response $stream 200 (Read-Secure $f) 'image/png' } else { Send-Response $stream 404 (Json '{}') }
        }
        'POST /board/*/ink' {
            if ((Get-ImageType $body) -ne 'png') { Send-Response $stream 400 (Json '{"ok":false}'); break }
            Write-Secure (Get-BoardFile $boardId 'png') $body
            Send-Response $stream 200 (Json '{"ok":true}')
        }
        'POST /board/*/delete' {
            foreach ($ext in 'json', 'png', 'json.bak', 'png.bak') { Remove-Item (Get-BoardFile $boardId $ext) -Force -ErrorAction SilentlyContinue }
            Send-Response $stream 200 (Json '{"ok":true}')
        }
        'POST /backup/create' {
            $kind = 'manual'
            try { if ((ConvertFrom-SafeJson ($Utf8.GetString($body))).tag -eq 'before-restore') { $kind = 'safety' } } catch {}
            $name = New-Backup $kind
            if ($name) { Send-Response $stream 200 (Json (ConvertTo-JsonText ([pscustomobject]@{ name = $name }))) }
            else { Send-Response $stream 200 (Json '{"error":"empty"}') }
        }
        'GET /backup/list' {
            $docs = Get-DocsDir
            $all = @(Get-ChildItem $docs -File -Filter 'Chalkboard-*.chalkboard' -ErrorAction SilentlyContinue)
            $man = $all | Where-Object { $_.Name -notlike 'Chalkboard-auto-*' -and $_.Name -notlike 'Chalkboard-before-restore-*' } | Sort-Object LastWriteTime -Descending | Select-Object -First 1
            $aut = $all | Where-Object { $_.Name -like 'Chalkboard-auto-*' } | Sort-Object LastWriteTime -Descending | Select-Object -First 1
            $o = [pscustomobject]@{
                count = $all.Count
                last = $(if ($man) { $man.LastWriteTime.ToUniversalTime().ToString('o') } else { $null })
                lastAuto = $(if ($aut) { $aut.LastWriteTime.ToUniversalTime().ToString('o') } else { $null })
                auto = [bool](Get-Config).autoBackup
            }
            Send-Response $stream 200 (Json (ConvertTo-JsonText $o))
        }
        'POST /backup/config' {
            $auto = $false
            try { $auto = [bool](ConvertFrom-SafeJson ($Utf8.GetString($body))).auto } catch {}
            Write-AtomicBytes $ConfigFile ($Utf8.GetBytes((ConvertTo-JsonText ([pscustomobject]@{ autoBackup = $auto }))))
            Send-Response $stream 200 (Json '{"ok":true}')
        }
        'POST /backup/pick' {
            $p = Show-Picker 'backup'
            if (-not $p) { Send-Response $stream 200 (Json '{"cancel":true}'); break }
            $fi = New-Object IO.FileInfo $p
            if (-not $fi.Exists) { Send-Response $stream 200 (Json '{"error":"missing"}'); break }
            if ($fi.Length -gt 300MB) { Send-Response $stream 200 (Json '{"error":"size"}'); break }
            if ($fi.Extension -notmatch '^\.(chalkboard|json)$') { Send-Response $stream 200 (Json '{"error":"type"}'); break }
            $bytes = [IO.File]::ReadAllBytes($p)
            $head = $Utf8.GetString($bytes, 0, [Math]::Min(400, $bytes.Length))
            if ($head -notmatch '^\s*\{\s*"format"\s*:\s*"chalkboard-backup"') { Send-Response $stream 200 (Json '{"error":"type"}'); break }
            Write-Log "Yedek dosyası okundu: $($fi.Name)"
            Send-Response $stream 200 $bytes
        }
        'POST /export/png' {
            if ((Get-ImageType $body) -ne 'png') { Send-Response $stream 400 (Json '{"ok":false}'); break }
            $nm = 'Chalkboard'
            $qm = [regex]::Match($query, '(^|&)name=([^&]*)')
            if ($qm.Success) { try { $nm = [Uri]::UnescapeDataString($qm.Groups[2].Value.Replace('+', ' ')) } catch {} }
            $out = Get-UniquePath (Get-DocsDir) ((Get-SafeName $nm) + '-' + (Get-Date -Format 'yyyy-MM-dd-HHmm')) 'png'
            [IO.File]::WriteAllBytes($out, $body)
            Write-Log "PNG kaydedildi: $(Split-Path -Leaf $out)"
            Send-Response $stream 200 (Json (ConvertTo-JsonText ([pscustomobject]@{ name = (Split-Path -Leaf $out) })))
        }
        'POST /docs/open' {
            $d = Get-DocsDir
            if ($env:CHALKBOARD_TEST_NOOPEN) { Write-Log "TEST açılacaktı: $d" }
            else { Start-Process -FilePath (Join-Path $env:WINDIR 'explorer.exe') -ArgumentList ('"' + $d + '"') }
            Send-Response $stream 200 (Json '{"ok":true}')
        }
        'GET /folders' {
            $out = @(Get-Folders | ForEach-Object { [pscustomobject]@{ id = $_.id; name = $_.name; exists = [IO.Directory]::Exists($_.path) } })
            Send-Response $stream 200 (Json (ConvertTo-JsonText $out))
        }
        'POST /folders/pick' {
            $p = Show-Picker 'folder'
            if (-not $p) { Send-Response $stream 200 (Json '{"cancel":true}'); break }
            if (-not [IO.Directory]::Exists($p)) { Send-Response $stream 200 (Json '{"error":"missing"}'); break }
            $list = @(Get-Folders)
            $hit = $list | Where-Object { $_.path -eq $p } | Select-Object -First 1
            if (-not $hit) {
                $name = Split-Path -Leaf $p; if (-not $name) { $name = $p }
                $hit = [pscustomobject]@{ id = (New-Id); name = $name; path = $p }
                $list += $hit
                if ($list.Count -gt 200) { $list = $list[($list.Count - 200)..($list.Count - 1)] }
                Save-Folders $list
                Write-Log "Klasör eklendi: $p"
            }
            Send-Response $stream 200 (Json (ConvertTo-JsonText ([pscustomobject]@{ id = $hit.id; name = $hit.name })))
        }
        'POST /folders/open' {
            $id = $null
            try { $id = (ConvertFrom-SafeJson ($Utf8.GetString($body))).id } catch {}
            if ($id -notmatch '^[a-f0-9]{16}$') { Send-Response $stream 400 (Json '{"ok":false}'); break }
            $f = Get-Folders | Where-Object { $_.id -eq $id } | Select-Object -First 1
            if (-not $f -or -not [IO.Directory]::Exists($f.path)) { Send-Response $stream 404 (Json '{"ok":false}'); break }
            # Yalnız kayıtlı ve var olan bir KLASÖR, Dosya Gezgini'ne parametre olarak verilir
            if ($env:CHALKBOARD_TEST_NOOPEN) { Write-Log "TEST açılacaktı: $($f.path)" }
            else { Start-Process -FilePath (Join-Path $env:WINDIR 'explorer.exe') -ArgumentList ('"' + $f.path + '"') }
            Send-Response $stream 200 (Json '{"ok":true}')
        }
        'POST /folders/remove' {
            $id = $null
            try { $id = (ConvertFrom-SafeJson ($Utf8.GetString($body))).id } catch {}
            if ($id -notmatch '^[a-f0-9]{16}$') { Send-Response $stream 400 (Json '{"ok":false}'); break }
            Save-Folders @(Get-Folders | Where-Object { $_.id -ne $id })
            Send-Response $stream 200 (Json '{"ok":true}')
        }
        'POST /media/pick' {
            $p = Show-Picker 'media'
            if (-not $p) { Send-Response $stream 200 (Json '{"cancel":true}'); break }
            $fi = New-Object IO.FileInfo $p
            if (-not $fi.Exists) { Send-Response $stream 200 (Json '{"error":"missing"}'); break }
            if ($fi.Length -gt 15MB) { Send-Response $stream 200 (Json '{"error":"size"}'); break }
            $bytes = [IO.File]::ReadAllBytes($p)
            $ext = Get-ImageType $bytes
            if ($ext -ne 'gif' -and $ext -ne 'png' -and $ext -ne 'webp') { Send-Response $stream 200 (Json '{"error":"type"}'); break }
            $id = New-Id
            [IO.File]::WriteAllBytes((Join-Path $MediaDir "$id.$ext"), $bytes)
            # en fazla 10 dosya tut
            Get-ChildItem $MediaDir -File | Sort-Object LastWriteTime -Descending | Select-Object -Skip 10 | Remove-Item -Force -ErrorAction SilentlyContinue
            Send-Response $stream 200 (Json ('{"id":"' + $id + '"}'))
        }
        'GET /media/*' {
            $id = $path.Substring(7)
            if ($id -notmatch '^[a-f0-9]{16}$') { Send-Response $stream 400 (Json '{}'); break }
            $file = Get-ChildItem $MediaDir -File -Filter "$id.*" | Select-Object -First 1
            if (-not $file) { Send-Response $stream 404 (Json '{}'); break }
            $mime = @{'.gif' = 'image/gif'; '.png' = 'image/png'; '.webp' = 'image/webp'}[$file.Extension.ToLower()]
            if (-not $mime) { Send-Response $stream 404 (Json '{}'); break }
            Send-Response $stream 200 ([IO.File]::ReadAllBytes($file.FullName)) $mime
        }
        'GET /desktop' {
            $items = @(Get-DesktopItems)
            $rev = Get-DesktopRev $items
            $qr = [regex]::Match($query, '(^|&)rev=([a-f0-9]{16})')
            if ($qr.Success -and $qr.Groups[2].Value -eq $rev) { Send-Response $stream 200 (Json ('{"rev":"' + $rev + '","same":true}')); break }
            $list = @($items | ForEach-Object { [pscustomobject]@{ id = $_.id; name = $_.name; kind = $_.kind; ext = $_.ext; m = $_.m } })
            $json = '{"rev":"' + $rev + '","items":' + $(if ($list.Count) { ConvertTo-Json -InputObject $list -Compress -Depth 3 } else { '[]' }) + '}'
            Send-Response $stream 200 (Json $json)
        }
        'POST /desktop/open' {
            $id = $null
            try { $id = (ConvertFrom-SafeJson ($Utf8.GetString($body))).id } catch {}
            if ($id -notmatch '^[a-f0-9]{16}$') { Send-Response $stream 400 (Json '{"ok":false}'); break }
            # Yalnız şu an masaüstünde duran bir dosya/klasör açılır
            $hit = Get-DesktopItems | Where-Object { $_.id -eq $id } | Select-Object -First 1
            if (-not $hit) { Send-Response $stream 404 (Json '{"ok":false}'); break }
            Open-WithExplorer $hit.path
            Write-Log "Masaüstünden açıldı: $($hit.name)"
            Send-Response $stream 200 (Json '{"ok":true}')
        }
        'GET /desktop/icon/*' {
            $hit = Get-DesktopItems | Where-Object { $_.id -eq $itemId } | Select-Object -First 1
            $png = if ($hit) { Get-IconPng $hit.path } else { $null }
            if ($png -and (Get-ImageType $png) -eq 'png') { Send-Response $stream 200 $png 'image/png' } else { Send-Response $stream 404 (Json '{}') }
        }
        'POST /shortcut/pick' {
            $p = Show-Picker 'file'
            if (-not $p) { Send-Response $stream 200 (Json '{"cancel":true}'); break }
            if (-not [IO.File]::Exists($p)) { Send-Response $stream 200 (Json '{"error":"missing"}'); break }
            $list = @(Get-Folders)
            $hit = $list | Where-Object { $_.path -eq $p -and $_.kind -eq 'file' } | Select-Object -First 1
            if (-not $hit) {
                $hit = [pscustomobject]@{ id = (New-Id); name = [IO.Path]::GetFileName($p); path = $p; kind = 'file' }
                $list += $hit
                if ($list.Count -gt 300) { $list = $list[($list.Count - 300)..($list.Count - 1)] }
                Save-Folders $list
                Write-Log "Kısayol eklendi: $p"
            }
            $ext = [IO.Path]::GetExtension($p).TrimStart('.').ToLowerInvariant()
            $kind = if ($ext -eq 'lnk') { 'link' } elseif ($ext -eq 'url') { 'url' } elseif ($ext -eq 'exe') { 'app' } else { 'file' }
            $nm = if ($kind -eq 'file') { [IO.Path]::GetFileName($p) } else { [IO.Path]::GetFileNameWithoutExtension($p) }
            Send-Response $stream 200 (Json (ConvertTo-JsonText ([pscustomobject]@{ id = $hit.id; name = $nm; kind = $kind; ext = $ext })))
        }
        'POST /shortcut/open' {
            $id = $null
            try { $id = (ConvertFrom-SafeJson ($Utf8.GetString($body))).id } catch {}
            $f = Find-Shortcut ([string]$id)
            if (-not $f -or -not [IO.File]::Exists($f.path)) { Send-Response $stream 404 (Json '{"ok":false}'); break }
            Open-WithExplorer $f.path
            Send-Response $stream 200 (Json '{"ok":true}')
        }
        'GET /shortcut/icon/*' {
            $f = Find-Shortcut $itemId
            $png = if ($f) { Get-IconPng $f.path } else { $null }
            if ($png -and (Get-ImageType $png) -eq 'png') { Send-Response $stream 200 $png 'image/png' } else { Send-Response $stream 404 (Json '{}') }
        }
        'POST /link/open' {
            $u = $null
            try { $u = [string](ConvertFrom-SafeJson ($Utf8.GetString($body))).url } catch {}
            if (-not (Test-SafeUrl $u)) { Send-Response $stream 400 (Json '{"ok":false}'); break }
            Open-WithExplorer $u
            Send-Response $stream 200 (Json '{"ok":true}')
        }
        'POST /image/pick' {
            $p = Show-Picker 'image'
            if (-not $p) { Send-Response $stream 200 (Json '{"cancel":true}'); break }
            $fi = New-Object IO.FileInfo $p
            if (-not $fi.Exists) { Send-Response $stream 200 (Json '{"error":"missing"}'); break }
            if ($fi.Length -gt 25MB) { Send-Response $stream 200 (Json '{"error":"size"}'); break }
            $bytes = [IO.File]::ReadAllBytes($p)
            $t = Get-ImageType $bytes
            if (-not $t) { Send-Response $stream 200 (Json '{"error":"type"}'); break }
            Send-Response $stream 200 $bytes ("image/" + $(if ($t -eq 'jpg') { 'jpeg' } else { $t }))
        }
        'POST /image/*' {
            $t = Get-ImageType $body
            if ($t -ne 'png' -and $t -ne 'jpg') { Send-Response $stream 400 (Json '{"ok":false}'); break }
            Get-ChildItem $ImagesDir -File -Filter "$itemId.*" -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
            Write-Secure (Join-Path $ImagesDir "$itemId.$t") $body
            Send-Response $stream 200 (Json '{"ok":true}')
        }
        'GET /image/*' {
            $f = Get-ImageFile $itemId
            if (-not $f) { Send-Response $stream 404 (Json '{}'); break }
            $b = Read-Secure $f.FullName
            Send-Response $stream 200 $b $(if ($f.Extension -eq '.png') { 'image/png' } else { 'image/jpeg' })
        }
        'POST /quit' {
            # Yalnız yerel betikler (install/uninstall) kapatabilir
            if ($access -ne 'local') { Send-Response $stream 403 (Json '{"error":"origin"}'); break }
            Send-Response $stream 200 (Json '{"ok":true}')
            $script:Quit = $true
        }
        default { Send-Response $stream 404 (Json '{"ok":false}') }
    }
}

$listener = New-Object System.Net.Sockets.TcpListener([Net.IPAddress]::Loopback, $Port)
try { $listener.Start() } catch { Write-Log "Port $Port açılamadı: $($_.Exception.Message)"; exit 1 }
Write-Log "Başladı (sürüm $HelperVersion, port $Port, kilit ekranı: $LockScreenReady, dil: $UiLang, şifreleme: $($script:Enc))"
try { Protect-ExistingFiles } catch { Write-Log "Şifreleme hatası: $($_.Exception.Message)" }
try { Optimize-Folders } catch { Write-Log "Klasör temizliği: $($_.Exception.Message)" }
try { Optimize-Images } catch { Write-Log "Resim temizliği: $($_.Exception.Message)" }

while (-not $script:Quit) {
    try {
        if ($listener.Pending()) {
            $client = $listener.AcceptTcpClient()
            try { Handle-Client $client } catch { Write-Log "İstek hatası: $($_.Exception.Message)" }
            finally { $client.Close() }
        } else {
            # Son görüntüyü 1,5 sn bekledikten sonra uygula (art arda değişiklikleri birleştirir)
            if ($script:PendingSnapshot -and ((Get-Date) - $script:PendingSince).TotalMilliseconds -gt 1500) {
                $snap = $script:PendingSnapshot; $script:PendingSnapshot = $null
                try { Set-LockScreenImage $snap.Bytes $snap.Ext } catch { Write-Log "Kilit ekranı ayarlanamadı: $($_.Exception.Message)" }
            }
            if ((Get-Date) -ge $script:NextAutoCheck) {
                $script:NextAutoCheck = (Get-Date).AddMinutes(15)
                if ($env:CHALKBOARD_TEST_AUTO_FIRST_SEC) { $script:NextAutoCheck = (Get-Date).AddSeconds(2) }
                try { Invoke-AutoBackup } catch { Write-Log "Otomatik yedek alınamadı: $($_.Exception.Message)" }
            }
            Start-Sleep -Milliseconds 100
        }
    } catch { Write-Log "Döngü hatası: $($_.Exception.Message)"; Start-Sleep -Seconds 1 }
}
$listener.Stop()
Write-Log 'Kapatıldı'
