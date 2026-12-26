# 停止本独立演示服务（仅按 18860–18866 端口内本服务 pid 停止，不影响其他服务）
param([switch]$Quiet)
$svc = Split-Path -Parent $MyInvocation.MyCommand.Path
$pidFile = Join-Path $svc 'demo_service.pid'
$pids = @()
if (Test-Path $pidFile) {
  $p = Get-Content $pidFile -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($p -match '^\d+$') { $pids += [int]$p }
}
foreach ($port in 18860..18866) {
  $cs = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
  foreach ($c in $cs) { if ($pids -notcontains $c.OwningProcess) { $pids += $c.OwningProcess } }
}
foreach ($pidToStop in ($pids | Select-Object -Unique)) {
  $proc = Get-Process -Id $pidToStop -ErrorAction SilentlyContinue
  if ($proc) {
    if ($proc.Path -match 'python') {
      Stop-Process -Id $pidToStop -Force -ErrorAction SilentlyContinue
      if (-not $Quiet) { Write-Output "stopped pid=$pidToStop" }
    } elseif (-not $Quiet) { Write-Output "skip non-python pid=$pidToStop" }
  }
}
if (Test-Path $pidFile) { Remove-Item $pidFile -Force -ErrorAction SilentlyContinue }