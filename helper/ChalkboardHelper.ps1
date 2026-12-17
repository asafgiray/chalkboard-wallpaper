<#
  Chalkboard Wallpaper - Yardımcı Program
  -----------------------------------------
  * Sadece bu bilgisayardan (127.0.0.1:51777) bağlantı kabul eder.
  * Duvar kâğıdının yedeğini diske kaydeder  -> %LOCALAPPDATA%\ChalkboardWallpaper\data\state.json
  * Tahtanın güncel görüntüsünü Windows kilit ekranı resmi yapar.

  Windows PowerShell 5.1 ile çalışır (powershell.exe). PowerShell 7 (pwsh) WinRT desteklemediği için kullanılmaz.
#>
$ErrorActionPreference = 'Stop'
$Port    = 51777
$Root    = Join-Path $env:LOCALAPPDATA 'ChalkboardWallpaper'
$DataDir = Join-Path $Root 'data'
$StateFile = Join-Path $DataDir 'state.json'
$LogFile = Join-Path $Root 'helper.log'
New-Item -ItemType Directory -Force -Path $DataDir | Out-Null

function Write-Log([string]$msg) {
    try {
        if ((Test-Path $LogFile) -and (Get-Item $LogFile).Length -gt 512KB) { Remove-Item $LogFile -Force }
        Add-Content -Path $LogFile -Value ("{0:yyyy-MM-dd HH:mm:ss}  {1}" -f (Get-Date), $msg) -Encoding UTF8
    } catch {}
}

# ---------- Tek kopya çalışsın ----------
$created = $false
$mutex = New-Object System.Threading.Mutex($true, 'Local\ChalkboardWallpaperHelper', [ref]$created)
if (-not $created) { exit 0 }

# ---------- WinRT: kilit ekranı API'si ----------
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
    Write-Log "WinRT yüklenemedi, kilit ekranı devre dışı: $($_.Exception.Message)"
}

# ---------- Fare tuşunun gerçek durumu (takılı kalan çizgileri önlemek için) ----------
$MouseReady = $false
try {
    Add-Type -Namespace Chalkboard -Name Native -MemberDefinition @'
[DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vKey);
[DllImport("user32.dll")] public static extern int GetSystemMetrics(int nIndex);
'@
    $MouseReady = $true
} catch { Write-Log "Fare durumu okunamıyor: $($_.Exception.Message)" }

function Test-LeftButtonDown {
    # GetAsyncKeyState fiziksel tuşu okur; tuşlar yer değiştirdiyse (solak ayarı) sağ tuşa bak
    $vk = 0x01
    if ([Chalkboard.Native]::GetSystemMetrics(23) -ne 0) { $vk = 0x02 }
    return ([Chalkboard.Native]::GetAsyncKeyState($vk) -band 0x8000) -ne 0
}

function Wait-Op($op, [Type]$resultType) {
    $task = $script:AsTaskOp.MakeGenericMethod($resultType).Invoke($null, @($op))
    $null = $task.Wait(-1)
    return $task.Result
}
function Wait-Action($action) {
    $task = $script:AsTaskAction.Invoke($null, @($action))
    $null = $task.Wait(-1)
}

$script:Flip = $false
function Set-LockScreenImage([byte[]]$bytes, [string]$ext) {
    if (-not $LockScreenReady) { return }
    # Windows aynı dosya adını önbellekten okuyabildiği için iki isim arasında dönüşümlü yazılır
    $script:Flip = -not $script:Flip
    $name = if ($script:Flip) { "lockscreen_a.$ext" } else { "lockscreen_b.$ext" }
    $path = Join-Path $DataDir $name
    [IO.File]::WriteAllBytes($path, $bytes)
    $file = Wait-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync($path)) ([Windows.Storage.StorageFile])
    Wait-Action ([Windows.System.UserProfile.LockScreen]::SetImageFileAsync($file))
    Write-Log "Kilit ekranı güncellendi ($name, $([math]::Round($bytes.Length/1KB)) KB)"
}

# ---------- Basit HTTP sunucusu (yönetici izni gerekmez) ----------
function Send-Response($stream, [int]$code, [string]$status, [byte[]]$body, [string]$type = 'application/json') {
    if ($null -eq $body) { $body = [byte[]]@() }
    $head = "HTTP/1.1 $code $status`r`n" +
            "Content-Type: $type; charset=utf-8`r`n" +
            "Content-Length: $($body.Length)`r`n" +
            "Access-Control-Allow-Origin: *`r`n" +
            "Access-Control-Allow-Methods: GET, POST, OPTIONS`r`n" +
            "Access-Control-Allow-Headers: Content-Type`r`n" +
            "Access-Control-Allow-Private-Network: true`r`n" +
            "Cache-Control: no-store`r`n" +
            "Connection: close`r`n`r`n"
    $hb = [Text.Encoding]::ASCII.GetBytes($head)
    $stream.Write($hb, 0, $hb.Length)
    if ($body.Length -gt 0) { $stream.Write($body, 0, $body.Length) }
    $stream.Flush()
}
function Json([string]$s) { return [Text.Encoding]::UTF8.GetBytes($s) }

