# Abre GOD'S FAM SION desde el código (mientras no haya instalador): compila si hace falta y abre la app.
$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
$node = 'C:\Users\82sev\tools\node-v22.23.5-win-x64'
if (Test-Path $node) { $env:Path = "$node;$env:Path" }
Set-Location $raiz
if (-not (Test-Path 'node_modules')) { npm install --no-audit --no-fund }
npm run build | Out-Null
& "$raiz\node_modules\electron\dist\electron.exe" .
