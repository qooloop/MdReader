param(
  [string]$Wails = 'wails',
  [string]$MakeNsis,
  [switch]$SkipInstaller
)

$ErrorActionPreference = 'Stop'

function Resolve-MakeNsis([string]$Override) {
  if ($Override) {
    $compiler = Get-Command -Name $Override -CommandType Application,ExternalScript -ErrorAction SilentlyContinue |
      Select-Object -First 1
    if (-not $compiler) { throw "NSIS compiler '$Override' was not found. Pass its full path to -MakeNsis." }
    return $compiler.Source
  }

  $compiler = Get-Command -Name makensis -CommandType Application -ErrorAction SilentlyContinue
  if ($compiler) { return $compiler.Source }

  foreach ($directory in @(${env:ProgramFiles(x86)}, $env:ProgramW6432, $env:ProgramFiles)) {
    if (-not $directory) { continue }
    $compilerPath = Join-Path $directory 'NSIS\makensis.exe'
    if (Test-Path -LiteralPath $compilerPath -PathType Leaf) { return $compilerPath }
  }

  # The launcher sets NSISDIR for the cached bundle's platform-specific files.
  $bundle = Join-Path $PSScriptRoot '.cache\electron-nsis\nsis-bundle'
  $launcher = Join-Path $bundle 'makensis.cmd'
  if ((Test-Path -LiteralPath $launcher -PathType Leaf) -and
      (Test-Path -LiteralPath (Join-Path $bundle 'windows\makensis.exe') -PathType Leaf)) {
    return $launcher
  }

  throw 'NSIS compiler makensis was not found. Install NSIS, pass its full path to -MakeNsis, or use -SkipInstaller for a portable build.'
}

Push-Location $PSScriptRoot
try {
  $productVersion = (Get-Content -Raw -LiteralPath 'wails.json' | ConvertFrom-Json).info.productVersion
  if ($productVersion -cnotmatch '^\d+\.\d+\.\d+$') { throw 'Expected a three-part release version in wails.json.' }
  if (-not $SkipInstaller) { $nsisCompiler = Resolve-MakeNsis $MakeNsis }
  # The UI uses Wails' injected window.go API directly.
  & $Wails build -platform windows/amd64 -webview2 error -trimpath -skipbindings
  if ($LASTEXITCODE -ne 0) { throw 'Wails build failed.' }
  $notices = [System.Collections.Generic.List[string]]::new()
  $notices.Add((Get-Content -Raw -LiteralPath 'desktop-ui/dist/THIRD-PARTY.txt' -Encoding utf8))
  $goRoot = & go env GOROOT
  $goLicense = Join-Path $goRoot 'LICENSE'
  $notices.Add("===== Go runtime =====`n$(Get-Content -Raw -LiteralPath $goLicense -Encoding utf8)")
  $modules = & go list -deps -f '{{with .Module}}{{.Path}}|{{.Version}}|{{.Dir}}{{end}}' .
  if ($LASTEXITCODE -ne 0) { throw 'Could not list build dependencies.' }
  foreach ($entry in ($modules | Where-Object { $_ -like '*|*|*' } | Sort-Object -Unique)) {
    $name, $version, $folder = $entry -split '\|', 3
    if (-not $version) { continue }
    foreach ($notice in (Get-ChildItem -LiteralPath $folder -File | Where-Object Name -Match '^(LICENSE|LICENCE|COPYING|NOTICE)(\.|$)')) {
      $notices.Add("===== $name@$version / $($notice.Name) =====`n$(Get-Content -Raw -LiteralPath $notice.FullName -Encoding utf8)")
    }
  }
  $notices -join "`n`n" | Set-Content -LiteralPath 'build/bin/THIRD-PARTY.txt' -Encoding UTF8
  if (-not $SkipInstaller) {
    & $nsisCompiler "/DProductVersion=$productVersion" /INPUTCHARSET UTF8 'build/installer.nsi'
    if ($LASTEXITCODE -ne 0) { throw 'NSIS build failed.' }
  }
} finally {
  Pop-Location
}
