# Enregistrement et publication (git). Chargé par serve.ps1, qui définit $root et $shell.
# Seules les données ci-dessous et les photos sont publiées : jamais le code.

$utf8 = New-Object System.Text.UTF8Encoding($false)
$dataPaths = 'data/species', 'data/comments', 'data/links', 'data/referentials', 'photos'

function Find-Git {
  $cmd = Get-Command git -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($cmd) { return $cmd.Source }
  foreach ($p in "$env:ProgramFiles\Git\cmd\git.exe", "$env:LOCALAPPDATA\Programs\Git\cmd\git.exe") { if ($p -and (Test-Path $p)) { return $p } }
  return $null
}
$git = Find-Git

function Invoke-Git([string[]]$GitArgs, [string]$Stdin = '', [int]$Timeout = 60, [hashtable]$Env = @{}) {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $git
  $psi.Arguments = (@('-c', 'core.quotepath=off', '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false') + $GitArgs | ForEach-Object { '"' + ($_ -replace '"', '\"') + '"' }) -join ' '
  $psi.WorkingDirectory = $root
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.RedirectStandardInput = $true
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.StandardOutputEncoding = $utf8
  $psi.StandardErrorEncoding = $utf8
  $psi.EnvironmentVariables['GIT_TERMINAL_PROMPT'] = '0'
  $psi.EnvironmentVariables['LC_ALL'] = 'C.UTF-8'
  $psi.EnvironmentVariables['GIT_EDITOR'] = 'true'
  foreach ($k in $Env.Keys) { $psi.EnvironmentVariables[$k] = $Env[$k] }
  $p = [System.Diagnostics.Process]::Start($psi)
  $out = $p.StandardOutput.ReadToEndAsync()
  $err = $p.StandardError.ReadToEndAsync()
  if ($Stdin) { $b = $utf8.GetBytes($Stdin); $p.StandardInput.BaseStream.Write($b, 0, $b.Length) }
  $p.StandardInput.Close()
  if (-not $p.WaitForExit($Timeout * 1000)) { try { $p.Kill() } catch { }; return @{ code = -1; out = ''; err = 'timeout' } }
  return @{ code = $p.ExitCode; out = $out.GetAwaiter().GetResult().TrimEnd(); err = $err.GetAwaiter().GetResult().Trim() }
}
function Test-Git([string[]]$GitArgs) { (Invoke-Git $GitArgs).code -eq 0 }

function Get-Branch {
  $cfg = [IO.File]::ReadAllText((Join-Path $root 'data/config.json'), $utf8) | ConvertFrom-Json
  if ($cfg.branch) { $cfg.branch } else { 'main' }
}
# Le dossier doit être lui-même un dépôt, et non se trouver dans celui de quelqu'un d'autre.
function Test-Repo { [bool]$git -and (Test-Path (Join-Path $root '.git')) }
function Get-Remote { if (Test-Repo) { $r = Invoke-Git @('remote', 'get-url', 'origin'); if ($r.code -eq 0) { return $r.out } }; return '' }

function Get-Status {
  $branch = Get-Branch
  $remote = Get-Remote
  $s = [ordered]@{ local = $true; dir = $root; token = $token; git = [bool]$git; remote = [bool]$remote; repo = ''; branch = $branch; changes = @(); ahead = 0 }
  if ($remote -match 'github\.com[:/]([\w.-]+/[\w.-]+?)(\.git)?/?$') { $s.repo = $Matches[1] }
  if (Test-Repo) {
    $r = Invoke-Git (@('status', '--porcelain=v1', '-uall', '--') + $dataPaths)
    $s.changes = @($r.out -split "`n" | Where-Object { $_ } | ForEach-Object { $_.Substring(3).Trim('"').TrimEnd("`r") })
    if (Test-Git @('rev-parse', '-q', '--verify', "refs/remotes/origin/$branch")) { $s.ahead = [int](Invoke-Git @('rev-list', '--count', "origin/$branch..HEAD")).out }
    elseif (Test-Git @('rev-parse', '-q', '--verify', 'HEAD')) { $s.ahead = 1 }
  }
  return $s
}

