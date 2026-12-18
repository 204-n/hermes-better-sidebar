# Install hermes-better-sidebar into the local Hermes Desktop plugin folder.
# Usage: powershell -ExecutionPolicy Bypass -File scripts\install.ps1 [-Repo <git-url>]
param([string]$Repo = "https://github.com/204-n/hermes-better-sidebar.git")
$ErrorActionPreference = "Stop"
$hermesHome = if ($env:HERMES_HOME) { $env:HERMES_HOME } else { Join-Path $env:LOCALAPPDATA "hermes" }
$dest = Join-Path $hermesHome "desktop-plugins\hermes-better-sidebar"
$tmp = Join-Path ([IO.Path]::GetTempPath()) ("hbs-" + [guid]::NewGuid().ToString("N"))
git clone --depth 1 $Repo $tmp | Out-Null
New-Item -ItemType Directory -Force -Path $dest | Out-Null
Copy-Item (Join-Path $tmp "desktop\plugin.js") (Join-Path $dest "plugin.js") -Force
Remove-Item -Recurse -Force $tmp
Write-Host "installed: $dest\plugin.js"
