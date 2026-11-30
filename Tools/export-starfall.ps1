$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$source = Join-Path $repo 'Games\FirstPlayable'
$exportRoot = Join-Path $repo 'Builds\Exports'
$stage = Join-Path $exportRoot 'Starfall-Web'
$zip = Join-Path $exportRoot 'Starfall-Web.zip'
New-Item -ItemType Directory -Force -Path $exportRoot | Out-Null
if (Test-Path $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
New-Item -ItemType Directory -Force -Path $stage | Out-Null
$files = @('index.html', 'game.css', 'game.js', 'game.json')
foreach ($name in $files) {
  $from = Join-Path $source $name
  if (-not (Test-Path -LiteralPath $from -PathType Leaf)) { throw "Required game file missing: $name" }
  Copy-Item -LiteralPath $from -Destination (Join-Path $stage $name)
}
$readme = @'
# Starfall Web Export

A portable 2D browser game built with HTML Canvas and JavaScript.

## Run
Open index.html in a modern browser. If browser restrictions prevent local-file execution, serve this folder with a local static HTTP server.

Controls:
- Move: WASD or arrow keys
- Fire: Space or the on-screen fire button
- Touch: drag to move

This export is a web game bundle, not a native Windows executable or Android APK.
'@
Set-Content -LiteralPath (Join-Path $stage 'README.md') -Value $readme -Encoding utf8
if (Test-Path $zip) { Remove-Item -LiteralPath $zip -Force }
Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zip -CompressionLevel Optimal
$archive = Get-Item $zip
$hash = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash
Write-Output "EXPORT_OK"
Write-Output "ZIP=$($archive.FullName)"
Write-Output "BYTES=$($archive.Length)"
Write-Output "SHA256=$hash"