$script:PendingSnapshot = $null
$script:PendingSince = [DateTime]::MinValue

function Handle-Client([System.Net.Sockets.TcpClient]$client) {
    $client.ReceiveTimeout = 5000; $client.SendTimeout = 15000
    $stream = $client.GetStream()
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
    $headerText = [Text.Encoding]::ASCII.GetString($ms.GetBuffer(), 0, $headerEnd)
    $lines = $headerText -split "`r`n"
    $parts = $lines[0] -split ' '
    $method = $parts[0]; $path = ($parts[1] -split '\?')[0]
    $contentLength = 0
    foreach ($l in $lines[1..($lines.Count - 1)]) {
        if ($l -match '^(?i)content-length:\s*(\d+)') { $contentLength = [int]$Matches[1] }
    }
    if ($contentLength -gt 80MB) { Send-Response $stream 413 'Too Large' (Json '{"ok":false}'); return }

    # gövdeyi oku
    $bodyStart = $headerEnd + 4
    $already = [int]$ms.Length - $bodyStart
    $body = New-Object byte[] $contentLength
    if ($contentLength -gt 0) {
        $copy = [Math]::Min($already, $contentLength)
        if ($copy -gt 0) { [Array]::Copy($ms.GetBuffer(), $bodyStart, $body, 0, $copy) }
        $got = $copy
        while ($got -lt $contentLength) {
            $n = $stream.Read($body, $got, $contentLength - $got)
            if ($n -le 0) { break }
            $got += $n
        }
    }

    switch -Regex ("$method $path") {
        '^OPTIONS ' { Send-Response $stream 204 'No Content' $null; break }
        '^GET /ping$' {
            Send-Response $stream 200 'OK' (Json ('{"ok":true,"lockscreen":' + $LockScreenReady.ToString().ToLower() + '}')); break
        }
        '^GET /mouse$' {
            # Bilinmiyorsa "down" alanı gönderilmez; sayfa yalnız kesin "false" görünce çizgiyi bitirir
            if ($MouseReady) { $d = (Test-LeftButtonDown).ToString().ToLower(); Send-Response $stream 200 'OK' (Json "{`"down`":$d}") }
            else { Send-Response $stream 200 'OK' (Json '{}') }
            break
        }
        '^GET /state$' {
            if (Test-Path $StateFile) { Send-Response $stream 200 'OK' ([IO.File]::ReadAllBytes($StateFile)) }
            else { Send-Response $stream 404 'Not Found' (Json '{}') }
            break
        }
        '^POST /state$' {
            $tmp = "$StateFile.tmp"
            [IO.File]::WriteAllBytes($tmp, $body)
            if (Test-Path $StateFile) { Copy-Item $StateFile "$StateFile.bak" -Force }
            Move-Item $tmp $StateFile -Force
            Send-Response $stream 200 'OK' (Json '{"ok":true}'); break
        }
        '^POST /snapshot$' {
            $text = [Text.Encoding]::ASCII.GetString($body)
            if ($text -match '^data:image/(png|jpeg);base64,') {
                $ext = if ($Matches[1] -eq 'png') { 'png' } else { 'jpg' }
                $script:PendingSnapshot = @{ Bytes = [Convert]::FromBase64String($text.Substring($text.IndexOf(',') + 1)); Ext = $ext }
                $script:PendingSince = Get-Date
                Send-Response $stream 200 'OK' (Json '{"ok":true}')
            } else { Send-Response $stream 400 'Bad Request' (Json '{"ok":false}') }
            break
        }
        default { Send-Response $stream 404 'Not Found' (Json '{"ok":false}') }
    }
}

$listener = New-Object System.Net.Sockets.TcpListener([Net.IPAddress]::Loopback, $Port)
try { $listener.Start() } catch { Write-Log "Port $Port açılamadı: $($_.Exception.Message)"; exit 1 }
Write-Log "Başladı (port $Port, kilit ekranı: $LockScreenReady)"

while ($true) {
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
            Start-Sleep -Milliseconds 120
        }
    } catch { Write-Log "Döngü hatası: $($_.Exception.Message)"; Start-Sleep -Seconds 1 }
}