function Get-ErrorCode([string]$text) {
  if ($text -match 'timeout') { return 'timeout' }
  if ($text -match 'Could not resolve|Failed to connect|Connection (timed out|refused|reset)|network is unreachable|Could not read from remote|timed out') { return 'offline' }
  if ($text -match 'Repository not found|does not appear to be a git repository|not found') { return 'norepo' }
  if ($text -match 'Authentication failed|could not read (Username|Password)|terminal prompts disabled|403|denied|Permission|protected branch|GH006|GH013') { return 'auth' }
  return 'other'
}
function New-Fail([string]$code, [string]$detail = '') { @{ ok = $false; code = $code; detail = $detail } }

function Test-Data {
  & $shell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'build.ps1') | Out-Null
  return $LASTEXITCODE -eq 0
}
function Get-DataErrors { (@(([IO.File]::ReadAllText((Join-Path $root 'data/bundle.json'), $utf8) | ConvertFrom-Json).errors) -join "`n") }

# Récupère les nouveautés au démarrage, seulement si cela ne touche à rien de non publié.
function Update-FromRemote {
  if (-not (Get-Remote)) { return }
  $branch = Get-Branch
  if (-not (Test-Git @('rev-parse', '-q', '--verify', 'HEAD'))) { return }
  $f = Invoke-Git @('fetch', 'origin', $branch) -Timeout 30
  if ($f.code -ne 0) { Write-Host 'Hors ligne : vous pouvez travailler normalement et publier plus tard. / Offline: you can work and publish later.' -ForegroundColor Yellow; return }
  $m = Invoke-Git @('merge', '--ff-only', "origin/$branch")
  if ($m.code -eq 0) { Write-Host 'Données à jour. / Data up to date.' -ForegroundColor Green }
}

function Publish-Changes([string]$name) {
  if (-not $git) { return New-Fail 'nogit' }
  if (-not (Get-Remote)) { return New-Fail 'noremote' }
  if (-not (Test-Data)) { return New-Fail 'invalid' (Get-DataErrors) }
  $branch = Get-Branch
  $name = ($name -replace '[<>\r\n"]', ' ').Trim()
  if (-not $name) { return New-Fail 'noname' }
  # Adresse neutre : aucune adresse e-mail personnelle n'est publiée.
  $who = @{ GIT_AUTHOR_NAME = $name; GIT_COMMITTER_NAME = $name; GIT_AUTHOR_EMAIL = 'contributeur@morpho.invalid'; GIT_COMMITTER_EMAIL = 'contributeur@morpho.invalid' }

  # 1. Enregistrer
  $first = -not (Test-Git @('rev-parse', '-q', '--verify', 'HEAD'))
  foreach ($p in $dataPaths) { New-Item -ItemType Directory -Force -Path (Join-Path $root $p) | Out-Null }
  $paths = @($dataPaths | Where-Object { (Get-ChildItem (Join-Path $root $_) -Recurse -File | Select-Object -First 1) -or (Invoke-Git @('ls-files', '--', $_)).out })
  $add = if ($first) { Invoke-Git @('add', '-A') } elseif ($paths) { Invoke-Git (@('add', '-A', '--') + $paths) } else { @{ code = 0 } }
  if ($add.code -ne 0) { return New-Fail 'other' $add.err }
  # --only limite le commit aux données, même si du code est déjà indexé.
  $staged = @((Invoke-Git @('diff', '--cached', '--name-only')).out -split "`n" | Where-Object { $_ -and ($first -or $_ -match '^(data/(species|comments|links|referentials)|photos)/') })
  if ($staged.Count) {
    $nc = @($staged | Where-Object { $_ -like 'data/comments/*' }).Count
    $ns = @($staged | Where-Object { $_ -like 'data/species/*' }).Count
    $np = @($staged | Where-Object { $_ -like 'photos/*' }).Count
    $nl = @($staged | Where-Object { $_ -like 'data/links/*' }).Count
    $nr = @($staged | Where-Object { $_ -like 'data/referentials/*' }).Count
    $msg = if ($first) { 'Morpho' } else { "${name} : $ns fiche(s), $nc commentaire(s), $np photo(s)$(if ($nl) { ", $nl correspondance(s)" })$(if ($nr) { ", $nr référentiel(s)" })" }
    $commit = if ($first) { Invoke-Git @('commit', '-F', '-') $msg 60 $who } else { Invoke-Git (@('commit', '-F', '-', '--only', '--') + $paths) $msg 60 $who }
    if ($commit.code -ne 0) { return New-Fail 'other' ($commit.err + $commit.out) }
  }

  # 2. Récupérer le travail des autres, puis envoyer
  for ($try = 1; $try -le 3; $try++) {
    $f = Invoke-Git @('fetch', 'origin') -Timeout 180
    if ($f.code -ne 0) { return New-Fail (Get-ErrorCode $f.err) $f.err }
    if (Test-Git @('rev-parse', '-q', '--verify', "refs/remotes/origin/$branch")) {
      if (-not (Test-Git @('merge-base', 'HEAD', "origin/$branch"))) { return New-Fail 'unrelated' }
      $mine = (Invoke-Git @('rev-parse', 'HEAD')).out
      $rb = Invoke-Git @('rebase', '--autostash', "origin/$branch") '' 120 $who
      $bad = $rb.code -ne 0
      if ($bad) {
        Invoke-Git @('rebase', '--abort') | Out-Null
        # Rebase refusé avant d'avoir commencé (fichier verrouillé, par exemple) : rien à mettre de côté.
        if ($rb.err + $rb.out -notmatch 'CONFLICT|could not apply') { return New-Fail 'other' $rb.err }
      } elseif (-not (Test-Data)) { $bad = $true; Invoke-Git @('reset', '--keep', $mine) | Out-Null }
      if ($bad) { return Save-Conflict $name $branch }
    }
    $push = Invoke-Git @('push', 'origin', "HEAD:refs/heads/$branch") -Timeout 280
    if ($push.code -eq 0) {
      Invoke-Git @('fetch', 'origin') -Timeout 60 | Out-Null
      return @{ ok = $true; code = 'done'; count = $staged.Count }
    }
    if ($push.err -notmatch 'non-fast-forward|fetch first|stale info|cannot lock ref') { return New-Fail (Get-ErrorCode $push.err) $push.err }
  }
  return New-Fail 'busy'
}

