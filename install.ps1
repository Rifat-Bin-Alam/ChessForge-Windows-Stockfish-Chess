<#
.SYNOPSIS
    Downloads, verifies (SHA-256), and launches the official ChessForge Windows Setup Installer from GitHub Releases.

.EXAMPLE
    irm https://raw.githubusercontent.com/Rifat-Bin-Alam/ChessForge-Windows-Stockfish-Chess/main/install.ps1 | iex

.EXAMPLE
    .\install.ps1 -Silent
#>
[CmdletBinding()]
param(
    [string]$Version = "latest",
    [switch]$Silent
)

$ErrorActionPreference = "Stop"

try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
}
catch {
    # Ignore on newer PowerShell / .NET where TLS 1.2+ is already default
}

$Repo = "Rifat-Bin-Alam/ChessForge-Windows-Stockfish-Chess"
$ApiUrl = if ($Version -eq "latest") {
    "https://api.github.com/repos/$Repo/releases/latest"
}
else {
    $tag = if ($Version.StartsWith("v")) { $Version } else { "v$Version" }
    "https://api.github.com/repos/$Repo/releases/tags/$tag"
}

$Headers = @{
    "User-Agent" = "ChessForge-Installer"
    "Accept"     = "application/vnd.github+json"
}

Write-Host "Fetching ChessForge release metadata from GitHub..." -ForegroundColor Cyan
$release = Invoke-RestMethod -Uri $ApiUrl -Headers $Headers

$setupAsset = $release.assets | Where-Object { $_.name -like "ChessForge_*_x64-setup.exe" } | Select-Object -First 1
if (-not $setupAsset) {
    throw "No Windows setup installer asset (ChessForge_*_x64-setup.exe) was found in release $($release.tag_name)."
}

$checksumAsset = $release.assets | Where-Object { $_.name -eq "SHA256SUMS.txt" } | Select-Object -First 1

$tempDir = Join-Path $env:TEMP ("ChessForge-Setup-" + ($release.tag_name -replace '[^a-zA-Z0-9._-]', '_'))
New-Item -ItemType Directory -Path $tempDir -Force | Out-Null

$installerPath = Join-Path $tempDir $setupAsset.name
$sizeMb = [Math]::Round($setupAsset.size / 1MB, 2)
Write-Host "Downloading $($setupAsset.name) ($sizeMb MB) from $($release.tag_name)..." -ForegroundColor Yellow

$prevProgress = $ProgressPreference
$ProgressPreference = "SilentlyContinue"
try {
    Invoke-WebRequest -Uri $setupAsset.browser_download_url -OutFile $installerPath -UseBasicParsing
    if ($checksumAsset) {
        $checksumPath = Join-Path $tempDir $checksumAsset.name
        Invoke-WebRequest -Uri $checksumAsset.browser_download_url -OutFile $checksumPath -UseBasicParsing
    }
}
finally {
    $ProgressPreference = $prevProgress
}

if ($checksumAsset) {
    Write-Host "Verifying SHA-256 checksum..." -ForegroundColor Cyan
    $actualHash = (Get-FileHash -LiteralPath $installerPath -Algorithm SHA256).Hash.ToLowerInvariant()
    $expectedLine = Get-Content -LiteralPath (Join-Path $tempDir $checksumAsset.name) | Where-Object {
        $_ -match ("\s+" + [regex]::Escape($setupAsset.name) + "$")
    } | Select-Object -First 1

    if (-not $expectedLine) {
        throw "Could not find checksum entry for $($setupAsset.name) in SHA256SUMS.txt."
    }

    $expectedHash = ($expectedLine.Trim() -split "\s+")[0].ToLowerInvariant()
    if ($actualHash -ne $expectedHash) {
        Remove-Item -LiteralPath $installerPath -Force -ErrorAction SilentlyContinue
        throw "SHA-256 checksum mismatch! Expected $expectedHash but got $actualHash. Installer removed for safety."
    }
    Write-Host "Checksum verified ($actualHash)." -ForegroundColor Green
}

if ($Silent) {
    Write-Host "Running silent Windows setup installer..." -ForegroundColor Yellow
    $proc = Start-Process -FilePath $installerPath -ArgumentList "/S" -Wait -PassThru
    if ($proc.ExitCode -ne 0) {
        throw "Installer exited with code $($proc.ExitCode)."
    }
    Write-Host "ChessForge $($release.tag_name) installed successfully! Launch it from the Start Menu or Desktop shortcut." -ForegroundColor Green
}
else {
    Write-Host "Launching ChessForge Setup Wizard..." -ForegroundColor Green
    Start-Process -FilePath $installerPath
}
