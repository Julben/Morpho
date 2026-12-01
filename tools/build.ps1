<#
  Vérifie les fiches de data/species/*.json puis les assemble dans data/bundle.json.
  Checks every data/species/*.json file, then merges them into data/bundle.json.

  Usage :  pwsh tools/build.ps1            (vérification + assemblage)
           pwsh tools/build.ps1 -Thumbs    (+ vignettes, nécessite ImageMagick)
  Compatible Windows PowerShell 5.1 et PowerShell 7 (Windows, Linux, macOS).
#>
param([switch]$Thumbs)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$utf8 = New-Object System.Text.UTF8Encoding($false)
$errors = New-Object System.Collections.Generic.List[string]
$warnings = New-Object System.Collections.Generic.List[string]

function Read-Utf8([string]$path) { [IO.File]::ReadAllText($path, $utf8) }
function Get-Keys($obj) { if ($null -eq $obj) { @() } else { @($obj.PSObject.Properties | ForEach-Object { $_.Name }) } }

$vocab = Read-Utf8 (Join-Path $root 'data/vocabulary.json') | ConvertFrom-Json
$statuses = Get-Keys $vocab.status
$organs = Get-Keys $vocab.organ
$traits = Get-Keys $vocab.traits
$measures = Get-Keys $vocab.measurements
$habitats = Get-Keys $vocab.habitat
$iucn = Get-Keys $vocab.iucn
$descKeys = Get-Keys $vocab.description

# Référentiels : data/referentials/<id>.json, un fichier par référentiel.
$testJson = Get-Command Test-Json -ErrorAction SilentlyContinue
$canSchema = $testJson -and $testJson.Parameters.ContainsKey('SchemaFile')
function Test-Schema([string]$raw, [string]$name, [string]$file) {
  if (-not $canSchema) { return }
  $schemaErr = $null
  if (-not (Test-Json -Json $raw -SchemaFile (Join-Path $root "schema/$file.schema.json") -ErrorVariable schemaErr -ErrorAction SilentlyContinue)) { foreach ($x in $schemaErr) { $errors.Add("$name : $($x.Exception.Message)") } }
}
function Get-DataFiles([string]$rel) { $p = Join-Path $root $rel; if (Test-Path $p) { @(Get-ChildItem -Path $p -Filter '*.json' -File | Sort-Object Name) } else { @() } }
$defaultRef = (Read-Utf8 (Join-Path $root 'data/config.json') | ConvertFrom-Json).defaultReferential
$refIds = New-Object System.Collections.Generic.List[string]
$refParts = New-Object System.Collections.Generic.List[string]
foreach ($f in @(Get-DataFiles 'data/referentials')) {
  $name = "referentials/$($f.Name)"
  $raw = Read-Utf8 $f.FullName
  try { $r = $raw | ConvertFrom-Json } catch { $errors.Add("$name : JSON invalide / invalid JSON - $($_.Exception.Message)"); continue }
  $before = $errors.Count
  Test-Schema $raw $name 'referential'
  if ([string]::IsNullOrWhiteSpace([string]$r.name)) { $errors.Add("$name : champ obligatoire manquant / missing required field 'name'") }
  if ("$($r.id).json" -cne $f.Name -or $r.id -cnotmatch '^[a-z0-9]+(-[a-z0-9]+)*$' -or $r.id -eq 'all') { $errors.Add("$name : id '$($r.id)' incorrect, ou différent du nom du fichier / invalid id, or not the file name") }
  if ($errors.Count -eq $before) { $refIds.Add($r.id); $refParts.Add($raw.Trim()) }
}
if ($refIds -cnotcontains $defaultRef) { $errors.Add("config.json : defaultReferential '$defaultRef' inconnu / unknown. [$($refIds -join ', ')]") }

$files = @(Get-ChildItem -Path (Join-Path $root 'data/species') -Filter '*.json' -File | Sort-Object Name)
$ids = @{}
$refOf = @{}
$names = @{}
$parts = New-Object System.Collections.Generic.List[string]
$photoRefs = @{}
$comments = New-Object System.Collections.Generic.List[string]
$similar = New-Object System.Collections.Generic.List[object]

foreach ($f in $files) {
  $name = $f.Name
  $raw = Read-Utf8 $f.FullName
  try { $s = $raw | ConvertFrom-Json } catch { $errors.Add("$name : JSON invalide / invalid JSON - $($_.Exception.Message)"); continue }
  $before = $errors.Count

  Test-Schema $raw $name 'species'
  $ref = if ($s.referential) { [string]$s.referential } else { [string]$defaultRef }
  if ($refIds -cnotcontains $ref) { $errors.Add("$name : référentiel inconnu / unknown reference list '$ref'. [$($refIds -join ', ')]") }
  if ($s.id) { $refOf["$($s.id)"] = $ref }
  $full = "$ref|$($s.family)|$($s.genus) $($s.species)"
  if ($names.ContainsKey($full)) { $warnings.Add("$name : même nom que / same name as $($names[$full])") } else { $names[$full] = $name }
  foreach ($k in 'id', 'family', 'genus', 'species', 'status') {
    if ([string]::IsNullOrWhiteSpace([string]$s.$k)) { $errors.Add("$name : champ obligatoire manquant / missing required field '$k'") }
  }
  if ($s.id -and "$($s.id).json" -cne $name) { $errors.Add("$name : l'id '$($s.id)' doit correspondre au nom du fichier / id must match file name") }
  if ($s.id -and $s.id -cnotmatch '^[a-z0-9]+(-[a-z0-9]+)*$') { $errors.Add("$name : id '$($s.id)' : minuscules, chiffres et tirets seulement / lowercase, digits, hyphens only") }
  if ($s.id) { if ($ids.ContainsKey($s.id)) { $errors.Add("$name : id en double / duplicate id") } else { $ids[$s.id] = $name } }
  if ($s.status -and $statuses -cnotcontains $s.status) { $errors.Add("$name : status '$($s.status)' inconnu / unknown. [$($statuses -join ', ')]") }
  if ($s.genus -and $s.genus -cnotmatch '^[A-Z]') { $errors.Add("$name : le genre doit commencer par une majuscule / genus must be capitalised") }
  if ($s.family -and $s.family -cnotmatch '^[A-Z].*aceae$') { $warnings.Add("$name : famille '$($s.family)' inhabituelle / unusual family name") }

  foreach ($k in Get-Keys $s.traits) {
    if ($traits -cnotcontains $k) { $errors.Add("$name : caractère inconnu / unknown trait '$k'"); continue }
    $allowed = Get-Keys $vocab.traits.$k.values
    foreach ($v in @($s.traits.$k)) { if ($null -ne $v -and $allowed -cnotcontains $v) { $errors.Add("$name : $k = '$v' inconnu / unknown. [$($allowed -join ', ')]") } }
  }
  foreach ($k in Get-Keys $s.measurements) {
    if ($measures -cnotcontains $k) { $errors.Add("$name : mesure inconnue / unknown measurement '$k'"); continue }
    $vals = @($s.measurements.$k)
    if ($vals.Count -lt 1 -or $vals.Count -gt 2) { $errors.Add("$name : $k : [min, max] attendu / expected") }
    foreach ($v in $vals) { if ($v -is [string]) { $errors.Add("$name : $k : nombre attendu, pas du texte / number expected, not text ('$v')") } }
    if ($vals.Count -eq 2 -and $null -ne $vals[0] -and $null -ne $vals[1] -and $vals[0] -isnot [string] -and $vals[1] -isnot [string] -and $vals[0] -gt $vals[1]) { $errors.Add("$name : $k : min > max") }
  }
  foreach ($k in Get-Keys $s.description) { if ($descKeys -cnotcontains $k) { $warnings.Add("$name : description.$k inconnu, ne sera pas affiché / unknown, will not be shown") } }
  if ($s.ecology) { foreach ($v in @($s.ecology.habitat)) { if ($v -and $habitats -cnotcontains $v) { $errors.Add("$name : habitat '$v' inconnu / unknown") } } }
  if ($s.conservation -and $s.conservation.iucn -and $iucn -cnotcontains $s.conservation.iucn) { $errors.Add("$name : iucn '$($s.conservation.iucn)' inconnu / unknown") }
  if ($s.phenology) {
    foreach ($k in 'flowering', 'fruiting') { foreach ($m in @($s.phenology.$k)) { if ($null -ne $m -and ($m -is [string] -or $m -lt 1 -or $m -gt 12)) { $errors.Add("$name : phenology.$k : mois de 1 à 12 / month 1-12") } } }
  }
  if ($s.distribution) {
    foreach ($o in @($s.distribution.occurrences)) {
      if ($null -eq $o) { continue }
      if ($null -eq $o.lat -or $null -eq $o.lon -or $o.lat -is [string] -or $o.lon -is [string] -or [math]::Abs($o.lat) -gt 90 -or [math]::Abs($o.lon) -gt 180) { $errors.Add("$name : coordonnées invalides / invalid coordinates (lat=$($o.lat), lon=$($o.lon))") }
    }
  }
  $i = 0
  foreach ($p in @($s.photos)) {
    if ($null -eq $p) { continue }
    $i++
    if (-not $p.src -and -not $p.iiif) { $errors.Add("$name : photo $i : 'src' ou/or 'iiif' manquant / missing") }
    foreach ($ref in $p.src, $p.iiif) { if ($ref) { $photoRefs["$($s.id)|$ref"] = $true } }
    if (-not $p.organ) { $errors.Add("$name : photo $i : 'organ' manquant / missing") }
    elseif ($organs -cnotcontains $p.organ) { $errors.Add("$name : photo $i : organe / organ '$($p.organ)' inconnu / unknown") }
    if (-not $p.author) { $warnings.Add("$name : photo $i : auteur manquant / missing author") }
    if (-not $p.license) { $warnings.Add("$name : photo $i : licence manquante / missing license") }
    elseif ('CC BY 4.0', 'CC0 1.0' -cnotcontains $p.license) { $warnings.Add("$name : photo $i : licence '$($p.license)' différente de CC BY 4.0, vérifier l'autorisation / check permission") }
    if ($p.src -and $p.src -notmatch '^https?://') {
      $path = Join-Path $root $p.src
      if (-not (Test-Path -LiteralPath $path)) { $errors.Add("$name : photo introuvable / not found '$($p.src)'") }
      else {
        # Linux (GitHub) distingue majuscules et minuscules, Windows non.
        $real = (Get-ChildItem -LiteralPath (Split-Path -Parent $path) -Filter (Split-Path -Leaf $path)).Name
        if ($real -cne (Split-Path -Leaf $p.src)) { $errors.Add("$name : casse différente / case mismatch '$($p.src)' <> '$real'") }
        if ((Get-Item -LiteralPath $path).Length -gt 8MB) { $warnings.Add("$name : photo > 8 Mo, à réduire / please resize '$($p.src)'") }
      }
    }
  }
  foreach ($x in @($s.similar)) { if ($x -and $x.id) { $similar.Add(@($name, $x.id)) } }
  if ($errors.Count -eq $before) { $parts.Add($raw.Trim()) }
}

foreach ($x in $similar) { if (-not $ids.ContainsKey($x[1])) { $warnings.Add("$($x[0]) : espèce proche inconnue / unknown similar species '$($x[1])'") } }

# Commentaires de photos : data/comments/<espèce>/<id>.json, un fichier par commentaire.
$commentRoot = Join-Path $root 'data/comments'
$commentFiles = @()
if (Test-Path $commentRoot) { $commentFiles = @(Get-ChildItem -Path $commentRoot -Filter '*.json' -File -Recurse | Sort-Object FullName) }
$commentIds = @{}
$replies = New-Object System.Collections.Generic.List[object]
foreach ($f in $commentFiles) {
  $folder = $f.Directory.Name
  $name = "comments/$folder/$($f.Name)"
  $raw = Read-Utf8 $f.FullName
  try { $c = $raw | ConvertFrom-Json } catch { $errors.Add("$name : JSON invalide / invalid JSON - $($_.Exception.Message)"); continue }
  $before = $errors.Count
  Test-Schema $raw $name 'comment'
  foreach ($k in 'id', 'species', 'photo', 'author', 'date', 'text') { if ([string]::IsNullOrWhiteSpace([string]$c.$k)) { $errors.Add("$name : champ obligatoire manquant / missing required field '$k'") } }
  if ("$($c.id).json" -cne $f.Name) { $errors.Add("$name : l'id '$($c.id)' doit correspondre au nom du fichier / id must match file name") }
  if ($c.species -cne $folder) { $errors.Add("$name : 'species' doit correspondre au dossier / must match the folder ('$folder')") }
  if ($c.id) { if ($commentIds.ContainsKey($c.id)) { $errors.Add("$name : id en double / duplicate id") } else { $commentIds[$c.id] = "$($c.species)|$($c.photo)" } }
  # Photo retirée ou renommée : le commentaire est conservé mais n'est plus affiché.
  if (-not $photoRefs.ContainsKey("$($c.species)|$($c.photo)")) { $warnings.Add("$name : photo absente de la fiche, commentaire non affiché / photo not in the record, comment not shown '$($c.photo)'") }
  if ($c.reply_to) { $replies.Add(@($name, $c.reply_to, "$($c.species)|$($c.photo)")) }
  if ($errors.Count -eq $before) { $comments.Add($raw.Trim()) }
}
foreach ($x in $replies) { if ($commentIds[$x[1]] -cne $x[2]) { $warnings.Add("$($x[0]) : reply_to '$($x[1])' introuvable sur cette photo / not found on this photo") } }

# Correspondances entre référentiels : data/links/<id>.json, un fichier par correspondance.
$links = New-Object System.Collections.Generic.List[string]
$linkFiles = @(Get-DataFiles 'data/links')
foreach ($f in $linkFiles) {
  $name = "links/$($f.Name)"
  $raw = Read-Utf8 $f.FullName
  try { $l = $raw | ConvertFrom-Json } catch { $errors.Add("$name : JSON invalide / invalid JSON - $($_.Exception.Message)"); continue }
  $before = $errors.Count
  Test-Schema $raw $name 'link'
  foreach ($k in 'id', 'a', 'b', 'certainty', 'author', 'date') { if ([string]::IsNullOrWhiteSpace([string]$l.$k)) { $errors.Add("$name : champ obligatoire manquant / missing required field '$k'") } }
  if ("$($l.id).json" -cne $f.Name) { $errors.Add("$name : l'id '$($l.id)' doit correspondre au nom du fichier / id must match file name") }
  if ('confirmed', 'probable' -cnotcontains $l.certainty) { $errors.Add("$name : certainty '$($l.certainty)' inconnu / unknown. [confirmed, probable]") }
  # Fiche supprimée ou déplacée : la correspondance est conservée mais n'est plus affichée.
  $missing = @($l.a, $l.b | Where-Object { $_ -and -not $refOf.ContainsKey("$_") })
  if ($missing) { $warnings.Add("$name : fiche introuvable, correspondance non affichée / record not found, match not shown '$($missing -join ', ')'") }
  elseif ($l.a -and $l.b -and $refOf["$($l.a)"] -ceq $refOf["$($l.b)"]) { $warnings.Add("$name : les deux fiches sont dans le même référentiel, correspondance non affichée / both records are in the same reference list, match not shown") }
  if ($errors.Count -eq $before) { $links.Add($raw.Trim()) }
}

if ($Thumbs) {
  $magick = Get-Command magick, convert -CommandType Application -ErrorAction SilentlyContinue | Where-Object { $_.Source -notmatch 'system32' } | Select-Object -First 1
  if (-not $magick) { $Thumbs = $false; $warnings.Add('ImageMagick introuvable : pas de vignettes / not found: no thumbnails') }
  else {
    $photoRoot = Join-Path $root 'photos'
    foreach ($p in @(Get-ChildItem -Path $photoRoot -Recurse -File | Where-Object { $_.Extension -match '^\.(jpe?g|png|webp)$' })) {
      $rel = $p.FullName.Substring($photoRoot.Length + 1) -replace '\\', '/'
      $out = Join-Path $root "thumbs/photos/$rel.webp"
      New-Item -ItemType Directory -Force -Path (Split-Path -Parent $out) | Out-Null
      & $magick.Source $p.FullName -auto-orient -thumbnail '480x480>' -quality 78 $out
    }
  }
}

$stamp = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
$errJson = '[]'
if ($errors.Count) { $errJson = ConvertTo-Json -InputObject @($errors) -Compress }
$head = '{"generated":"' + $stamp + '","thumbs":' + ([bool]$Thumbs).ToString().ToLower() + ',"errors":' + $errJson + ',"species":['
[IO.File]::WriteAllText((Join-Path $root 'data/bundle.json'), ($head + "`n" + ($parts -join ",`n") + "`n],`"comments`":[`n" + ($comments -join ",`n") + "`n],`"referentials`":[`n" + ($refParts -join ",`n") + "`n],`"links`":[`n" + ($links -join ",`n") + "`n]}"), $utf8)

foreach ($w in $warnings) { Write-Host "  ! $w" -ForegroundColor Yellow }
foreach ($e in $errors) { Write-Host "  x $e" -ForegroundColor Red }
Write-Host "$($parts.Count) / $($files.Count) fiches valides / valid records - $($comments.Count) / $($commentFiles.Count) commentaires / comments - $($refParts.Count) référentiels / reference lists - $($links.Count) / $($linkFiles.Count) correspondances / matches - $($errors.Count) erreur(s), $($warnings.Count) avertissement(s)"
if ($errors.Count) { exit 1 } else { exit 0 }
