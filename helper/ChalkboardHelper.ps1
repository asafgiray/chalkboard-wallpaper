<#
  Chalkboard Wallpaper - Yardımcı Program (sürüm 3)
  ---------------------------------------------------
  Ne yapar:
  * Tahtanın yedeğini diske kaydeder  -> %LOCALAPPDATA%\ChalkboardWallpaper\data
  * Tahtanın güncel görüntüsünü Windows kilit ekranı resmi yapar
  * Senin seçtiğin klasörleri Dosya Gezgini'nde açar (yalnız Windows klasör seçme penceresinden
    senin seçtiklerin; sayfa rastgele bir yol ya da program açtıramaz)
  * Senin seçtiğin GIF dosyasını duvar kâğıdına verir

  Ne yapmaz: internete bağlanmaz, klavye/fare okumaz, ekran görüntüsü almaz,
  başka program indirmez ya da çalıştırmaz (Dosya Gezgini hariç).

  Güvenlik:
  * Yalnız 127.0.0.1:51777 (bu bilgisayar) dinlenir.
  * Host başlığı denetlenir (DNS rebinding saldırısına karşı).
  * Tarayıcıdan gelen istek yalnız Lively'nin yerel sayfasından (https://<...>.localhost) kabul edilir
    ve ilk bağlanan sayfayla eşleşilir; başka bir web sitesi ya da başka bir duvar kâğıdı bağlanamaz.
    Eşleşmeyi sıfırlamak için install.cmd'yi yeniden çalıştır.
  * Her istek için boyut sınırı vardır.

  Windows PowerShell 5.1 ile çalışır (powershell.exe).
  Kapatmak için: helper\uninstall.cmd
#>
$ErrorActionPreference = 'Stop'
$HelperVersion = 3
$Port      = 51777
$Root      = Join-Path $env:LOCALAPPDATA 'ChalkboardWallpaper'
$DataDir   = Join-Path $Root 'data'
$MediaDir  = Join-Path $DataDir 'media'
$StateFile = Join-Path $DataDir 'state.json'
$InkFile   = Join-Path $DataDir 'ink.png'
$FoldersFile = Join-Path $DataDir 'folders.json'
$PinFile   = Join-Path $DataDir 'origin.txt'
$LogFile   = Join-Path $Root 'helper.log'
New-Item -ItemType Directory -Force -Path $MediaDir | Out-Null
$Utf8 = New-Object System.Text.UTF8Encoding $false

function Write-Log([string]$msg) {
    try {
        if ((Test-Path $LogFile) -and (Get-Item $LogFile).Length -gt 512KB) { Remove-Item $LogFile -Force }
        [IO.File]::AppendAllText($LogFile, ("{0:yyyy-MM-dd HH:mm:ss}  {1}`r`n" -f (Get-Date), $msg), $Utf8)
    } catch {}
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
    try { return @(ConvertFrom-Json ([IO.File]::ReadAllText($path, $Utf8)) | ForEach-Object { $_ }) } catch { return @() }
}
function Write-AtomicBytes([string]$path, [byte[]]$bytes) {
    $tmp = "$path.tmp"
    [IO.File]::WriteAllBytes($tmp, $bytes)
    if (Test-Path $path) { Copy-Item $path "$path.bak" -Force }
    Move-Item $tmp $path -Force
}
function Get-Folders { return @(Read-JsonFile $FoldersFile) }
function Save-Folders($list) {
    $json = ConvertTo-JsonText @($list | ForEach-Object { [pscustomobject]@{ id = $_.id; name = $_.name; path = $_.path } })
    if (-not $json -or $json -eq 'null') { $json = '[]' }
    Write-AtomicBytes $FoldersFile ($Utf8.GetBytes($json))
}

# Windows'un kendi seçme pencereleri (testte ortam değişkeniyle yerine yol verilebilir)
function Show-Picker([string]$kind) {
    if ($kind -eq 'folder' -and $env:CHALKBOARD_TEST_PICK_FOLDER) { return $env:CHALKBOARD_TEST_PICK_FOLDER }
    if ($kind -eq 'media' -and $env:CHALKBOARD_TEST_PICK_MEDIA) { return $env:CHALKBOARD_TEST_PICK_MEDIA }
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
            $d.Description = 'Tahtaya eklenecek klasörü seç'
            $d.ShowNewFolderButton = $true
            if ($d.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { return $d.SelectedPath }
        } else {
            $d = New-Object System.Windows.Forms.OpenFileDialog
            $d.Title = 'Duvar kâğıdı için hareketli resim seç'
            $d.Filter = 'Hareketli resim (*.gif;*.webp;*.png)|*.gif;*.webp;*.png'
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
$StatusText = @{200 = 'OK'; 204 = 'No Content'; 400 = 'Bad Request'; 403 = 'Forbidden'; 404 = 'Not Found'; 413 = 'Too Large'}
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
        default          { return 8KB }
    }
}

