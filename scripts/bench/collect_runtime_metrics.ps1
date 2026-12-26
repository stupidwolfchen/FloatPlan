# Windows Release runtime KPI collector (KPI-1..KPI-7) for FloatPlan Route B
param(
  [string]$AppBin = "$env:LOCALAPPDATA\Floating Todo\floatplan.exe",
  [string]$OutJson = "docs/perf/windows-runtime-metrics.json"
)

$procs = Get-Process -Name "floatplan","Floating Todo","msedgewebview2" -ErrorAction SilentlyContinue
$totalBytes = ($procs | Measure-Object -Property WorkingSet64 -Sum).Sum
$rssMb = [Math]::Round(($totalBytes / 1MB), 2)

$sw = [System.Diagnostics.Stopwatch]::StartNew()
if (Test-Path $AppBin) {
  & $AppBin cli summary --json | Out-Null
}
$sw.Stop()

$result = @{
  platform = "windows"
  kpi1_total_working_set_mb = $rssMb
  webview2_process_count = ($procs | Where-Object { $_.ProcessName -eq "msedgewebview2" }).Count
  kpi7_cli_summary_ms = [Math]::Round($sw.Elapsed.TotalMilliseconds, 3)
}

$result | ConvertTo-Json -Depth 4 | Set-Content -Path $OutJson -Encoding UTF8
Write-Host "[bench] Wrote $OutJson"