# Deux personnes ont modifié la même fiche : la version locale est envoyée à part,
# pour relecture, puis l'ordinateur revient à la version publiée. Rien n'est perdu.
function Save-Conflict([string]$name, [string]$branch) {
  $slug = ($name.Normalize('FormD') -replace '\p{M}', '' -replace '[^A-Za-z0-9]+', '-').Trim('-').ToLower()
  if (-not $slug) { $slug = 'anonyme' }
  $side = "a-verifier/$slug-$((Get-Date).ToUniversalTime().ToString('yyyyMMdd-HHmmss'))"
  $push = Invoke-Git @('push', 'origin', "HEAD:refs/heads/$side") -Timeout 280
  if ($push.code -ne 0) { return New-Fail (Get-ErrorCode $push.err) $push.err }
  # Les nouveaux commentaires et correspondances ne peuvent pas entrer en conflit : ils sont publiés quand même.
  $mine = (Invoke-Git @('rev-parse', 'HEAD')).out
  $base = (Invoke-Git @('merge-base', 'HEAD', "origin/$branch")).out
  $added = @((Invoke-Git @('diff', '--name-only', '--diff-filter=A', $base, $mine, '--', 'data/comments', 'data/links')).out -split "`n" | Where-Object { $_ })
  $r = Invoke-Git @('reset', '--keep', "origin/$branch")
  if ($r.code -ne 0) { return New-Fail 'other' $r.err }
  for ($i = 0; $i -lt $added.Count; $i += 40) { Invoke-Git (@('checkout', $mine, '--') + @($added[$i..([math]::Min($i + 39, $added.Count - 1))])) | Out-Null }
  if ($added.Count) { Publish-Changes $name | Out-Null }
  return @{ ok = $true; code = 'review'; detail = $side }
}