$script:PendingSnapshot = $null
$script:PendingSince = [DateTime]::MinValue
$script:Quit = $false

function Handle-Client([System.Net.Sockets.TcpClient]$client) {
    $client.ReceiveTimeout = 5000; $client.SendTimeout = 15000
    $stream = $client.GetStream()
    $script:Cors = ''
    $buf = New-Object byte[] 65536
    $ms = New-Object IO.MemoryStream
    $headerEnd = -1
    while ($headerEnd -lt 0) {
        $n = $stream.Read($buf, 0, $buf.Length)
        if ($n -le 0) { return }
        $ms.Write($buf, 0, $n)
        $len = [Math]::Min([int]$ms.Length, 32768)
        $headerEnd = [Text.Encoding]::ASCII.GetString($ms.GetBuffer(), 0, $len).IndexOf("`r`n`r`n")
        if ($headerEnd -lt 0 -and $ms.Length -gt 32768) { return }
    }
    $lines = [Text.Encoding]::ASCII.GetString($ms.GetBuffer(), 0, $headerEnd) -split "`r`n"
    $parts = $lines[0] -split ' '
    if ($parts.Count -lt 2) { return }
    $method = $parts[0]; $path = ($parts[1] -split '\?')[0]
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
    if ($access -eq 'deny') { Write-Log "Reddedildi: $origin $method $path"; Send-Response $stream 403 (Json '{"error":"origin"}'); return }
    if ($origin) {
        $script:Cors = "Access-Control-Allow-Origin: $origin`r`nVary: Origin`r`nAccess-Control-Allow-Methods: GET, POST`r`n" +
                       "Access-Control-Allow-Headers: Content-Type`r`nAccess-Control-Allow-Private-Network: true`r`n"
    }
    if ($access -eq 'pair') { Send-Response $stream 403 (Json '{"error":"pair"}'); return }
    if ($method -eq 'OPTIONS') { Send-Response $stream 204 $null; return }

    # 3) Gövde (yola göre sınır)
    $route = "$method $path"
    if ($method -eq 'GET' -and $path -like '/media/*') { $route = 'GET /media/*' }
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
            Send-Response $stream 200 (Json ('{"ok":true,"version":' + $HelperVersion + ',"lockscreen":' + $LockScreenReady.ToString().ToLower() + '}'))
        }
        'GET /state' {
            if (Test-Path $StateFile) { Send-Response $stream 200 ([IO.File]::ReadAllBytes($StateFile)) }
            else { Send-Response $stream 404 (Json '{}') }
        }
        'POST /state' {
            if ($body.Length -lt 2 -or $body[0] -ne 0x7B) { Send-Response $stream 400 (Json '{"ok":false}'); break }   # '{' ile başlamalı
            Write-AtomicBytes $StateFile $body
            Send-Response $stream 200 (Json '{"ok":true}')
        }
        'GET /ink' {
            if (Test-Path $InkFile) { Send-Response $stream 200 ([IO.File]::ReadAllBytes($InkFile)) 'image/png' }
            else { Send-Response $stream 404 (Json '{}') }
        }
        'POST /ink' {
            if ((Get-ImageType $body) -ne 'png') { Send-Response $stream 400 (Json '{"ok":false}'); break }
            Write-AtomicBytes $InkFile $body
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
            try { $id = (ConvertFrom-Json ($Utf8.GetString($body))).id } catch {}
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
            try { $id = (ConvertFrom-Json ($Utf8.GetString($body))).id } catch {}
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
Write-Log "Başladı (sürüm $HelperVersion, port $Port, kilit ekranı: $LockScreenReady)"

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
            Start-Sleep -Milliseconds 100
        }
    } catch { Write-Log "Döngü hatası: $($_.Exception.Message)"; Start-Sleep -Seconds 1 }
}
$listener.Stop()
Write-Log 'Kapatıldı'
