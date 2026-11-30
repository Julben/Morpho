<#
  Petit serveur local. Accessible depuis cet ordinateur seulement.
  Local server, reachable from this computer only.
  - data/bundle.json est régénéré à chaque chargement de la page.
  - /api/... enregistre commentaires, fiches et photos, et publie sur GitHub.
#>
param([int]$Port = 8123, [switch]$NoBrowser, [switch]$NoUpdate)

$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).ProviderPath.TrimEnd('\', '/')
$shell = (Get-Process -Id $PID).Path
$token = [Guid]::NewGuid().ToString('N')
. (Join-Path $PSScriptRoot 'sync.ps1')

$mime = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json; charset=utf-8'
  '.svg' = 'image/svg+xml'; '.png' = 'image/png'; '.jpg' = 'image/jpeg'; '.jpeg' = 'image/jpeg'; '.webp' = 'image/webp'; '.woff2' = 'font/woff2'; '.md' = 'text/plain; charset=utf-8'
}

# Port occupé : si Morpho y tourne déjà pour ce dossier on l'ouvre, sinon on essaie le suivant.
$listener = $null
foreach ($p in $Port..($Port + 20)) {
  $candidate = New-Object System.Net.HttpListener
  $candidate.Prefixes.Add("http://localhost:$p/")
  try { $candidate.Start(); $listener = $candidate; $Port = $p; break } catch {
    try {
      $other = Invoke-RestMethod "http://localhost:$p/api/status" -TimeoutSec 5
      if ($other.local -and $other.dir -eq $root) { Write-Host "Morpho est déjà ouvert. / Morpho is already open." -ForegroundColor Green; if (-not $NoBrowser) { Start-Process "http://localhost:$p/" }; exit 0 }
    } catch { }
  }
}
if (-not $listener) { Write-Host "Aucun port libre / no free port ($Port-$($Port + 20))" -ForegroundColor Red; exit 1 }
if (-not $NoUpdate) { Update-FromRemote }
$url = "http://localhost:$Port/"
Write-Host "Morpho : $url" -ForegroundColor Green
Write-Host 'Laissez cette fenêtre ouverte pendant que vous travaillez. / Keep this window open while working.'
if (-not $NoBrowser) { Start-Process $url }

function Send-Bytes($ctx, [byte[]]$bytes, [string]$type, [int]$code = 200) {
  $ctx.Response.StatusCode = $code
  $ctx.Response.ContentType = $type
  $ctx.Response.Headers.Add('Cache-Control', 'no-cache')
  $ctx.Response.Headers.Add('X-Content-Type-Options', 'nosniff')
  $ctx.Response.ContentLength64 = $bytes.Length
  if ($ctx.Request.HttpMethod -ne 'HEAD') { $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length) }
}
function Send-Json($ctx, $obj, [int]$code = 200) { Send-Bytes $ctx ($utf8.GetBytes((ConvertTo-Json -InputObject $obj -Depth 6 -Compress))) 'application/json; charset=utf-8' $code }

function Read-Body($ctx) {
  $max = 64MB
  if ($ctx.Request.ContentLength64 -gt $max) { throw 'too large' }
  $ms = New-Object System.IO.MemoryStream
  $buf = New-Object byte[] 65536
  while (($n = $ctx.Request.InputStream.Read($buf, 0, $buf.Length)) -gt 0) { $ms.Write($buf, 0, $n); if ($ms.Length -gt $max) { throw 'too large' } }
  return , $ms.ToArray()
}

function Invoke-ApiRequest($ctx, [string]$action) {
  $req = $ctx.Request
  # Un autre site ouvert dans le navigateur ne doit pas pouvoir lire ni écrire ici.
  $site = $req.Headers['Sec-Fetch-Site']
  $origin = $req.Headers['Origin']
  if (($site -and $site -notin 'same-origin', 'none') -or ($origin -and $origin -ne "http://localhost:$Port") -or $req.UserHostName -ne "localhost:$Port") { return Send-Json $ctx @{ ok = $false; code = 'forbidden' } 403 }
  if ($action -eq 'status' -and $req.HttpMethod -eq 'GET') { return Send-Json $ctx (Get-Status) }
  if ($req.HttpMethod -ne 'POST' -or $req.Headers['X-Morpho-Token'] -cne $token) { return Send-Json $ctx @{ ok = $false; code = 'forbidden' } 403 }
  $query = @{}
  foreach ($pair in $req.Url.Query.TrimStart('?') -split '&') { $kv = $pair -split '=', 2; if ($kv.Count -eq 2) { $query[$kv[0]] = [Uri]::UnescapeDataString($kv[1]) } }
  $body = Read-Body $ctx
  try { $result = Invoke-Api $action $query $body } catch { $result = @{ ok = $false; code = 'other'; detail = $_.Exception.Message } }
  Send-Json $ctx $result
}

try {
  while ($listener.IsListening) {
    $task = $listener.GetContextAsync()
    while (-not $task.AsyncWaitHandle.WaitOne(250)) { }
    $ctx = $task.GetAwaiter().GetResult()
    try {
      $rel = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
      if (-not $rel) { $rel = 'index.html' }
      if ($rel -like 'api/*') { Invoke-ApiRequest $ctx $rel.Substring(4) }
      else {
        if ($rel -eq 'data/bundle.json') { & $shell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'build.ps1') | Out-Host }
        $path = [IO.Path]::GetFullPath((Join-Path $root $rel))
        $inside = $path.StartsWith($root + [IO.Path]::DirectorySeparatorChar) -and -not $path.StartsWith((Join-Path $root '.git'), [StringComparison]::OrdinalIgnoreCase)
        if (-not $inside -or -not (Test-Path -LiteralPath $path -PathType Leaf)) { $ctx.Response.StatusCode = 404 }
        else {
          $type = $mime[[IO.Path]::GetExtension($path).ToLower()]
          if (-not $type) { $type = 'application/octet-stream' }
          Send-Bytes $ctx ([IO.File]::ReadAllBytes($path)) $type
        }
      }
    } catch { Write-Host $_.Exception.Message -ForegroundColor DarkYellow } finally { try { $ctx.Response.Close() } catch { } }
  }
} finally { $listener.Stop() }