# Première mise en ligne, par le responsable du projet : relie le dossier à un dépôt GitHub vide.
function Connect-Repo([string]$url) {
  if (-not $git) { return New-Fail 'nogit' }
  if ($url.Trim() -notmatch '^(https://github\.com/[\w.-]+/[\w.-]+?)(\.git)?/?$') { return New-Fail 'badurl' }
  $clean = $Matches[1] + '.git'
  if (-not (Test-Path (Join-Path $root '.git'))) {
    $i = Invoke-Git @('init', '-b', (Get-Branch))
    if ($i.code -ne 0) { return New-Fail 'other' $i.err }
  }
  $verb = if (Get-Remote) { 'set-url' } else { 'add' }
  $r = Invoke-Git @('remote', $verb, 'origin', $clean)
  if ($r.code -ne 0) { return New-Fail 'other' $r.err }
  return @{ ok = $true; code = 'connected' }
}

# --- Écriture des fichiers. Les noms sont contrôlés : rien ne peut sortir de data/ et photos/.
$reId = '^[a-z0-9]+(-[a-z0-9]+)*$'
$reComment = '^\d{14}-[a-z0-9]{4,8}$'

function Save-Text([string]$rel, [byte[]]$body) {
  $text = $utf8.GetString($body)
  try { $null = $text | ConvertFrom-Json } catch { return New-Fail 'json' $_.Exception.Message }
  $path = Join-Path $root $rel
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $path) | Out-Null
  # Écriture en deux temps : une coupure ne laisse pas de fichier à moitié écrit.
  [IO.File]::WriteAllText("$path.tmp", $text, $utf8)
  Move-Item -LiteralPath "$path.tmp" -Destination $path -Force
  return @{ ok = $true; code = 'saved'; path = ($rel -replace '\\', '/') }
}

function Invoke-Api([string]$action, $query, [byte[]]$body) {
  switch -CaseSensitive ($action) {
    'comment' {
      if ($query['species'] -cnotmatch $reId -or $query['id'] -cnotmatch $reComment) { return New-Fail 'badname' }
      if (-not (Test-Path (Join-Path $root "data/species/$($query['species']).json"))) { return New-Fail 'badname' }
      return Save-Text "data/comments/$($query['species'])/$($query['id']).json" $body
    }
    'comment-delete' {
      if ($query['species'] -cnotmatch $reId -or $query['id'] -cnotmatch $reComment) { return New-Fail 'badname' }
      $rel = "data/comments/$($query['species'])/$($query['id']).json"
      # Un commentaire déjà publié ne s'efface pas d'ici.
      if ((Test-Repo) -and (Test-Git @('ls-files', '--error-unmatch', '--', $rel))) { return New-Fail 'published' }
      $path = Join-Path $root $rel
      if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Force }
      return @{ ok = $true; code = 'deleted' }
    }
    'link' {
      if ($query['id'] -cnotmatch $reComment) { return New-Fail 'badname' }
      return Save-Text "data/links/$($query['id']).json" $body
    }
    # Une correspondance se révise : elle peut être retirée même publiée, l'historique la conserve.
    'link-delete' {
      if ($query['id'] -cnotmatch $reComment) { return New-Fail 'badname' }
      $path = Join-Path $root "data/links/$($query['id']).json"
      if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Force }
      return @{ ok = $true; code = 'deleted' }
    }
    'referential' {
      if ($query['id'] -cnotmatch $reId -or $query['id'] -eq 'all') { return New-Fail 'badname' }
      $rel = "data/referentials/$($query['id']).json"
      if (Test-Path -LiteralPath (Join-Path $root $rel)) { return New-Fail 'exists' }
      return Save-Text $rel $body
    }
    'species' {
      if ($query['id'] -cnotmatch $reId) { return New-Fail 'badname' }
      return Save-Text "data/species/$($query['id']).json" $body
    }
    'photo' {
      if ($query['species'] -cnotmatch $reId -or $query['name'] -cnotmatch '^[a-z0-9-]+\.jpg$') { return New-Fail 'badname' }
      if ($body.Length -lt 4 -or $body[0] -ne 0xFF -or $body[1] -ne 0xD8) { return New-Fail 'badimage' }
      $dir = Join-Path $root "photos/$($query['species'])"
      New-Item -ItemType Directory -Force -Path $dir | Out-Null
      [IO.File]::WriteAllBytes((Join-Path $dir $query['name']), $body)
      return @{ ok = $true; code = 'saved' }
    }
    'publish' { return Publish-Changes ($utf8.GetString($body)) }
    'connect' { return Connect-Repo ($utf8.GetString($body)) }
    default { return New-Fail 'unknown' }
  }
}
