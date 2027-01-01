# Servidor web local 100% gratuito sin dependencias ni permisos de administrador
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

$MimeTypes = @{
    ".html" = "text/html; charset=utf-8"
    ".css"  = "text/css; charset=utf-8"
    ".js"   = "application/javascript; charset=utf-8"
    ".mjs"  = "application/javascript; charset=utf-8"
    ".json" = "application/json; charset=utf-8"
    ".jpg"  = "image/jpeg"
    ".jpeg" = "image/jpeg"
    ".png"  = "image/png"
    ".svg"  = "image/svg+xml"
    ".webp" = "image/webp"
    ".zip"  = "application/zip"
    ".onnx" = "application/octet-stream"
}

$Listener = $null
$ChosenPort = 0
foreach ($Candidate in @(5500, 5173, 3000, 8888, 9090, 0)) {
    try {
        $TryListener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Candidate)
        $TryListener.Start()
        $Listener = $TryListener
        $ChosenPort = ([System.Net.IPEndPoint]$Listener.LocalEndpoint).Port
        break
    } catch {
        continue
    }
}

if (-not $Listener) {
    Write-Error "No se pudo abrir ningún puerto local disponible."
    exit 1
}

$Url = "http://localhost:$ChosenPort/"
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  Sofía — Tutora Digital IA (`$0) lista en:" -ForegroundColor Green
Write-Host "  $Url" -ForegroundColor Yellow
Write-Host "  Pulsa Ctrl+C para cerrar el servidor." -ForegroundColor Gray
Write-Host "==========================================================" -ForegroundColor Cyan

try {
    while ($true) {
        $Client = $Listener.AcceptTcpClient()
        try {
            $Stream = $Client.GetStream()
            $Reader = New-Object System.IO.StreamReader($Stream, [System.Text.Encoding]::ASCII, $false, 1024, $true)
            $RequestLine = $Reader.ReadLine()
            if (-not $RequestLine) { $Client.Close(); continue }

            while (($Header = $Reader.ReadLine()) -ne "" -and $null -ne $Header) {}

            $Parts = $RequestLine.Split(" ")
            $Method = if ($Parts.Length -ge 1) { $Parts[0].ToUpper() } else { "GET" }
            $RawPath = if ($Parts.Length -ge 2) { $Parts[1].Split("?")[0] } else { "/" }
            $RelPath = [System.Uri]::UnescapeDataString($RawPath.TrimStart('/'))
            if ([string]::IsNullOrWhiteSpace($RelPath)) { $RelPath = "index.html" }
            $RelPath = $RelPath -replace '\.\.', ''
            $FilePath = Join-Path $Root ($RelPath -replace '/', '\')

            if (Test-Path $FilePath -PathType Leaf) {
                $Ext = [System.IO.Path]::GetExtension($FilePath).ToLower()
                $ContentType = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { "application/octet-stream" }
                $Body = [System.IO.File]::ReadAllBytes($FilePath)
                $HeaderText = "HTTP/1.1 200 OK`r`nContent-Type: $ContentType`r`nContent-Length: $($Body.Length)`r`nCache-Control: no-cache`r`nConnection: close`r`n`r`n"
                $HeaderBytes = [System.Text.Encoding]::ASCII.GetBytes($HeaderText)
                $Stream.Write($HeaderBytes, 0, $HeaderBytes.Length)
                if ($Method -ne "HEAD") {
                    $Stream.Write($Body, 0, $Body.Length)
                }
            } else {
                $Body = [System.Text.Encoding]::UTF8.GetBytes("404 - Archivo no encontrado")
                $HeaderText = "HTTP/1.1 404 Not Found`r`nContent-Type: text/plain; charset=utf-8`r`nContent-Length: $($Body.Length)`r`nConnection: close`r`n`r`n"
                $HeaderBytes = [System.Text.Encoding]::ASCII.GetBytes($HeaderText)
                $Stream.Write($HeaderBytes, 0, $HeaderBytes.Length)
                if ($Method -ne "HEAD") {
                    $Stream.Write($Body, 0, $Body.Length)
                }
            }
            $Stream.Flush()
        } catch {
        } finally {
            $Client.Close()
        }
    }
} finally {
    $Listener.Stop()
}
