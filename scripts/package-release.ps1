<#
.SYNOPSIS
    Builds and packages ChessForge Windows release artifacts (NSIS setup installer, portable ZIP, and SHA-256 checksums).

.DESCRIPTION
    Runs frontend and Rust tests (unless -SkipTests is specified), compiles the release Tauri
    application and NSIS Windows installer (unless -SkipBuild is specified), assembles a
    self-contained portable ZIP archive, and outputs verified SHA256SUMS.txt under release-artifacts/.

.PARAMETER SkipTests
    Skip Vitest and Cargo test suites before building.

.PARAMETER SkipBuild
    Skip running `npm run tauri build` and package from existing files under src-tauri/target/release.
#>
[CmdletBinding()]
param(
    [switch]$SkipTests,
    [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"
$NpmCmd = if ($env:OS -eq "Windows_NT" -and (Get-Command "npm.cmd" -ErrorAction SilentlyContinue)) { "npm.cmd" } else { "npm" }

$RepoRoot = Split-Path -Parent $PSScriptRoot
Push-Location $RepoRoot

try {
    # Ensure Cargo and WinLibs MinGW-w64 (if installed locally) are on PATH
    $extraPaths = @(
        (Join-Path $env:USERPROFILE ".cargo\bin"),
        (Join-Path $env:LOCALAPPDATA "Programs\winlibs\mingw64\bin")
    ) | Where-Object { Test-Path $_ }
    if ($extraPaths.Count -gt 0) {
        $env:PATH = ($extraPaths -join ";") + ";" + $env:PATH
    }

    $tauriConfigPath = Join-Path $RepoRoot "src-tauri\tauri.conf.json"
    $tauriConfig = Get-Content -Path $tauriConfigPath -Raw | ConvertFrom-Json
    $version = [string]$tauriConfig.version
    $productName = [string]$tauriConfig.productName

    Write-Host "=== Packaging $productName v$version for Windows x64 ===" -ForegroundColor Cyan

    if (-not $SkipTests) {
        Write-Host "`n[1/4] Running frontend tests (Vitest)..." -ForegroundColor Yellow
        & $NpmCmd test
        if ($LASTEXITCODE -ne 0) {
            throw "Frontend Vitest suite failed with exit code $LASTEXITCODE."
        }

        Write-Host "`n[2/4] Running Rust backend, SQLite, and Stockfish tests..." -ForegroundColor Yellow
        Push-Location (Join-Path $RepoRoot "src-tauri")
        try {
            $prevEap = $ErrorActionPreference
            $ErrorActionPreference = "Continue"
            try {
                & cargo test --bin chessforge
                $cargoExit = $LASTEXITCODE
            }
            finally {
                $ErrorActionPreference = $prevEap
            }
            if ($cargoExit -ne 0) {
                throw "Cargo tests failed with exit code $cargoExit."
            }
        }
        finally {
            Pop-Location
        }
    }
    else {
        Write-Host "`n[1-2/4] Skipping test suites (-SkipTests)." -ForegroundColor DarkGray
    }

    if (-not $SkipBuild) {
        Write-Host "`n[3/4] Building production app and Windows NSIS Setup Installer..." -ForegroundColor Yellow
        $prevEap = $ErrorActionPreference
        $ErrorActionPreference = "Continue"
        try {
            & $NpmCmd run tauri build
            $buildExit = $LASTEXITCODE
        }
        finally {
            $ErrorActionPreference = $prevEap
        }
        if ($buildExit -ne 0) {
            throw "Tauri release build failed with exit code $buildExit."
        }
    }
    else {
        Write-Host "`n[3/4] Skipping Tauri build (-SkipBuild)." -ForegroundColor DarkGray
    }

    Write-Host "`n[4/4] Assembling release artifacts, portable ZIP, and SHA256SUMS.txt..." -ForegroundColor Yellow

    $releaseDir = Join-Path $RepoRoot "src-tauri\target\release"
    $nsisSetupSrc = Join-Path $releaseDir "bundle\nsis\${productName}_${version}_x64-setup.exe"
    $mainExeSrc = Join-Path $releaseDir "${productName}.exe"
    $webviewDllSrc = Join-Path $releaseDir "WebView2Loader.dll"
    $stockfishExeSrc = Join-Path $RepoRoot "src-tauri\resources\stockfish\stockfish.exe"
    $stockfishLicenseSrc = Join-Path $RepoRoot "src-tauri\resources\stockfish\Copying.txt"
    $assetLicensesSrc = Join-Path $RepoRoot "ASSET_LICENSES.md"

    $requiredFiles = @(
        $nsisSetupSrc,
        $mainExeSrc,
        $webviewDllSrc,
        $stockfishExeSrc,
        $stockfishLicenseSrc
    )
    foreach ($file in $requiredFiles) {
        if (-not (Test-Path -LiteralPath $file)) {
            throw "Required build artifact missing: $file"
        }
    }

    $outputDir = Join-Path $RepoRoot "release-artifacts"
    if (Test-Path -LiteralPath $outputDir) {
        Remove-Item -LiteralPath $outputDir -Recurse -Force
    }
    New-Item -ItemType Directory -Path $outputDir -Force | Out-Null

    # 1. Copy Windows Setup Installer (.exe)
    $setupFileName = "${productName}_${version}_x64-setup.exe"
    $setupDest = Join-Path $outputDir $setupFileName
    Copy-Item -LiteralPath $nsisSetupSrc -Destination $setupDest -Force

    # 2. Build Portable ZIP package
    $portableFolderName = "${productName}_${version}_x64-portable"
    $portableStagingDir = Join-Path $outputDir $portableFolderName
    $portableStockfishDir = Join-Path $portableStagingDir "resources\stockfish"
    New-Item -ItemType Directory -Path $portableStockfishDir -Force | Out-Null

    Copy-Item -LiteralPath $mainExeSrc -Destination (Join-Path $portableStagingDir "${productName}.exe") -Force
    Copy-Item -LiteralPath $webviewDllSrc -Destination (Join-Path $portableStagingDir "WebView2Loader.dll") -Force
    Copy-Item -LiteralPath $stockfishExeSrc -Destination (Join-Path $portableStockfishDir "stockfish.exe") -Force
    Copy-Item -LiteralPath $stockfishLicenseSrc -Destination (Join-Path $portableStockfishDir "Copying.txt") -Force
    if (Test-Path -LiteralPath $assetLicensesSrc) {
        Copy-Item -LiteralPath $assetLicensesSrc -Destination (Join-Path $portableStagingDir "ASSET_LICENSES.md") -Force
    }

    $portableReadme = @"
ChessForge v$version (Windows x64 Portable)
===========================================

Developed by Rifat Bin Alam
Repository: https://github.com/Rifat-Bin-Alam/ChessForge-Windows-Stockfish-Chess

How to Run:
1. Extract this entire ZIP archive to any folder (do not run directly from inside the ZIP preview).
2. Keep ChessForge.exe, WebView2Loader.dll, and the resources/stockfish/ folder together.
3. Double-click ChessForge.exe to launch.

Requirements:
- Windows 11 x64 or Windows 10 x64 with Microsoft Edge WebView2 Runtime.
- 100% offline after extraction — no internet connection required.

Data & Privacy:
- Saved games, PGNs, statistics, and preferences are stored locally in your Windows AppData SQLite database (chessforge.db).

Engine License:
- Bundled Stockfish 19 is licensed under GNU GPL-3.0 (see resources\stockfish\Copying.txt).
"@
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText((Join-Path $portableStagingDir "README.txt"), $portableReadme, $utf8NoBom)

    $portableZipName = "${portableFolderName}.zip"
    $portableZipPath = Join-Path $outputDir $portableZipName
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [System.IO.Compression.ZipFile]::CreateFromDirectory(
        $portableStagingDir,
        $portableZipPath,
        [System.IO.Compression.CompressionLevel]::Optimal,
        $true
    )

    Remove-Item -LiteralPath $portableStagingDir -Recurse -Force

    # 3. Generate SHA256SUMS.txt
    $artifactFiles = @($setupFileName, $portableZipName)
    $checksumLines = New-Object System.Collections.Generic.List[string]
    foreach ($fileName in $artifactFiles) {
        $fullPath = Join-Path $outputDir $fileName
        $hash = (Get-FileHash -LiteralPath $fullPath -Algorithm SHA256).Hash.ToLowerInvariant()
        $checksumLines.Add("$hash  $fileName")
    }
    $checksumPath = Join-Path $outputDir "SHA256SUMS.txt"
    [System.IO.File]::WriteAllText($checksumPath, ($checksumLines -join "`n") + "`n", $utf8NoBom)

    Write-Host "`n=== Release packaging complete ===" -ForegroundColor Green
    Get-ChildItem -LiteralPath $outputDir | ForEach-Object {
        $sizeMb = [Math]::Round($_.Length / 1MB, 2)
        Write-Host ("  - {0,-40} {1,8} MB" -f $_.Name, $sizeMb)
    }
    Write-Host "`nSHA-256 Checksums:" -ForegroundColor Cyan
    Get-Content -LiteralPath $checksumPath | ForEach-Object { Write-Host "  $_" }
}
finally {
    Pop-Location
}
