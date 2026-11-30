$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$project = Join-Path $repo 'Android\Starfall'
$sdk = 'C:\Android\Sdk'
$platform = Join-Path $sdk 'platforms\android-36\android.jar'
$bt = Join-Path $sdk 'build-tools\37.0.0'
$assets = Join-Path $project 'assets'
$build = Join-Path $project 'build'
$classes = Join-Path $build 'classes'
$dex = Join-Path $build 'dex'
$gen = Join-Path $build 'generated'
$out = Join-Path $repo 'Builds\Android'
New-Item -ItemType Directory -Force $assets,$classes,$dex,$gen,$out | Out-Null
if (!(Test-Path $platform)) { throw 'Android platform android-36 not installed' }
foreach ($f in @('index.html','game.css','game.js','game.json')) {
  Copy-Item -LiteralPath (Join-Path $repo ('Games\FirstPlayable\'+$f)) -Destination (Join-Path $assets $f) -Force
}
$htmlPath = Join-Path $assets 'index.html'
$html = Get-Content -LiteralPath $htmlPath -Raw
$html = $html.Replace('href="/game.css"','href="game.css"').Replace('src="/game.js"','src="game.js"')
$html = [regex]::Replace($html, '<script>if \("serviceWorker" in navigator\).*?</script>', '')
$html = $html.Replace('<link rel="manifest" href="/manifest.webmanifest">','')
$html = $html.Replace('<link rel="icon" href="/icon.svg" type="image/svg+xml">','')
Set-Content -LiteralPath $htmlPath -Value $html -Encoding utf8
Remove-Item $classes,$dex,$gen -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force $classes,$dex,$gen | Out-Null
$javac = (Get-Command javac.exe -ErrorAction Stop).Source
& $javac -encoding UTF-8 -source 8 -target 8 -classpath $platform -d $classes (Join-Path $project 'src\com\astragamestudio\starfall\MainActivity.java')
if ($LASTEXITCODE -ne 0) { throw 'javac failed' }
$classFiles = @(Get-ChildItem -LiteralPath $classes -Filter '*.class' -Recurse | ForEach-Object { $_.FullName })
if ($classFiles.Count -eq 0) { throw 'No Java class files were generated' }
& (Join-Path $bt 'd8.bat') --lib $platform --min-api 23 --output $dex $classFiles
if ($LASTEXITCODE -ne 0) { throw 'D8 dex compilation failed' }
$unsigned = Join-Path $build 'starfall-unsigned.apk'
& (Join-Path $bt 'aapt2.exe') link -o $unsigned --manifest (Join-Path $project 'AndroidManifest.xml') -I $platform --min-sdk-version 23 --target-sdk-version 35 --version-code 1 --version-name 1.0.0 -A $assets --java $gen
if ($LASTEXITCODE -ne 0) { throw 'aapt2 link failed' }
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($unsigned,[System.IO.Compression.ZipArchiveMode]::Update)
try { [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,(Join-Path $dex 'classes.dex'),'classes.dex',[System.IO.Compression.CompressionLevel]::Optimal) | Out-Null }
finally { $zip.Dispose() }
$keystore = Join-Path $project 'debug-signing.keystore'
if (!(Test-Path $keystore)) {
  & keytool -genkeypair -v -keystore $keystore -storepass android -alias astra-debug -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=AstraGameStudio Debug,O=AstraGameStudio,C=JO'
  if ($LASTEXITCODE -ne 0) { throw 'Debug keystore generation failed' }
}
$aligned = Join-Path $build 'starfall-aligned.apk'
& (Join-Path $bt 'zipalign.exe') -f -p 4 $unsigned $aligned
if ($LASTEXITCODE -ne 0) { throw 'zipalign failed' }
$apk = Join-Path $out 'Starfall-Android-debug.apk'
& (Join-Path $bt 'apksigner.bat') sign --ks $keystore --ks-key-alias astra-debug --ks-pass pass:android --key-pass pass:android --out $apk $aligned
if ($LASTEXITCODE -ne 0) { throw 'APK signing failed' }
& (Join-Path $bt 'apksigner.bat') verify --verbose $apk
if ($LASTEXITCODE -ne 0) { throw 'APK signature verification failed' }
Get-Item $apk | Select-Object FullName,Length
Get-FileHash $apk -Algorithm SHA256 | Select-Object Algorithm,Hash
Write-Output 'APK_BUILD_OK'
