param(
    [Parameter(Mandatory = $true, Position = 0)]
    [string]$TargetFile
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $TargetFile)) {
    Write-Error "Target file not found: $TargetFile"
    exit 1
}

if ([string]::IsNullOrWhiteSpace($env:WIN_CSC_LINK) -or [string]::IsNullOrWhiteSpace($env:WIN_CSC_KEY_PASSWORD)) {
    Write-Error "WIN_CSC_LINK or WIN_CSC_KEY_PASSWORD environment variable is missing."
    exit 1
}

$certDir = if ($env:RUNNER_TEMP) { $env:RUNNER_TEMP } else { $env:TEMP }
$certPath = Join-Path $certDir "codesign.pfx"
if (-not (Test-Path $certPath)) {
    [IO.File]::WriteAllBytes($certPath, [Convert]::FromBase64String($env:WIN_CSC_LINK))
}

$signtool = Get-Command "signtool.exe" -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source
if (-not $signtool) {
    $kitPaths = @(
        "${env:ProgramFiles(x86)}\Windows Kits\10\bin\*\x64\signtool.exe",
        "${env:ProgramFiles}\Windows Kits\10\bin\*\x64\signtool.exe"
    )
    $signtool = Get-ChildItem -Path $kitPaths -ErrorAction SilentlyContinue |
        Sort-Object FullName -Descending |
        Select-Object -First 1 -ExpandProperty FullName
}

if (-not $signtool) {
    Write-Error "signtool.exe not found in PATH or Windows Kits."
    exit 1
}

$timestampServers = @(
    "http://timestamp.digicert.com",
    "http://timestamp.sectigo.com",
    "http://tsa.starfieldtech.com"
)

$signed = $false
for ($attempt = 0; $attempt -lt $timestampServers.Count; $attempt++) {
    $tsa = $timestampServers[$attempt]
    Write-Host "Signing $TargetFile with TSA: $tsa (attempt $($attempt + 1))"
    & $signtool sign /f $certPath /p $env:WIN_CSC_KEY_PASSWORD /fd SHA256 /tr $tsa /td SHA256 $TargetFile
    if ($LASTEXITCODE -eq 0) {
        $signed = $true
        break
    }
    Start-Sleep -Seconds 3
}

if (-not $signed) {
    Write-Error "Failed to sign $TargetFile after $($timestampServers.Count) attempts."
    exit 1
}

Write-Host "Successfully signed: $TargetFile"
